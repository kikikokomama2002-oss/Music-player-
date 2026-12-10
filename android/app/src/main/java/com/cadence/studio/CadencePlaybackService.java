package com.cadence.studio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.bluetooth.BluetoothA2dp;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.audiofx.Virtualizer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.ViewConfiguration;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class CadencePlaybackService extends MediaSessionService {

    public interface ServiceEventListener {
        void onWidgetFavoriteToggled(String trackId, boolean isFavorite);
        void onHeadsetActionExecuted(String action);
    }

    private static volatile CadencePlaybackService activeInstance;
    private static volatile ServiceEventListener serviceEventListener;

    public static void setServiceEventListener(@Nullable ServiceEventListener listener) {
        serviceEventListener = listener;
    }

    private static final String WIDGET_FALLBACK_CHANNEL_ID = "cadence_widget_bridge";
    private static final int WIDGET_FALLBACK_NOTIFICATION_ID = 9042;

    private ExoPlayer activePlayer;
    @Nullable
    private ExoPlayer outgoingPlayer;
    private MediaSession mediaSession;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private DefaultDataSource.Factory dataSourceFactory;
    private boolean handleAudioFocus = true;
    private boolean pauseOnNoisy = true;
    private boolean resumeOnReconnect = false;

    // Crossfade & Gapless configuration
    private boolean crossfadeEnabled = false;
    private int crossfadeDurationSec = 4;
    private boolean gaplessPlayback = true;

    private boolean isCrossfading = false;
    private long crossfadeStartedAtMs = 0L;
    private long crossfadeTotalMs = 0L;
    private float currentFadeInScalar = 1.0f;
    private float currentFadeOutScalar = 0.0f;

    // ReplayGain configuration
    private String replayGainMode = "off"; // "off" | "track" | "album"
    private float replayGainPreampDb = 0.0f;
    private boolean replayGainPreventClipping = true;
    private boolean replayGainFallbackEnabled = false;
    private float replayGainFallbackTargetLufs = -14.0f;
    private double currentTrackGainLinear = 1.0;

    // Headset button configuration
    private String hsSinglePress = "play_pause";
    private String hsDoublePress = "next";
    private String hsTriplePress = "previous";
    private String hsLongPress = "toggle_favorite";
    private long hsMultiTapWindowMs = 380L;
    private int headsetTapCount = 0;
    private boolean headsetDownActive = false;
    private boolean headsetLongPressFired = false;

    private static final String AUDIO_EFFECTS_PREFS = "cadence_audio_effects_prefs";
    private static final String KEY_EQ_ENABLED = "eq_enabled";
    private static final String KEY_EQ_BANDS = "eq_bands_csv";
    private static final String KEY_BASS_STRENGTH = "bass_boost_strength";
    private static final String KEY_VIRT_STRENGTH = "virtualizer_strength";
    private static final String KEY_PLAYBACK_SPEED = "playback_speed";

    // Hardware AudioEffects bound to activePlayer audioSessionId
    private Equalizer equalizer;
    private BassBoost bassBoost;
    private Virtualizer virtualizer;
    private LoudnessEnhancer loudnessEnhancer;
    private int currentAudioSessionId = C.AUDIO_SESSION_ID_UNSET;
    private boolean eqEnabled = true;
    private short[] savedBandLevelsMb = new short[] { 0, 0, 0, 0, 0 };
    private short savedBassBoostStrength = 0;
    private short savedVirtualizerStrength = 0;
    private float savedPlaybackSpeed = 1.0f;

    // Sleep timer state
    private long sleepTimerEndAtMs = 0L;
    private final Runnable sleepTimerRunnable = () -> {
        sleepTimerEndAtMs = 0L;
        cancelCrossfade();
        if (activePlayer != null && activePlayer.isPlaying()) {
            activePlayer.pause();
        }
        persistAndPushWidgetState(true);
    };
    private boolean headsetReceiverRegistered = false;

    private final Runnable headsetTapFlushRunnable = new Runnable() {
        @Override
        public void run() {
            int count = headsetTapCount;
            headsetTapCount = 0;
            if (count == 1) {
                executeHeadsetAction(hsSinglePress);
            } else if (count == 2) {
                executeHeadsetAction(hsDoublePress);
            } else if (count >= 3) {
                executeHeadsetAction(hsTriplePress);
            }
        }
    };

    private final Runnable headsetLongPressRunnable = new Runnable() {
        @Override
        public void run() {
            if (headsetDownActive) {
                headsetLongPressFired = true;
                headsetTapCount = 0;
                mainHandler.removeCallbacks(headsetTapFlushRunnable);
                executeHeadsetAction(hsLongPress);
            }
        }
    };

    private final Runnable widgetTickerRunnable = new Runnable() {
        @Override
        public void run() {
            if (activePlayer != null && activePlayer.isPlaying()) {
                persistAndPushWidgetState(false);
                mainHandler.postDelayed(this, 1000L);
            }
        }
    };

    private final Runnable crossfadeMonitorRunnable = new Runnable() {
        @Override
        public void run() {
            checkCrossfadeTrigger();
            if (activePlayer != null && activePlayer.isPlaying() && crossfadeEnabled && !isCrossfading) {
                mainHandler.postDelayed(this, 160L);
            }
        }
    };

    private final Runnable crossfadeStepRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isCrossfading) return;
            long elapsed = System.currentTimeMillis() - crossfadeStartedAtMs;
            float t = crossfadeTotalMs > 0 ? Math.min(1.0f, Math.max(0.0f, elapsed / (float) crossfadeTotalMs)) : 1.0f;
            double angle = t * (Math.PI / 2.0);
            currentFadeOutScalar = (float) Math.cos(angle);
            currentFadeInScalar = (float) Math.sin(angle);

            if (outgoingPlayer != null) {
                outgoingPlayer.setVolume(Math.max(0.0f, Math.min(1.0f, currentFadeOutScalar)));
            }
            applyReplayGainToActivePlayer();

            if (t >= 1.0f) {
                finishCrossfadeTransition();
            } else {
                mainHandler.postDelayed(this, 25L);
            }
        }
    };

    private final BroadcastReceiver headsetConnectionReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null) return;
            String action = intent.getAction();
            boolean connected = false;
            if (AudioManager.ACTION_HEADSET_PLUG.equals(action)) {
                int state = intent.getIntExtra("state", -1);
                connected = (state == 1) && !isInitialStickyBroadcast();
            } else if (BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED.equals(action)) {
                int state = intent.getIntExtra(BluetoothProfile.EXTRA_STATE, -1);
                connected = state == BluetoothProfile.STATE_CONNECTED;
            }
            if (connected && resumeOnReconnect && activePlayer != null) {
                if (activePlayer.getMediaItemCount() > 0 && !activePlayer.isPlaying()) {
                    activePlayer.play();
                }
            }
        }
    };

    private final Player.Listener activePlayerListener = new Player.Listener() {
        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            mainHandler.removeCallbacks(widgetTickerRunnable);
            mainHandler.removeCallbacks(crossfadeMonitorRunnable);
            if (isPlaying && activePlayer != null) {
                attachAudioEffects(activePlayer.getAudioSessionId());
                reapplyAudioEffectsToHardware();
            }
            persistAndPushWidgetState(true);
            if (isPlaying) {
                mainHandler.postDelayed(widgetTickerRunnable, 1000L);
                if (crossfadeEnabled && !isCrossfading) {
                    mainHandler.postDelayed(crossfadeMonitorRunnable, 160L);
                }
            }
        }

        @Override
        public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
            updateCurrentTrackReplayGain();
            if (activePlayer != null) {
                attachAudioEffects(activePlayer.getAudioSessionId());
                reapplyAudioEffectsToHardware();
            }
            persistAndPushWidgetState(true);
        }

        @Override
        public void onPlaybackStateChanged(int playbackState) {
            if (playbackState == Player.STATE_READY || playbackState == Player.STATE_ENDED) {
                if (playbackState == Player.STATE_READY && activePlayer != null) {
                    attachAudioEffects(activePlayer.getAudioSessionId());
                    reapplyAudioEffectsToHardware();
                }
                updateCurrentTrackReplayGain();
                persistAndPushWidgetState(true);
            }
        }
    };

    @OptIn(markerClass = UnstableApi.class)
    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        loadAudioEffectsPreferences();

        dataSourceFactory = new DefaultDataSource.Factory(this);
        activePlayer = createConfiguredPlayer(handleAudioFocus, pauseOnNoisy);
        activePlayer.addListener(activePlayerListener);
        attachAudioEffects(activePlayer.getAudioSessionId());

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setAction(Intent.ACTION_MAIN);
        launchIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        PendingIntent sessionActivityPendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        mediaSession = new MediaSession.Builder(this, activePlayer)
            .setSessionActivity(sessionActivityPendingIntent)
            .setCallback(new CadenceMediaSessionCallback())
            .build();

        IntentFilter headsetFilter = new IntentFilter();
        headsetFilter.addAction(AudioManager.ACTION_HEADSET_PLUG);
        headsetFilter.addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(headsetConnectionReceiver, headsetFilter, Context.RECEIVER_EXPORTED);
            } else {
                registerReceiver(headsetConnectionReceiver, headsetFilter);
            }
            headsetReceiverRegistered = true;
        } catch (Throwable ignored) {}
    }

    @OptIn(markerClass = UnstableApi.class)
    private ExoPlayer createConfiguredPlayer(boolean withAudioFocus, boolean noisy) {
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        ExoPlayer p = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
            .setAudioAttributes(attrs, withAudioFocus)
            .setHandleAudioBecomingNoisy(noisy)
            .setWakeMode(C.WAKE_MODE_LOCAL)
            .build();

        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                int preAllocSessionId = am.generateAudioSessionId();
                if (preAllocSessionId != AudioManager.ERROR && preAllocSessionId > 0) {
                    p.setAudioSessionId(preAllocSessionId);
                }
            }
        } catch (Throwable ignored) {}

        p.setPlaybackSpeed(savedPlaybackSpeed);

        p.addAnalyticsListener(new AnalyticsListener() {
            @Override
            public void onAudioSessionIdChanged(EventTime eventTime, int audioSessionId) {
                if (p == activePlayer) {
                    attachAudioEffects(audioSessionId);
                }
            }
        });
        return p;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if (intent != null && intent.getAction() != null) {
            String action = intent.getAction();
            if (
                CadenceWidgetState.ACTION_WIDGET_PLAY_PAUSE.equals(action) ||
                CadenceWidgetState.ACTION_WIDGET_NEXT.equals(action) ||
                CadenceWidgetState.ACTION_WIDGET_PREV.equals(action) ||
                CadenceWidgetState.ACTION_WIDGET_TOGGLE_FAV.equals(action)
            ) {
                ensureForegroundSafeIfStartedFromWidget();
                handleWidgetCommandAction(action);
            }
        }
        return super.onStartCommand(intent, flags, startId);
    }

    private void ensureForegroundSafeIfStartedFromWidget() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(WIDGET_FALLBACK_CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                    WIDGET_FALLBACK_CHANNEL_ID,
                    "Cadence Playback Bridge",
                    NotificationManager.IMPORTANCE_LOW
                );
                nm.createNotificationChannel(ch);
            }
            Notification n = new Notification.Builder(this, WIDGET_FALLBACK_CHANNEL_ID)
                .setContentTitle("Cadence Studio")
                .setContentText("Syncing offline playback")
                .setSmallIcon(R.drawable.ic_cadence_music_note)
                .build();
            startForeground(WIDGET_FALLBACK_NOTIFICATION_ID, n);
        } catch (Throwable ignored) {}
    }

    private void handleWidgetCommandAction(String action) {
        mainHandler.post(() -> {
            if (CadenceWidgetState.ACTION_WIDGET_PLAY_PAUSE.equals(action)) {
                ensureQueueLoadedFromSnapshotIfEmpty();
                if (activePlayer.getMediaItemCount() == 0) {
                    launchMainApp();
                    return;
                }
                if (activePlayer.isPlaying()) {
                    cancelCrossfade();
                    activePlayer.pause();
                } else {
                    activePlayer.prepare();
                    activePlayer.play();
                }
            } else if (CadenceWidgetState.ACTION_WIDGET_NEXT.equals(action)) {
                ensureQueueLoadedFromSnapshotIfEmpty();
                skipToNextClean();
            } else if (CadenceWidgetState.ACTION_WIDGET_PREV.equals(action)) {
                ensureQueueLoadedFromSnapshotIfEmpty();
                skipToPreviousClean();
            } else if (CadenceWidgetState.ACTION_WIDGET_TOGGLE_FAV.equals(action)) {
                toggleCurrentTrackFavorite();
            }
            persistAndPushWidgetState(true);
        });
    }

    private void ensureQueueLoadedFromSnapshotIfEmpty() {
        if (activePlayer == null || activePlayer.getMediaItemCount() > 0) return;
        SharedPreferences prefs = CadenceWidgetState.prefs(this);
        String raw = prefs.getString(CadenceWidgetState.KEY_LAST_QUEUE_JSON, "[]");
        int savedIdx = prefs.getInt(CadenceWidgetState.KEY_LAST_INDEX, 0);
        try {
            JSONArray arr = new JSONArray(raw);
            if (arr.length() == 0) return;
            List<MediaItem> restored = buildMediaItemsFromJson(arr);
            if (restored.isEmpty()) return;
            int safeIdx = Math.max(0, Math.min(savedIdx, restored.size() - 1));
            long pos = Math.max(0L, prefs.getLong(CadenceWidgetState.KEY_POSITION_MS, 0L));
            activePlayer.setMediaItems(restored, safeIdx, pos);
            activePlayer.prepare();
            updateCurrentTrackReplayGain();
        } catch (Throwable ignored) {}
    }

    private void launchMainApp() {
        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(i);
    }

    private static List<MediaItem> buildMediaItemsFromJson(JSONArray arr) {
        List<MediaItem> list = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.optJSONObject(i);
            if (obj == null) continue;
            String id = obj.optString("id", "");
            String uriStr = obj.optString("uri", "");
            if (uriStr.isEmpty()) continue;

            Bundle extras = new Bundle();
            extras.putString("artworkPath", obj.optString("artworkPath", ""));
            extras.putString("formatLabel", obj.optString("formatLabel", ""));
            JSONObject rg = obj.optJSONObject("replayGain");
            if (rg != null) {
                if (rg.has("trackGainDb")) extras.putDouble("rg_track_gain", rg.optDouble("trackGainDb"));
                if (rg.has("trackPeak")) extras.putDouble("rg_track_peak", rg.optDouble("trackPeak"));
                if (rg.has("albumGainDb")) extras.putDouble("rg_album_gain", rg.optDouble("albumGainDb"));
                if (rg.has("albumPeak")) extras.putDouble("rg_album_peak", rg.optDouble("albumPeak"));
                extras.putString("rg_source", rg.optString("source", "tag"));
            }

            MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .setTitle(obj.optString("title", "Unknown Track"))
                .setArtist(obj.optString("artist", "Unknown Artist"))
                .setAlbumTitle(obj.optString("album", "Unknown Album"))
                .setExtras(extras);

            String artworkPath = obj.optString("artworkPath", "");
            if (!artworkPath.isEmpty()) {
                File f = new File(artworkPath);
                if (f.exists()) {
                    meta.setArtworkUri(Uri.fromFile(f));
                }
            }

            list.add(
                new MediaItem.Builder()
                    .setMediaId(id)
                    .setUri(Uri.parse(uriStr))
                    .setMediaMetadata(meta.build())
                    .build()
            );
        }
        return list;
    }

    private final class CadenceMediaSessionCallback implements MediaSession.Callback {
        @Override
        public boolean onMediaButtonEvent(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controllerInfo,
            @NonNull Intent intent
        ) {
            if (!Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) {
                return MediaSession.Callback.super.onMediaButtonEvent(session, controllerInfo, intent);
            }
            KeyEvent event;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                event = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent.class);
            } else {
                event = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
            }
            if (event == null) {
                return MediaSession.Callback.super.onMediaButtonEvent(session, controllerInfo, intent);
            }

            int keyCode = event.getKeyCode();
            if (keyCode == KeyEvent.KEYCODE_MEDIA_NEXT) {
                if (event.getAction() == KeyEvent.ACTION_UP) {
                    mainHandler.post(() -> skipToNextClean());
                }
                return true;
            }
            if (keyCode == KeyEvent.KEYCODE_MEDIA_PREVIOUS) {
                if (event.getAction() == KeyEvent.ACTION_UP) {
                    mainHandler.post(() -> skipToPreviousClean());
                }
                return true;
            }
            if (keyCode == KeyEvent.KEYCODE_MEDIA_STOP) {
                if (event.getAction() == KeyEvent.ACTION_UP && activePlayer != null) {
                    mainHandler.post(() -> {
                        cancelCrossfade();
                        activePlayer.pause();
                    });
                }
                return true;
            }

            if (
                keyCode == KeyEvent.KEYCODE_HEADSETHOOK ||
                keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE ||
                keyCode == KeyEvent.KEYCODE_MEDIA_PLAY ||
                keyCode == KeyEvent.KEYCODE_MEDIA_PAUSE
            ) {
                if (event.getAction() == KeyEvent.ACTION_DOWN) {
                    if (event.getRepeatCount() == 0) {
                        headsetDownActive = true;
                        headsetLongPressFired = false;
                        mainHandler.removeCallbacks(headsetLongPressRunnable);
                        if (!"none".equals(hsLongPress)) {
                            long timeout = Math.max(450L, ViewConfiguration.getLongPressTimeout());
                            mainHandler.postDelayed(headsetLongPressRunnable, timeout);
                        }
                    } else if (event.isLongPress() && !headsetLongPressFired) {
                        headsetLongPressFired = true;
                        headsetTapCount = 0;
                        mainHandler.removeCallbacks(headsetLongPressRunnable);
                        mainHandler.removeCallbacks(headsetTapFlushRunnable);
                        mainHandler.post(() -> executeHeadsetAction(hsLongPress));
                    }
                    return true;
                } else if (event.getAction() == KeyEvent.ACTION_UP) {
                    headsetDownActive = false;
                    mainHandler.removeCallbacks(headsetLongPressRunnable);
                    if (headsetLongPressFired) {
                        headsetLongPressFired = false;
                        return true;
                    }
                    headsetTapCount++;
                    mainHandler.removeCallbacks(headsetTapFlushRunnable);
                    if (headsetTapCount >= 3) {
                        headsetTapCount = 0;
                        mainHandler.post(() -> executeHeadsetAction(hsTriplePress));
                    } else {
                        mainHandler.postDelayed(headsetTapFlushRunnable, hsMultiTapWindowMs);
                    }
                    return true;
                }
            }

            return MediaSession.Callback.super.onMediaButtonEvent(session, controllerInfo, intent);
        }
    }

    private void executeHeadsetAction(String action) {
        if (action == null || "none".equals(action) || activePlayer == null) return;
        switch (action) {
            case "play_pause":
                if (activePlayer.isPlaying()) {
                    cancelCrossfade();
                    activePlayer.pause();
                } else {
                    activePlayer.prepare();
                    activePlayer.play();
                }
                break;
            case "next":
                skipToNextClean();
                break;
            case "previous":
                skipToPreviousClean();
                break;
            case "rewind_10s": {
                cancelCrossfade();
                long pos = Math.max(0L, activePlayer.getCurrentPosition() - 10_000L);
                activePlayer.seekTo(pos);
                break;
            }
            case "forward_10s": {
                cancelCrossfade();
                long dur = activePlayer.getDuration();
                long pos = activePlayer.getCurrentPosition() + 10_000L;
                if (dur > 0) pos = Math.min(dur, pos);
                activePlayer.seekTo(pos);
                break;
            }
            case "toggle_favorite":
                toggleCurrentTrackFavorite();
                break;
            default:
                break;
        }
        if (serviceEventListener != null) {
            serviceEventListener.onHeadsetActionExecuted(action);
        }
        persistAndPushWidgetState(true);
    }

    private void toggleCurrentTrackFavorite() {
        if (activePlayer == null) return;
        MediaItem cur = activePlayer.getCurrentMediaItem();
        if (cur == null || cur.mediaId.isEmpty()) return;
        boolean nowFav = CadenceWidgetState.toggleFavorite(this, cur.mediaId);
        if (serviceEventListener != null) {
            serviceEventListener.onWidgetFavoriteToggled(cur.mediaId, nowFav);
        }
        CadenceWidgetState.updateWidgetsIfNeeded(this, true);
    }

    public void skipToNextClean() {
        if (activePlayer == null) return;
        cancelCrossfade();
        if (activePlayer.hasNextMediaItem()) {
            activePlayer.seekToNextMediaItem();
        } else if (activePlayer.getRepeatMode() == Player.REPEAT_MODE_ALL && activePlayer.getMediaItemCount() > 0) {
            activePlayer.seekTo(0, 0L);
        }
        activePlayer.play();
        persistAndPushWidgetState(true);
    }

    public void skipToPreviousClean() {
        if (activePlayer == null) return;
        cancelCrossfade();
        activePlayer.seekToPrevious();
        activePlayer.play();
        persistAndPushWidgetState(true);
    }

    public void seekToClean(long positionMs) {
        if (activePlayer == null) return;
        cancelCrossfade();
        activePlayer.seekTo(Math.max(0L, positionMs));
        persistAndPushWidgetState(true);
    }

    public synchronized void cancelCrossfade() {
        mainHandler.removeCallbacks(crossfadeStepRunnable);
        isCrossfading = false;
        currentFadeInScalar = 1.0f;
        currentFadeOutScalar = 0.0f;
        if (outgoingPlayer != null) {
            try {
                outgoingPlayer.pause();
                outgoingPlayer.clearMediaItems();
            } catch (Throwable ignored) {}
        }
        applyReplayGainToActivePlayer();
    }

    @OptIn(markerClass = UnstableApi.class)
    private void checkCrossfadeTrigger() {
        if (activePlayer == null || !crossfadeEnabled || isCrossfading) return;
        if (!activePlayer.isPlaying()) return;
        if (activePlayer.getRepeatMode() == Player.REPEAT_MODE_ONE) return;

        long durationMs = activePlayer.getDuration();
        long posMs = activePlayer.getCurrentPosition();
        if (durationMs <= 4000L || posMs < 0L) return;

        int nextIdx = activePlayer.getNextMediaItemIndex();
        if (nextIdx == C.INDEX_UNSET) return;

        long maxSafeMs = Math.max(500L, Math.round(durationMs * 0.35));
        long targetMs = Math.min(Math.max(1000L, crossfadeDurationSec * 1000L), maxSafeMs);
        long remainingMs = durationMs - posMs;

        if (remainingMs <= targetMs && remainingMs > 40L) {
            startCrossfadeToIndex(nextIdx, remainingMs);
        }
    }

    @OptIn(markerClass = UnstableApi.class)
    private synchronized void startCrossfadeToIndex(int nextIndex, long effectiveFadeMs) {
        if (activePlayer == null || isCrossfading) return;
        int itemCount = activePlayer.getMediaItemCount();
        if (nextIndex < 0 || nextIndex >= itemCount) return;

        List<MediaItem> queueCopy = new ArrayList<>(itemCount);
        for (int i = 0; i < itemCount; i++) {
            queueCopy.add(activePlayer.getMediaItemAt(i));
        }

        boolean shuffle = activePlayer.getShuffleModeEnabled();
        int repeat = activePlayer.getRepeatMode();
        float speed = activePlayer.getPlaybackParameters().speed;

        ExoPlayer previous = activePlayer;
        // Demote current active player to outgoing without stealing audio focus
        previous.removeListener(activePlayerListener);
        previous.setAudioAttributes(
            new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build(),
            false
        );

        ExoPlayer incoming = outgoingPlayer;
        if (incoming == null) {
            incoming = createConfiguredPlayer(handleAudioFocus, pauseOnNoisy);
        } else {
            incoming.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build(),
                handleAudioFocus
            );
            incoming.setHandleAudioBecomingNoisy(pauseOnNoisy);
        }

        outgoingPlayer = previous;
        activePlayer = incoming;
        activePlayer.addListener(activePlayerListener);

        currentFadeInScalar = 0.0f;
        currentFadeOutScalar = 1.0f;
        isCrossfading = true;
        crossfadeStartedAtMs = System.currentTimeMillis();
        crossfadeTotalMs = Math.max(300L, effectiveFadeMs);

        activePlayer.setRepeatMode(repeat);
        activePlayer.setShuffleModeEnabled(shuffle);
        activePlayer.setPlaybackSpeed(speed);
        activePlayer.setMediaItems(queueCopy, nextIndex, 0L);
        updateCurrentTrackReplayGain();
        activePlayer.setVolume(0.0f);
        activePlayer.prepare();
        activePlayer.play();

        if (mediaSession != null) {
            mediaSession.setPlayer(activePlayer);
        }
        attachAudioEffects(activePlayer.getAudioSessionId());
        persistAndPushWidgetState(true);

        mainHandler.removeCallbacks(crossfadeStepRunnable);
        mainHandler.postDelayed(crossfadeStepRunnable, 25L);
    }

    private synchronized void finishCrossfadeTransition() {
        mainHandler.removeCallbacks(crossfadeStepRunnable);
        isCrossfading = false;
        currentFadeInScalar = 1.0f;
        currentFadeOutScalar = 0.0f;
        if (outgoingPlayer != null) {
            try {
                outgoingPlayer.pause();
                outgoingPlayer.clearMediaItems();
            } catch (Throwable ignored) {}
        }
        applyReplayGainToActivePlayer();
        if (activePlayer != null && activePlayer.isPlaying() && crossfadeEnabled) {
            mainHandler.removeCallbacks(crossfadeMonitorRunnable);
            mainHandler.postDelayed(crossfadeMonitorRunnable, 160L);
        }
    }

    private void updateCurrentTrackReplayGain() {
        if (activePlayer == null) {
            currentTrackGainLinear = 1.0;
            return;
        }
        currentTrackGainLinear = computeReplayGainLinearForItem(activePlayer.getCurrentMediaItem());
        applyReplayGainToActivePlayer();
    }

    private double computeReplayGainLinearForItem(@Nullable MediaItem item) {
        if (item == null || "off".equals(replayGainMode)) {
            return 1.0;
        }
        Bundle extras = item.mediaMetadata.extras;
        double selectedDb = Double.NaN;
        double selectedPeak = Double.NaN;

        if (extras != null) {
            if ("album".equals(replayGainMode)) {
                if (extras.containsKey("rg_album_gain")) {
                    selectedDb = extras.getDouble("rg_album_gain", Double.NaN);
                    selectedPeak = extras.getDouble("rg_album_peak", extras.getDouble("rg_track_peak", Double.NaN));
                } else if (extras.containsKey("rg_track_gain")) {
                    selectedDb = extras.getDouble("rg_track_gain", Double.NaN);
                    selectedPeak = extras.getDouble("rg_track_peak", Double.NaN);
                }
            } else {
                if (extras.containsKey("rg_track_gain")) {
                    selectedDb = extras.getDouble("rg_track_gain", Double.NaN);
                    selectedPeak = extras.getDouble("rg_track_peak", Double.NaN);
                } else if (extras.containsKey("rg_album_gain")) {
                    selectedDb = extras.getDouble("rg_album_gain", Double.NaN);
                    selectedPeak = extras.getDouble("rg_album_peak", Double.NaN);
                }
            }
        }

        if (Double.isNaN(selectedDb)) {
            if (!replayGainFallbackEnabled) {
                return 1.0;
            }
            String fmt = extras != null ? extras.getString("formatLabel", "") : "";
            double baseAtten = ("FLAC".equals(fmt) || "WAV".equals(fmt)) ? -2.0 : -1.5;
            selectedDb = Math.max(-10.0, Math.min(4.0, baseAtten + (replayGainFallbackTargetLufs - (-14.0))));
            selectedPeak = 0.98;
        }

        double combinedDb = selectedDb + replayGainPreampDb;
        double linear = Math.pow(10.0, combinedDb / 20.0);
        if (replayGainPreventClipping) {
            double safePeak = (!Double.isNaN(selectedPeak) && selectedPeak > 0.0) ? selectedPeak : 1.0;
            double maxSafe = 0.99 / safePeak;
            if (linear > maxSafe) {
                linear = maxSafe;
            }
        }
        return Math.max(0.05, Math.min(2.5, linear));
    }

    private void applyReplayGainToActivePlayer() {
        if (activePlayer == null) return;
        double fadeScalar = isCrossfading ? currentFadeInScalar : 1.0;
        double targetVol = Math.min(1.0, currentTrackGainLinear) * fadeScalar;
        activePlayer.setVolume((float) Math.max(0.0, Math.min(1.0, targetVol)));

        if (loudnessEnhancer != null) {
            try {
                if (currentTrackGainLinear > 1.01 && !isCrossfading) {
                    int gainMb = (int) Math.round(20.0 * Math.log10(currentTrackGainLinear) * 100.0);
                    loudnessEnhancer.setTargetGain(Math.max(0, Math.min(1200, gainMb)));
                    loudnessEnhancer.setEnabled(true);
                } else {
                    loudnessEnhancer.setTargetGain(0);
                    loudnessEnhancer.setEnabled(false);
                }
            } catch (Throwable ignored) {}
        }
    }

    private void persistAndPushWidgetState(boolean forceImmediate) {
        if (activePlayer == null) return;
        MediaItem item = activePlayer.getCurrentMediaItem();
        if (item == null) {
            CadenceWidgetState.savePlaybackSnapshot(this, "", "", "", "", "", "", false, 0L, 0L);
            CadenceWidgetState.updateWidgetsIfNeeded(this, forceImmediate);
            return;
        }
        MediaMetadata md = item.mediaMetadata;
        String artPath = md.extras != null ? md.extras.getString("artworkPath", "") : "";
        String formatLabel = md.extras != null ? md.extras.getString("formatLabel", "") : "";
        CadenceWidgetState.savePlaybackSnapshot(
            this,
            item.mediaId,
            md.title != null ? md.title.toString() : "Unknown Track",
            md.artist != null ? md.artist.toString() : "Unknown Artist",
            md.albumTitle != null ? md.albumTitle.toString() : "",
            formatLabel,
            artPath,
            activePlayer.isPlaying(),
            Math.max(0L, activePlayer.getCurrentPosition()),
            Math.max(0L, activePlayer.getDuration())
        );
        CadenceWidgetState.updateWidgetsIfNeeded(this, forceImmediate);
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        Player sessionPlayer = mediaSession != null ? mediaSession.getPlayer() : null;
        if (sessionPlayer == null || !sessionPlayer.getPlayWhenReady() || sessionPlayer.getMediaItemCount() == 0) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(sleepTimerRunnable);
        mainHandler.removeCallbacks(widgetTickerRunnable);
        mainHandler.removeCallbacks(crossfadeMonitorRunnable);
        mainHandler.removeCallbacks(crossfadeStepRunnable);
        mainHandler.removeCallbacks(headsetTapFlushRunnable);
        mainHandler.removeCallbacks(headsetLongPressRunnable);

        if (headsetReceiverRegistered) {
            try {
                unregisterReceiver(headsetConnectionReceiver);
            } catch (Throwable ignored) {}
            headsetReceiverRegistered = false;
        }

        releaseAudioEffects();
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        if (outgoingPlayer != null) {
            outgoingPlayer.release();
            outgoingPlayer = null;
        }
        if (activePlayer != null) {
            activePlayer.release();
            activePlayer = null;
        }
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.onDestroy();
    }

    private void loadAudioEffectsPreferences() {
        try {
            SharedPreferences prefs = getSharedPreferences(AUDIO_EFFECTS_PREFS, MODE_PRIVATE);
            eqEnabled = prefs.getBoolean(KEY_EQ_ENABLED, true);
            savedBassBoostStrength = (short) Math.max(0, Math.min(1000, prefs.getInt(KEY_BASS_STRENGTH, 0)));
            savedVirtualizerStrength = (short) Math.max(0, Math.min(1000, prefs.getInt(KEY_VIRT_STRENGTH, 0)));
            savedPlaybackSpeed = Math.max(0.5f, Math.min(2.0f, prefs.getFloat(KEY_PLAYBACK_SPEED, 1.0f)));

            String bandsCsv = prefs.getString(KEY_EQ_BANDS, "");
            if (bandsCsv != null && !bandsCsv.trim().isEmpty()) {
                String[] parts = bandsCsv.split(",");
                short[] parsed = new short[parts.length];
                for (int i = 0; i < parts.length; i++) {
                    try {
                        parsed[i] = (short) Math.max(-1500, Math.min(1500, Integer.parseInt(parts[i].trim())));
                    } catch (Throwable ignored) {
                        parsed[i] = 0;
                    }
                }
                if (parsed.length == 5) {
                    savedBandLevelsMb = parsed;
                } else if (parsed.length == 10) {
                    savedBandLevelsMb = new short[] {
                        parsed[1], parsed[3], parsed[5], parsed[7], parsed[8]
                    };
                } else {
                    short[] normalized = new short[5];
                    System.arraycopy(parsed, 0, normalized, 0, Math.min(parsed.length, 5));
                    savedBandLevelsMb = normalized;
                }
            }
        } catch (Throwable ignored) {}
    }

    private void saveAudioEffectsPreferences() {
        try {
            SharedPreferences.Editor ed = getSharedPreferences(AUDIO_EFFECTS_PREFS, MODE_PRIVATE).edit();
            ed.putBoolean(KEY_EQ_ENABLED, eqEnabled);
            ed.putInt(KEY_BASS_STRENGTH, savedBassBoostStrength);
            ed.putInt(KEY_VIRT_STRENGTH, savedVirtualizerStrength);
            ed.putFloat(KEY_PLAYBACK_SPEED, savedPlaybackSpeed);
            if (savedBandLevelsMb != null && savedBandLevelsMb.length > 0) {
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < savedBandLevelsMb.length; i++) {
                    if (i > 0) sb.append(',');
                    sb.append(savedBandLevelsMb[i]);
                }
                ed.putString(KEY_EQ_BANDS, sb.toString());
            }
            ed.apply();
        } catch (Throwable ignored) {}
    }

    private synchronized void reapplyAudioEffectsToHardware() {
        if (equalizer != null) {
            try {
                short numBands = equalizer.getNumberOfBands();
                short[] range = equalizer.getBandLevelRange();
                short minLvl = range != null && range.length >= 2 ? range[0] : -1200;
                short maxLvl = range != null && range.length >= 2 ? range[1] : 1200;
                if (savedBandLevelsMb == null || savedBandLevelsMb.length != numBands) {
                    short[] resized = new short[numBands];
                    if (savedBandLevelsMb != null) {
                        System.arraycopy(savedBandLevelsMb, 0, resized, 0, Math.min(savedBandLevelsMb.length, numBands));
                    }
                    savedBandLevelsMb = resized;
                }
                for (short b = 0; b < numBands; b++) {
                    short lvl = (short) Math.max(minLvl, Math.min(maxLvl, savedBandLevelsMb[b]));
                    equalizer.setBandLevel(b, lvl);
                }
                equalizer.setEnabled(eqEnabled);
            } catch (Throwable ignored) {}
        }

        if (bassBoost != null && safeBassSupported()) {
            try {
                bassBoost.setStrength(savedBassBoostStrength);
                bassBoost.setEnabled(eqEnabled && savedBassBoostStrength > 0);
            } catch (Throwable ignored) {}
        }
        if (virtualizer != null && safeVirtSupported()) {
            try {
                virtualizer.setStrength(savedVirtualizerStrength);
                virtualizer.setEnabled(eqEnabled && savedVirtualizerStrength > 0);
            } catch (Throwable ignored) {}
        }
    }

    private synchronized void attachAudioEffects(int audioSessionId) {
        if (audioSessionId == C.AUDIO_SESSION_ID_UNSET || audioSessionId == 0) {
            return;
        }
        if (audioSessionId == currentAudioSessionId && equalizer != null) {
            reapplyAudioEffectsToHardware();
            return;
        }
        releaseAudioEffects();
        currentAudioSessionId = audioSessionId;

        try {
            equalizer = new Equalizer(0, audioSessionId);
        } catch (Throwable ignored) {
            equalizer = null;
        }

        try {
            bassBoost = new BassBoost(0, audioSessionId);
        } catch (Throwable ignored) {
            bassBoost = null;
        }

        try {
            virtualizer = new Virtualizer(0, audioSessionId);
        } catch (Throwable ignored) {
            virtualizer = null;
        }

        reapplyAudioEffectsToHardware();

        try {
            loudnessEnhancer = new LoudnessEnhancer(audioSessionId);
            applyReplayGainToActivePlayer();
        } catch (Throwable ignored) {
            loudnessEnhancer = null;
        }
    }

    private synchronized void releaseAudioEffects() {
        if (equalizer != null) {
            try { equalizer.release(); } catch (Throwable ignored) {}
            equalizer = null;
        }
        if (bassBoost != null) {
            try { bassBoost.release(); } catch (Throwable ignored) {}
            bassBoost = null;
        }
        if (virtualizer != null) {
            try { virtualizer.release(); } catch (Throwable ignored) {}
            virtualizer = null;
        }
        if (loudnessEnhancer != null) {
            try { loudnessEnhancer.release(); } catch (Throwable ignored) {}
            loudnessEnhancer = null;
        }
        currentAudioSessionId = C.AUDIO_SESSION_ID_UNSET;
    }

    @Nullable
    public static CadencePlaybackService getInstance() {
        return activeInstance;
    }

    public synchronized JSObject getAudioEffectsSnapshot() {
        if (activePlayer != null) {
            attachAudioEffects(activePlayer.getAudioSessionId());
        }

        JSObject result = new JSObject();
        result.put("enabled", eqEnabled);

        boolean eqSupported = equalizer != null;
        result.put("equalizerSupported", eqSupported);

        short minLevelMb = -1200;
        short maxLevelMb = 1200;
        JSArray bandsArray = new JSArray();

        if (equalizer != null) {
            try {
                short[] range = equalizer.getBandLevelRange();
                if (range != null && range.length >= 2) {
                    minLevelMb = range[0];
                    maxLevelMb = range[1];
                }
                short numBands = equalizer.getNumberOfBands();
                for (short i = 0; i < numBands; i++) {
                    JSObject bandObj = new JSObject();
                    bandObj.put("index", (int) i);
                    bandObj.put("centerFreqHz", equalizer.getCenterFreq(i) / 1000);
                    short levelVal = (savedBandLevelsMb != null && i < savedBandLevelsMb.length)
                        ? savedBandLevelsMb[i]
                        : equalizer.getBandLevel(i);
                    bandObj.put("levelMb", (int) levelVal);
                    bandsArray.put(bandObj);
                }
            } catch (Throwable ignored) {}
        }

        if (bandsArray.length() == 0) {
            int[] fallbackFreqs = new int[] { 60, 230, 910, 3600, 14000 };
            for (int i = 0; i < fallbackFreqs.length; i++) {
                JSObject bandObj = new JSObject();
                bandObj.put("index", i);
                bandObj.put("centerFreqHz", fallbackFreqs[i]);
                short levelVal = (savedBandLevelsMb != null && i < savedBandLevelsMb.length)
                    ? savedBandLevelsMb[i]
                    : 0;
                bandObj.put("levelMb", (int) levelVal);
                bandsArray.put(bandObj);
            }
        }

        result.put("minLevelMb", (int) minLevelMb);
        result.put("maxLevelMb", (int) maxLevelMb);
        result.put("bands", bandsArray);

        boolean bassSupported = bassBoost != null && safeBassSupported();
        result.put("bassBoostSupported", bassSupported);
        result.put("bassBoostStrength", (int) savedBassBoostStrength);

        boolean virtSupported = virtualizer != null && safeVirtSupported();
        result.put("virtualizerSupported", virtSupported);
        result.put("virtualizerStrength", (int) savedVirtualizerStrength);

        return result;
    }

    private boolean safeBassSupported() {
        try {
            return bassBoost != null && bassBoost.getStrengthSupported();
        } catch (Throwable t) {
            return false;
        }
    }

    private boolean safeVirtSupported() {
        try {
            return virtualizer != null && virtualizer.getStrengthSupported();
        } catch (Throwable t) {
            return false;
        }
    }

    public synchronized void setEqEnabled(boolean enabled) {
        this.eqEnabled = enabled;
        saveAudioEffectsPreferences();
        reapplyAudioEffectsToHardware();
    }

    public synchronized void setEqBandLevel(int bandIndex, short levelMb) {
        if (bandIndex < 0) return;
        int maxBands = equalizer != null ? equalizer.getNumberOfBands() : 5;
        if (bandIndex >= maxBands) return;

        if (savedBandLevelsMb == null || savedBandLevelsMb.length < maxBands) {
            short[] resized = new short[maxBands];
            if (savedBandLevelsMb != null) {
                System.arraycopy(savedBandLevelsMb, 0, resized, 0, Math.min(savedBandLevelsMb.length, maxBands));
            }
            savedBandLevelsMb = resized;
        }

        short minLvl = -1200;
        short maxLvl = 1200;
        if (equalizer != null) {
            try {
                short[] range = equalizer.getBandLevelRange();
                if (range != null && range.length >= 2) {
                    minLvl = range[0];
                    maxLvl = range[1];
                }
            } catch (Throwable ignored) {}
        }

        short clamped = (short) Math.max(minLvl, Math.min(maxLvl, levelMb));
        savedBandLevelsMb[bandIndex] = clamped;
        if (equalizer != null) {
            try {
                equalizer.setBandLevel((short) bandIndex, clamped);
                equalizer.setEnabled(eqEnabled);
            } catch (Throwable ignored) {}
        }
        saveAudioEffectsPreferences();
    }

    public synchronized void setBassBoostStrength(short strength) {
        short clamped = (short) Math.max(0, Math.min(1000, strength));
        savedBassBoostStrength = clamped;
        saveAudioEffectsPreferences();
        if (bassBoost != null && safeBassSupported()) {
            try {
                bassBoost.setStrength(clamped);
                bassBoost.setEnabled(eqEnabled && clamped > 0);
            } catch (Throwable ignored) {}
        }
    }

    public synchronized void setVirtualizerStrength(short strength) {
        short clamped = (short) Math.max(0, Math.min(1000, strength));
        savedVirtualizerStrength = clamped;
        saveAudioEffectsPreferences();
        if (virtualizer != null && safeVirtSupported()) {
            try {
                virtualizer.setStrength(clamped);
                virtualizer.setEnabled(eqEnabled && clamped > 0);
            } catch (Throwable ignored) {}
        }
    }

    public void setSavedPlaybackSpeed(float speed) {
        this.savedPlaybackSpeed = Math.max(0.5f, Math.min(2.0f, speed));
        saveAudioEffectsPreferences();
    }

    public float getSavedPlaybackSpeed() {
        return savedPlaybackSpeed;
    }

    public void scheduleSleepTimer(long delayMs) {
        mainHandler.removeCallbacks(sleepTimerRunnable);
        if (delayMs <= 0L) {
            sleepTimerEndAtMs = 0L;
            return;
        }
        sleepTimerEndAtMs = System.currentTimeMillis() + delayMs;
        mainHandler.postDelayed(sleepTimerRunnable, delayMs);
    }

    public void cancelSleepTimer() {
        mainHandler.removeCallbacks(sleepTimerRunnable);
        sleepTimerEndAtMs = 0L;
    }

    public long getSleepTimerEndAtMs() {
        if (sleepTimerEndAtMs > 0 && sleepTimerEndAtMs <= System.currentTimeMillis()) {
            sleepTimerEndAtMs = 0L;
        }
        return sleepTimerEndAtMs;
    }

    public void setPauseOnNoisy(boolean enabled) {
        this.pauseOnNoisy = enabled;
        mainHandler.post(() -> {
            if (activePlayer != null) {
                activePlayer.setHandleAudioBecomingNoisy(enabled);
            }
        });
    }

    public void setAudioFocusEnabled(boolean handleFocus) {
        this.handleAudioFocus = handleFocus;
        mainHandler.post(() -> {
            if (activePlayer != null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build();
                activePlayer.setAudioAttributes(attrs, handleFocus);
            }
        });
    }

    public void setCrossfadeSettings(boolean enabled, int durationSec, boolean gapless) {
        mainHandler.post(() -> {
            this.crossfadeEnabled = enabled;
            this.crossfadeDurationSec = Math.max(1, Math.min(12, durationSec));
            this.gaplessPlayback = gapless;
            if (!enabled) {
                cancelCrossfade();
            } else if (activePlayer != null && activePlayer.isPlaying()) {
                mainHandler.removeCallbacks(crossfadeMonitorRunnable);
                mainHandler.postDelayed(crossfadeMonitorRunnable, 160L);
            }
        });
    }

    public void setReplayGainSettings(
        String mode,
        float preampDb,
        boolean preventClipping,
        boolean fallbackEnabled,
        float fallbackTargetLufs
    ) {
        mainHandler.post(() -> {
            this.replayGainMode = ("track".equals(mode) || "album".equals(mode)) ? mode : "off";
            this.replayGainPreampDb = Math.max(-12.0f, Math.min(12.0f, preampDb));
            this.replayGainPreventClipping = preventClipping;
            this.replayGainFallbackEnabled = fallbackEnabled;
            this.replayGainFallbackTargetLufs = Math.max(-23.0f, Math.min(-9.0f, fallbackTargetLufs));
            updateCurrentTrackReplayGain();
        });
    }

    public void setHeadsetButtonConfig(
        String singlePress,
        String doublePress,
        String triplePress,
        String longPress,
        long multiTapWindowMs,
        boolean pauseOnDisconnect,
        boolean reconnectResume
    ) {
        mainHandler.post(() -> {
            this.hsSinglePress = singlePress != null ? singlePress : "play_pause";
            this.hsDoublePress = doublePress != null ? doublePress : "next";
            this.hsTriplePress = triplePress != null ? triplePress : "previous";
            this.hsLongPress = longPress != null ? longPress : "toggle_favorite";
            this.hsMultiTapWindowMs = Math.max(250L, Math.min(650L, multiTapWindowMs));
            this.resumeOnReconnect = reconnectResume;
            setPauseOnNoisy(pauseOnDisconnect);
        });
    }
}
