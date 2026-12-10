import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  MonitorSmartphone,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { playbackBridge } from '../services/playbackBridge';
import type { DisplayPerformanceInfo } from '../types/music';

interface WebRafSample {
  measuredFps: number;
  medianIntervalMs: number;
  p95IntervalMs: number;
  sampleCount: number;
}

const WEB_SAMPLE_FRAMES = 18;

function formatHairlinePx(dpr: number): string {
  if (!Number.isFinite(dpr) || dpr <= 0) return '1 px';
  const px = 1 / dpr;
  return `${px.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')} CSS px`;
}

function MetricRow({
  label,
  value,
  badge,
}: {
  label: string;
  value: string;
  badge?: 'Measured' | 'N/A';
}) {
  return (
    <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] space-y-1">
      <div className="flex items-center justify-between gap-2">
        <dt className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] truncate">
          {label}
        </dt>
        {badge && (
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold uppercase tracking-wide shrink-0 ${
              badge === 'Measured'
                ? 'bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent-ink)]'
                : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#7A7A86] dark:text-[#8E8E9B]'
            }`}
          >
            {badge}
          </span>
        )}
      </div>
      <dd className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-[#111114] dark:text-[#F4F4F7] truncate">
        {value}
      </dd>
    </div>
  );
}

export function DisplayPerformancePanel({
  isNativeAndroid,
}: {
  isNativeAndroid: boolean;
}) {
  const [info, setInfo] = useState<DisplayPerformanceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveMonitor, setLiveMonitor] = useState(false);
  const [webRafSample, setWebRafSample] = useState<WebRafSample | null>(null);
  const webProbeRafRef = useRef<number | null>(null);

  const cancelWebProbe = useCallback(() => {
    if (
      webProbeRafRef.current !== null &&
      typeof window !== 'undefined' &&
      typeof window.cancelAnimationFrame === 'function'
    ) {
      window.cancelAnimationFrame(webProbeRafRef.current);
    }
    webProbeRafRef.current = null;
  }, []);

  const runWebFrameIntervalProbe = useCallback(() => {
    if (
      isNativeAndroid ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      return;
    }
    cancelWebProbe();
    const deltas: number[] = [];
    let prevTs: number | null = null;

    const step = (ts: number) => {
      webProbeRafRef.current = null;
      if (prevTs !== null) {
        const dt = ts - prevTs;
        if (dt > 0 && dt < 500) {
          deltas.push(dt);
        }
      }
      prevTs = ts;
      if (deltas.length >= WEB_SAMPLE_FRAMES) {
        const sorted = [...deltas].sort((a, b) => a - b);
        const mid = sorted[Math.floor((sorted.length - 1) * 0.5)] ?? 0;
        const p95 = sorted[Math.floor((sorted.length - 1) * 0.95)] ?? mid;
        const fps = mid > 0 ? Math.round((1000 / mid) * 10) / 10 : 0;
        setWebRafSample({
          measuredFps: fps,
          medianIntervalMs: Math.round(mid * 100) / 100,
          p95IntervalMs: Math.round(p95 * 100) / 100,
          sampleCount: deltas.length,
        });
        return;
      }
      webProbeRafRef.current = window.requestAnimationFrame(step);
    };

    webProbeRafRef.current = window.requestAnimationFrame(step);
  }, [cancelWebProbe, isNativeAndroid]);

  const refreshMetrics = useCallback(
    async (runWebProbe = false) => {
      setLoading(true);
      try {
        const next = await playbackBridge.getDisplayPerformanceInfo();
        setInfo(next);
      } finally {
        setLoading(false);
      }
      if (runWebProbe && !isNativeAndroid) {
        runWebFrameIntervalProbe();
      }
    },
    [isNativeAndroid, runWebFrameIntervalProbe]
  );

  useEffect(() => {
    void refreshMetrics(true);
    return () => cancelWebProbe();
  }, [cancelWebProbe, refreshMetrics]);

  useEffect(() => {
    if (!liveMonitor || typeof window === 'undefined') return;
    const id = window.setInterval(() => {
      void refreshMetrics(false);
    }, 1000);
    return () => window.clearInterval(id);
  }, [liveMonitor, refreshMetrics]);

  const dpr =
    info?.devicePixelRatio ??
    (typeof window !== 'undefined' && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1);

  const logicalRes =
    info?.logicalWidth && info?.logicalHeight
      ? `${info.logicalWidth} × ${info.logicalHeight} dp`
      : 'N/A';

  const viewportPhysRes =
    info?.viewportPhysicalWidth && info?.viewportPhysicalHeight
      ? `${info.viewportPhysicalWidth} × ${info.viewportPhysicalHeight} px`
      : 'N/A';

  const panelPhysRes =
    info?.physicalWidth && info?.physicalHeight
      ? `${info.physicalWidth} × ${info.physicalHeight} px`
      : 'N/A';

  const gamutLabel =
    info?.wideColorGamut === true
      ? 'Display P3'
      : info?.wideColorGamut === false
      ? 'sRGB'
      : 'N/A';

  const activeHzValue =
    typeof info?.activeRefreshRateHz === 'number' && info.activeRefreshRateHz > 0
      ? `${info.activeRefreshRateHz} Hz`
      : 'N/A';

  const preferredModeValue =
    typeof info?.preferredRefreshRateHz === 'number' &&
    info.preferredRefreshRateHz > 0
      ? `${info.preferredRefreshRateHz} Hz${
          info.preferredModeId ? ` (Mode ${info.preferredModeId})` : ''
        }`
      : 'N/A';

  const powerSaveValue =
    info?.powerSaveMode === true
      ? 'Active'
      : info?.powerSaveMode === false
      ? 'Off'
      : 'N/A';

  const fm = info?.frameMetrics ?? null;
  const hasNativeFrames = Boolean(
    isNativeAndroid && fm && typeof fm.totalFrames === 'number'
  );
  const hasWindowSamples = Boolean(
    hasNativeFrames && fm && (fm.windowSampleCount ?? 0) > 0
  );

  const fpsValue = hasWindowSamples && (fm?.measuredFps ?? 0) > 0
    ? `${fm?.measuredFps} fps`
    : !isNativeAndroid && webRafSample && webRafSample.measuredFps > 0
    ? `${webRafSample.measuredFps} fps (rAF)`
    : 'N/A';

  const medianFrameValue =
    hasWindowSamples && typeof fm?.medianFrameDurationMs === 'number'
      ? `${fm.medianFrameDurationMs} ms`
      : !isNativeAndroid && webRafSample
      ? `${webRafSample.medianIntervalMs} ms (rAF)`
      : 'N/A';

  const p95FrameValue =
    hasWindowSamples && typeof fm?.p95FrameDurationMs === 'number'
      ? `${fm.p95FrameDurationMs} ms`
      : !isNativeAndroid && webRafSample
      ? `${webRafSample.p95IntervalMs} ms (rAF)`
      : 'N/A';

  const uiDrawRasterValue =
    hasWindowSamples &&
    typeof fm?.medianUiDrawMs === 'number' &&
    typeof fm?.medianRasterMs === 'number'
      ? `${fm.medianUiDrawMs} / ${fm.medianRasterMs} ms`
      : 'N/A';

  const jank120Value =
    hasNativeFrames && typeof fm?.framesOver8_33ms === 'number'
      ? `${fm.framesOver8_33ms} / ${fm.totalFrames ?? 0}`
      : 'N/A';

  const jank90Value =
    hasNativeFrames && typeof fm?.framesOver11_11ms === 'number'
      ? `${fm.framesOver11_11ms} / ${fm.totalFrames ?? 0}`
      : 'N/A';

  const jank60Value =
    hasNativeFrames && typeof fm?.framesOver16_67ms === 'number'
      ? `${fm.framesOver16_67ms} / ${fm.totalFrames ?? 0}`
      : 'N/A';

  const droppedValue =
    hasWindowSamples && typeof fm?.droppedOver1_5xMedian === 'number'
      ? `${fm.droppedOver1_5xMedian} / ${fm.windowSampleCount ?? 0}`
      : 'N/A';

  const maxFrameValue =
    hasNativeFrames && typeof fm?.maxFrameDurationMs === 'number'
      ? `${fm.maxFrameDurationMs} ms`
      : 'N/A';

  const supportedModes = info?.supportedModes ?? [];

  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 text-[var(--accent-ink)]" />
            <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Display & Frame Performance
            </h2>
          </div>
          <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
            {isNativeAndroid
              ? 'Real device measurements from Display.Mode, DisplayMetrics, and Window FrameMetrics. Unavailable fields show N/A.'
              : 'Measured via browser viewport, DPR, color-gamut, and rAF delta sampling. Native Android GPU FrameMetrics show N/A.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            aria-pressed={liveMonitor}
            onClick={() => setLiveMonitor((prev) => !prev)}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl border hairline-border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              liveMonitor
                ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent-ink)]'
                : 'border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#9A9AA6]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{liveMonitor ? 'Live (1s): On' : 'Live (1s)'}</span>
          </button>
          <button
            type="button"
            onClick={() => void refreshMetrics(true)}
            disabled={loading}
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Refresh Rate & Resolution */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#5C5C66] dark:text-[#9A9AA6]">
          <MonitorSmartphone className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
          <span>Resolution, Refresh Mode & Color</span>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <MetricRow
            label="Active Refresh Rate"
            value={activeHzValue}
            badge={activeHzValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Preferred High-Hz"
            value={preferredModeValue}
            badge={preferredModeValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="OS Battery Saver"
            value={powerSaveValue}
            badge={powerSaveValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Device Pixel Ratio"
            value={`${dpr}× (${formatHairlinePx(dpr)} hairline)`}
            badge="Measured"
          />
          <MetricRow
            label="Viewport (Logical / Physical)"
            value={
              logicalRes !== 'N/A' && viewportPhysRes !== 'N/A'
                ? `${logicalRes} · ${viewportPhysRes}`
                : logicalRes
            }
            badge={logicalRes !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Color Gamut"
            value={gamutLabel}
            badge={gamutLabel !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Hardware Panel Mode"
            value={panelPhysRes}
            badge={panelPhysRes !== 'N/A' ? 'Measured' : 'N/A'}
          />
        </dl>

        {supportedModes.length > 0 ? (
          <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]">
                Supported Display Modes ({supportedModes.length})
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent-ink)] font-mono text-[9px] font-semibold uppercase">
                Measured
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {supportedModes.map((mode) => {
                const isActive = mode.modeId === info?.activeModeId;
                return (
                  <span
                    key={mode.modeId}
                    className={`px-2 py-1 rounded-lg border hairline-border font-mono text-[11px] tabular-nums ${
                      isActive
                        ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)] font-semibold'
                        : 'border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#16161B] text-[#5C5C66] dark:text-[#9A9AA6]'
                    }`}
                  >
                    #{mode.modeId} · {mode.width}×{mode.height} @{' '}
                    {mode.refreshRateHz}Hz
                  </span>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="px-3 py-2 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between text-xs">
            <span className="text-[#5C5C66] dark:text-[#9A9AA6]">
              Supported OS Display Modes
            </span>
            <span className="font-mono font-semibold text-[#7A7A86] dark:text-[#8E8E9B]">
              N/A
            </span>
          </div>
        )}
      </div>

      {/* FrameMetrics / VSync Timing */}
      <div className="pt-2 border-t hairline-border-t border-black/[0.05] dark:border-white/[0.05] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5C5C66] dark:text-[#9A9AA6]">
            Frame Pacing & Pipeline Timing
          </span>
          {info?.error && (
            <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
              Bridge: {info.error}
            </span>
          )}
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <MetricRow
            label="Measured Frame Rate"
            value={fpsValue}
            badge={fpsValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Median Frame Interval"
            value={medianFrameValue}
            badge={medianFrameValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="P95 Frame Interval"
            value={p95FrameValue}
            badge={p95FrameValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="UI Draw / Raster Median"
            value={uiDrawRasterValue}
            badge={uiDrawRasterValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Over 8.33ms (120Hz)"
            value={jank120Value}
            badge={jank120Value !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Over 11.11ms (90Hz)"
            value={jank90Value}
            badge={jank90Value !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Over 16.67ms (60Hz)"
            value={jank60Value}
            badge={jank60Value !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Spikes (> 1.5× Median)"
            value={droppedValue}
            badge={droppedValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
          <MetricRow
            label="Peak Frame Time"
            value={maxFrameValue}
            badge={maxFrameValue !== 'N/A' ? 'Measured' : 'N/A'}
          />
        </dl>
      </div>
    </section>
  );
}
