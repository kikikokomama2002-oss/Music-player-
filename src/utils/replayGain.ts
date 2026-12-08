import type {
  ReplayGainMetadata,
  ReplayGainMode,
  ReplayGainSettings,
  Track,
} from '../types/music';

export const DEFAULT_REPLAYGAIN_SETTINGS: ReplayGainSettings = {
  mode: 'off',
  preampDb: 0,
  preventClipping: true,
  fallbackEstimationEnabled: false,
  fallbackTargetLufs: -14,
};

export function sanitizeReplayGainSettings(
  raw?: Partial<ReplayGainSettings> | null
): ReplayGainSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_REPLAYGAIN_SETTINGS };
  }
  const mode: ReplayGainMode =
    raw.mode === 'track' || raw.mode === 'album' ? raw.mode : 'off';
  const preampDb =
    typeof raw.preampDb === 'number' && Number.isFinite(raw.preampDb)
      ? Math.max(-12, Math.min(12, Math.round(raw.preampDb * 10) / 10))
      : 0;
  const targetLufs =
    typeof raw.fallbackTargetLufs === 'number' && Number.isFinite(raw.fallbackTargetLufs)
      ? Math.max(-23, Math.min(-9, Math.round(raw.fallbackTargetLufs)))
      : -14;

  return {
    mode,
    preampDb,
    preventClipping:
      typeof raw.preventClipping === 'boolean' ? raw.preventClipping : true,
    fallbackEstimationEnabled:
      typeof raw.fallbackEstimationEnabled === 'boolean'
        ? raw.fallbackEstimationEnabled
        : false,
    fallbackTargetLufs: targetLufs,
  };
}

export function parseReplayGainDbValue(raw: string): number | undefined {
  const m = raw.trim().match(/^([+-]?\d+(?:[.,]\d+)?)\s*(?:db)?$/i);
  if (!m) return undefined;
  const val = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(val) || val < -50 || val > 50) return undefined;
  return Math.round(val * 100) / 100;
}

export function parseReplayGainPeakValue(raw: string): number | undefined {
  const val = parseFloat(raw.trim().replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0 || val > 8) return undefined;
  return Math.round(val * 1000000) / 1000000;
}

/**
 * Parses RFC 7845 Opus R128 Q7.8 integer gain string.
 * R128 reference is -23 LUFS, while ReplayGain reference is -18 LUFS (+5 dB).
 */
export function parseR128GainDbValue(raw: string): number | undefined {
  const num = parseInt(raw.trim(), 10);
  if (!Number.isFinite(num) || num < -32768 || num > 32767) return undefined;
  return Math.round(((num / 256) + 5) * 100) / 100;
}

/**
 * Parses Apple iTunNORM SoundCheck hex payload (first stereo gain words in 1/1000 linear).
 */
export function parseItunNormGainDb(raw: string): number | undefined {
  const parts = raw
    .trim()
    .split(/\s+/)
    .map((p) => parseInt(p, 16))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (parts.length < 2) return undefined;
  const linearMilli = Math.min(parts[0], parts[1]);
  if (linearMilli <= 0) return undefined;
  const db = 20 * Math.log10(1000 / linearMilli);
  if (!Number.isFinite(db) || db < -30 || db > 30) return undefined;
  return Math.round(db * 100) / 100;
}

export interface ComputedReplayGainResult {
  active: boolean;
  modeUsed: ReplayGainMode | 'fallback';
  source: 'none' | 'tag' | 'fallback-estimated';
  rawGainDb: number;
  appliedGainDb: number;
  linearMultiplier: number;
  clippingPrevented: boolean;
  peakValue?: number;
}

/**
 * Computes conservative fallback gain estimation when a track lacks embedded ReplayGain tags.
 * Explicitly reported as 'fallback-estimated' rather than embedded tag data.
 */
export function computeFallbackEstimatedDb(
  track: Pick<Track, 'formatLabel' | 'bitrateKbps'>,
  targetLufs = -14
): number {
  const offsetFrom14 = targetLufs - -14;
  // Lossless masters often peak closer to modern -10/-11 LUFS; MP3 slightly lower headroom
  const baseAttenuation = track.formatLabel === 'FLAC' || track.formatLabel === 'WAV' ? -2.0 : -1.5;
  return Math.max(-10, Math.min(4, Math.round((baseAttenuation + offsetFrom14) * 10) / 10));
}

export function computeReplayGainAdjustment(
  track: Pick<Track, 'replayGain' | 'formatLabel' | 'bitrateKbps'> | null | undefined,
  settings: ReplayGainSettings
): ComputedReplayGainResult {
  if (!track || settings.mode === 'off') {
    return {
      active: false,
      modeUsed: 'off',
      source: 'none',
      rawGainDb: 0,
      appliedGainDb: 0,
      linearMultiplier: 1,
      clippingPrevented: false,
    };
  }

  const meta: ReplayGainMetadata | undefined = track.replayGain;
  let selectedGainDb: number | undefined;
  let selectedPeak: number | undefined;
  let modeUsed: ReplayGainMode | 'fallback' = settings.mode;
  let source: 'none' | 'tag' | 'fallback-estimated' = 'none';

  if (settings.mode === 'album') {
    if (typeof meta?.albumGainDb === 'number') {
      selectedGainDb = meta.albumGainDb;
      selectedPeak = meta.albumPeak ?? meta.trackPeak;
      source = meta.source;
    } else if (typeof meta?.trackGainDb === 'number') {
      selectedGainDb = meta.trackGainDb;
      selectedPeak = meta.trackPeak;
      modeUsed = 'track';
      source = meta.source;
    }
  } else if (settings.mode === 'track') {
    if (typeof meta?.trackGainDb === 'number') {
      selectedGainDb = meta.trackGainDb;
      selectedPeak = meta.trackPeak;
      source = meta.source;
    } else if (typeof meta?.albumGainDb === 'number') {
      selectedGainDb = meta.albumGainDb;
      selectedPeak = meta.albumPeak;
      modeUsed = 'album';
      source = meta.source;
    }
  }

  if (selectedGainDb === undefined) {
    if (!settings.fallbackEstimationEnabled) {
      return {
        active: false,
        modeUsed: settings.mode,
        source: 'none',
        rawGainDb: 0,
        appliedGainDb: 0,
        linearMultiplier: 1,
        clippingPrevented: false,
      };
    }
    selectedGainDb = computeFallbackEstimatedDb(track, settings.fallbackTargetLufs);
    selectedPeak = 0.98;
    modeUsed = 'fallback';
    source = 'fallback-estimated';
  }

  const combinedDb = selectedGainDb + settings.preampDb;
  let linear = Math.pow(10, combinedDb / 20);
  let clippingPrevented = false;

  if (settings.preventClipping) {
    const effectivePeak = typeof selectedPeak === 'number' && selectedPeak > 0 ? selectedPeak : 1.0;
    const maxSafeLinear = 0.99 / effectivePeak;
    if (linear > maxSafeLinear) {
      linear = maxSafeLinear;
      clippingPrevented = true;
    }
  }

  linear = Math.max(0.05, Math.min(2.5, linear));
  const appliedGainDb = Math.round(20 * Math.log10(linear) * 100) / 100;

  return {
    active: true,
    modeUsed,
    source,
    rawGainDb: selectedGainDb,
    appliedGainDb,
    linearMultiplier: Math.round(linear * 10000) / 10000,
    clippingPrevented,
    peakValue: selectedPeak,
  };
}
