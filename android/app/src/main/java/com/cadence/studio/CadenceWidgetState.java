package com.cadence.studio;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.RectF;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;
import androidx.annotation.Nullable;
import java.io.File;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public final class CadenceWidgetState {

    public static final String PREFS_NAME = "cadence_widget_state_v1";
    public static final String KEY_TRACK_ID = "track_id";
    public static final String KEY_TITLE = "title";
    public static final String KEY_ARTIST = "artist";
    public static final String KEY_ALBUM = "album";
    public static final String KEY_ARTWORK_PATH = "artwork_path";
    public static final String KEY_IS_PLAYING = "is_playing";
    public static final String KEY_POSITION_MS = "position_ms";
    public static final String KEY_DURATION_MS = "duration_ms";
    public static final String KEY_FAVORITE_IDS = "favorite_ids";
    public static final String KEY_LAST_QUEUE_JSON = "last_queue_json";
    public static final String KEY_LAST_INDEX = "last_index";

    public static final String ACTION_WIDGET_PLAY_PAUSE = "com.cadence.studio.ACTION_WIDGET_PLAY_PAUSE";
    public static final String ACTION_WIDGET_NEXT = "com.cadence.studio.ACTION_WIDGET_NEXT";
    public static final String ACTION_WIDGET_PREV = "com.cadence.studio.ACTION_WIDGET_PREV";
    public static final String ACTION_WIDGET_TOGGLE_FAV = "com.cadence.studio.ACTION_WIDGET_TOGGLE_FAV";

    private static final long PROGRESS_THROTTLE_MS = 1800L;
    private static long lastWidgetUpdateAtMs = 0L;
    private static String lastRenderedTrackId = "";
    private static boolean lastRenderedPlaying = false;
    private static boolean lastRenderedFav = false;

    private CadenceWidgetState() {}

    public static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void savePlaybackSnapshot(
        Context context,
        String trackId,
        String title,
        String artist,
        String album,
        String artworkPath,
        boolean isPlaying,
        long positionMs,
        long durationMs
    ) {
        prefs(context).edit()
            .putString(KEY_TRACK_ID, trackId != null ? trackId : "")
            .putString(KEY_TITLE, title != null && !title.isEmpty() ? title : "")
            .putString(KEY_ARTIST, artist != null && !artist.isEmpty() ? artist : "")
            .putString(KEY_ALBUM, album != null ? album : "")
            .putString(KEY_ARTWORK_PATH, artworkPath != null ? artworkPath : "")
            .putBoolean(KEY_IS_PLAYING, isPlaying)
            .putLong(KEY_POSITION_MS, Math.max(0L, positionMs))
            .putLong(KEY_DURATION_MS, Math.max(0L, durationMs))
            .apply();
    }

    public static void saveLastQueueSnapshot(Context context, String queueJson, int currentIndex) {
        prefs(context).edit()
            .putString(KEY_LAST_QUEUE_JSON, queueJson != null ? queueJson : "[]")
            .putInt(KEY_LAST_INDEX, Math.max(0, currentIndex))
            .apply();
    }

    public static void saveFavoriteIds(Context context, Set<String> favoriteIds) {
        prefs(context).edit()
            .putStringSet(KEY_FAVORITE_IDS, new HashSet<>(favoriteIds))
            .apply();
    }

    public static boolean isFavorite(Context context, String trackId) {
        if (trackId == null || trackId.isEmpty()) return false;
        Set<String> favs = prefs(context).getStringSet(KEY_FAVORITE_IDS, null);
        return favs != null && favs.contains(trackId);
    }

    public static boolean toggleFavorite(Context context, String trackId) {
        if (trackId == null || trackId.isEmpty()) return false;
        SharedPreferences p = prefs(context);
        Set<String> current = p.getStringSet(KEY_FAVORITE_IDS, null);
        Set<String> next = current != null ? new HashSet<>(current) : new HashSet<>();
        boolean nowFav;
        if (next.contains(trackId)) {
            next.remove(trackId);
            nowFav = false;
        } else {
            next.add(trackId);
            nowFav = true;
        }
        p.edit().putStringSet(KEY_FAVORITE_IDS, next).apply();
        return nowFav;
    }

    public static void updateWidgetsIfNeeded(Context context, boolean forceImmediate) {
        SharedPreferences p = prefs(context);
        String trackId = p.getString(KEY_TRACK_ID, "");
        boolean isPlaying = p.getBoolean(KEY_IS_PLAYING, false);
        boolean isFav = isFavorite(context, trackId);
        long now = System.currentTimeMillis();

        boolean stateTransition =
            !trackId.equals(lastRenderedTrackId) ||
            isPlaying != lastRenderedPlaying ||
            isFav != lastRenderedFav;

        if (!forceImmediate && !stateTransition && (now - lastWidgetUpdateAtMs) < PROGRESS_THROTTLE_MS) {
            return;
        }

        lastWidgetUpdateAtMs = now;
        lastRenderedTrackId = trackId;
        lastRenderedPlaying = isPlaying;
        lastRenderedFav = isFav;
        pushAllWidgets(context);
    }

    public static void pushAllWidgets(Context context) {
        Context appCtx = context.getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(appCtx);
        if (mgr == null) return;

        int[] compactIds = mgr.getAppWidgetIds(new ComponentName(appCtx, CadenceCompactWidgetProvider.class));
        if (compactIds != null && compactIds.length > 0) {
            RemoteViews compactViews = buildCompactViews(appCtx);
            mgr.updateAppWidget(compactIds, compactViews);
        }

        int[] expandedIds = mgr.getAppWidgetIds(new ComponentName(appCtx, CadenceExpandedWidgetProvider.class));
        if (expandedIds != null && expandedIds.length > 0) {
            RemoteViews expandedViews = buildExpandedViews(appCtx);
            mgr.updateAppWidget(expandedIds, expandedViews);
        }
    }

    public static RemoteViews buildCompactViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_cadence_compact);
        applyCommonWidgetContent(context, views, false);
        return views;
    }

    public static RemoteViews buildExpandedViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_cadence_expanded);
        applyCommonWidgetContent(context, views, true);
        return views;
    }

    private static void applyCommonWidgetContent(Context context, RemoteViews views, boolean expanded) {
        SharedPreferences p = prefs(context);
        String trackId = p.getString(KEY_TRACK_ID, "");
        String title = p.getString(KEY_TITLE, "");
        String artist = p.getString(KEY_ARTIST, "");
        String artworkPath = p.getString(KEY_ARTWORK_PATH, "");
        boolean isPlaying = p.getBoolean(KEY_IS_PLAYING, false);
        long positionMs = p.getLong(KEY_POSITION_MS, 0L);
        long durationMs = p.getLong(KEY_DURATION_MS, 0L);

        views.setTextViewText(
            R.id.widget_title,
            title.isEmpty() ? context.getString(R.string.widget_idle_title) : title
        );
        views.setTextViewText(
            R.id.widget_artist,
            artist.isEmpty() ? context.getString(R.string.widget_idle_subtitle) : artist
        );

        views.setImageViewResource(
            R.id.widget_btn_play_pause,
            isPlaying ? R.drawable.ic_cadence_pause : R.drawable.ic_cadence_play
        );

        Bitmap artBitmap = loadRoundedArtworkBitmap(artworkPath, expanded ? 192 : 144);
        if (artBitmap != null) {
            views.setImageViewBitmap(R.id.widget_artwork, artBitmap);
        } else {
            views.setImageViewResource(R.id.widget_artwork, R.drawable.ic_cadence_music_note);
        }

        PendingIntent openAppPi = createLaunchAppPendingIntent(context);
        views.setOnClickPendingIntent(R.id.widget_artwork, openAppPi);
        views.setOnClickPendingIntent(R.id.widget_meta_container, openAppPi);

        views.setOnClickPendingIntent(
            R.id.widget_btn_play_pause,
            createServiceActionPendingIntent(context, ACTION_WIDGET_PLAY_PAUSE, 101)
        );
        views.setOnClickPendingIntent(
            R.id.widget_btn_prev,
            createServiceActionPendingIntent(context, ACTION_WIDGET_PREV, 102)
        );
        views.setOnClickPendingIntent(
            R.id.widget_btn_next,
            createServiceActionPendingIntent(context, ACTION_WIDGET_NEXT, 103)
        );

        if (expanded) {
            int progress = durationMs > 0
                ? (int) Math.max(0L, Math.min(1000L, (positionMs * 1000L) / durationMs))
                : 0;
            views.setProgressBar(R.id.widget_progress, 1000, progress, false);
            views.setTextViewText(
                R.id.widget_time,
                formatMs(positionMs) + " / " + formatMs(durationMs)
            );
            boolean isFav = isFavorite(context, trackId);
            views.setImageViewResource(
                R.id.widget_btn_favorite,
                isFav ? R.drawable.ic_cadence_heart_filled : R.drawable.ic_cadence_heart_outline
            );
            views.setViewVisibility(
                R.id.widget_btn_favorite,
                trackId.isEmpty() ? View.INVISIBLE : View.VISIBLE
            );
            views.setOnClickPendingIntent(
                R.id.widget_btn_favorite,
                createServiceActionPendingIntent(context, ACTION_WIDGET_TOGGLE_FAV, 104)
            );
        }
    }

    private static PendingIntent createLaunchAppPendingIntent(Context context) {
        Intent launch = new Intent(context, MainActivity.class);
        launch.setAction(Intent.ACTION_MAIN);
        launch.addCategory(Intent.CATEGORY_LAUNCHER);
        launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(
            context,
            100,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static PendingIntent createServiceActionPendingIntent(
        Context context,
        String action,
        int requestCode
    ) {
        Intent intent = new Intent(context, CadencePlaybackService.class);
        intent.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(context, requestCode, intent, flags);
        }
        return PendingIntent.getService(context, requestCode, intent, flags);
    }

    @Nullable
    private static Bitmap loadRoundedArtworkBitmap(String artworkPath, int targetPx) {
        if (artworkPath == null || artworkPath.isEmpty()) return null;
        File f = new File(artworkPath);
        if (!f.exists() || !f.isFile() || f.length() == 0) return null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(artworkPath, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int sample = 1;
            while (bounds.outWidth / sample > targetPx || bounds.outHeight / sample > targetPx) {
                sample *= 2;
            }
            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = sample;
            Bitmap raw = BitmapFactory.decodeFile(artworkPath, decodeOpts);
            if (raw == null) return null;

            Bitmap scaled = Bitmap.createScaledBitmap(raw, targetPx, targetPx, true);
            if (scaled != raw) raw.recycle();

            Bitmap output = Bitmap.createBitmap(targetPx, targetPx, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(output);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            Rect rect = new Rect(0, 0, targetPx, targetPx);
            RectF rectF = new RectF(rect);
            float radius = targetPx * 0.14f;
            canvas.drawRoundRect(rectF, radius, radius, paint);
            paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
            canvas.drawBitmap(scaled, rect, rect, paint);
            scaled.recycle();
            return output;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static String formatMs(long ms) {
        long sec = Math.max(0L, ms / 1000L);
        long mins = sec / 60L;
        long rem = sec % 60L;
        return String.format(Locale.US, "%d:%02d", mins, rem);
    }
}
