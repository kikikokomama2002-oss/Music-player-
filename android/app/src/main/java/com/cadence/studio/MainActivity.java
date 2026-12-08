package com.cadence.studio;

import android.content.Context;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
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
import java.util.Locale;

public class MainActivity extends BridgeActivity {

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
                }
            }
        };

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

    /**
     * Selects the highest supported refresh rate mode matching the display's current
     * physical resolution so panel sharpness is never reduced for extra Hz.
     */
    private void applyOptimalRefreshRate(boolean enableHighRefresh) {
        Window window = getWindow();
        if (window == null) return;

        Display display = getCurrentActivityDisplay();
        if (display == null) return;
        activeDisplayId = display.getDisplayId();

        WindowManager.LayoutParams lp = window.getAttributes();
        if (lp == null) return;

        if (!enableHighRefresh) {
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

        result.put("preferredModeId", preferredHighRefreshModeId);
        result.put("preferredRefreshRateHz", round2(preferredHighRefreshRateHz));
        result.put("devicePixelRatio", getResources().getDisplayMetrics().density);

        synchronized (metricsLock) {
            JSObject fm = new JSObject();
            fm.put("totalFrames", totalMeasuredFrames);
            fm.put("framesOver8_33ms", framesOver8Ms);
            fm.put("framesOver11_11ms", framesOver11Ms);
            fm.put("framesOver16_67ms", framesOver16Ms);
            double avgMs = totalMeasuredFrames > 0
                ? (cumulativeTotalDurationNs / (double) totalMeasuredFrames) / 1_000_000.0
                : 0.0;
            double maxMs = maxTotalDurationNs / 1_000_000.0;
            fm.put("avgFrameDurationMs", round2(avgMs));
            fm.put("maxFrameDurationMs", round2(maxMs));
            result.put("frameMetrics", fm);
        }

        return result;
    }

    private static double round2(double value) {
        return Double.parseDouble(String.format(Locale.US, "%.2f", value));
    }
}
