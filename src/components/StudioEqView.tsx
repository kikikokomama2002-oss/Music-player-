import { useEffect, useMemo, useRef, useState } from 'react';
import { Power, RotateCcw } from 'lucide-react';
import { EQ_PRESETS } from '../data/eqPresets';
import { playbackBridge } from '../services/playbackBridge';
import type { AudioEffectsState, Track } from '../types/music';
import { contrastRatio, hexToRgb, sanitizeHexColor } from '../utils/accentTheme';
import { ScrollRise } from './ScrollRise';

function readLiveOledAccent(): { hex: string; rgb: string } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { hex: '#F4F4F7', rgb: '244, 244, 247' };
  }
  const style = window.getComputedStyle(document.documentElement);
  const rawHex = style.getPropertyValue('--accent').trim();
  const safeHex = sanitizeHexColor(rawHex, '#F4F4F7');
  if (contrastRatio(safeHex, '#07070A') < 3.6) {
    return { hex: '#F4F4F7', rgb: '244, 244, 247' };
  }
  const { r, g, b } = hexToRgb(safeHex);
  return { hex: safeHex, rgb: `${r}, ${g}, ${b}` };
}

interface StudioEqViewProps {
  effects: AudioEffectsState;
  isPlaying: boolean;
  currentTrack: Track | null;
  onToggleEnabled: (enabled: boolean) => void;
  onChangeBand: (bandIndex: number, levelMb: number) => void;
  onApplyPreset: (bandGainsDb: number[]) => void;
  onChangeBassBoost: (strength: number) => void;
  onChangeVirtualizer: (strength: number) => void;
}

function buildEqCurvePath(
  bands: { levelMb: number }[],
  minDb: number,
  maxDb: number,
  width: number,
  height: number
): { linePath: string; areaPath: string; points: { x: number; y: number }[] } {
  const padX = width > 200 ? 44 : 10;
  const padY = width > 200 ? 18 : 6;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const range = Math.max(1, maxDb - minDb);
  const zeroY = padY + ((maxDb - 0) / range) * innerH;

  if (bands.length === 0) {
    return {
      linePath: `M 0 ${zeroY} L ${width} ${zeroY}`,
      areaPath: '',
      points: [],
    };
  }

  const pts = bands.map((b, i) => {
    const db = Math.max(minDb, Math.min(maxDb, b.levelMb / 100));
    const x =
      bands.length === 1
        ? width / 2
        : padX + (i / (bands.length - 1)) * innerW;
    const y = padY + ((maxDb - db) / range) * innerH;
    return { x, y };
  });

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(
      1
    )} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  const area = `${d} L ${pts[pts.length - 1].x.toFixed(1)} ${zeroY.toFixed(
    1
  )} L ${pts[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

  return { linePath: d, areaPath: area, points: pts };
}

const PRESET_SPARK_CURVES = new Map(
  EQ_PRESETS.map((preset) => [
    preset.id,
    buildEqCurvePath(
      preset.bandGainsDb.map((db) => ({ levelMb: db * 100 })),
      -12,
      12,
      120,
      32
    ),
  ])
);

function formatBandShortLabel(freqHz: number): string {
  if (freqHz >= 1000) {
    const khz = freqHz / 1000;
    return Number.isInteger(khz) ? `${khz}k` : `${khz.toFixed(1)}k`;
  }
  return `${freqHz}`;
}

function RotaryDial({
  id,
  label,
  value,
  supported,
  enabled,
  unsupportedText,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  supported: boolean;
  enabled: boolean;
  unsupportedText: string;
  onChange: (next: number) => void;
}) {
  const pct = Math.max(0, Math.min(100, Math.round((value / 1000) * 100)));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const arcLen = circumference * 0.75;
  const dashOffset = arcLen * (1 - pct / 100);
  const rotationDeg = -135 + (pct / 100) * 270;

  return (
    <div className="p-5 sm:p-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#14141A] border hairline-border border-black/[0.06] dark:border-white/[0.07] flex items-center gap-5">
      <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 96 96" className="w-full h-full" aria-hidden="true">
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-black/10 dark:text-white/10"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} ${circumference}`}
            transform="rotate(135 48 48)"
          />
          {supported && (
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke={enabled ? 'var(--accent)' : '#8A8A94'}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${arcLen} ${circumference}`}
              strokeDashoffset={dashOffset}
              transform="rotate(135 48 48)"
            />
          )}
          <circle
            cx="48"
            cy="48"
            r="26"
            className="fill-white dark:fill-[#1D1D26] stroke-black/10 dark:stroke-white/15"
            strokeWidth="1.5"
          />
          {supported && (
            <g transform={`rotate(${rotationDeg} 48 48)`}>
              <line
                x1="48"
                y1="26"
                x2="48"
                y2="34"
                stroke={enabled ? 'var(--accent)' : '#8A8A94'}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          )}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-mono text-xs font-bold tabular-nums text-[#111114] dark:text-[#F4F4F7] pointer-events-none">
          {supported ? `${pct}%` : '—'}
        </span>
      </div>

      <div className="flex-1 min-w-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={id}
            className="text-sm font-bold text-[#111114] dark:text-[#F4F4F7]"
          >
            {label}
          </label>
          <span className="font-mono text-xs tabular-nums text-[var(--accent-ink)] font-semibold">
            {supported ? `${pct}%` : 'Unavailable'}
          </span>
        </div>

        {supported ? (
          <>
            <input
              id={id}
              type="range"
              min={0}
              max={1000}
              step={25}
              value={value}
              disabled={!enabled}
              onChange={(e) => onChange(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, var(--accent) ${pct}%, rgba(160,160,175,0.25) ${pct}%)`,
              }}
              className="studio-range w-full h-1.5 rounded-full disabled:opacity-40"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#8A8A94] dark:text-[#6C6C78]">
              <span>0%</span>
              <span>50%</span>
              <span>100%</span>
            </div>
          </>
        ) : (
          <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] leading-relaxed">
            {unsupportedText}
          </p>
        )}
      </div>
    </div>
  );
}

export function StudioEqView({
  effects,
  isPlaying,
  currentTrack,
  onToggleEnabled,
  onChangeBand,
  onApplyPreset,
  onChangeBassBoost,
  onChangeVirtualizer,
}: StudioEqViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [oledAccent, setOledAccent] = useState<{ hex: string; rgb: string }>(() =>
    readLiveOledAccent()
  );

  useEffect(() => {
    setOledAccent(readLiveOledAccent());
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const mo = new MutationObserver(() => {
      setOledAccent(readLiveOledAccent());
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    if (playbackBridge.isNativeAndroid) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const freqData = new Uint8Array(64);
    let cssWidth = canvas.clientWidth || 800;
    let cssHeight = canvas.clientHeight || 168;
    let dpr = Math.min(window.devicePixelRatio || 1, 3);

    const syncCanvasBackingSize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      cssWidth = Math.max(1, Math.round(rect.width || canvas.clientWidth || 800));
      cssHeight = Math.max(
        1,
        Math.round(rect.height || canvas.clientHeight || 168)
      );
      const targetW = Math.max(1, Math.round(cssWidth * dpr));
      const targetH = Math.max(1, Math.round(cssHeight * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      if (rafId) rafId = 0;
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const hasAudio = playbackBridge.getWebFrequencyData(freqData);
      const barCount = 52;
      const gap = 3;
      const barWidth = (cssWidth - gap * (barCount - 1)) / barCount;

      for (let i = 0; i < barCount; i++) {
        let energy = 0.08;
        if (isPlaying && hasAudio) {
          energy = Math.max(0.08, freqData[i % freqData.length] / 255);
        } else {
          const bandIdx = Math.min(
            effects.bands.length - 1,
            Math.floor((i / barCount) * Math.max(1, effects.bands.length))
          );
          const db = (effects.bands[bandIdx]?.levelMb ?? 0) / 100;
          energy = Math.max(0.06, Math.min(0.42, 0.14 + db / 32));
        }

        const barH = Math.max(4, energy * (cssHeight - 16));
        const x = i * (barWidth + gap);
        const y = cssHeight - barH;
        ctx.fillStyle =
          isPlaying && energy > 0.62
            ? `rgba(${oledAccent.rgb}, 0.45)`
            : 'rgba(180, 180, 200, 0.18)';
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 2);
        ctx.fill();
      }

      if (isPlaying && !document.hidden) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    syncCanvasBackingSize();
    draw();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            syncCanvasBackingSize();
            if (!isPlaying) draw();
          })
        : null;
    resizeObserver?.observe(canvas);

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (isPlaying && !rafId) {
        draw();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isPlaying, effects.bands, oledAccent]);

  const minDb = effects.minLevelMb / 100;
  const maxDb = effects.maxLevelMb / 100;

  const activePresetId = useMemo(() => {
    if (effects.bands.length === 0) return null;
    const match = EQ_PRESETS.find((preset) =>
      effects.bands.every((b, i) => {
        const targetDb = preset.bandGainsDb[i] ?? 0;
        return Math.abs(b.levelMb / 100 - targetDb) < 0.05;
      })
    );
    return match?.id ?? null;
  }, [effects.bands]);

  const curve = useMemo(
    () => buildEqCurvePath(effects.bands, minDb, maxDb, 720, 168),
    [effects.bands, minDb, maxDb]
  );

  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-[1440px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
            Hardware Mastering Rack
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7] mt-1">
            Audio Effects & Equalizer
          </h1>
          <p className="text-xs sm:text-sm text-[#5C5C66] dark:text-[#9A9AA6] mt-1">
            {playbackBridge.isNativeAndroid
              ? 'True 5-band ExoPlayer Equalizer, Bass Boost, and Spatial Virtualizer.'
              : 'Real-time 5-band Web Audio BiquadFilter stage (60 Hz – 14 kHz).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onToggleEnabled(!effects.enabled)}
            aria-pressed={effects.enabled}
            className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
              effects.enabled
                ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] shadow-sm ring-1 ring-inset ring-black/10 dark:ring-white/20'
                : 'border hairline-border border-black/[0.08] dark:border-white/[0.12] bg-[#F4F4F8] dark:bg-[#191920] text-[#5C5C66] dark:text-[#9A9AA6]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{effects.enabled ? 'Effects On' : 'Effects Bypassed'}</span>
          </button>

          <button
            type="button"
            onClick={() => onApplyPreset(EQ_PRESETS[0].bandGainsDb)}
            className="min-h-[40px] px-4 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-[#F4F4F8] dark:bg-[#191920] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Unified OLED Spectrum + Frequency Response Console */}
      <ScrollRise>
        <section
          aria-label="Spectrum and Frequency Response"
          className="rounded-3xl bg-[#0B0B10] border hairline-border border-white/[0.09] ring-1 ring-inset ring-white/[0.04] p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.3)] text-white space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-white/90 truncate">
              {currentTrack
                ? `${currentTrack.title} — ${currentTrack.artist}`
                : 'Signal Processor Standby'}
            </span>
            <span
              style={{ color: oledAccent.hex }}
              className="font-mono text-[11px] font-semibold"
            >
              {isPlaying ? 'ACTIVE OUTPUT' : 'STANDBY'} · 5-BAND · ±{maxDb} dB
            </span>
          </div>

          <div className="relative h-[168px] w-full rounded-2xl bg-[#07070A] border hairline-border border-white/[0.06] overflow-hidden contain-paint">
            {!playbackBridge.isNativeAndroid && (
              <canvas
                ref={canvasRef}
                width={800}
                height={168}
                data-testid="spectrum-canvas"
                data-state={isPlaying ? 'playing' : 'paused'}
                className="absolute inset-0 w-full h-full"
              />
            )}

            <svg
              viewBox="0 0 720 168"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="relative z-10 w-full h-full"
            >
              <defs>
                <linearGradient id="eqCurveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={effects.enabled ? oledAccent.hex : '#8A8A94'}
                    stopOpacity="0.32"
                  />
                  <stop
                    offset="100%"
                    stopColor={effects.enabled ? oledAccent.hex : '#8A8A94'}
                    stopOpacity="0.02"
                  />
                </linearGradient>
              </defs>

              <line
                x1="0"
                y1="42"
                x2="720"
                y2="42"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />
              <line
                x1="0"
                y1="84"
                x2="720"
                y2="84"
                stroke="rgba(255,255,255,0.16)"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <line
                x1="0"
                y1="126"
                x2="720"
                y2="126"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />

              {curve.areaPath && (
                <path d={curve.areaPath} fill="url(#eqCurveFill)" />
              )}
              <path
                d={curve.linePath}
                fill="none"
                stroke={effects.enabled ? oledAccent.hex : '#8A8A94'}
                strokeWidth="2.75"
                strokeLinecap="round"
              />
              {curve.points.map((pt, i) => (
                <circle
                  key={i}
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  fill="#FFFFFF"
                  stroke={effects.enabled ? oledAccent.hex : '#8A8A94'}
                  strokeWidth="2.2"
                />
              ))}
            </svg>

            <div className="pointer-events-none absolute inset-y-2 left-2.5 flex flex-col justify-between font-mono text-[10px] text-white/40 z-20">
              <span>+{maxDb} dB</span>
              <span>0 dB</span>
              <span>{minDb} dB</span>
            </div>
          </div>

          {effects.bands.length > 0 && (
            <div className="grid grid-cols-5 text-center font-mono text-[10px] text-white/50 pt-0.5">
              {effects.bands.map((band) => (
                <span key={band.index}>{formatBandShortLabel(band.centerFreqHz)}</span>
              ))}
            </div>
          )}
        </section>
      </ScrollRise>

      {/* Voicing Presets with Mini Curve Sparklines */}
      <section aria-label="Equalizer Presets" className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.09em] text-[#5C5C66] dark:text-[#9A9AA6]">
          Voicing Presets
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {EQ_PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            const sparkCurve = PRESET_SPARK_CURVES.get(preset.id);
            return (
              <ScrollRise key={preset.id} innerClassName="h-full">
                <button
                  type="button"
                  disabled={!effects.equalizerSupported}
                  onClick={() => onApplyPreset(preset.bandGainsDb)}
                  aria-pressed={isSelected}
                  className={`w-full h-full p-3.5 rounded-2xl border hairline-border text-left transition-[background-color,border-color,opacity] disabled:opacity-45 space-y-2 ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.1)] shadow-sm'
                      : 'border-black/[0.06] dark:border-white/[0.07] bg-[#F4F4F8] dark:bg-[#14141A] hover:bg-[#EAEAF0] dark:hover:bg-[#1B1B24]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-sm font-bold truncate ${
                        isSelected
                          ? 'text-[var(--accent-ink)]'
                          : 'text-[#111114] dark:text-[#F4F4F7]'
                      }`}
                    >
                      {preset.name}
                    </p>
                  </div>

                  <svg
                    viewBox="0 0 120 32"
                    aria-hidden="true"
                    className="w-full h-7 overflow-visible"
                  >
                    <line
                      x1="8"
                      y1="16"
                      x2="112"
                      y2="16"
                      stroke="currentColor"
                      className="text-black/10 dark:text-white/10"
                      strokeWidth="1"
                    />
                    {sparkCurve && (
                      <path
                        d={sparkCurve.linePath}
                        fill="none"
                        stroke={isSelected ? 'var(--accent-ink)' : 'currentColor'}
                        className={
                          isSelected ? '' : 'text-[#5C5C66]/70 dark:text-white/45'
                        }
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    )}
                  </svg>

                  <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] leading-snug line-clamp-2">
                    {preset.description}
                  </p>
                </button>
              </ScrollRise>
            );
          })}
        </div>
      </section>

      {/* 5-Band Graphic Faders */}
      <ScrollRise>
        <section
          aria-label="Equalizer Frequency Bands"
          className="p-4 sm:p-7 rounded-3xl bg-[#F4F4F8] dark:bg-[#14141A] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.09em] text-[#5C5C66] dark:text-[#9A9AA6]">
              5-Band Graphic Faders
            </h2>
            <span className="font-mono text-[11px] text-[#8A8A94] dark:text-[#6C6C78]">
              0.5 dB precision
            </span>
          </div>

          {!effects.equalizerSupported || effects.bands.length === 0 ? (
            <p className="text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
              Equalizer unavailable in this audio context.
            </p>
          ) : (
            <div className="flex items-stretch gap-3 sm:gap-4">
              <div
                aria-hidden="true"
                className="hidden md:flex flex-col justify-between py-9 pr-1 font-mono text-[10px] tabular-nums text-[#8A8A94] dark:text-[#6C6C78] select-none shrink-0"
              >
                <span>+{maxDb} dB</span>
                <span>+{Math.round(maxDb / 2)} dB</span>
                <span className="text-[var(--accent-ink)] font-semibold">0 dB</span>
                <span>{Math.round(minDb / 2)} dB</span>
                <span>{minDb} dB</span>
              </div>

              <div className="flex-1 min-w-0">
                <div className="grid grid-cols-5 gap-2 sm:gap-4">
                  {effects.bands.map((band) => {
                    const db = band.levelMb / 100;
                    const formatted = `${db > 0 ? '+' : ''}${db.toFixed(1)}`;
                    const pct =
                      ((db - minDb) / Math.max(1, maxDb - minDb)) * 100;
                    const label = formatBandShortLabel(band.centerFreqHz);

                    return (
                      <div
                        key={band.index}
                        className="contain-layout-style flex flex-col items-center gap-2.5 py-3 px-1 rounded-2xl bg-white dark:bg-[#0D0D12] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-xs"
                      >
                        <span className="font-mono text-[10px] sm:text-[11px] font-bold tabular-nums text-[var(--accent-ink)]">
                          {formatted}
                        </span>

                        <div className="relative flex items-center justify-center w-10 h-[156px]">
                          <span
                            aria-hidden="true"
                            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-[1.5px] bg-black/15 dark:bg-white/20 pointer-events-none"
                          />
                          <div
                            aria-hidden="true"
                            className="w-1.5 h-full rounded-full pointer-events-none shadow-inner"
                            style={{
                              background: `linear-gradient(to top, rgba(130,130,145,0.22) ${Math.min(
                                50,
                                pct
                              )}%, ${effects.enabled ? 'var(--accent)' : '#8A8A94'} ${Math.min(
                                50,
                                pct
                              )}%, ${effects.enabled ? 'var(--accent)' : '#8A8A94'} ${Math.max(
                                50,
                                pct
                              )}%, rgba(130,130,145,0.22) ${Math.max(50, pct)}%)`,
                            }}
                          />
                          <input
                            id={`eq-band-${band.index}`}
                            type="range"
                            aria-label={`${
                              band.centerFreqHz >= 1000
                                ? `${(band.centerFreqHz / 1000).toFixed(1)} kHz`
                                : `${band.centerFreqHz} Hz`
                            } band`}
                            min={effects.minLevelMb}
                            max={effects.maxLevelMb}
                            step={50}
                            value={band.levelMb}
                            disabled={!effects.enabled}
                            onChange={(e) =>
                              onChangeBand(band.index, Number(e.target.value))
                            }
                            className="peer studio-range-vertical absolute inset-0 z-10 opacity-0 disabled:cursor-not-allowed"
                          />
                          <div
                            aria-hidden="true"
                            style={{
                              bottom: `calc(${pct}% - ${(pct / 100) * 16}px)`,
                            }}
                            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 w-6 h-4 rounded-md bg-white dark:bg-[#F4F4F7] border-2 shadow-[0_3px_10px_rgba(0,0,0,0.4)] flex items-center justify-center transition-[transform,opacity] duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)] peer-focus-visible:ring-offset-2 peer-hover:scale-105 ${
                              effects.enabled
                                ? 'border-[var(--accent)] opacity-100'
                                : 'border-[#8A8A94] opacity-50'
                            }`}
                          >
                            <span className="w-2.5 h-[2px] rounded-full bg-black/30" />
                          </div>
                        </div>

                        <label
                          htmlFor={`eq-band-${band.index}`}
                          className="font-mono text-[10px] sm:text-[11px] font-semibold text-[#111114] dark:text-[#F4F4F7]"
                        >
                          {label}
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      </ScrollRise>

      {/* Rotary Arc Dials for Bass Boost & Spatial Virtualizer */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ScrollRise innerClassName="h-full">
          <RotaryDial
            id="bass-boost-slider"
            label="Bass Boost"
            value={effects.bassBoostStrength}
            supported={effects.bassBoostSupported}
            enabled={effects.enabled}
            unsupportedText="Hardware Bass Boost is not supported by this output device."
            onChange={onChangeBassBoost}
          />
        </ScrollRise>

        <ScrollRise innerClassName="h-full">
          <RotaryDial
            id="virtualizer-slider"
            label="Spatial Virtualizer"
            value={effects.virtualizerStrength}
            supported={effects.virtualizerSupported}
            enabled={effects.enabled}
            unsupportedText={
              playbackBridge.isNativeAndroid
                ? 'Hardware Virtualizer is not supported on this Android audio device.'
                : 'Spatial Virtualizer requires native Android AudioEffect hardware.'
            }
            onChange={onChangeVirtualizer}
          />
        </ScrollRise>
      </section>
    </div>
  );
}
