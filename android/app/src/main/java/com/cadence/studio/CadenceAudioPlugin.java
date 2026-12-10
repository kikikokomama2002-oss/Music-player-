package com.cadence.studio;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.app.RecoverableSecurityException;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.activity.result.IntentSenderRequest;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "CadenceAudio",
    permissions = {
        @Permission(
            strings = { Manifest.permission.READ_MEDIA_AUDIO },
            alias = "audio"
        ),
        @Permission(
            strings = { Manifest.permission.READ_EXTERNAL_STORAGE },
            alias = "storage"
        ),
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = "notifications"
        )
    }
)
public class CadenceAudioPlugin extends Plugin {

    private static final String ARTWORK_CACHE_DIR = "cadence_artwork";
    private static final String SECURE_AUTH_PREFS = "cadence_secure_auth_prefs";
    private static final String SECURE_SESSION_KEY = "google_auth_session_json";
    private static final int MAX_CACHED_ARTWORK_FILES = 1200;
    private static final int FULL_ARTWORK_MAX_DIM = 1024;
    private static final int THUMB_ARTWORK_MAX_DIM = 256;
    private static volatile boolean interceptBack = false;

    private static volatile int artworkCacheGen = 0;

    public static boolean shouldInterceptBack() {
        return interceptBack;
    }

    private final ExecutorService scanExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Nullable
    private String pendingBackupJsonPayload;
    @Nullable
    private JSArray pendingScopedTracks;
    @Nullable
    private JSONObject pendingScopedPatch;
    private boolean pendingScopedIsBatch = false;
    @Nullable private PluginCall pendingScopedDeleteCall;
    @Nullable private PluginCall pendingScopedWriteCall;
    @Nullable private ActivityResultLauncher<IntentSenderRequest> scopedDeleteLauncher;
    @Nullable private ActivityResultLauncher<IntentSenderRequest> scopedWriteLauncher;

    @Nullable
    private MediaController mediaController;
    @Nullable
    private ListenableFuture<MediaController> controllerFuture;
    @Nullable
    private Float pendingPlaybackSpeed = null;

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (mediaController != null && mediaController.isPlaying()) {
                emitPlaybackState();
                mainHandler.postDelayed(this, 250);
            }
        }
    };

    private final Player.Listener playerListener = new Player.Listener() {
        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            emitPlaybackState();
            mainHandler.removeCallbacks(progressTicker);
            if (isPlaying) {
                mainHandler.postDelayed(progressTicker, 250);
            }
        }

        @Override
        public void onPlaybackStateChanged(int playbackState) {
            emitPlaybackState();
        }

        @Override
        public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
            emitPlaybackState();
        }

        @Override
        public void onShuffleModeEnabledChanged(boolean shuffleModeEnabled) {
            emitPlaybackState();
        }

        @Override
        public void onRepeatModeChanged(int repeatMode) {
            emitPlaybackState();
        }

        @Override
        public void onPlayerError(PlaybackException error) {
            JSObject errObj = new JSObject();
            MediaItem currentItem = mediaController != null ? mediaController.getCurrentMediaItem() : null;
            errObj.put("message", error.getMessage() != null ? error.getMessage() : "Playback error");
            errObj.put("trackId", currentItem != null ? currentItem.mediaId : "");
            notifyListeners("playbackError", errObj);
            emitPlaybackState();
        }
    };

    @Override
    public void load() {
        super.load();
        scopedDeleteLauncher = getBridge().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall savedCall = pendingScopedDeleteCall;
                pendingScopedDeleteCall = null;
                handleScopedDeleteResult(savedCall, result);
            }
        );
        scopedWriteLauncher = getBridge().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall savedCall = pendingScopedWriteCall;
                pendingScopedWriteCall = null;
                handleScopedWriteResult(savedCall, result);
            }
        );
        CadencePlaybackService.setServiceEventListener(new CadencePlaybackService.ServiceEventListener() {
            @Override
            public void onWidgetFavoriteToggled(String trackId, boolean isFavorite) {
                JSObject payload = new JSObject();
                payload.put("trackId", trackId);
                payload.put("isFavorite", isFavorite);
                notifyListeners("widgetFavoriteToggled", payload);
            }

            @Override
            public void onHeadsetActionExecuted(String action) {
                JSObject payload = new JSObject();
                payload.put("action", action);
                notifyListeners("headsetActionTriggered", payload);
            }
        });
        ensureMediaController(null);
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.removeCallbacks(progressTicker);
        CadencePlaybackService.setServiceEventListener(null);
        scanExecutor.shutdownNow();
        if (mediaController != null) {
            mediaController.removeListener(playerListener);
        }
        if (controllerFuture != null) {
            MediaController.releaseFuture(controllerFuture);
            controllerFuture = null;
        }
        mediaController = null;
        super.handleOnDestroy();
    }

    private String getMediaPermissionAlias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "audio" : "storage";
    }

    private boolean isMediaPermissionGranted() {
        return getPermissionState(getMediaPermissionAlias()) == PermissionState.GRANTED;
    }

    private boolean isNotificationPermissionGranted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return getPermissionState("notifications") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void getAudioPermissionStatus(PluginCall call) {
        JSObject res = new JSObject();
        PermissionState mediaState = getPermissionState(getMediaPermissionAlias());
        res.put("media", mediaState.toString());
        res.put("notifications", isNotificationPermissionGranted() ? "granted" : getPermissionState("notifications").toString());
        res.put("granted", mediaState == PermissionState.GRANTED);
        call.resolve(res);
    }

    @PluginMethod
    public void requestAudioPermissions(PluginCall call) {
        String alias = getMediaPermissionAlias();
        if (getPermissionState(alias) == PermissionState.GRANTED) {
            if (!isNotificationPermissionGranted()) {
                requestPermissionForAlias("notifications", call, "handleNotificationPermissionCallback");
            } else {
                getAudioPermissionStatus(call);
            }
            return;
        }
        requestPermissionForAlias(alias, call, "handleMediaPermissionCallback");
    }

    @PermissionCallback
    private void handleMediaPermissionCallback(PluginCall call) {
        if (isMediaPermissionGranted() && !isNotificationPermissionGranted()) {
            requestPermissionForAlias("notifications", call, "handleNotificationPermissionCallback");
        } else {
            getAudioPermissionStatus(call);
        }
    }

    @PermissionCallback
    private void handleNotificationPermissionCallback(PluginCall call) {
        getAudioPermissionStatus(call);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        Uri uri = Uri.fromParts("package", getContext().getPackageName(), null);
        intent.setData(uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void setBackInterceptorActive(PluginCall call) {
        interceptBack = Boolean.TRUE.equals(call.getBoolean("active", false));
        call.resolve();
    }

    @PluginMethod
    public void clearArtworkCache(PluginCall call) {
        scanExecutor.execute(() -> {
            long freed = 0L;
            File dir = new File(getContext().getCacheDir(), ARTWORK_CACHE_DIR);
            if (dir.exists() && dir.isDirectory()) {
                File[] files = dir.listFiles();
                if (files != null) {
                    for (File f : files) {
                        freed += f.length();
                        f.delete();
                    }
                }
            }
            artworkCacheGen += 1;
            JSObject res = new JSObject();
            res.put("freedBytes", freed);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void setPlaybackPreferences(PluginCall call) {
        boolean pauseOnNoisy = call.hasOption("pauseOnNoisy")
            ? Boolean.TRUE.equals(call.getBoolean("pauseOnNoisy", true))
            : Boolean.TRUE.equals(call.getBoolean("pauseOnHeadphoneDisconnect", true));
        String audioFocusMode = call.getString("audioFocusMode", "pause");
        CadencePlaybackService svc = CadencePlaybackService.getInstance();
        if (svc != null) {
            svc.setPauseOnNoisy(pauseOnNoisy);
            svc.setAudioFocusEnabled(!"duck".equals(audioFocusMode));
        }
        call.resolve();
    }

    @PluginMethod
    public void scanLibrary(PluginCall call) {
        if (!isMediaPermissionGranted()) {
            call.reject("Audio storage permission is not granted.", "PERMISSION_DENIED");
            return;
        }
        boolean forceRefresh = Boolean.TRUE.equals(call.getBoolean("forceRefresh", false));

        scanExecutor.execute(() -> {
            try {
                if (forceRefresh) {
                    artworkCacheGen += 1;
                    File dir = new File(getContext().getCacheDir(), ARTWORK_CACHE_DIR);
                    File[] files = dir.listFiles();
                    if (files != null) {
                        for (File f : files) f.delete();
                    }
                }
                JSArray tracks = performMediaStoreScan();
                JSObject result = new JSObject();
                result.put("tracks", tracks);
                result.put("scannedAt", System.currentTimeMillis());
                call.resolve(result);
            } catch (Exception ex) {
                call.reject("Failed to scan local audio library: " + ex.getMessage(), ex);
            }
        });
    }

    private JSArray performMediaStoreScan() {
        Context context = getContext();
        ContentResolver resolver = context.getContentResolver();
        File artCacheDir = prepareArtworkCacheDir(context);

        List<String> projectionList = new ArrayList<>();
        projectionList.add(MediaStore.Audio.Media._ID);
        projectionList.add(MediaStore.Audio.Media.TITLE);
        projectionList.add(MediaStore.Audio.Media.ARTIST);
        projectionList.add(MediaStore.Audio.Media.ALBUM);
        projectionList.add(MediaStore.Audio.Media.ALBUM_ID);
        projectionList.add(MediaStore.Audio.Media.DURATION);
        projectionList.add(MediaStore.Audio.Media.TRACK);
        projectionList.add(MediaStore.Audio.Media.DATA);
        projectionList.add(MediaStore.Audio.Media.MIME_TYPE);
        projectionList.add(MediaStore.Audio.Media.SIZE);
        projectionList.add(MediaStore.Audio.Media.DATE_ADDED);
        projectionList.add(MediaStore.Audio.Media.DATE_MODIFIED);
        projectionList.add(MediaStore.Audio.Media.YEAR);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            projectionList.add(MediaStore.Audio.Media.RELATIVE_PATH);
            projectionList.add(MediaStore.Audio.Media.IS_PENDING);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            projectionList.add(MediaStore.Audio.Media.BITRATE);
            projectionList.add(MediaStore.Audio.Media.IS_TRASHED);
            projectionList.add(MediaStore.Audio.Media.ALBUM_ARTIST);
            projectionList.add(MediaStore.Audio.Media.GENRE);
        }

        String selection = "(" + MediaStore.Audio.Media.IS_MUSIC + " != 0 OR " +
            MediaStore.Audio.Media.MIME_TYPE + " LIKE 'audio/%' OR " +
            MediaStore.Audio.Media.MIME_TYPE + " = 'application/ogg') AND (" +
            MediaStore.Audio.Media.DURATION + " >= 2000 OR (" +
            MediaStore.Audio.Media.IS_MUSIC + " != 0 AND " +
            MediaStore.Audio.Media.SIZE + " > 32768))";

        String sortOrder = MediaStore.Audio.Media.TITLE + " ASC";
        JSArray tracks = new JSArray();
        Set<String> seenUris = new HashSet<>();
        Set<String> seenPaths = new HashSet<>();

        try (Cursor cursor = resolver.query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projectionList.toArray(new String[0]),
            selection,
            null,
            sortOrder
        )) {
            if (cursor == null) {
                return tracks;
            }

            int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
            int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
            int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
            int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
            int albumIdCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM_ID);
            int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
            int trackCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TRACK);
            int dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);
            int mimeCol = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE);
            int sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
            int dateAddedCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED);
            int yearCol = cursor.getColumnIndex(MediaStore.Audio.Media.YEAR);
            int relPathCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                : -1;
            int pendingCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? cursor.getColumnIndex(MediaStore.Audio.Media.IS_PENDING)
                : -1;
            int bitrateCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? cursor.getColumnIndex(MediaStore.Audio.Media.BITRATE)
                : -1;
            int trashedCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? cursor.getColumnIndex(MediaStore.Audio.Media.IS_TRASHED)
                : -1;
            int albumArtistCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM_ARTIST)
                : -1;
            int genreCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? cursor.getColumnIndex(MediaStore.Audio.Media.GENRE)
                : -1;

            while (cursor.moveToNext()) {
                if (pendingCol >= 0 && cursor.getInt(pendingCol) != 0) {
                    continue;
                }
                if (trashedCol >= 0 && cursor.getInt(trashedCol) != 0) {
                    continue;
                }

                long id = cursor.getLong(idCol);
                Uri contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id);
                String uriStr = contentUri.toString();
                if (!seenUris.add(uriStr)) {
                    continue;
                }

                String filePath = dataCol >= 0 ? safeStr(cursor.getString(dataCol)) : "";
                long sizeBytes = sizeCol >= 0 ? cursor.getLong(sizeCol) : 0L;
                if (!filePath.isEmpty()) {
                    if (!seenPaths.add(filePath)) {
                        continue;
                    }
                    File f = new File(filePath);
                    if (f.exists()) {
                        if (f.length() == 0) {
                            continue;
                        }
                    } else if (sizeBytes <= 0) {
                        continue;
                    }
                } else if (sizeBytes <= 0) {
                    continue;
                }

                String rawTitle = safeStr(cursor.getString(titleCol));
                String title = !rawTitle.isEmpty() ? rawTitle : deriveTitleFromPath(filePath);
                String rawArtist = safeStr(cursor.getString(artistCol));
                String artist = (rawArtist.isEmpty() || "<unknown>".equalsIgnoreCase(rawArtist))
                    ? "Unknown Artist"
                    : rawArtist;
                String rawAlbum = safeStr(cursor.getString(albumCol));
                String album = (rawAlbum.isEmpty() || "<unknown>".equalsIgnoreCase(rawAlbum))
                    ? "Unknown Album"
                    : rawAlbum;

                long albumId = cursor.getLong(albumIdCol);
                long durationMs = Math.max(0L, cursor.getLong(durationCol));
                int rawTrackNum = cursor.getInt(trackCol);
                int trackNumber = rawTrackNum > 1000 ? rawTrackNum % 1000 : Math.max(1, rawTrackNum);
                int discNumber = rawTrackNum >= 1000 ? (rawTrackNum / 1000) : 1;
                String mimeType = mimeCol >= 0 ? safeStr(cursor.getString(mimeCol)) : "audio/*";
                long dateAddedSec = dateAddedCol >= 0 ? cursor.getLong(dateAddedCol) : 0L;
                int year = yearCol >= 0 ? cursor.getInt(yearCol) : 0;
                String rawAlbumArtist = albumArtistCol >= 0 ? safeStr(cursor.getString(albumArtistCol)) : "";
                String rawGenre = genreCol >= 0 ? safeStr(cursor.getString(genreCol)) : "";

                String folderPath = relPathCol >= 0 ? safeStr(cursor.getString(relPathCol)) : "";
                if (folderPath.isEmpty() && !filePath.isEmpty()) {
                    File parent = new File(filePath).getParentFile();
                    folderPath = parent != null ? parent.getAbsolutePath() : "/";
                }
                String folderName = extractFolderName(folderPath);

                long rawBitrateBps = bitrateCol >= 0 ? cursor.getLong(bitrateCol) : 0L;
                int durationSec = (int) Math.round(durationMs / 1000.0);
                int bitrateKbps = rawBitrateBps > 0
                    ? (int) Math.round(rawBitrateBps / 1000.0)
                    : (durationSec > 0 && sizeBytes > 0 ? (int) Math.round((sizeBytes * 8.0) / durationSec / 1000.0) : 0);

                ArtworkPaths artPaths;
                try {
                    artPaths = resolveAlbumArtworkPaths(resolver, artCacheDir, id, albumId, contentUri, filePath);
                } catch (Throwable ignored) {
                    artPaths = new ArtworkPaths(null, null);
                }

                JSObject item = new JSObject();
                item.put("id", "ms-" + id);
                item.put("mediaStoreId", id);
                item.put("uri", uriStr);
                item.put("filePath", filePath);
                item.put("title", title);
                item.put("artist", artist);
                item.put("album", album);
                item.put("albumId", "alb-" + albumId);
                if (!rawAlbumArtist.isEmpty() && !"<unknown>".equalsIgnoreCase(rawAlbumArtist)) {
                    item.put("albumArtist", rawAlbumArtist);
                }
                if (!rawGenre.isEmpty() && !"<unknown>".equalsIgnoreCase(rawGenre)) {
                    item.put("genre", rawGenre);
                }
                if (year >= 1900 && year <= 2199) {
                    item.put("year", year);
                }
                if (discNumber > 1) {
                    item.put("discNumber", discNumber);
                }
                item.put("durationSec", durationSec);
                item.put("durationMs", durationMs);
                item.put("trackNumber", trackNumber);
                item.put("bitrateKbps", bitrateKbps);
                item.put("mimeType", mimeType);
                item.put("formatLabel", deriveFormatLabel(mimeType, filePath));
                item.put("sizeBytes", sizeBytes);
                item.put("dateAdded", dateAddedSec);
                item.put("folderPath", folderPath);
                item.put("folderName", folderName);
                item.put("artworkPath", artPaths.fullPath != null ? artPaths.fullPath : "");
                item.put("thumbnailPath", artPaths.thumbPath != null ? artPaths.thumbPath : "");
                if (!filePath.isEmpty()) {
                    try {
                        JSObject rg = extractReplayGainFromFile(filePath);
                        if (rg != null) {
                            item.put("replayGain", rg);
                        }
                    } catch (Throwable ignored) {}
                }
                tracks.put(item);
            }
        }

        return tracks;
    }

    private File prepareArtworkCacheDir(Context context) {
        File dir = new File(context.getCacheDir(), ARTWORK_CACHE_DIR);
        if (!dir.exists()) {
            dir.mkdirs();
        }
        File[] files = dir.listFiles();
        if (files != null && files.length > MAX_CACHED_ARTWORK_FILES) {
            int toDelete = files.length - MAX_CACHED_ARTWORK_FILES;
            for (int i = 0; i < toDelete; i++) {
                files[i].delete();
            }
        }
        return dir;
    }

    private static final class ArtworkPaths {
        @Nullable final String fullPath;
        @Nullable final String thumbPath;

        ArtworkPaths(@Nullable String fullPath, @Nullable String thumbPath) {
            this.fullPath = fullPath;
            this.thumbPath = thumbPath;
        }
    }

    private ArtworkPaths resolveAlbumArtworkPaths(
        ContentResolver resolver,
        @Nullable File cacheDir,
        long trackId,
        long albumId,
        Uri trackUri,
        String filePath
    ) {
        if (cacheDir == null) {
            return new ArtworkPaths(null, null);
        }
        String keyPrefix = albumId > 0
            ? ("alb_" + albumId + "_g" + artworkCacheGen)
            : ("trk_" + trackId + "_g" + artworkCacheGen);
        File existingJpg = new File(cacheDir, keyPrefix + ".jpg");
        File existingThumbJpg = new File(cacheDir, keyPrefix + "_thumb.jpg");
        if (existingJpg.exists() && existingJpg.length() > 0) {
            String thumb = (existingThumbJpg.exists() && existingThumbJpg.length() > 0)
                ? existingThumbJpg.getAbsolutePath()
                : existingJpg.getAbsolutePath();
            return new ArtworkPaths(existingJpg.getAbsolutePath(), thumb);
        }
        File existingPng = new File(cacheDir, keyPrefix + ".png");
        File existingThumbPng = new File(cacheDir, keyPrefix + "_thumb.png");
        if (existingPng.exists() && existingPng.length() > 0) {
            String thumb = (existingThumbPng.exists() && existingThumbPng.length() > 0)
                ? existingThumbPng.getAbsolutePath()
                : existingPng.getAbsolutePath();
            return new ArtworkPaths(existingPng.getAbsolutePath(), thumb);
        }

        Bitmap bitmap = null;

        // 1. Prefer high-resolution embedded cover (up to 1024px) directly from the audio file or Content URI
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        try {
            boolean sourceSet = false;
            if (filePath != null && !filePath.isEmpty()) {
                try {
                    retriever.setDataSource(filePath);
                    sourceSet = true;
                } catch (Throwable ignored) {}
            }
            if (!sourceSet) {
                retriever.setDataSource(getContext(), trackUri);
            }
            byte[] embedded = retriever.getEmbeddedPicture();
            if (embedded != null && embedded.length > 0) {
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(embedded, 0, embedded.length, opts);
                int sample = 1;
                while (opts.outWidth / sample > FULL_ARTWORK_MAX_DIM || opts.outHeight / sample > FULL_ARTWORK_MAX_DIM) {
                    sample *= 2;
                }
                BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
                decodeOpts.inSampleSize = sample;
                bitmap = BitmapFactory.decodeByteArray(embedded, 0, embedded.length, decodeOpts);
            }
        } catch (Throwable ignored) {
        } finally {
            try {
                retriever.release();
            } catch (Throwable ignored) {}
        }

        // 2. Fall back to MediaStore Album thumbnail on Android 10+ at 1024px for crisp Now Playing
        if (bitmap == null && albumId > 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                Uri albumUri = ContentUris.withAppendedId(MediaStore.Audio.Albums.EXTERNAL_CONTENT_URI, albumId);
                bitmap = resolver.loadThumbnail(albumUri, new Size(FULL_ARTWORK_MAX_DIM, FULL_ARTWORK_MAX_DIM), null);
            } catch (Throwable ignored) {}
        }

        // 3. Fall back to sidecar cover art in the track's folder (cover.jpg, folder.png, etc.)
        if (bitmap == null && filePath != null && !filePath.isEmpty()) {
            try {
                File parent = new File(filePath).getParentFile();
                if (parent != null && parent.isDirectory()) {
                    String[] coverCandidates = new String[] {
                        "cover.jpg", "cover.jpeg", "cover.png", "cover.webp",
                        "folder.jpg", "folder.jpeg", "folder.png",
                        "front.jpg", "front.png", "album.jpg", "album.png"
                    };
                    for (String cand : coverCandidates) {
                        File img = new File(parent, cand);
                        if (img.exists() && img.isFile() && img.length() > 0 && img.length() < 12 * 1024 * 1024) {
                            BitmapFactory.Options opts = new BitmapFactory.Options();
                            opts.inJustDecodeBounds = true;
                            BitmapFactory.decodeFile(img.getAbsolutePath(), opts);
                            if (opts.outWidth > 0 && opts.outHeight > 0) {
                                int sample = 1;
                                while (opts.outWidth / sample > FULL_ARTWORK_MAX_DIM || opts.outHeight / sample > FULL_ARTWORK_MAX_DIM) {
                                    sample *= 2;
                                }
                                BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
                                decodeOpts.inSampleSize = sample;
                                bitmap = BitmapFactory.decodeFile(img.getAbsolutePath(), decodeOpts);
                                if (bitmap != null) break;
                            }
                        }
                    }
                }
            } catch (Throwable ignored) {}
        }

        if (bitmap == null || bitmap.isRecycled()) {
            return new ArtworkPaths(null, null);
        }

        boolean preservePng = bitmap.hasAlpha();
        File outFile = preservePng ? existingPng : existingJpg;
        File thumbFile = preservePng ? existingThumbPng : existingThumbJpg;
        Bitmap.CompressFormat fmt = preservePng ? Bitmap.CompressFormat.PNG : Bitmap.CompressFormat.JPEG;
        int quality = preservePng ? 100 : 92;

        String savedFull = null;
        String savedThumb = null;
        try {
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                bitmap.compress(fmt, quality, fos);
                fos.flush();
                savedFull = outFile.getAbsolutePath();
            }

            int bw = bitmap.getWidth();
            int bh = bitmap.getHeight();
            int maxDim = Math.max(bw, bh);
            if (maxDim > THUMB_ARTWORK_MAX_DIM && bw > 0 && bh > 0) {
                float scale = THUMB_ARTWORK_MAX_DIM / (float) maxDim;
                int tw = Math.max(1, Math.round(bw * scale));
                int th = Math.max(1, Math.round(bh * scale));
                Bitmap thumbBmp = Bitmap.createScaledBitmap(bitmap, tw, th, true);
                try (FileOutputStream tfos = new FileOutputStream(thumbFile)) {
                    thumbBmp.compress(fmt, preservePng ? 100 : 86, tfos);
                    tfos.flush();
                    savedThumb = thumbFile.getAbsolutePath();
                } finally {
                    if (thumbBmp != bitmap) {
                        thumbBmp.recycle();
                    }
                }
            } else {
                savedThumb = savedFull;
            }
            return new ArtworkPaths(savedFull, savedThumb);
        } catch (Throwable ignored) {
            return new ArtworkPaths(savedFull, savedThumb != null ? savedThumb : savedFull);
        } finally {
            bitmap.recycle();
        }
    }

    @PluginMethod
    public void getTrackLyrics(PluginCall call) {
        String filePath = safeStr(call.getString("filePath", ""));
        String uriStr = safeStr(call.getString("uri", ""));
        String title = safeStr(call.getString("title", ""));
        String artist = safeStr(call.getString("artist", ""));

        boolean isRemoteUri = uriStr.startsWith("http://") || uriStr.startsWith("https://");
        if ((filePath.isEmpty() && uriStr.isEmpty()) || (filePath.isEmpty() && isRemoteUri)) {
            JSObject res = new JSObject();
            res.put("lyrics", "");
            res.put("source", "none");
            call.resolve(res);
            return;
        }

        scanExecutor.execute(() -> {
            if (!filePath.isEmpty()) {
                List<File> lrcCandidates = new ArrayList<>();
                lrcCandidates.add(new File(replaceExtension(filePath, ".lrc")));
                lrcCandidates.add(new File(replaceExtension(filePath, ".LRC")));
                File parentDir = new File(filePath).getParentFile();
                if (parentDir != null && parentDir.isDirectory()) {
                    if (!artist.isEmpty() && !"Unknown Artist".equalsIgnoreCase(artist) && !title.isEmpty()) {
                        lrcCandidates.add(new File(parentDir, artist + " - " + title + ".lrc"));
                    }
                    if (!title.isEmpty()) {
                        lrcCandidates.add(new File(parentDir, title + ".lrc"));
                    }
                }

                for (File lrcFile : lrcCandidates) {
                    String content = readLyricsTextFile(lrcFile);
                    if (content != null && !content.isEmpty()) {
                        JSObject res = new JSObject();
                        res.put("lyrics", content);
                        res.put("source", "lrc");
                        call.resolve(res);
                        return;
                    }
                }
            }

            String embedded = null;
            if (!filePath.isEmpty()) {
                File audioFile = new File(filePath);
                if (audioFile.exists() && audioFile.isFile()) {
                    try (FileInputStream fis = new FileInputStream(audioFile)) {
                        embedded = readEmbeddedAudioLyricsFromStream(fis);
                    } catch (Throwable ignored) {}
                }
            }
            if ((embedded == null || embedded.isEmpty()) && !uriStr.isEmpty()) {
                try (InputStream is = getContext().getContentResolver().openInputStream(Uri.parse(uriStr))) {
                    if (is != null) {
                        embedded = readEmbeddedAudioLyricsFromStream(is);
                    }
                } catch (Throwable ignored) {}
            }

            if (embedded != null && !embedded.isEmpty()) {
                JSObject res = new JSObject();
                res.put("lyrics", embedded);
                res.put("source", "embedded");
                call.resolve(res);
                return;
            }

            JSObject res = new JSObject();
            res.put("lyrics", "");
            res.put("source", "none");
            call.resolve(res);
        });
    }

    @Nullable
    private String readLyricsTextFile(File lrcFile) {
        if (!lrcFile.exists() || !lrcFile.isFile() || lrcFile.length() == 0 || lrcFile.length() >= 512 * 1024) {
            return null;
        }
        try (FileInputStream fis = new FileInputStream(lrcFile)) {
            byte[] raw = new byte[(int) lrcFile.length()];
            int offset = 0;
            while (offset < raw.length) {
                int r = fis.read(raw, offset, raw.length - offset);
                if (r <= 0) break;
                offset += r;
            }
            if (offset == 0) return null;
            Charset cs = StandardCharsets.UTF_8;
            int start = 0;
            if (offset >= 2 && (raw[0] & 0xFF) == 0xFF && (raw[1] & 0xFF) == 0xFE) {
                cs = StandardCharsets.UTF_16LE;
                start = 2;
            } else if (offset >= 2 && (raw[0] & 0xFF) == 0xFE && (raw[1] & 0xFF) == 0xFF) {
                cs = StandardCharsets.UTF_16BE;
                start = 2;
            } else if (offset >= 3 && (raw[0] & 0xFF) == 0xEF && (raw[1] & 0xFF) == 0xBB && (raw[2] & 0xFF) == 0xBF) {
                start = 3;
            }
            return new String(raw, start, offset - start, cs).trim();
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static byte[] readExactBytes(InputStream in, int len) throws java.io.IOException {
        byte[] buf = new byte[len];
        int pos = 0;
        while (pos < len) {
            int r = in.read(buf, pos, len - pos);
            if (r < 0) throw new EOFException();
            pos += r;
        }
        return buf;
    }

    private static void skipFullyBytes(InputStream in, long count) throws java.io.IOException {
        long rem = count;
        byte[] scratch = new byte[4096];
        while (rem > 0) {
            int chunk = (int) Math.min(scratch.length, rem);
            int r = in.read(scratch, 0, chunk);
            if (r < 0) break;
            rem -= r;
        }
    }

    @Nullable
    private String readEmbeddedAudioLyricsFromStream(InputStream in) {
        try {
            byte[] head = readExactBytes(in, 10);
            if (head[0] == 'I' && head[1] == 'D' && head[2] == '3') {
                int version = head[3] & 0xFF;
                int flags = head[5] & 0xFF;
                long tagSize = ((head[6] & 0x7FL) << 21) | ((head[7] & 0x7FL) << 14)
                    | ((head[8] & 0x7FL) << 7) | (head[9] & 0x7FL);
                long consumed = 0;
                if (version >= 3 && (flags & 0x40) != 0 && tagSize >= 4) {
                    byte[] ext = readExactBytes(in, 4);
                    consumed += 4;
                    int extSize = version == 4
                        ? (((ext[0] & 0x7F) << 21) | ((ext[1] & 0x7F) << 14) | ((ext[2] & 0x7F) << 7) | (ext[3] & 0x7F))
                        : (((ext[0] & 0xFF) << 24) | ((ext[1] & 0xFF) << 16) | ((ext[2] & 0xFF) << 8) | (ext[3] & 0xFF));
                    int toSkip = version == 4 ? Math.max(0, extSize - 4) : Math.max(0, extSize);
                    skipFullyBytes(in, toSkip);
                    consumed += toSkip;
                }

                String unsynced = null;
                while (consumed + (version == 2 ? 6 : 10) <= tagSize) {
                    if (version == 2) {
                        byte[] fh = readExactBytes(in, 6);
                        consumed += 6;
                        if (fh[0] == 0) break;
                        String frameId = new String(fh, 0, 3, StandardCharsets.ISO_8859_1);
                        int frameSize = ((fh[3] & 0xFF) << 16) | ((fh[4] & 0xFF) << 8) | (fh[5] & 0xFF);
                        if (frameSize <= 0 || consumed + frameSize > tagSize) break;
                        if ("ULT".equals(frameId) && frameSize <= 512 * 1024) {
                            byte[] payload = readExactBytes(in, frameSize);
                            consumed += frameSize;
                            String parsed = parseId3UnsyncedLyricsPayload(payload);
                            if (parsed != null && !parsed.isEmpty()) unsynced = parsed;
                        } else {
                            skipFullyBytes(in, frameSize);
                            consumed += frameSize;
                        }
                        continue;
                    }

                    byte[] fh = readExactBytes(in, 10);
                    consumed += 10;
                    if (fh[0] == 0) break;
                    String frameId = new String(fh, 0, 4, StandardCharsets.ISO_8859_1);
                    int frameSize = version == 4
                        ? (((fh[4] & 0x7F) << 21) | ((fh[5] & 0x7F) << 14) | ((fh[6] & 0x7F) << 7) | (fh[7] & 0x7F))
                        : (((fh[4] & 0xFF) << 24) | ((fh[5] & 0xFF) << 16) | ((fh[6] & 0xFF) << 8) | (fh[7] & 0xFF));
                    int flag2 = fh[9] & 0xFF;
                    if (frameSize <= 0 || consumed + frameSize > tagSize) break;

                    if (("SYLT".equals(frameId) || "USLT".equals(frameId)) && frameSize <= 512 * 1024) {
                        byte[] payload = readExactBytes(in, frameSize);
                        consumed += frameSize;
                        if (version == 4 && (flag2 & 0x01) != 0 && payload.length > 4) {
                            byte[] trimmed = new byte[payload.length - 4];
                            System.arraycopy(payload, 4, trimmed, 0, trimmed.length);
                            payload = trimmed;
                        }
                        if ("SYLT".equals(frameId)) {
                            String sylt = parseId3SyltPayload(payload);
                            if (sylt != null && !sylt.isEmpty()) return sylt;
                        } else if (unsynced == null) {
                            String uslt = parseId3UnsyncedLyricsPayload(payload);
                            if (uslt != null && !uslt.isEmpty()) unsynced = uslt;
                        }
                    } else {
                        skipFullyBytes(in, frameSize);
                        consumed += frameSize;
                    }
                }
                return unsynced;
            }

            if (head[0] == 'f' && head[1] == 'L' && head[2] == 'a' && head[3] == 'C') {
                InputStream flacStream = new java.io.SequenceInputStream(
                    new ByteArrayInputStream(head, 4, 6),
                    in
                );
                boolean isLast = false;
                while (!isLast) {
                    byte[] bh = readExactBytes(flacStream, 4);
                    isLast = (bh[0] & 0x80) != 0;
                    int blockType = bh[0] & 0x7F;
                    int blockLen = ((bh[1] & 0xFF) << 16) | ((bh[2] & 0xFF) << 8) | (bh[3] & 0xFF);
                    if (blockLen <= 0) continue;
                    if (blockType == 4 && blockLen <= 512 * 1024) {
                        byte[] block = readExactBytes(flacStream, blockLen);
                        int vp = 4 + (int) (((block[0] & 0xFFL)) | ((block[1] & 0xFFL) << 8) | ((block[2] & 0xFFL) << 16) | ((block[3] & 0xFFL) << 24));
                        if (vp + 4 <= block.length) {
                            int count = (block[vp] & 0xFF) | ((block[vp + 1] & 0xFF) << 8) | ((block[vp + 2] & 0xFF) << 16) | ((block[vp + 3] & 0xFF) << 24);
                            vp += 4;
                            for (int i = 0; i < count && vp + 4 <= block.length; i++) {
                                int cLen = (block[vp] & 0xFF) | ((block[vp + 1] & 0xFF) << 8) | ((block[vp + 2] & 0xFF) << 16) | ((block[vp + 3] & 0xFF) << 24);
                                vp += 4;
                                if (cLen <= 0 || vp + cLen > block.length) break;
                                String entry = new String(block, vp, cLen, StandardCharsets.UTF_8);
                                vp += cLen;
                                int eq = entry.indexOf('=');
                                if (eq > 0) {
                                    String k = entry.substring(0, eq).trim().toUpperCase(Locale.US);
                                    if ("LYRICS".equals(k) || "UNSYNCEDLYRICS".equals(k) || "SYNCEDLYRICS".equals(k)) {
                                        String v = entry.substring(eq + 1).trim();
                                        if (!v.isEmpty()) return v;
                                    }
                                }
                            }
                        }
                    } else {
                        skipFullyBytes(flacStream, blockLen);
                    }
                }
            }
        } catch (Throwable ignored) {}
        return null;
    }

    @Nullable
    private String parseId3UnsyncedLyricsPayload(byte[] payload) {
        if (payload.length <= 5) return null;
        int enc = payload[0] & 0xFF;
        boolean utf16 = enc == 1 || enc == 2;
        int p = 4;
        if (utf16) {
            while (p + 1 < payload.length && !(payload[p] == 0 && payload[p + 1] == 0)) p += 2;
            p += 2;
        } else {
            while (p < payload.length && payload[p] != 0) p++;
            p += 1;
        }
        if (p >= payload.length) return null;
        Charset cs = enc == 0 ? StandardCharsets.ISO_8859_1
            : enc == 1 ? StandardCharsets.UTF_16
            : enc == 2 ? StandardCharsets.UTF_16BE
            : StandardCharsets.UTF_8;
        return new String(payload, p, payload.length - p, cs).replace("\0", "").trim();
    }

    @Nullable
    private String parseId3SyltPayload(byte[] payload) {
        if (payload.length <= 7 || (payload[4] & 0xFF) != 2) return null;
        int enc = payload[0] & 0xFF;
        boolean utf16 = enc == 1 || enc == 2;
        Charset cs = enc == 0 ? StandardCharsets.ISO_8859_1
            : enc == 1 ? StandardCharsets.UTF_16
            : enc == 2 ? StandardCharsets.UTF_16BE
            : StandardCharsets.UTF_8;
        int p = 6;
        if (utf16) {
            while (p + 1 < payload.length && !(payload[p] == 0 && payload[p + 1] == 0)) p += 2;
            p += 2;
        } else {
            while (p < payload.length && payload[p] != 0) p++;
            p += 1;
        }
        StringBuilder out = new StringBuilder();
        while (p < payload.length) {
            int start = p;
            if (utf16) {
                while (p + 1 < payload.length && !(payload[p] == 0 && payload[p + 1] == 0)) p += 2;
                String txt = new String(payload, start, Math.max(0, p - start), cs).replace("\0", "").trim();
                p += 2;
                if (p + 4 > payload.length) break;
                long ms = ((payload[p] & 0xFFL) << 24) | ((payload[p + 1] & 0xFFL) << 16)
                    | ((payload[p + 2] & 0xFFL) << 8) | (payload[p + 3] & 0xFFL);
                p += 4;
                appendLrcLine(out, ms, txt);
            } else {
                while (p < payload.length && payload[p] != 0) p++;
                String txt = new String(payload, start, Math.max(0, p - start), cs).replace("\0", "").trim();
                p += 1;
                if (p + 4 > payload.length) break;
                long ms = ((payload[p] & 0xFFL) << 24) | ((payload[p + 1] & 0xFFL) << 16)
                    | ((payload[p + 2] & 0xFFL) << 8) | (payload[p + 3] & 0xFFL);
                p += 4;
                appendLrcLine(out, ms, txt);
            }
        }
        String res = out.toString().trim();
        return res.isEmpty() ? null : res;
    }

    private static void appendLrcLine(StringBuilder sb, long ms, String text) {
        long mins = ms / 60000L;
        double secs = (ms % 60000L) / 1000.0;
        if (sb.length() > 0) sb.append('\n');
        sb.append(String.format(Locale.US, "[%02d:%05.2f]%s", mins, secs, text));
    }

    private void ensureMediaController(@Nullable Runnable onReady) {
        mainHandler.post(() -> {
            if (mediaController != null && mediaController.isConnected()) {
                if (onReady != null) onReady.run();
                return;
            }
            if (controllerFuture == null) {
                SessionToken sessionToken = new SessionToken(
                    getContext(),
                    new ComponentName(getContext(), CadencePlaybackService.class)
                );
                controllerFuture = new MediaController.Builder(getContext(), sessionToken).buildAsync();
                controllerFuture.addListener(() -> {
                    try {
                        mediaController = controllerFuture.get();
                        mediaController.addListener(playerListener);
                        if (pendingPlaybackSpeed != null) {
                            mediaController.setPlaybackSpeed(pendingPlaybackSpeed);
                            CadencePlaybackService svc = CadencePlaybackService.getInstance();
                            if (svc != null) {
                                svc.setSavedPlaybackSpeed(pendingPlaybackSpeed);
                            }
                        }
                        emitPlaybackState();
                        if (onReady != null) onReady.run();
                    } catch (Throwable ignored) {
                        controllerFuture = null;
                    }
                }, ContextCompat.getMainExecutor(getContext()));
            } else if (onReady != null) {
                controllerFuture.addListener(onReady, ContextCompat.getMainExecutor(getContext()));
            }
        });
    }

    @PluginMethod
    public void setQueueAndPlay(PluginCall call) {
        JSArray tracksArray = call.getArray("tracks");
        int startIndex = call.getInt("startIndex", 0);
        long startPositionMs = call.getInt("startPositionMs", 0);
        boolean autoPlay = call.getBoolean("autoPlay", true);

        if (tracksArray == null || tracksArray.length() == 0) {
            call.reject("Tracks array is empty.");
            return;
        }

        List<MediaItem> mediaItems = buildMediaItems(tracksArray);
        if (mediaItems.isEmpty()) {
            call.reject("No playable tracks found in queue.");
            return;
        }

        int safeIndex = Math.max(0, Math.min(startIndex, mediaItems.size() - 1));
        CadenceWidgetState.saveLastQueueSnapshot(getContext(), tracksArray.toString(), safeIndex);
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) svc.cancelCrossfade();
            if (mediaController == null) {
                call.reject("Playback service unavailable.");
                return;
            }
            mediaController.setMediaItems(mediaItems, safeIndex, Math.max(0L, startPositionMs));
            mediaController.prepare();
            if (autoPlay) {
                mediaController.play();
            } else {
                mediaController.pause();
            }
            emitPlaybackState();
            call.resolve();
        });
    }

    @PluginMethod
    public void updateQueue(PluginCall call) {
        JSArray tracksArray = call.getArray("tracks");
        if (tracksArray == null) {
            call.resolve();
            return;
        }
        int currentIndex = call.getInt("currentIndex", 0);
        List<MediaItem> mediaItems = buildMediaItems(tracksArray);
        CadenceWidgetState.saveLastQueueSnapshot(
            getContext(),
            tracksArray.toString(),
            Math.max(0, currentIndex)
        );

        ensureMediaController(() -> {
            if (mediaController == null) {
                call.resolve();
                return;
            }
            if (mediaItems.isEmpty()) {
                CadencePlaybackService svc = CadencePlaybackService.getInstance();
                if (svc != null) svc.cancelCrossfade();
                mediaController.clearMediaItems();
                emitPlaybackState();
                call.resolve();
                return;
            }
            long currentPos = mediaController.getCurrentPosition();
            boolean wasPlaying = mediaController.isPlaying();
            int safeIndex = Math.max(0, Math.min(currentIndex, mediaItems.size() - 1));
            mediaController.setMediaItems(mediaItems, safeIndex, Math.max(0L, currentPos));
            mediaController.prepare();
            if (wasPlaying) {
                mediaController.play();
            }
            emitPlaybackState();
            call.resolve();
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.play();
                emitPlaybackState();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) svc.cancelCrossfade();
            if (mediaController != null) {
                mediaController.pause();
                emitPlaybackState();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        long positionMs = Math.max(0L, call.getInt("positionMs", 0));
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.seekToClean(positionMs);
            } else if (mediaController != null) {
                mediaController.seekTo(positionMs);
            }
            emitPlaybackState();
            call.resolve();
        });
    }

    @PluginMethod
    public void skipToNext(PluginCall call) {
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.skipToNextClean();
            } else if (mediaController != null) {
                if (mediaController.hasNextMediaItem()) {
                    mediaController.seekToNextMediaItem();
                } else if (mediaController.getRepeatMode() == Player.REPEAT_MODE_ALL && mediaController.getMediaItemCount() > 0) {
                    mediaController.seekTo(0, 0L);
                }
                mediaController.play();
            }
            emitPlaybackState();
            call.resolve();
        });
    }

    @PluginMethod
    public void skipToPrevious(PluginCall call) {
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.skipToPreviousClean();
            } else if (mediaController != null) {
                mediaController.seekToPrevious();
                mediaController.play();
            }
            emitPlaybackState();
            call.resolve();
        });
    }

    @PluginMethod
    public void setShuffleMode(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.setShuffleModeEnabled(enabled);
                emitPlaybackState();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setRepeatMode(PluginCall call) {
        String mode = call.getString("mode", "off");
        int repeatMode = "one".equals(mode)
            ? Player.REPEAT_MODE_ONE
            : "all".equals(mode) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF;
        ensureMediaController(() -> {
            if (mediaController != null) {
                mediaController.setRepeatMode(repeatMode);
                emitPlaybackState();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setPlaybackSpeed(PluginCall call) {
        float speed = Math.max(0.5f, Math.min(2.0f, call.getFloat("speed", 1.0f)));
        pendingPlaybackSpeed = speed;
        CadencePlaybackService immediateSvc = CadencePlaybackService.getInstance();
        if (immediateSvc != null) {
            immediateSvc.setSavedPlaybackSpeed(speed);
        }
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.setSavedPlaybackSpeed(speed);
            }
            if (mediaController != null) {
                mediaController.setPlaybackSpeed(speed);
                emitPlaybackState();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void getPlaybackState(PluginCall call) {
        ensureMediaController(() -> {
            call.resolve(buildPlaybackStateObject());
        });
    }

    @PluginMethod
    public void getAudioEffectsState(PluginCall call) {
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc == null) {
                JSObject fallback = new JSObject();
                fallback.put("enabled", true);
                fallback.put("equalizerSupported", false);
                fallback.put("bassBoostSupported", false);
                fallback.put("virtualizerSupported", false);
                fallback.put("minLevelMb", -1200);
                fallback.put("maxLevelMb", 1200);
                fallback.put("bands", new JSArray());
                fallback.put("bassBoostStrength", 0);
                fallback.put("virtualizerStrength", 0);
                call.resolve(fallback);
                return;
            }
            call.resolve(svc.getAudioEffectsSnapshot());
        });
    }

    @PluginMethod
    public void setEqEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.setEqEnabled(enabled);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setEqBandLevel(PluginCall call) {
        int bandIndex = call.getInt("bandIndex", 0);
        int levelMb = call.getInt("levelMb", 0);
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.setEqBandLevel(bandIndex, (short) levelMb);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setBassBoost(PluginCall call) {
        int strength = call.getInt("strength", 0);
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.setBassBoostStrength((short) strength);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setVirtualizer(PluginCall call) {
        int strength = call.getInt("strength", 0);
        ensureMediaController(() -> {
            CadencePlaybackService svc = CadencePlaybackService.getInstance();
            if (svc != null) {
                svc.setVirtualizerStrength((short) strength);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setSleepTimer(PluginCall call) {
        int minutes = call.getInt("minutes", 0);
        CadencePlaybackService svc = CadencePlaybackService.getInstance();
        if (svc != null) {
            if (minutes <= 0) {
                svc.cancelSleepTimer();
            } else {
                svc.scheduleSleepTimer(minutes * 60_000L);
            }
        }
        JSObject res = new JSObject();
        res.put("endAtMs", svc != null ? svc.getSleepTimerEndAtMs() : 0L);
        emitPlaybackState();
        call.resolve(res);
    }

    @PluginMethod
    public void shareTrack(PluginCall call) {
        String filePath = call.getString("filePath", "");
        String contentUriStr = call.getString("uri", "");
        String externalUrl = call.getString("externalUrl", "");
        String title = call.getString("title", "Audio Track");

        try {
            if ((filePath == null || filePath.isEmpty()) &&
                ((externalUrl != null && !externalUrl.isEmpty()) ||
                 (contentUriStr != null && (contentUriStr.startsWith("http://") || contentUriStr.startsWith("https://"))))) {
                String link = (externalUrl != null && !externalUrl.isEmpty()) ? externalUrl : contentUriStr;
                Intent textShareIntent = new Intent(Intent.ACTION_SEND);
                textShareIntent.setType("text/plain");
                textShareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                textShareIntent.putExtra(Intent.EXTRA_TEXT, title + "\n" + link);
                Intent chooser = Intent.createChooser(textShareIntent, "Share " + title);
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(chooser);
                call.resolve();
                return;
            }

            Uri shareUri = null;
            if (filePath != null && !filePath.isEmpty()) {
                File file = new File(filePath);
                if (file.exists()) {
                    shareUri = FileProvider.getUriForFile(
                        getContext(),
                        getContext().getPackageName() + ".fileprovider",
                        file
                    );
                }
            }
            if (shareUri == null && contentUriStr != null && !contentUriStr.isEmpty()) {
                shareUri = Uri.parse(contentUriStr);
            }
            if (shareUri == null) {
                call.reject("Audio file URI unavailable for sharing.");
                return;
            }

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType("audio/*");
            shareIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
            shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, "Share " + title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception ex) {
            call.reject("Unable to share audio file: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void saveSecureSession(PluginCall call) {
        String payload = call.getString("payload", "");
        try {
            SharedPreferences prefs = getEncryptedAuthPrefs();
            prefs.edit().putString(SECURE_SESSION_KEY, payload).apply();
            JSObject out = new JSObject();
            out.put("saved", true);
            call.resolve(out);
        } catch (Exception ex) {
            call.reject("Unable to persist encrypted auth session: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void loadSecureSession(PluginCall call) {
        try {
            SharedPreferences prefs = getEncryptedAuthPrefs();
            String payload = prefs.getString(SECURE_SESSION_KEY, "");
            JSObject out = new JSObject();
            out.put("payload", payload != null ? payload : "");
            call.resolve(out);
        } catch (Exception ex) {
            JSObject out = new JSObject();
            out.put("payload", "");
            call.resolve(out);
        }
    }

    @PluginMethod
    public void clearSecureSession(PluginCall call) {
        try {
            SharedPreferences prefs = getEncryptedAuthPrefs();
            prefs.edit().remove(SECURE_SESSION_KEY).apply();
            JSObject out = new JSObject();
            out.put("cleared", true);
            call.resolve(out);
        } catch (Exception ex) {
            call.reject("Unable to clear encrypted auth session: " + ex.getMessage(), ex);
        }
    }

    private SharedPreferences getEncryptedAuthPrefs() throws Exception {
        Context ctx = getContext().getApplicationContext();
        MasterKey masterKey = new MasterKey.Builder(ctx)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build();
        return EncryptedSharedPreferences.create(
            ctx,
            SECURE_AUTH_PREFS,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        );
    }

    @PluginMethod
    public void setCrossfadeSettings(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        int durationSec = call.getInt("durationSec", 4);
        boolean gapless = Boolean.TRUE.equals(call.getBoolean("gaplessPlayback", true));
        CadencePlaybackService svc = CadencePlaybackService.getInstance();
        if (svc != null) {
            svc.setCrossfadeSettings(enabled, durationSec, gapless);
        }
        call.resolve();
    }

    @PluginMethod
    public void setReplayGainSettings(PluginCall call) {
        String mode = call.getString("mode", "off");
        float preampDb = call.getFloat("preampDb", 0.0f);
        boolean preventClipping = Boolean.TRUE.equals(call.getBoolean("preventClipping", true));
        boolean fallbackEnabled = Boolean.TRUE.equals(call.getBoolean("fallbackEstimationEnabled", false));
        float fallbackTargetLufs = call.getFloat("fallbackTargetLufs", -14.0f);
        CadencePlaybackService svc = CadencePlaybackService.getInstance();
        if (svc != null) {
            svc.setReplayGainSettings(mode, preampDb, preventClipping, fallbackEnabled, fallbackTargetLufs);
        }
        call.resolve();
    }

    @PluginMethod
    public void setHeadsetButtonConfig(PluginCall call) {
        String singlePress = call.getString("singlePress", "play_pause");
        String doublePress = call.getString("doublePress", "next");
        String triplePress = call.getString("triplePress", "previous");
        String longPress = call.getString("longPress", "toggle_favorite");
        int multiTapWindowMs = call.getInt("multiTapWindowMs", 380);
        boolean pauseOnDisconnect = Boolean.TRUE.equals(call.getBoolean("pauseOnDisconnect", true));
        boolean resumeOnReconnect = Boolean.TRUE.equals(call.getBoolean("resumeOnReconnect", false));
        CadencePlaybackService svc = CadencePlaybackService.getInstance();
        if (svc != null) {
            svc.setHeadsetButtonConfig(
                singlePress,
                doublePress,
                triplePress,
                longPress,
                multiTapWindowMs,
                pauseOnDisconnect,
                resumeOnReconnect
            );
        }
        call.resolve();
    }

    @PluginMethod
    public void syncWidgetFavorites(PluginCall call) {
        JSArray favArr = call.getArray("favoriteIds");
        Set<String> ids = new HashSet<>();
        if (favArr != null) {
            for (int i = 0; i < favArr.length(); i++) {
                String id = favArr.optString(i, "");
                if (!id.isEmpty()) ids.add(id);
            }
        }
        CadenceWidgetState.saveFavoriteIds(getContext(), ids);
        CadenceWidgetState.updateWidgetsIfNeeded(getContext(), true);
        call.resolve();
    }

    @PluginMethod
    public void syncWidgetTheme(PluginCall call) {
        String themePreference = call.getString("themePreference", "system");
        String accentHex = call.getString("accentHex", "");
        String accentInkHex = call.getString("accentInkHex", "");
        String accentContrastHex = call.getString("accentContrastHex", "");
        CadenceWidgetState.saveWidgetAppearance(
            getContext(),
            themePreference,
            accentHex,
            accentInkHex,
            accentContrastHex
        );
        CadenceWidgetState.updateWidgetsIfNeeded(getContext(), true);
        call.resolve();
    }

    private List<MediaItem> buildMediaItems(JSArray tracksArray) {
        List<MediaItem> list = new ArrayList<>();
        for (int i = 0; i < tracksArray.length(); i++) {
            try {
                JSONObject obj = tracksArray.getJSONObject(i);
                String id = obj.optString("id", "");
                String uriStr = obj.optString("uri", "");
                String title = obj.optString("title", "Unknown Track");
                String artist = obj.optString("artist", "Unknown Artist");
                String album = obj.optString("album", "Unknown Album");
                String artworkPath = obj.optString("artworkPath", "");
                String artworkUrl = obj.optString("artworkUrl", "");
                String formatLabel = obj.optString("formatLabel", "");

                if (uriStr.isEmpty()) continue;

                Bundle extras = new Bundle();
                extras.putString("artworkPath", artworkPath);
                extras.putString("formatLabel", formatLabel);
                JSONObject rg = obj.optJSONObject("replayGain");
                if (rg != null) {
                    if (rg.has("trackGainDb")) extras.putDouble("rg_track_gain", rg.optDouble("trackGainDb"));
                    if (rg.has("trackPeak")) extras.putDouble("rg_track_peak", rg.optDouble("trackPeak"));
                    if (rg.has("albumGainDb")) extras.putDouble("rg_album_gain", rg.optDouble("albumGainDb"));
                    if (rg.has("albumPeak")) extras.putDouble("rg_album_peak", rg.optDouble("albumPeak"));
                    extras.putString("rg_source", rg.optString("source", "tag"));
                }

                MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                    .setTitle(title)
                    .setArtist(artist)
                    .setAlbumTitle(album)
                    .setExtras(extras);

                boolean artSet = false;
                if (!artworkPath.isEmpty()) {
                    File artFile = new File(artworkPath);
                    if (artFile.exists()) {
                        metaBuilder.setArtworkUri(Uri.fromFile(artFile));
                        artSet = true;
                    }
                }
                if (!artSet && (artworkUrl.startsWith("https://") || artworkUrl.startsWith("http://"))) {
                    metaBuilder.setArtworkUri(Uri.parse(artworkUrl));
                }

                MediaItem item = new MediaItem.Builder()
                    .setMediaId(id)
                    .setUri(Uri.parse(uriStr))
                    .setMediaMetadata(metaBuilder.build())
                    .build();
                list.add(item);
            } catch (JSONException ignored) {}
        }
        return list;
    }

    @Nullable
    private static JSObject extractReplayGainFromFile(String filePath) {
        File file = new File(filePath);
        if (!file.exists() || !file.isFile() || file.length() < 12) return null;
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] probe = new byte[Math.min((int) file.length(), 256 * 1024)];
            int read = fis.read(probe);
            if (read < 12) return null;

            JSObject rg = new JSObject();
            boolean found = false;

            // ID3v2 header
            if (probe[0] == 'I' && probe[1] == 'D' && probe[2] == '3') {
                int tagLen = ((probe[6] & 0x7F) << 21) | ((probe[7] & 0x7F) << 14)
                    | ((probe[8] & 0x7F) << 7) | (probe[9] & 0x7F);
                int version = probe[3] & 0xFF;
                int limit = Math.min(read, 10 + tagLen);
                int pos = 10;
                if (version >= 3 && (probe[5] & 0x40) != 0 && pos + 4 <= limit) {
                    int ext = version == 4
                        ? (((probe[pos] & 0x7F) << 21) | ((probe[pos + 1] & 0x7F) << 14) | ((probe[pos + 2] & 0x7F) << 7) | (probe[pos + 3] & 0x7F))
                        : (((probe[pos] & 0xFF) << 24) | ((probe[pos + 1] & 0xFF) << 16) | ((probe[pos + 2] & 0xFF) << 8) | (probe[pos + 3] & 0xFF));
                    pos += version == 4 ? ext : (4 + ext);
                }
                while (version >= 3 && pos + 10 <= limit) {
                    String fid = new String(probe, pos, 4, StandardCharsets.ISO_8859_1);
                    if (!fid.matches("[A-Z0-9]{4}")) break;
                    int fsize = version == 4
                        ? (((probe[pos + 4] & 0x7F) << 21) | ((probe[pos + 5] & 0x7F) << 14) | ((probe[pos + 6] & 0x7F) << 7) | (probe[pos + 7] & 0x7F))
                        : (((probe[pos + 4] & 0xFF) << 24) | ((probe[pos + 5] & 0xFF) << 16) | ((probe[pos + 6] & 0xFF) << 8) | (probe[pos + 7] & 0xFF));
                    pos += 10;
                    if (fsize <= 0 || pos + fsize > limit) break;
                    if ("TXXX".equals(fid) && fsize > 2) {
                        int enc = probe[pos] & 0xFF;
                        String[] kv = splitNullText(probe, pos + 1, fsize - 1, enc);
                        if (kv != null && applyRgPair(rg, kv[0], kv[1])) {
                            found = true;
                        }
                    }
                    pos += fsize;
                }
            } else if (probe[0] == 'f' && probe[1] == 'L' && probe[2] == 'a' && probe[3] == 'C') {
                int pos = 4;
                boolean last = false;
                while (!last && pos + 4 <= read) {
                    int hdr = probe[pos] & 0xFF;
                    last = (hdr & 0x80) != 0;
                    int bType = hdr & 0x7F;
                    int bLen = ((probe[pos + 1] & 0xFF) << 16) | ((probe[pos + 2] & 0xFF) << 8) | (probe[pos + 3] & 0xFF);
                    pos += 4;
                    if (pos + bLen > read) break;
                    if (bType == 4 && bLen > 8) {
                        if (parseVorbisRgBlock(probe, pos, bLen, rg)) {
                            found = true;
                        }
                    }
                    pos += bLen;
                }
            }

            if (found) {
                rg.put("source", "tag");
                return rg;
            }
            return null;
        } catch (Throwable ignored) {
            return null;
        }
    }

    @Nullable
    private static String[] splitNullText(byte[] buf, int start, int len, int enc) {
        boolean utf16 = enc == 1 || enc == 2;
        Charset cs = enc == 0 ? StandardCharsets.ISO_8859_1
            : enc == 1 ? StandardCharsets.UTF_16
            : enc == 2 ? StandardCharsets.UTF_16BE
            : StandardCharsets.UTF_8;
        int end = start + len;
        int split = start;
        if (utf16) {
            while (split + 1 < end && !(buf[split] == 0 && buf[split + 1] == 0)) split += 2;
        } else {
            while (split < end && buf[split] != 0) split++;
        }
        String k = new String(buf, start, Math.max(0, split - start), cs).replace("\0", "").trim();
        int vStart = Math.min(end, split + (utf16 ? 2 : 1));
        String v = new String(buf, vStart, Math.max(0, end - vStart), cs).replace("\0", "").trim();
        return (!k.isEmpty() && !v.isEmpty()) ? new String[] { k, v } : null;
    }

    private static boolean parseVorbisRgBlock(byte[] buf, int offset, int len, JSObject rg) {
        boolean found = false;
        int p = offset;
        int end = offset + len;
        if (p + 4 > end) return false;
        int vendorLen = (buf[p] & 0xFF) | ((buf[p + 1] & 0xFF) << 8)
            | ((buf[p + 2] & 0xFF) << 16) | ((buf[p + 3] & 0xFF) << 24);
        p += 4 + Math.max(0, vendorLen);
        if (p + 4 > end) return false;
        int count = (buf[p] & 0xFF) | ((buf[p + 1] & 0xFF) << 8)
            | ((buf[p + 2] & 0xFF) << 16) | ((buf[p + 3] & 0xFF) << 24);
        p += 4;
        for (int i = 0; i < count && p + 4 <= end; i++) {
            int cLen = (buf[p] & 0xFF) | ((buf[p + 1] & 0xFF) << 8)
                | ((buf[p + 2] & 0xFF) << 16) | ((buf[p + 3] & 0xFF) << 24);
            p += 4;
            if (cLen < 0 || p + cLen > end) break;
            String entry = new String(buf, p, cLen, StandardCharsets.UTF_8);
            p += cLen;
            int eq = entry.indexOf('=');
            if (eq > 0 && applyRgPair(rg, entry.substring(0, eq), entry.substring(eq + 1))) {
                found = true;
            }
        }
        return found;
    }

    private static boolean applyRgPair(JSObject rg, String rawKey, String rawVal) {
        String key = rawKey.trim().toUpperCase(Locale.US).replace(' ', '_');
        String val = rawVal.trim();
        if (val.isEmpty()) return false;
        try {
            if ("REPLAYGAIN_TRACK_GAIN".equals(key)) {
                double db = Double.parseDouble(val.replaceAll("(?i)\\s*db$", "").replace(',', '.').trim());
                rg.put("trackGainDb", Math.round(db * 100.0) / 100.0);
                return true;
            } else if ("REPLAYGAIN_TRACK_PEAK".equals(key)) {
                double pk = Double.parseDouble(val.replace(',', '.').trim());
                if (pk > 0 && pk <= 8) {
                    rg.put("trackPeak", pk);
                    return true;
                }
            } else if ("REPLAYGAIN_ALBUM_GAIN".equals(key)) {
                double db = Double.parseDouble(val.replaceAll("(?i)\\s*db$", "").replace(',', '.').trim());
                rg.put("albumGainDb", Math.round(db * 100.0) / 100.0);
                return true;
            } else if ("REPLAYGAIN_ALBUM_PEAK".equals(key)) {
                double pk = Double.parseDouble(val.replace(',', '.').trim());
                if (pk > 0 && pk <= 8) {
                    rg.put("albumPeak", pk);
                    return true;
                }
            } else if ("R128_TRACK_GAIN".equals(key)) {
                int q78 = Integer.parseInt(val);
                rg.put("trackGainDb", Math.round(((q78 / 256.0) + 5.0) * 100.0) / 100.0);
                return true;
            } else if ("R128_ALBUM_GAIN".equals(key)) {
                int q78 = Integer.parseInt(val);
                rg.put("albumGainDb", Math.round(((q78 / 256.0) + 5.0) * 100.0) / 100.0);
                return true;
            }
        } catch (NumberFormatException ignored) {}
        return false;
    }

    private JSObject buildPlaybackStateObject() {
        JSObject obj = new JSObject();
        CadencePlaybackService svc = CadencePlaybackService.getInstance();
        float fallbackSpeed = pendingPlaybackSpeed != null
            ? pendingPlaybackSpeed
            : (svc != null ? svc.getSavedPlaybackSpeed() : 1.0f);
        if (mediaController == null) {
            obj.put("isPlaying", false);
            obj.put("isBuffering", false);
            obj.put("currentTrackId", "");
            obj.put("positionMs", 0);
            obj.put("durationMs", 0);
            obj.put("shuffle", false);
            obj.put("repeatMode", "off");
            obj.put("playbackSpeed", fallbackSpeed);
            obj.put("currentIndex", 0);
            obj.put("sleepTimerEndAtMs", svc != null ? svc.getSleepTimerEndAtMs() : 0L);
            return obj;
        }

        MediaItem currentItem = mediaController.getCurrentMediaItem();
        String currentId = currentItem != null ? currentItem.mediaId : "";
        int rMode = mediaController.getRepeatMode();
        String repeatStr = rMode == Player.REPEAT_MODE_ONE
            ? "one"
            : rMode == Player.REPEAT_MODE_ALL ? "all" : "off";

        obj.put("isPlaying", mediaController.isPlaying());
        obj.put("isBuffering", mediaController.getPlaybackState() == Player.STATE_BUFFERING);
        obj.put("currentTrackId", currentId);
        obj.put("currentIndex", mediaController.getCurrentMediaItemIndex());
        obj.put("positionMs", Math.max(0L, mediaController.getCurrentPosition()));
        obj.put("durationMs", Math.max(0L, mediaController.getDuration()));
        obj.put("shuffle", mediaController.getShuffleModeEnabled());
        obj.put("repeatMode", repeatStr);
        obj.put("playbackSpeed", mediaController.getPlaybackParameters().speed);
        obj.put("sleepTimerEndAtMs", svc != null ? svc.getSleepTimerEndAtMs() : 0L);
        return obj;
    }

    private void emitPlaybackState() {
        notifyListeners("playbackStateChanged", buildPlaybackStateObject());
    }

    private static String safeStr(@Nullable String s) {
        return s == null ? "" : s.trim();
    }

    private static String deriveTitleFromPath(String filePath) {
        if (filePath.isEmpty()) return "Untitled Track";
        String name = new File(filePath).getName();
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) : name;
    }

    private static String extractFolderName(String folderPath) {
        if (folderPath.isEmpty() || "/".equals(folderPath)) return "Internal Storage";
        String trimmed = folderPath.endsWith("/")
            ? folderPath.substring(0, folderPath.length() - 1)
            : folderPath;
        int slash = trimmed.lastIndexOf('/');
        return slash >= 0 && slash < trimmed.length() - 1
            ? trimmed.substring(slash + 1)
            : trimmed;
    }

    private static String deriveFormatLabel(String mimeType, String filePath) {
        String lowerPath = filePath.toLowerCase();
        if (lowerPath.endsWith(".flac") || mimeType.contains("flac")) return "FLAC";
        if (lowerPath.endsWith(".wav") || mimeType.contains("wav")) return "WAV";
        if (lowerPath.endsWith(".m4a") || mimeType.contains("mp4")) return "M4A / AAC";
        if (lowerPath.endsWith(".aac") || mimeType.contains("aac")) return "AAC";
        if (lowerPath.endsWith(".ogg") || mimeType.contains("ogg")) return "OGG";
        if (lowerPath.endsWith(".opus") || mimeType.contains("opus")) return "OPUS";
        if (lowerPath.endsWith(".mp3") || mimeType.contains("mpeg")) return "MP3";
        return "AUDIO";
    }

    @PluginMethod
    public void getDisplayPerformanceInfo(PluginCall call) {
        if (getActivity() instanceof MainActivity) {
            call.resolve(((MainActivity) getActivity()).getDisplayPerformanceSnapshot());
            return;
        }
        JSObject fallback = new JSObject();
        fallback.put("unsupported", true);
        call.resolve(fallback);
    }

    private static String replaceExtension(String path, String newExt) {
        int dot = path.lastIndexOf('.');
        int slash = path.lastIndexOf('/');
        if (dot > slash && dot > 0) {
            return path.substring(0, dot) + newExt;
        }
        return path + newExt;
    }

    @PluginMethod
    public void computeAudioFingerprints(PluginCall call) {
        JSArray tracksArray = call.getArray("tracks");
        if (tracksArray == null || tracksArray.length() == 0) {
            JSObject out = new JSObject();
            out.put("fingerprints", new JSObject());
            call.resolve(out);
            return;
        }

        scanExecutor.execute(() -> {
            JSObject fingerprints = new JSObject();
            ContentResolver resolver = getContext().getContentResolver();
            final int chunk = 16 * 1024;
            for (int i = 0; i < tracksArray.length(); i++) {
                try {
                    JSONObject obj = tracksArray.getJSONObject(i);
                    String id = obj.optString("id", "");
                    String filePath = obj.optString("filePath", "");
                    String uriStr = obj.optString("uri", "");
                    long reportedSize = obj.optLong("sizeBytes", 0L);
                    if (id.isEmpty()) continue;

                    byte[] sample = null;
                    long actualSize = reportedSize;

                    if (!filePath.isEmpty()) {
                        File f = new File(filePath);
                        if (f.exists() && f.isFile() && f.length() > 0) {
                            actualSize = f.length();
                            sample = readSampleSlicesFromFile(f, chunk);
                        }
                    }
                    if (sample == null && !uriStr.isEmpty()) {
                        try (ParcelFileDescriptor pfd = resolver.openFileDescriptor(Uri.parse(uriStr), "r")) {
                            if (pfd != null) {
                                actualSize = pfd.getStatSize() > 0 ? pfd.getStatSize() : reportedSize;
                                try (FileInputStream fis = new FileInputStream(pfd.getFileDescriptor())) {
                                    sample = readSampleSlicesFromStream(fis, actualSize, chunk);
                                }
                            }
                        } catch (Throwable ignored) {}
                    }

                    if (sample != null && actualSize > 0) {
                        fingerprints.put(id, sha256SampleHex(actualSize, sample));
                    }
                } catch (Throwable ignored) {}
            }
            JSObject out = new JSObject();
            out.put("fingerprints", fingerprints);
            call.resolve(out);
        });
    }

    private static byte[] readSampleSlicesFromFile(File f, int chunk) throws Exception {
        long len = f.length();
        if (len <= chunk * 3L) {
            try (FileInputStream fis = new FileInputStream(f)) {
                return readUpToBytes(fis, (int) len);
            }
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(chunk * 3);
        try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
            byte[] buf = new byte[chunk];
            raf.seek(0L);
            int r1 = raf.read(buf);
            if (r1 > 0) out.write(buf, 0, r1);
            raf.seek(Math.max(0L, (len / 2L) - (chunk / 2L)));
            int r2 = raf.read(buf);
            if (r2 > 0) out.write(buf, 0, r2);
            raf.seek(Math.max(0L, len - chunk));
            int r3 = raf.read(buf);
            if (r3 > 0) out.write(buf, 0, r3);
        }
        return out.toByteArray();
    }

    private static byte[] readSampleSlicesFromStream(InputStream is, long totalLen, int chunk) throws Exception {
        if (totalLen <= 0 || totalLen <= chunk * 3L) {
            return readUpToBytes(is, chunk * 3);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(chunk * 3);
        byte[] head = readUpToBytes(is, chunk);
        out.write(head);
        long midOffset = Math.max(chunk, (totalLen / 2L) - (chunk / 2L));
        skipFullyBytes(is, midOffset - head.length);
        byte[] mid = readUpToBytes(is, chunk);
        out.write(mid);
        long posAfterMid = midOffset + mid.length;
        long tailOffset = Math.max(posAfterMid, totalLen - chunk);
        skipFullyBytes(is, tailOffset - posAfterMid);
        byte[] tail = readUpToBytes(is, chunk);
        out.write(tail);
        return out.toByteArray();
    }

    private static byte[] readUpToBytes(InputStream is, int maxBytes) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[Math.min(8192, Math.max(1024, maxBytes))];
        int remaining = maxBytes;
        while (remaining > 0) {
            int r = is.read(buf, 0, Math.min(buf.length, remaining));
            if (r <= 0) break;
            bos.write(buf, 0, r);
            remaining -= r;
        }
        return bos.toByteArray();
    }

    private static String sha256SampleHex(long totalSizeBytes, byte[] sample) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] sizeHeader = new byte[] {
            (byte) (totalSizeBytes >>> 56), (byte) (totalSizeBytes >>> 48),
            (byte) (totalSizeBytes >>> 40), (byte) (totalSizeBytes >>> 32),
            (byte) (totalSizeBytes >>> 24), (byte) (totalSizeBytes >>> 16),
            (byte) (totalSizeBytes >>> 8), (byte) totalSizeBytes
        };
        md.update(sizeHeader);
        md.update(sample);
        byte[] digest = md.digest();
        StringBuilder sb = new StringBuilder(digest.length * 2);
        for (byte b : digest) {
            sb.append(String.format(Locale.US, "%02x", b & 0xff));
        }
        return sb.toString();
    }

    @PluginMethod
    public void exportBackupFile(PluginCall call) {
        String filename = safeStr(call.getString("filename", "cadence-studio-backup.json"));
        String json = call.getString("json", "");
        if (json == null || json.isEmpty()) {
            call.reject("Backup payload is empty.");
            return;
        }
        pendingBackupJsonPayload = json;
        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            intent.putExtra(Intent.EXTRA_TITLE, filename);
            startActivityForResult(call, intent, "handleExportBackupResult");
        } catch (Exception ex) {
            pendingBackupJsonPayload = null;
            call.reject("Unable to launch document saver: " + ex.getMessage(), ex);
        }
    }

    @ActivityCallback
    private void handleExportBackupResult(PluginCall call, ActivityResult result) {
        String payload = pendingBackupJsonPayload;
        pendingBackupJsonPayload = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject out = new JSObject();
            out.put("saved", false);
            out.put("cancelled", true);
            call.resolve(out);
            return;
        }
        Uri targetUri = result.getData().getData();
        if (payload == null) {
            call.reject("Backup data was cleared before saving.");
            return;
        }
        scanExecutor.execute(() -> {
            try (OutputStream os = getContext().getContentResolver().openOutputStream(targetUri, "wt")) {
                if (os == null) {
                    call.reject("Unable to open backup destination.");
                    return;
                }
                os.write(payload.getBytes(StandardCharsets.UTF_8));
                os.flush();
                JSObject out = new JSObject();
                out.put("saved", true);
                out.put("uri", targetUri.toString());
                call.resolve(out);
            } catch (Exception ex) {
                call.reject("Failed writing backup file: " + ex.getMessage(), ex);
            }
        });
    }

    @PluginMethod
    public void deleteLocalTracks(PluginCall call) {
        JSArray tracksArray = call.getArray("tracks");
        if (tracksArray == null || tracksArray.length() == 0) {
            JSObject out = new JSObject();
            out.put("deletedIds", new JSArray());
            out.put("failedIds", new JSArray());
            call.resolve(out);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            List<Uri> uris = collectContentUris(tracksArray);
            if (!uris.isEmpty()) {
                try {
                    PendingIntent pi = MediaStore.createDeleteRequest(getContext().getContentResolver(), uris);
                    pendingScopedTracks = tracksArray;
                    IntentSenderRequest req = new IntentSenderRequest.Builder(pi.getIntentSender()).build();
                    if (scopedDeleteLauncher == null) throw new IllegalStateException("Delete permission launcher is unavailable.");
                    pendingScopedDeleteCall = call;
                    scopedDeleteLauncher.launch(req);
                    return;
                } catch (Exception ex) {
                    pendingScopedDeleteCall = null;
                    pendingScopedTracks = null;
                    // Fall through to direct deletion attempt if createDeleteRequest fails
                }
            }
        }

        executeDirectDelete(call, tracksArray);
    }

    private void handleScopedDeleteResult(PluginCall call, ActivityResult result) {
        JSArray tracksArray = pendingScopedTracks;
        pendingScopedTracks = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || tracksArray == null) {
            JSArray failedIds = new JSArray();
            if (tracksArray != null) {
                for (int i = 0; i < tracksArray.length(); i++) {
                    JSONObject obj = tracksArray.optJSONObject(i);
                    if (obj != null) failedIds.put(obj.optString("id", ""));
                }
            }
            JSObject out = new JSObject();
            out.put("deletedIds", new JSArray());
            out.put("failedIds", failedIds);
            out.put("cancelled", true);
            call.resolve(out);
            return;
        }
        executeDirectDelete(call, tracksArray);
    }

    private void executeDirectDelete(PluginCall call, JSArray tracksArray) {
        scanExecutor.execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            JSArray deletedIds = new JSArray();
            JSArray failedIds = new JSArray();

            for (int i = 0; i < tracksArray.length(); i++) {
                JSONObject obj = tracksArray.optJSONObject(i);
                if (obj == null) continue;
                String id = obj.optString("id", "");
                String uriStr = obj.optString("uri", "");
                String filePath = obj.optString("filePath", "");
                boolean removed = false;

                if (!uriStr.isEmpty()) {
                    try {
                        int count = resolver.delete(Uri.parse(uriStr), null, null);
                        if (count > 0) removed = true;
                    } catch (SecurityException sec) {
                        if (Build.VERSION.SDK_INT == Build.VERSION_CODES.Q && sec instanceof RecoverableSecurityException) {
                            // Attempt file delete fallback below
                        }
                    } catch (Throwable ignored) {}
                }

                if (!removed && !filePath.isEmpty()) {
                    try {
                        File f = new File(filePath);
                        if (!f.exists() || f.delete()) {
                            removed = true;
                            if (!uriStr.isEmpty()) {
                                try {
                                    resolver.delete(Uri.parse(uriStr), null, null);
                                } catch (Throwable ignored) {}
                            }
                        }
                    } catch (Throwable ignored) {}
                }

                if (removed) {
                    deletedIds.put(id);
                } else {
                    failedIds.put(id);
                }
            }

            JSObject out = new JSObject();
            out.put("deletedIds", deletedIds);
            out.put("failedIds", failedIds);
            call.resolve(out);
        });
    }

    @PluginMethod
    public void writeTrackTags(PluginCall call) {
        JSArray tracksArray = call.getArray("tracks");
        JSObject patchObj = call.getObject("patch");
        boolean isBatch = Boolean.TRUE.equals(call.getBoolean("isBatch", false));
        if (tracksArray == null || tracksArray.length() == 0 || patchObj == null) {
            call.reject("Missing tracks or tag patch payload.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            List<Uri> uris = collectContentUris(tracksArray);
            if (!uris.isEmpty()) {
                try {
                    PendingIntent pi = MediaStore.createWriteRequest(getContext().getContentResolver(), uris);
                    pendingScopedTracks = tracksArray;
                    pendingScopedPatch = patchObj;
                    pendingScopedIsBatch = isBatch;
                    IntentSenderRequest req = new IntentSenderRequest.Builder(pi.getIntentSender()).build();
                    if (scopedWriteLauncher == null) throw new IllegalStateException("Write permission launcher is unavailable.");
                    pendingScopedWriteCall = call;
                    scopedWriteLauncher.launch(req);
                    return;
                } catch (Exception ignored) {
                    pendingScopedWriteCall = null;
                    pendingScopedTracks = null;
                    pendingScopedPatch = null;
                    pendingScopedIsBatch = false;
                }
            }
        }

        executeNativeTagWrite(call, tracksArray, patchObj, isBatch);
    }

    private void handleScopedWriteResult(PluginCall call, ActivityResult result) {
        JSArray tracksArray = pendingScopedTracks;
        JSONObject patchObj = pendingScopedPatch;
        boolean isBatch = pendingScopedIsBatch;
        pendingScopedTracks = null;
        pendingScopedPatch = null;
        if (call == null) return;

        if (result.getResultCode() != Activity.RESULT_OK || tracksArray == null || patchObj == null) {
            JSArray results = new JSArray();
            int count = tracksArray != null ? tracksArray.length() : 0;
            for (int i = 0; i < count; i++) {
                JSONObject obj = tracksArray.optJSONObject(i);
                JSObject item = new JSObject();
                item.put("trackId", obj != null ? obj.optString("id", "") : "");
                item.put("success", false);
                item.put("verified", false);
                item.put("error", "Write permission was denied by the user.");
                results.put(item);
            }
            JSObject out = new JSObject();
            out.put("results", results);
            out.put("succeededCount", 0);
            out.put("failedCount", count);
            out.put("requiresPermission", true);
            call.resolve(out);
            return;
        }

        executeNativeTagWrite(call, tracksArray, patchObj, isBatch);
    }

    private void executeNativeTagWrite(
        PluginCall call,
        JSArray tracksArray,
        JSONObject patchObj,
        boolean isBatch
    ) {
        scanExecutor.execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            JSArray results = new JSArray();
            int succeeded = 0;
            int failed = 0;
            List<String> pathsToScan = new ArrayList<>();

            String pTitle = patchObj.has("title") && !patchObj.isNull("title") ? patchObj.optString("title", "").trim() : null;
            String pArtist = patchObj.has("artist") && !patchObj.isNull("artist") ? patchObj.optString("artist", "").trim() : null;
            String pAlbum = patchObj.has("album") && !patchObj.isNull("album") ? patchObj.optString("album", "").trim() : null;
            String pAlbumArtist = patchObj.has("albumArtist") && !patchObj.isNull("albumArtist") ? patchObj.optString("albumArtist", "").trim() : null;
            String pGenre = patchObj.has("genre") && !patchObj.isNull("genre") ? patchObj.optString("genre", "").trim() : null;
            Integer pYear = patchObj.has("year") && !patchObj.isNull("year") ? patchObj.optInt("year", 0) : null;
            Integer pTrack = patchObj.has("trackNumber") && !patchObj.isNull("trackNumber") ? patchObj.optInt("trackNumber", 0) : null;
            Integer pDisc = patchObj.has("discNumber") && !patchObj.isNull("discNumber") ? patchObj.optInt("discNumber", 0) : null;
            String artworkMode = patchObj.optString("artworkMode", "keep");
            String artworkBase64 = patchObj.optString("artworkBase64", "");
            String artworkMime = patchObj.optString("artworkMime", "image/jpeg");
            byte[] artworkBytes = ("replace".equals(artworkMode) && !artworkBase64.isEmpty())
                ? Base64.decode(artworkBase64, Base64.DEFAULT)
                : null;

            for (int i = 0; i < tracksArray.length(); i++) {
                JSONObject tr = tracksArray.optJSONObject(i);
                if (tr == null) continue;
                String trackId = tr.optString("id", "");
                String uriStr = tr.optString("uri", "");
                String filePath = tr.optString("filePath", "");
                String formatLabel = tr.optString("formatLabel", "").toUpperCase(Locale.US);

                JSObject itemResult = new JSObject();
                itemResult.put("trackId", trackId);

                try {
                    if (!isBatch && pTitle != null && pTitle.isEmpty()) {
                        throw new IllegalArgumentException("Title cannot be empty.");
                    }

                    byte[] sourceBytes = null;
                    if (!filePath.isEmpty()) {
                        File f = new File(filePath);
                        if (f.exists() && f.length() > 0 && f.length() <= 64 * 1024 * 1024L) {
                            sourceBytes = readFileFully(f);
                        }
                    }
                    if (sourceBytes == null && !uriStr.isEmpty()) {
                        try (InputStream is = resolver.openInputStream(Uri.parse(uriStr))) {
                            if (is != null) {
                                sourceBytes = readUpToBytes(is, 64 * 1024 * 1024);
                            }
                        }
                    }

                    if (sourceBytes == null || sourceBytes.length < 16) {
                        throw new IllegalStateException("Audio file is inaccessible or exceeds buffer size.");
                    }

                    boolean isMp3 = formatLabel.contains("MP3") ||
                        (sourceBytes[0] == 'I' && sourceBytes[1] == 'D' && sourceBytes[2] == '3') ||
                        filePath.toLowerCase(Locale.US).endsWith(".mp3");
                    boolean isFlac = formatLabel.contains("FLAC") ||
                        (sourceBytes[0] == 'f' && sourceBytes[1] == 'L' && sourceBytes[2] == 'a' && sourceBytes[3] == 'C') ||
                        filePath.toLowerCase(Locale.US).endsWith(".flac");

                    if (!isMp3 && !isFlac) {
                        throw new UnsupportedOperationException("On-device container tag rewriting supports MP3 and FLAC files (" + formatLabel + " is read-only).");
                    }

                    byte[] rewritten = isMp3
                        ? rewriteId3v2Mp3(sourceBytes, pTitle, pArtist, pAlbum, pAlbumArtist, pGenre, pYear, pTrack, pDisc, artworkMode, artworkBytes, artworkMime)
                        : rewriteFlacMetadata(sourceBytes, pTitle, pArtist, pAlbum, pAlbumArtist, pGenre, pYear, pTrack, pDisc, artworkMode, artworkBytes, artworkMime);

                    boolean wrote = false;
                    if (!uriStr.isEmpty()) {
                        try (OutputStream os = resolver.openOutputStream(Uri.parse(uriStr), "rwt")) {
                            if (os != null) {
                                os.write(rewritten);
                                os.flush();
                                wrote = true;
                            }
                        } catch (Throwable ignored) {}
                    }
                    if (!wrote && !filePath.isEmpty()) {
                        File target = new File(filePath);
                        if (target.canWrite()) {
                            try (FileOutputStream fos = new FileOutputStream(target, false)) {
                                fos.write(rewritten);
                                fos.flush();
                                wrote = true;
                            }
                        }
                    }

                    if (!wrote) {
                        throw new SecurityException("Storage permission refused file modification.");
                    }

                    if (!filePath.isEmpty()) {
                        pathsToScan.add(filePath);
                    }
                    if (!uriStr.isEmpty()) {
                        try {
                            ContentValues cv = new ContentValues();
                            if (pTitle != null && !pTitle.isEmpty()) cv.put(MediaStore.Audio.Media.TITLE, pTitle);
                            if (pArtist != null) cv.put(MediaStore.Audio.Media.ARTIST, pArtist.isEmpty() ? "Unknown Artist" : pArtist);
                            if (pAlbum != null) cv.put(MediaStore.Audio.Media.ALBUM, pAlbum.isEmpty() ? "Unknown Album" : pAlbum);
                            if (pYear != null && pYear > 0) cv.put(MediaStore.Audio.Media.YEAR, pYear);
                            if (cv.size() > 0) {
                                resolver.update(Uri.parse(uriStr), cv, null, null);
                            }
                        } catch (Throwable ignored) {}
                    }

                    // Verify written file header / readback
                    boolean verified = verifyWrittenAudioHeader(uriStr, filePath, isMp3);
                    if (!verified) {
                        throw new IllegalStateException("Tag header verification failed after saving.");
                    }

                    artworkCacheGen += 1;
                    JSObject updated = new JSObject();
                    if (pTitle != null && !pTitle.isEmpty()) updated.put("title", pTitle);
                    if (pArtist != null) updated.put("artist", pArtist.isEmpty() ? "Unknown Artist" : pArtist);
                    if (pAlbum != null) updated.put("album", pAlbum.isEmpty() ? "Unknown Album" : pAlbum);
                    if (pAlbumArtist != null) updated.put("albumArtist", pAlbumArtist);
                    if (pGenre != null) updated.put("genre", pGenre);
                    if (pYear != null && pYear > 0) updated.put("year", pYear);
                    if (pTrack != null && pTrack > 0) updated.put("trackNumber", pTrack);
                    if (pDisc != null && pDisc > 0) updated.put("discNumber", pDisc);
                    updated.put("sizeBytes", rewritten.length);

                    itemResult.put("success", true);
                    itemResult.put("verified", true);
                    itemResult.put("updatedTrack", updated);
                    succeeded++;
                } catch (Throwable ex) {
                    itemResult.put("success", false);
                    itemResult.put("verified", false);
                    itemResult.put("error", ex.getMessage() != null ? ex.getMessage() : "Unable to update tags.");
                    failed++;
                }

                results.put(itemResult);
            }

            if (!pathsToScan.isEmpty()) {
                MediaScannerConnection.scanFile(
                    getContext(),
                    pathsToScan.toArray(new String[0]),
                    null,
                    null
                );
            }

            JSObject out = new JSObject();
            out.put("results", results);
            out.put("succeededCount", succeeded);
            out.put("failedCount", failed);
            call.resolve(out);
        });
    }

    private List<Uri> collectContentUris(JSArray tracksArray) {
        List<Uri> uris = new ArrayList<>();
        for (int i = 0; i < tracksArray.length(); i++) {
            JSONObject obj = tracksArray.optJSONObject(i);
            if (obj == null) continue;
            String uriStr = obj.optString("uri", "");
            if (uriStr.startsWith("content://")) {
                uris.add(Uri.parse(uriStr));
            }
        }
        return uris;
    }

    private static byte[] readFileFully(File f) throws Exception {
        byte[] out = new byte[(int) f.length()];
        try (FileInputStream fis = new FileInputStream(f)) {
            int off = 0;
            while (off < out.length) {
                int r = fis.read(out, off, out.length - off);
                if (r <= 0) break;
                off += r;
            }
        }
        return out;
    }

    private boolean verifyWrittenAudioHeader(String uriStr, String filePath, boolean expectMp3) {
        try {
            byte[] head = null;
            if (!filePath.isEmpty()) {
                File f = new File(filePath);
                if (f.exists() && f.length() > 12) {
                    try (FileInputStream fis = new FileInputStream(f)) {
                        head = readUpToBytes(fis, 16);
                    }
                }
            }
            if (head == null && !uriStr.isEmpty()) {
                try (InputStream is = getContext().getContentResolver().openInputStream(Uri.parse(uriStr))) {
                    if (is != null) head = readUpToBytes(is, 16);
                }
            }
            if (head == null || head.length < 4) return false;
            if (expectMp3) {
                return head[0] == 'I' && head[1] == 'D' && head[2] == '3';
            }
            return head[0] == 'f' && head[1] == 'L' && head[2] == 'a' && head[3] == 'C';
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static byte[] buildId3v2TextFrame(String frameId, String value) {
        byte[] id = frameId.getBytes(StandardCharsets.ISO_8859_1);
        byte[] text = value.getBytes(StandardCharsets.UTF_8);
        int payloadLen = 1 + text.length;
        byte[] frame = new byte[10 + payloadLen];
        System.arraycopy(id, 0, frame, 0, 4);
        frame[4] = (byte) ((payloadLen >>> 24) & 0xFF);
        frame[5] = (byte) ((payloadLen >>> 16) & 0xFF);
        frame[6] = (byte) ((payloadLen >>> 8) & 0xFF);
        frame[7] = (byte) (payloadLen & 0xFF);
        frame[10] = 0x03; // UTF-8 in ID3v2.3/2.4 compatible reader
        System.arraycopy(text, 0, frame, 11, text.length);
        return frame;
    }

    private static byte[] buildId3v2ApicFrame(byte[] imageBytes, String mime) {
        byte[] mimeBytes = (mime != null && !mime.isEmpty() ? mime : "image/jpeg").getBytes(StandardCharsets.ISO_8859_1);
        int payloadLen = 1 + mimeBytes.length + 1 + 1 + 1 + imageBytes.length;
        byte[] frame = new byte[10 + payloadLen];
        frame[0] = 'A'; frame[1] = 'P'; frame[2] = 'I'; frame[3] = 'C';
        frame[4] = (byte) ((payloadLen >>> 24) & 0xFF);
        frame[5] = (byte) ((payloadLen >>> 16) & 0xFF);
        frame[6] = (byte) ((payloadLen >>> 8) & 0xFF);
        frame[7] = (byte) (payloadLen & 0xFF);
        int p = 10;
        frame[p++] = 0x03;
        System.arraycopy(mimeBytes, 0, frame, p, mimeBytes.length);
        p += mimeBytes.length;
        frame[p++] = 0x00;
        frame[p++] = 0x03; // Front cover
        frame[p++] = 0x00;
        System.arraycopy(imageBytes, 0, frame, p, imageBytes.length);
        return frame;
    }

    private static byte[] rewriteId3v2Mp3(
        byte[] source,
        @Nullable String title,
        @Nullable String artist,
        @Nullable String album,
        @Nullable String albumArtist,
        @Nullable String genre,
        @Nullable Integer year,
        @Nullable Integer trackNum,
        @Nullable Integer discNum,
        String artworkMode,
        @Nullable byte[] artworkBytes,
        String artworkMime
    ) throws Exception {
        int audioOffset = 0;
        List<byte[]> keptFrames = new ArrayList<>();
        Set<String> replacedIds = new HashSet<>();
        if (title != null) replacedIds.add("TIT2");
        if (artist != null) replacedIds.add("TPE1");
        if (album != null) replacedIds.add("TALB");
        if (albumArtist != null) replacedIds.add("TPE2");
        if (genre != null) replacedIds.add("TCON");
        if (year != null) { replacedIds.add("TYER"); replacedIds.add("TDRC"); }
        if (trackNum != null) replacedIds.add("TRCK");
        if (discNum != null) replacedIds.add("TPOS");
        if ("replace".equals(artworkMode) || "remove".equals(artworkMode)) replacedIds.add("APIC");

        if (source.length >= 10 && source[0] == 'I' && source[1] == 'D' && source[2] == '3') {
            int version = source[3] & 0xFF;
            int tagSize = ((source[6] & 0x7F) << 21) | ((source[7] & 0x7F) << 14)
                | ((source[8] & 0x7F) << 7) | (source[9] & 0x7F);
            audioOffset = Math.min(source.length, 10 + tagSize);
            int p = 10;
            while (p + 10 <= audioOffset && source[p] != 0) {
                if (version >= 3) {
                    String fid = new String(source, p, 4, StandardCharsets.ISO_8859_1);
                    int fsize = version == 4
                        ? (((source[p + 4] & 0x7F) << 21) | ((source[p + 5] & 0x7F) << 14) | ((source[p + 6] & 0x7F) << 7) | (source[p + 7] & 0x7F))
                        : (((source[p + 4] & 0xFF) << 24) | ((source[p + 5] & 0xFF) << 16) | ((source[p + 6] & 0xFF) << 8) | (source[p + 7] & 0xFF));
                    if (fsize <= 0 || p + 10 + fsize > audioOffset) break;
                    if (!replacedIds.contains(fid)) {
                        byte[] rawFrame = new byte[10 + fsize];
                        System.arraycopy(source, p, rawFrame, 0, rawFrame.length);
                        // Ensure v3 size bytes
                        rawFrame[4] = (byte) ((fsize >>> 24) & 0xFF);
                        rawFrame[5] = (byte) ((fsize >>> 16) & 0xFF);
                        rawFrame[6] = (byte) ((fsize >>> 8) & 0xFF);
                        rawFrame[7] = (byte) (fsize & 0xFF);
                        keptFrames.add(rawFrame);
                    }
                    p += 10 + fsize;
                } else {
                    break;
                }
            }
        }

        ByteArrayOutputStream framesOut = new ByteArrayOutputStream();
        for (byte[] kf : keptFrames) framesOut.write(kf);
        if (title != null && !title.isEmpty()) framesOut.write(buildId3v2TextFrame("TIT2", title));
        if (artist != null && !artist.isEmpty()) framesOut.write(buildId3v2TextFrame("TPE1", artist));
        if (album != null && !album.isEmpty()) framesOut.write(buildId3v2TextFrame("TALB", album));
        if (albumArtist != null && !albumArtist.isEmpty()) framesOut.write(buildId3v2TextFrame("TPE2", albumArtist));
        if (genre != null && !genre.isEmpty()) framesOut.write(buildId3v2TextFrame("TCON", genre));
        if (year != null && year > 0) framesOut.write(buildId3v2TextFrame("TYER", String.valueOf(year)));
        if (trackNum != null && trackNum > 0) framesOut.write(buildId3v2TextFrame("TRCK", String.valueOf(trackNum)));
        if (discNum != null && discNum > 0) framesOut.write(buildId3v2TextFrame("TPOS", String.valueOf(discNum)));
        if ("replace".equals(artworkMode) && artworkBytes != null && artworkBytes.length > 0) {
            framesOut.write(buildId3v2ApicFrame(artworkBytes, artworkMime));
        }

        byte[] body = framesOut.toByteArray();
        byte[] header = new byte[10];
        header[0] = 'I'; header[1] = 'D'; header[2] = '3';
        header[3] = 0x04; // ID3v2.4 supports UTF-8 cleanly across Android MediaMetadataRetriever
        header[4] = 0x00;
        header[6] = (byte) ((body.length >>> 21) & 0x7F);
        header[7] = (byte) ((body.length >>> 14) & 0x7F);
        header[8] = (byte) ((body.length >>> 7) & 0x7F);
        header[9] = (byte) (body.length & 0x7F);

        ByteArrayOutputStream finalOut = new ByteArrayOutputStream(10 + body.length + (source.length - audioOffset));
        finalOut.write(header);
        finalOut.write(body);
        finalOut.write(source, audioOffset, source.length - audioOffset);
        return finalOut.toByteArray();
    }

    private static byte[] rewriteFlacMetadata(
        byte[] source,
        @Nullable String title,
        @Nullable String artist,
        @Nullable String album,
        @Nullable String albumArtist,
        @Nullable String genre,
        @Nullable Integer year,
        @Nullable Integer trackNum,
        @Nullable Integer discNum,
        String artworkMode,
        @Nullable byte[] artworkBytes,
        String artworkMime
    ) throws Exception {
        if (source.length < 8 || source[0] != 'f' || source[1] != 'L' || source[2] != 'a' || source[3] != 'C') {
            throw new IllegalArgumentException("Invalid FLAC header.");
        }
        int p = 4;
        boolean isLast = false;
        String vendor = "Cadence Studio";
        List<String> comments = new ArrayList<>();
        List<byte[]> otherBlocksType = new ArrayList<>();
        List<byte[]> otherBlocksData = new ArrayList<>();

        while (!isLast && p + 4 <= source.length) {
            int headerByte = source[p] & 0xFF;
            isLast = (headerByte & 0x80) != 0;
            int blockType = headerByte & 0x7F;
            int blockLen = ((source[p + 1] & 0xFF) << 16) | ((source[p + 2] & 0xFF) << 8) | (source[p + 3] & 0xFF);
            p += 4;
            if (p + blockLen > source.length) break;

            if (blockType == 4 && blockLen >= 8) {
                int vp = p;
                int vLen = (source[vp] & 0xFF) | ((source[vp + 1] & 0xFF) << 8) | ((source[vp + 2] & 0xFF) << 16) | ((source[vp + 3] & 0xFF) << 24);
                vp += 4;
                if (vp + vLen + 4 <= p + blockLen) {
                    vendor = new String(source, vp, vLen, StandardCharsets.UTF_8);
                    vp += vLen;
                    int count = (source[vp] & 0xFF) | ((source[vp + 1] & 0xFF) << 8) | ((source[vp + 2] & 0xFF) << 16) | ((source[vp + 3] & 0xFF) << 24);
                    vp += 4;
                    for (int i = 0; i < count && vp + 4 <= p + blockLen; i++) {
                        int cLen = (source[vp] & 0xFF) | ((source[vp + 1] & 0xFF) << 8) | ((source[vp + 2] & 0xFF) << 16) | ((source[vp + 3] & 0xFF) << 24);
                        vp += 4;
                        if (vp + cLen > p + blockLen) break;
                        comments.add(new String(source, vp, cLen, StandardCharsets.UTF_8));
                        vp += cLen;
                    }
                }
            } else if (blockType == 6 && ("replace".equals(artworkMode) || "remove".equals(artworkMode))) {
                // Replace/remove PICTURE block
            } else if (blockType != 1) {
                byte[] copy = new byte[blockLen];
                System.arraycopy(source, p, copy, 0, blockLen);
                otherBlocksType.add(new byte[] { (byte) blockType });
                otherBlocksData.add(copy);
            }
            p += blockLen;
        }

        int audioStart = p;
        Set<String> overrideKeys = new HashSet<>();
        if (title != null) overrideKeys.add("TITLE");
        if (artist != null) overrideKeys.add("ARTIST");
        if (album != null) overrideKeys.add("ALBUM");
        if (albumArtist != null) { overrideKeys.add("ALBUMARTIST"); overrideKeys.add("ALBUM ARTIST"); }
        if (genre != null) overrideKeys.add("GENRE");
        if (year != null) { overrideKeys.add("DATE"); overrideKeys.add("YEAR"); }
        if (trackNum != null) overrideKeys.add("TRACKNUMBER");
        if (discNum != null) overrideKeys.add("DISCNUMBER");

        List<String> finalComments = new ArrayList<>();
        for (String c : comments) {
            int eq = c.indexOf('=');
            String key = eq > 0 ? c.substring(0, eq).trim().toUpperCase(Locale.US) : "";
            if (!overrideKeys.contains(key)) {
                finalComments.add(c);
            }
        }
        if (title != null && !title.isEmpty()) finalComments.add("TITLE=" + title);
        if (artist != null && !artist.isEmpty()) finalComments.add("ARTIST=" + artist);
        if (album != null && !album.isEmpty()) finalComments.add("ALBUM=" + album);
        if (albumArtist != null && !albumArtist.isEmpty()) finalComments.add("ALBUMARTIST=" + albumArtist);
        if (genre != null && !genre.isEmpty()) finalComments.add("GENRE=" + genre);
        if (year != null && year > 0) finalComments.add("DATE=" + year);
        if (trackNum != null && trackNum > 0) finalComments.add("TRACKNUMBER=" + trackNum);
        if (discNum != null && discNum > 0) finalComments.add("DISCNUMBER=" + discNum);

        ByteArrayOutputStream vorbisOut = new ByteArrayOutputStream();
        byte[] vendorBytes = vendor.getBytes(StandardCharsets.UTF_8);
        writeUint32LE(vorbisOut, vendorBytes.length);
        vorbisOut.write(vendorBytes);
        writeUint32LE(vorbisOut, finalComments.size());
        for (String c : finalComments) {
            byte[] cb = c.getBytes(StandardCharsets.UTF_8);
            writeUint32LE(vorbisOut, cb.length);
            vorbisOut.write(cb);
        }
        otherBlocksType.add(new byte[] { 4 });
        otherBlocksData.add(vorbisOut.toByteArray());

        if ("replace".equals(artworkMode) && artworkBytes != null && artworkBytes.length > 0) {
            ByteArrayOutputStream pic = new ByteArrayOutputStream();
            writeUint32BE(pic, 3);
            byte[] m = (artworkMime != null && !artworkMime.isEmpty() ? artworkMime : "image/jpeg").getBytes(StandardCharsets.ISO_8859_1);
            writeUint32BE(pic, m.length);
            pic.write(m);
            writeUint32BE(pic, 0);
            writeUint32BE(pic, 0);
            writeUint32BE(pic, 0);
            writeUint32BE(pic, 0);
            writeUint32BE(pic, 0);
            writeUint32BE(pic, artworkBytes.length);
            pic.write(artworkBytes);
            otherBlocksType.add(new byte[] { 6 });
            otherBlocksData.add(pic.toByteArray());
        }

        ByteArrayOutputStream finalOut = new ByteArrayOutputStream(source.length + 1024);
        finalOut.write(new byte[] { 'f', 'L', 'a', 'C' });
        for (int i = 0; i < otherBlocksData.size(); i++) {
            int type = otherBlocksType.get(i)[0] & 0x7F;
            byte[] data = otherBlocksData.get(i);
            boolean last = (i == otherBlocksData.size() - 1);
            finalOut.write((last ? 0x80 : 0) | type);
            finalOut.write((data.length >>> 16) & 0xFF);
            finalOut.write((data.length >>> 8) & 0xFF);
            finalOut.write(data.length & 0xFF);
            finalOut.write(data);
        }
        finalOut.write(source, audioStart, source.length - audioStart);
        return finalOut.toByteArray();
    }

    private static void writeUint32LE(OutputStream os, int val) throws Exception {
        os.write(val & 0xFF);
        os.write((val >>> 8) & 0xFF);
        os.write((val >>> 16) & 0xFF);
        os.write((val >>> 24) & 0xFF);
    }

    private static void writeUint32BE(OutputStream os, int val) throws Exception {
        os.write((val >>> 24) & 0xFF);
        os.write((val >>> 16) & 0xFF);
        os.write((val >>> 8) & 0xFF);
        os.write(val & 0xFF);
    }
}
