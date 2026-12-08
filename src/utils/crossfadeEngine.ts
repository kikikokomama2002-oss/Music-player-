import type { AppSettings, CrossfadeCurve, CrossfadeSettings } from '../types/music';

export const MIN_CROSSFADE_SEC = 1;
export const MAX_CROSSFADE_SEC = 12;

export const DEFAULT_CROSSFADE_SETTINGS: CrossfadeSettings = {
  enabled: false,
  durationSec: 4,
  curve: 'equal-power',
};

export function clampCrossfadeDurationSec(sec: number): number {
  if (!Number.isFinite(sec)) return DEFAULT_CROSSFADE_SETTINGS.durationSec;
  return Math.max(MIN_CROSSFADE_SEC, Math.min(MAX_CROSSFADE_SEC, Math.round(sec)));
}

export function sanitizeCrossfadeSettings(
  settings: Pick<AppSettings, 'crossfadeSec' | 'crossfadeEnabled' | 'crossfadeCurve'>
): CrossfadeSettings {
  const legacySec = typeof settings.crossfadeSec === 'number' ? settings.crossfadeSec : 0;
  const enabled =
    typeof settings.crossfadeEnabled === 'boolean'
      ? settings.crossfadeEnabled
      : legacySec > 0;
  const durationSec = clampCrossfadeDurationSec(
    legacySec > 0 ? legacySec : DEFAULT_CROSSFADE_SETTINGS.durationSec
  );
  const curve: CrossfadeCurve =
    settings.crossfadeCurve === 'linear' ? 'linear' : 'equal-power';
  return {
    enabled,
    durationSec,
    curve,
  };
}

export interface ResolveEffectiveCrossfadeInput {
  enabled: boolean;
  durationSec: number;
  gaplessPlayback: boolean;
  outgoingDurationSec: number;
  incomingDurationSec: number;
  isSameTrackRepeat?: boolean;
}

/**
 * Determines the actual safe crossfade duration in seconds for a transition.
 *
 * Gapless & Crossfade interaction rule:
 * - When crossfade is disabled, returns 0 so gapless/sequential queue playback
 *   runs cleanly with zero injected fade or gap.
 * - Single-track repeat loops bypass crossfade so a looping track never steps on itself.
 * - Short tracks cap crossfade duration to 35% of the shorter track to prevent
 *   rapid re-triggering, silence, or cutoffs.
 */
export function resolveEffectiveCrossfadeSec(
  input: ResolveEffectiveCrossfadeInput
): number {
  if (!input.enabled || input.durationSec <= 0) {
    return 0;
  }
  if (input.isSameTrackRepeat) {
    return 0;
  }
  const minTrackSec = Math.min(
    input.outgoingDurationSec > 0 ? input.outgoingDurationSec : 30,
    input.incomingDurationSec > 0 ? input.incomingDurationSec : 30
  );
  if (minTrackSec < 4) {
    return 0;
  }
  const safeCap = Math.max(0.5, minTrackSec * 0.35);
  return Math.min(clampCrossfadeDurationSec(input.durationSec), safeCap);
}

/**
 * Computes normalized volume multipliers [0..1] for outgoing and incoming tracks.
 * Equal-power uses cos/sin quarter-wave curves (cos^2 + sin^2 = 1) to avoid
 * perceived volume dips or clipping spikes mid-crossfade.
 */
export function computeCrossfadeGains(
  progress01: number,
  curve: CrossfadeCurve = 'equal-power'
): { outgoingGain: number; incomingGain: number } {
  const t = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  if (curve === 'linear') {
    return {
      outgoingGain: 1 - t,
      incomingGain: t,
    };
  }
  const angle = t * (Math.PI / 2);
  return {
    outgoingGain: Math.cos(angle),
    incomingGain: Math.sin(angle),
  };
}
