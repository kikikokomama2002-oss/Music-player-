package com.cadence.studio;

import android.content.Context;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.FrameMetrics;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.Arrays;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final int METRICS_WINDOW_CAPACITY = 240;
    private static final long ACTIVE_FPS_WINDOW_NS = 1_500_000_000L;

    private final Object metricsLock = new Object();

    @Nullable
    private DisplayManager displayManager;
    @Nullable
    private HandlerThread frameMetricsThread;
    @Nullable
    private Handler frameMetricsHandler;
    private boolean frameMetricsRegistered = false;
    private boolean webViewConfigured = false;
    private int activeDisplayId = Display.DEFAULT_DISPLAY;
    private int preferredHighRefreshModeId = 0;
    private float preferredHighRefreshRateHz = 0f;

    // Aggregated FrameMetrics counters (API 24+) updated on background HandlerThread
    private long totalMeasuredFrames = 0L;
    private long framesOver8Ms = 0L;
    private long framesOver11Ms = 0L;
    private long framesOver16Ms = 0L;
    private long cumulativeTotalDurationNs = 0L;
    private long maxTotalDurationNs = 0L;

    // Rolling ring buffer of recent FrameMetrics samples for real median/p95/stage stats
    private final long[] windowTotalNs = new long[METRICS_WINDOW_CAPACITY];
    private final long[] windowUiDrawNs = new long[METRICS_WINDOW_CAPACITY];
    private final long[] windowRasterNs = new long[METRICS_WINDOW_CAPACITY];
    private final long[] windowTimestampsNs = new long[METRICS_WINDOW_CAPACITY];
    private int windowCursor = 0;
    private int windowCount = 0;

    private final DisplayManager.DisplayListener displayListener = new DisplayManager.DisplayListener() {
        @Override
        public void onDisplayAdded(int displayId) {}

        @Override
        public void onDisplayRemoved(int displayId) {}

        @Override
        public void onDisplayChanged(int displayId) {
            if (displayId == activeDisplayId) {
                runOnUiThread(() -> applyOptimalRefreshRate(true));
            }
        }
    };

    private final Window.OnFrameMetricsAvailableListener frameMetricsListener =
        new Window.OnFrameMetricsAvailableListener() {
            @Override
            public void onFrameMetricsAvailable(
                Window window,
                FrameMetrics frameMetrics,
                int dropCountSinceLastInvocation
            ) {
                if (frameMetrics == null) return;
                long totalNs = frameMetrics.getMetric(FrameMetrics.TOTAL_DURATION);
                if (totalNs <= 0L) return;

                long uiDrawNs =
                    safeNonNeg(frameMetrics.getMetric(FrameMetrics.INPUT_HANDLING_DURATION)) +
                    safeNonNeg(frameMetrics.getMetric(FrameMetrics.ANIMATION_DURATION)) +
                    safeNonNeg(frameMetrics.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION)) +
                    safeNonNeg(frameMetrics.getMetric(FrameMetrics.DRAW_DURATION));

                long rasterNs =
                    safeNonNeg(frameMetrics.getMetric(FrameMetrics.SYNC_DURATION)) +
                    safeNonNeg(frameMetrics.getMetric(FrameMetrics.COMMAND_ISSUE_DURATION)) +
                    safeNonNeg(frameMetrics.getMetric(FrameMetrics.SWAP_BUFFERS_DURATION));

                long nowNs = System.nanoTime();

                synchronized (metricsLock) {
                    totalMeasuredFrames++;
                    cumulativeTotalDurationNs += totalNs;
                    if (totalNs > maxTotalDurationNs) {
                        maxTotalDurationNs = totalNs;
                    }
                    // Frame budget thresholds: 120Hz (8.33ms), 90Hz (11.11ms), 60Hz (16.67ms)
                    if (totalNs > 8_333_333L) {
                        framesOver8Ms++;
                    }
                    if (totalNs > 11_111_111L) {
                        framesOver11Ms++;
                    }
                    if (totalNs > 16_666_666L) {
                        framesOver16Ms++;
                    }

                    windowTotalNs[windowCursor] = totalNs;
                    windowUiDrawNs[windowCursor] = uiDrawNs;
                    windowRasterNs[windowCursor] = rasterNs;
                    windowTimestampsNs[windowCursor] = nowNs;
                    windowCursor = (windowCursor + 1) % METRICS_WINDOW_CAPACITY;
                    if (windowCount < METRICS_WINDOW_CAPACITY) {
                        windowCount++;
                    }
                }
            }
        };

    private static long safeNonNeg(long value) {
        return value > 0L ? value : 0L;
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CadenceAudioPlugin.class);
        super.onCreate(savedInstanceState);

        displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (CadenceAudioPlugin.shouldInterceptBack() && getBridge() != null) {
                    getBridge().triggerWindowJSEvent("cadenceHardwareBack");
                } else {
                    moveTaskToBack(true);
                }
            }
        });

        configureWebViewForCrispRendering();
        applyOptimalRefreshRate(true);
    }

    @Override
    public void onResume() {
        super.onResume();
        configureWebViewForCrispRendering();
        applyOptimalRefreshRate(true);
        registerDisplayAndFrameMetricsListeners();
        if (getBridge() != null) {
            getBridge().triggerWindowJSEvent("cadenceAppResumed");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyOptimalRefreshRate(true);
        }
    }

    @Override
    public void onPause() {
        unregisterDisplayAndFrameMetricsListeners();
        // Release high-refresh preference when leaving foreground to preserve battery/thermal budget
        applyOptimalRefreshRate(false);
        super.onPause();
    }

    @Override
    public void onDestroy() {
        unregisterDisplayAndFrameMetricsListeners();
        applyOptimalRefreshRate(false);
        super.onDestroy();
    }

    private void configureWebViewForCrispRendering() {
        if (webViewConfigured || getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;

        webViewConfigured = true;
        // Standard hardware display-list acceleration (no forced offscreen FBO texture layer)
        webView.setLayerType(View.LAYER_TYPE_NONE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_ALWAYS);
        webView.setVerticalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        if (settings != null) {
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
        }
    }

    private boolean isPowerSaveModeActive() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isPowerSaveMode();
        } catch (Throwable ignored) {
            return false;
        }
    }

    /**
     * Selects the highest supported refresh rate mode matching the display's current
     * physical resolution so panel sharpness is never reduced for extra Hz, while
     * respecting OS Battery Saver when active.
     */
    private void applyOptimalRefreshRate(boolean enableHighRefresh) {
        Window window = getWindow();
        if (window == null) return;

        Display display = getCurrentActivityDisplay();
        if (display == null) return;
        activeDisplayId = display.getDisplayId();

        WindowManager.LayoutParams lp = window.getAttributes();
        if (lp == null) return;

        if (!enableHighRefresh || isPowerSaveModeActive()) {
            boolean changed = false;
            if (lp.preferredDisplayModeId != 0) {
                lp.preferredDisplayModeId = 0;
                changed = true;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && lp.preferredRefreshRate != 0f) {
                lp.preferredRefreshRate = 0f;
                changed = true;
            }
            if (changed) {
                window.setAttributes(lp);
            }
            return;
        }

        Display.Mode currentMode = display.getMode();
        Display.Mode[] supportedModes = display.getSupportedModes();
        if (currentMode == null || supportedModes == null || supportedModes.length == 0) {
            return;
        }

        int targetWidth = currentMode.getPhysicalWidth();
        int targetHeight = currentMode.getPhysicalHeight();
        Display.Mode bestMode = currentMode;

        for (Display.Mode candidate : supportedModes) {
            if (
                candidate.getPhysicalWidth() == targetWidth &&
                candidate.getPhysicalHeight() == targetHeight &&
                candidate.getRefreshRate() > bestMode.getRefreshRate() + 0.5f
            ) {
                bestMode = candidate;
            }
        }

        preferredHighRefreshModeId = bestMode.getModeId();
        preferredHighRefreshRateHz = bestMode.getRefreshRate();

        boolean changed = false;
        if (lp.preferredDisplayModeId != bestMode.getModeId()) {
            lp.preferredDisplayModeId = bestMode.getModeId();
            changed = true;
        }
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
            Math.abs(lp.preferredRefreshRate - bestMode.getRefreshRate()) > 0.1f
        ) {
            lp.preferredRefreshRate = bestMode.getRefreshRate();
            changed = true;
        }
        if (changed) {
            window.setAttributes(lp);
        }
    }

    @Nullable
    private Display getCurrentActivityDisplay() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Display d = getDisplay();
            if (d != null) return d;
        }
        WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        return wm != null ? wm.getDefaultDisplay() : null;
    }

    private void registerDisplayAndFrameMetricsListeners() {
        if (displayManager != null) {
            displayManager.registerDisplayListener(displayListener, null);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && !frameMetricsRegistered) {
            Window window = getWindow();
            if (window != null) {
                if (frameMetricsThread == null) {
                    frameMetricsThread = new HandlerThread("CadenceFrameMetrics");
                    frameMetricsThread.start();
                    frameMetricsHandler = new Handler(frameMetricsThread.getLooper());
                }
                if (frameMetricsHandler != null) {
                    window.addOnFrameMetricsAvailableListener(
                        frameMetricsListener,
                        frameMetricsHandler
                    );
                    frameMetricsRegistered = true;
                }
            }
        }
    }

    private void unregisterDisplayAndFrameMetricsListeners() {
        if (displayManager != null) {
            try {
                displayManager.unregisterDisplayListener(displayListener);
            } catch (Throwable ignored) {}
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && frameMetricsRegistered) {
            Window window = getWindow();
            if (window != null) {
                try {
                    window.removeOnFrameMetricsAvailableListener(frameMetricsListener);
                } catch (Throwable ignored) {}
            }
            frameMetricsRegistered = false;
        }

        if (frameMetricsThread != null) {
            frameMetricsThread.quitSafely();
            frameMetricsThread = null;
            frameMetricsHandler = null;
        }
    }

    @NonNull
    public JSObject getDisplayPerformanceSnapshot() {
        JSObject result = new JSObject();
        Display display = getCurrentActivityDisplay();
        if (display != null) {
            Display.Mode current = display.getMode();
            result.put("activeRefreshRateHz", round2(display.getRefreshRate()));
            if (current != null) {
                result.put("activeModeId", current.getModeId());
                result.put("physicalWidth", current.getPhysicalWidth());
                result.put("physicalHeight", current.getPhysicalHeight());
            }

            JSArray modesArr = new JSArray();
            Display.Mode[] modes = display.getSupportedModes();
            if (modes != null) {
                for (Display.Mode m : modes) {
                    JSObject mObj = new JSObject();
                    mObj.put("modeId", m.getModeId());
                    mObj.put("width", m.getPhysicalWidth());
                    mObj.put("height", m.getPhysicalHeight());
                    mObj.put("refreshRateHz", round2(m.getRefreshRate()));
                    modesArr.put(mObj);
                }
            }
            result.put("supportedModes", modesArr);
        }

        DisplayMetrics dm = getResources().getDisplayMetrics();
        float density = dm.density > 0f ? dm.density : 1f;
        result.put("preferredModeId", preferredHighRefreshModeId);
        result.put("preferredRefreshRateHz", round2(preferredHighRefreshRateHz));
        result.put("devicePixelRatio", density);
        result.put("logicalWidth", Math.round(dm.widthPixels / density));
        result.put("logicalHeight", Math.round(dm.heightPixels / density));
        result.put("viewportPhysicalWidth", dm.widthPixels);
        result.put("viewportPhysicalHeight", dm.heightPixels);
        result.put("powerSaveMode", isPowerSaveModeActive());
        boolean wideGamut =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            getResources().getConfiguration().isScreenWideColorGamut();
        result.put("wideColorGamut", wideGamut);

        long nowNs = System.nanoTime();
        long totalFramesSnapshot;
        long over8Snapshot;
        long over11Snapshot;
        long over16Snapshot;
        long cumTotalSnapshot;
        long maxTotalSnapshot;
        int n;
        long[] copyTotal;
        long[] copyUiDraw;
        long[] copyRaster;
        long[] copyTs;

        synchronized (metricsLock) {
            totalFramesSnapshot = totalMeasuredFrames;
            over8Snapshot = framesOver8Ms;
            over11Snapshot = framesOver11Ms;
            over16Snapshot = framesOver16Ms;
            cumTotalSnapshot = cumulativeTotalDurationNs;
            maxTotalSnapshot = maxTotalDurationNs;

            n = windowCount;
            copyTotal = new long[n];
            copyUiDraw = new long[n];
            copyRaster = new long[n];
            copyTs = new long[n];
            for (int i = 0; i < n; i++) {
                copyTotal[i] = windowTotalNs[i];
                copyUiDraw[i] = windowUiDrawNs[i];
                copyRaster[i] = windowRasterNs[i];
                copyTs[i] = windowTimestampsNs[i];
            }
        }

        JSObject fm = new JSObject();
        fm.put("totalFrames", totalFramesSnapshot);
        fm.put("framesOver8_33ms", over8Snapshot);
        fm.put("framesOver11_11ms", over11Snapshot);
        fm.put("framesOver16_67ms", over16Snapshot);
        double avgMs = totalFramesSnapshot > 0
            ? (cumTotalSnapshot / (double) totalFramesSnapshot) / 1_000_000.0
            : 0.0;
        double maxMs = maxTotalSnapshot / 1_000_000.0;
        fm.put("avgFrameDurationMs", round2(avgMs));
        fm.put("maxFrameDurationMs", round2(maxMs));

        fm.put("windowSampleCount", n);
        if (n > 0) {
            Arrays.sort(copyTotal);
            Arrays.sort(copyUiDraw);
            Arrays.sort(copyRaster);
            long medianTotalNs = percentileSorted(copyTotal, 0.50);
            long p95TotalNs = percentileSorted(copyTotal, 0.95);
            long medianUiDrawNs = percentileSorted(copyUiDraw, 0.50);
            long medianRasterNs = percentileSorted(copyRaster, 0.50);

            long dropThresholdNs = (long) Math.ceil(medianTotalNs * 1.5);
            int droppedOver15x = 0;
            if (medianTotalNs > 0L) {
                for (long durNs : copyTotal) {
                    if (durNs > dropThresholdNs) {
                        droppedOver15x++;
                    }
                }
            }

            long minRecentTs = Long.MAX_VALUE;
            long maxRecentTs = Long.MIN_VALUE;
            int recentCount = 0;
            for (long ts : copyTs) {
                if (ts > 0L && (nowNs - ts) <= ACTIVE_FPS_WINDOW_NS) {
                    recentCount++;
                    if (ts < minRecentTs) minRecentTs = ts;
                    if (ts > maxRecentTs) maxRecentTs = ts;
                }
            }
            double measuredFps = 0.0;
            if (recentCount >= 2 && maxRecentTs > minRecentTs) {
                measuredFps =
                    ((recentCount - 1) * 1_000_000_000.0) /
                    (double) (maxRecentTs - minRecentTs);
            }

            fm.put("medianFrameDurationMs", round2(medianTotalNs / 1_000_000.0));
            fm.put("p95FrameDurationMs", round2(p95TotalNs / 1_000_000.0));
            fm.put("medianUiDrawMs", round2(medianUiDrawNs / 1_000_000.0));
            fm.put("medianRasterMs", round2(medianRasterNs / 1_000_000.0));
            fm.put("droppedOver1_5xMedian", droppedOver15x);
            fm.put("measuredFps", round2(measuredFps));
        }

        result.put("frameMetrics", fm);
        return result;
    }

    private static long percentileSorted(long[] sortedAsc, double quantile) {
        if (sortedAsc.length == 0) return 0L;
        int idx = (int) Math.floor(quantile * (sortedAsc.length - 1));
        int clamped = Math.max(0, Math.min(sortedAsc.length - 1, idx));
        return sortedAsc[clamped];
    }

    private static double round2(double value) {
        return Double.parseDouble(String.format(Locale.US, "%.2f", value));
    }
}
