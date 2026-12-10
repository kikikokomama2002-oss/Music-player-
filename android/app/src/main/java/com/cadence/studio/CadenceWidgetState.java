package com.cadence.studio;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Build;
import android.os.Bundle;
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
    public static final String KEY_FORMAT = "format_label";
    public static final String KEY_ARTWORK_PATH = "artwork_path";
    public static final String KEY_IS_PLAYING = "is_playing";
    public static final String KEY_POSITION_MS = "position_ms";
    public static final String KEY_DURATION_MS = "duration_ms";
    public static final String KEY_FAVORITE_IDS = "favorite_ids";
    public static final String KEY_LAST_QUEUE_JSON = "last_queue_json";
    public static final String KEY_LAST_INDEX = "last_index";

    public static final String KEY_THEME_PREF = "widget_theme_pref"; // "system" | "dark" | "light"
    public static final String KEY_ACCENT_HEX = "widget_accent_hex";
    public static final String KEY_ACCENT_INK_HEX = "widget_accent_ink_hex";
    public static final String KEY_ACCENT_CONTRAST_HEX = "widget_accent_contrast_hex";

    public static final String ACTION_WIDGET_PLAY_PAUSE = "com.cadence.studio.ACTION_WIDGET_PLAY_PAUSE";
    public static final String ACTION_WIDGET_NEXT = "com.cadence.studio.ACTION_WIDGET_NEXT";
    public static final String ACTION_WIDGET_PREV = "com.cadence.studio.ACTION_WIDGET_PREV";
    public static final String ACTION_WIDGET_TOGGLE_FAV = "com.cadence.studio.ACTION_WIDGET_TOGGLE_FAV";

    private static final long PROGRESS_THROTTLE_MS = 1500L;
    private static long lastWidgetUpdateAtMs = 0L;
    private static String lastRenderedTrackId = "";
    private static boolean lastRenderedPlaying = false;
    private static boolean lastRenderedFav = false;
    private static String lastRenderedThemeKey = "";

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
        String formatLabel,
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
            .putString(KEY_FORMAT, formatLabel != null ? formatLabel : "")
            .putString(KEY_ARTWORK_PATH, artworkPath != null ? artworkPath : "")
            .putBoolean(KEY_IS_PLAYING, isPlaying)
            .putLong(KEY_POSITION_MS, Math.max(0L, positionMs))
            .putLong(KEY_DURATION_MS, Math.max(0L, durationMs))
            .apply();
    }

    public static void saveWidgetAppearance(
        Context context,
        String themePref,
        String accentHex,
        String accentInkHex,
        String accentContrastHex
    ) {
        String safeTheme = ("dark".equals(themePref) || "light".equals(themePref)) ? themePref : "system";
        prefs(context).edit()
            .putString(KEY_THEME_PREF, safeTheme)
            .putString(KEY_ACCENT_HEX, accentHex != null ? accentHex : "")
            .putString(KEY_ACCENT_INK_HEX, accentInkHex != null ? accentInkHex : "")
            .putString(KEY_ACCENT_CONTRAST_HEX, accentContrastHex != null ? accentContrastHex : "")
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
        String themeKey = p.getString(KEY_THEME_PREF, "system") + "|" + p.getString(KEY_ACCENT_HEX, "");
        long now = System.currentTimeMillis();

        boolean stateTransition =
            !trackId.equals(lastRenderedTrackId) ||
            isPlaying != lastRenderedPlaying ||
            isFav != lastRenderedFav ||
            !themeKey.equals(lastRenderedThemeKey);

        if (!forceImmediate && !stateTransition && (now - lastWidgetUpdateAtMs) < PROGRESS_THROTTLE_MS) {
            return;
        }

        lastWidgetUpdateAtMs = now;
        lastRenderedTrackId = trackId;
        lastRenderedPlaying = isPlaying;
        lastRenderedFav = isFav;
        lastRenderedThemeKey = themeKey;
        pushAllWidgets(context);
    }

    public static void pushAllWidgets(Context context) {
        Context appCtx = context.getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(appCtx);
        if (mgr == null) return;

        int[] compactIds = mgr.getAppWidgetIds(new ComponentName(appCtx, CadenceCompactWidgetProvider.class));
        if (compactIds != null) {
            for (int id : compactIds) {
                Bundle opts = mgr.getAppWidgetOptions(id);
                mgr.updateAppWidget(id, buildCompactViews(appCtx, opts));
            }
        }

        int[] expandedIds = mgr.getAppWidgetIds(new ComponentName(appCtx, CadenceExpandedWidgetProvider.class));
        if (expandedIds != null) {
            for (int id : expandedIds) {
                Bundle opts = mgr.getAppWidgetOptions(id);
                mgr.updateAppWidget(id, buildExpandedViews(appCtx, opts));
            }
        }
    }

    public static RemoteViews buildCompactViews(Context context) {
        return buildCompactViews(context, null);
    }

    public static RemoteViews buildCompactViews(Context context, @Nullable Bundle options) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_cadence_compact);
        applyCommonWidgetContent(context, views, false, options);
        return views;
    }

    public static RemoteViews buildExpandedViews(Context context) {
        return buildExpandedViews(context, null);
    }

    public static RemoteViews buildExpandedViews(Context context, @Nullable Bundle options) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_cadence_expanded);
        applyCommonWidgetContent(context, views, true, options);
        return views;
    }

    private static boolean resolveIsDarkTheme(Context context, String themePref) {
        if ("dark".equals(themePref)) return true;
        if ("light".equals(themePref)) return false;
        int nightMask = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMask != Configuration.UI_MODE_NIGHT_NO;
    }

    private static int parseColorSafe(@Nullable String hex, int fallback) {
        if (hex == null || hex.trim().isEmpty()) return fallback;
        try {
            return Color.parseColor(hex.trim());
        } catch (IllegalArgumentException ignored) {
            return fallback;
        }
    }

    private static void applyCommonWidgetContent(
        Context context,
        RemoteViews views,
        boolean expanded,
        @Nullable Bundle options
    ) {
        SharedPreferences p = prefs(context);
        String trackId = p.getString(KEY_TRACK_ID, "");
        String title = p.getString(KEY_TITLE, "");
        String artist = p.getString(KEY_ARTIST, "");
        String album = p.getString(KEY_ALBUM, "");
        String formatLabel = p.getString(KEY_FORMAT, "");
        String artworkPath = p.getString(KEY_ARTWORK_PATH, "");
        boolean isPlaying = p.getBoolean(KEY_IS_PLAYING, false);
        long positionMs = p.getLong(KEY_POSITION_MS, 0L);
        long durationMs = p.getLong(KEY_DURATION_MS, 0L);

        String themePref = p.getString(KEY_THEME_PREF, "system");
        boolean isDark = resolveIsDarkTheme(context, themePref);

        int defaultAccentFill = Color.parseColor(isDark ? "#F4F4F7" : "#18181B");
        int defaultAccentContrast = Color.parseColor(isDark ? "#111114" : "#FFFFFF");
        int defaultAccentInk = Color.parseColor(isDark ? "#F4F4F7" : "#18181B");

        int accentFillColor = parseColorSafe(p.getString(KEY_ACCENT_HEX, ""), defaultAccentFill);
        int accentContrastColor = parseColorSafe(p.getString(KEY_ACCENT_CONTRAST_HEX, ""), defaultAccentContrast);
        int accentInkColor = parseColorSafe(p.getString(KEY_ACCENT_INK_HEX, ""), defaultAccentInk);

        int textPrimary = Color.parseColor(isDark ? "#F4F4F7" : "#111114");
        int textSecondary = Color.parseColor(isDark ? "#A1A1AE" : "#5C5C66");
        int textMuted = Color.parseColor(isDark ? "#7E7E8B" : "#747480");
        int iconPrimary = Color.parseColor(isDark ? "#F4F4F7" : "#18181B");
        int iconMuted = Color.parseColor(isDark ? "#91919E" : "#6E6E78");
        int progressTrackBg = Color.parseColor(isDark ? "#2B2B36" : "#DEDEE7");

        // Apply adaptive card surface & typography colors
        int rootId = expanded ? R.id.widget_expanded_root : R.id.widget_compact_root;
        views.setInt(
            rootId,
            "setBackgroundResource",
            isDark ? R.drawable.widget_surface_dark : R.drawable.widget_surface_light
        );

        String eyebrowText;
        if (trackId.isEmpty() && title.isEmpty()) {
            eyebrowText = expanded ? "CADENCE STUDIO" : "CADENCE";
        } else {
            String stateWord = isPlaying ? "PLAYING" : "PAUSED";
            if (expanded && !formatLabel.isEmpty()) {
                eyebrowText = stateWord + " · " + formatLabel.toUpperCase(Locale.US);
            } else {
                eyebrowText = stateWord;
            }
        }
        views.setTextViewText(R.id.widget_eyebrow, eyebrowText);
        views.setTextColor(R.id.widget_eyebrow, isPlaying ? accentInkColor : textMuted);
        views.setInt(R.id.widget_status_dot, "setColorFilter", isPlaying ? accentInkColor : textMuted);

        views.setTextViewText(
            R.id.widget_title,
            title.isEmpty() ? context.getString(R.string.widget_idle_title) : title
        );
        views.setTextColor(R.id.widget_title, textPrimary);

        String subtitle;
        if (artist.isEmpty()) {
            subtitle = context.getString(R.string.widget_idle_subtitle);
        } else if (
            expanded &&
            !album.isEmpty() &&
            !"Unknown Album".equalsIgnoreCase(album) &&
            !"Local Imports".equalsIgnoreCase(album)
        ) {
            subtitle = artist + " · " + album;
        } else {
            subtitle = artist;
        }
        views.setTextViewText(R.id.widget_artist, subtitle);
        views.setTextColor(R.id.widget_artist, textSecondary);

        // Transport icon styling & dynamic accent Play button
        views.setImageViewResource(
            R.id.widget_btn_play_pause,
            isPlaying ? R.drawable.ic_cadence_pause : R.drawable.ic_cadence_play
        );
        views.setInt(R.id.widget_play_btn_bg, "setColorFilter", accentFillColor);
        views.setInt(R.id.widget_btn_play_pause, "setColorFilter", accentContrastColor);
        views.setInt(R.id.widget_btn_prev, "setColorFilter", iconPrimary);
        views.setInt(R.id.widget_btn_next, "setColorFilter", iconPrimary);

        // Crisp center-cropped rounded artwork or bespoke studio emblem tile
        int artPx = expanded ? 224 : 176;
        Bitmap artBitmap = loadRoundedArtworkBitmap(artworkPath, artPx, isDark);
        if (artBitmap == null) {
            artBitmap = buildFallbackArtworkBitmap(artPx, isDark, accentInkColor);
        }
        views.setInt(R.id.widget_artwork, "setBackgroundResource", 0);
        views.setImageViewBitmap(R.id.widget_artwork, artBitmap);

        // Launch intents (tap card/artwork/meta to open Cadence Studio)
        PendingIntent openAppPi = createLaunchAppPendingIntent(context);
        views.setOnClickPendingIntent(rootId, openAppPi);
        views.setOnClickPendingIntent(R.id.widget_artwork, openAppPi);
        views.setOnClickPendingIntent(R.id.widget_meta_container, openAppPi);

        // Transport controls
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

        int minWidthDp = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;
        int minHeightDp = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) : 0;
        int progress = durationMs > 0
            ? (int) Math.max(0L, Math.min(1000L, (positionMs * 1000L) / durationMs))
            : 0;

        if (expanded) {
            views.setInt(
                R.id.widget_transport_deck,
                "setBackgroundResource",
                isDark ? R.drawable.widget_transport_deck_dark : R.drawable.widget_transport_deck_light
            );
            views.setViewVisibility(
                R.id.widget_eyebrow_row,
                (minHeightDp > 0 && minHeightDp < 130) ? View.GONE : View.VISIBLE
            );

            views.setProgressBar(R.id.widget_progress, 1000, progress, false);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                views.setColorStateList(
                    R.id.widget_progress,
                    "setProgressTintList",
                    ColorStateList.valueOf(accentFillColor)
                );
                views.setColorStateList(
                    R.id.widget_progress,
                    "setProgressBackgroundTintList",
                    ColorStateList.valueOf(progressTrackBg)
                );
            }

            views.setTextViewText(R.id.widget_time_elapsed, formatMs(positionMs));
            views.setTextColor(R.id.widget_time_elapsed, textMuted);
            views.setTextViewText(R.id.widget_time, formatMs(durationMs));
            views.setTextColor(R.id.widget_time, textMuted);

            boolean isFav = isFavorite(context, trackId);
            views.setImageViewResource(
                R.id.widget_btn_favorite,
                isFav ? R.drawable.ic_cadence_heart_filled : R.drawable.ic_cadence_heart_outline
            );
            views.setInt(
                R.id.widget_btn_favorite,
                "setColorFilter",
                isFav ? accentInkColor : iconMuted
            );
            views.setViewVisibility(
                R.id.widget_btn_favorite,
                trackId.isEmpty() ? View.INVISIBLE : View.VISIBLE
            );
            views.setOnClickPendingIntent(
                R.id.widget_btn_favorite,
                createServiceActionPendingIntent(context, ACTION_WIDGET_TOGGLE_FAV, 104)
            );
        } else {
            boolean showPrev = minWidthDp == 0 || minWidthDp >= 210;
            views.setViewVisibility(R.id.widget_btn_prev, showPrev ? View.VISIBLE : View.GONE);

            boolean showEyebrow = minHeightDp == 0 || minHeightDp >= 54;
            views.setViewVisibility(
                R.id.widget_compact_eyebrow_row,
                showEyebrow ? View.VISIBLE : View.GONE
            );

            boolean showCompactProgress = minHeightDp >= 96;
            views.setViewVisibility(
                R.id.widget_compact_progress,
                showCompactProgress ? View.VISIBLE : View.GONE
            );
            if (showCompactProgress) {
                views.setProgressBar(R.id.widget_compact_progress, 1000, progress, false);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    views.setColorStateList(
                        R.id.widget_compact_progress,
                        "setProgressTintList",
                        ColorStateList.valueOf(accentFillColor)
                    );
                    views.setColorStateList(
                        R.id.widget_compact_progress,
                        "setProgressBackgroundTintList",
                        ColorStateList.valueOf(progressTrackBg)
                    );
                }
            }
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
    private static Bitmap loadRoundedArtworkBitmap(String artworkPath, int targetPx, boolean isDark) {
        if (artworkPath == null || artworkPath.isEmpty()) return null;
        File f = new File(artworkPath);
        if (!f.exists() || !f.isFile() || f.length() == 0) return null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(artworkPath, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int sample = 1;
            while (Math.min(bounds.outWidth, bounds.outHeight) / (sample * 2) >= targetPx) {
                sample *= 2;
            }
            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = sample;
            Bitmap raw = BitmapFactory.decodeFile(artworkPath, decodeOpts);
            if (raw == null) return null;

            // True center-crop into target square so rectangular cover art never stretches
            int rw = raw.getWidth();
            int rh = raw.getHeight();
            int sq = Math.min(rw, rh);
            int srcLeft = Math.max(0, (rw - sq) / 2);
            int srcTop = Math.max(0, (rh - sq) / 2);
            Rect srcRect = new Rect(srcLeft, srcTop, srcLeft + sq, srcTop + sq);

            Bitmap output = Bitmap.createBitmap(targetPx, targetPx, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(output);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            Rect dstRect = new Rect(0, 0, targetPx, targetPx);
            RectF dstRectF = new RectF(dstRect);
            float radius = targetPx * 0.19f;

            canvas.drawRoundRect(dstRectF, radius, radius, paint);
            paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
            canvas.drawBitmap(raw, srcRect, dstRect, paint);
            raw.recycle();

            // Subtle inner hairline frame so dark covers don't melt into dark cards
            paint.setXfermode(null);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(Math.max(1.5f, targetPx * 0.014f));
            paint.setColor(isDark ? Color.argb(38, 255, 255, 255) : Color.argb(26, 0, 0, 0));
            float inset = paint.getStrokeWidth() * 0.5f;
            canvas.drawRoundRect(
                new RectF(inset, inset, targetPx - inset, targetPx - inset),
                Math.max(2f, radius - inset),
                Math.max(2f, radius - inset),
                paint
            );
            return output;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static Bitmap buildFallbackArtworkBitmap(int targetPx, boolean isDark, int accentColor) {
        Bitmap output = Bitmap.createBitmap(targetPx, targetPx, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(output);
        float radius = targetPx * 0.19f;
        RectF bounds = new RectF(0, 0, targetPx, targetPx);

        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        bgPaint.setShader(new LinearGradient(
            0f,
            0f,
            targetPx,
            targetPx,
            isDark ? Color.parseColor("#24242E") : Color.parseColor("#EFEFF5"),
            isDark ? Color.parseColor("#16161C") : Color.parseColor("#E0E0EA"),
            Shader.TileMode.CLAMP
        ));
        canvas.drawRoundRect(bounds, radius, radius, bgPaint);

        // Subtle concentric studio vinyl rings
        float cx = targetPx * 0.5f;
        float cy = targetPx * 0.5f;
        Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        ringPaint.setStyle(Paint.Style.STROKE);
        ringPaint.setStrokeWidth(Math.max(1.2f, targetPx * 0.012f));
        ringPaint.setColor(isDark ? Color.argb(34, 255, 255, 255) : Color.argb(26, 17, 17, 20));
        canvas.drawCircle(cx, cy, targetPx * 0.34f, ringPaint);
        canvas.drawCircle(cx, cy, targetPx * 0.22f, ringPaint);

        // Centered Cadence tri-bar waveform emblem
        Paint barPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        barPaint.setColor(accentColor);
        barPaint.setAlpha(220);
        float barW = Math.max(3f, targetPx * 0.055f);
        float gap = barW * 1.15f;
        float[] heights = new float[] { targetPx * 0.16f, targetPx * 0.28f, targetPx * 0.20f };
        for (int i = 0; i < 3; i++) {
            float bx = cx + (i - 1) * (barW + gap) - barW * 0.5f;
            float bh = heights[i];
            RectF barRect = new RectF(bx, cy - bh * 0.5f, bx + barW, cy + bh * 0.5f);
            canvas.drawRoundRect(barRect, barW * 0.5f, barW * 0.5f, barPaint);
        }

        // Crisp hairline border
        Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        borderPaint.setStyle(Paint.Style.STROKE);
        borderPaint.setStrokeWidth(Math.max(1.5f, targetPx * 0.014f));
        borderPaint.setColor(isDark ? Color.argb(36, 255, 255, 255) : Color.argb(28, 0, 0, 0));
        float inset = borderPaint.getStrokeWidth() * 0.5f;
        canvas.drawRoundRect(
            new RectF(inset, inset, targetPx - inset, targetPx - inset),
            Math.max(2f, radius - inset),
            Math.max(2f, radius - inset),
            borderPaint
        );
        return output;
    }

    private static String formatMs(long ms) {
        long sec = Math.max(0L, ms / 1000L);
        long mins = sec / 60L;
        long rem = sec % 60L;
        return String.format(Locale.US, "%d:%02d", mins, rem);
    }
}
