import type { HeadsetButtonAction, HeadsetButtonConfig } from '../types/music';

export const DEFAULT_HEADSET_CONFIG: HeadsetButtonConfig = {
  singlePress: 'play_pause',
  doublePress: 'next',
  triplePress: 'previous',
  longPress: 'toggle_favorite',
  multiTapWindowMs: 380,
  pauseOnDisconnect: true,
  resumeOnReconnect: false,
};

export const VALID_HEADSET_ACTIONS: HeadsetButtonAction[] = [
  'play_pause',
  'next',
  'previous',
  'rewind_10s',
  'forward_10s',
  'toggle_favorite',
  'none',
];

export const HEADSET_ACTION_LABELS: Record<HeadsetButtonAction, string> = {
  play_pause: 'Play / Pause',
  next: 'Next Track',
  previous: 'Previous Track',
  rewind_10s: 'Rewind 10s',
  forward_10s: 'Forward 10s',
  toggle_favorite: 'Toggle Favorite',
  none: 'Do Nothing',
};

export function sanitizeHeadsetConfig(
  raw?: Partial<HeadsetButtonConfig> | null,
  legacyPauseOnDisconnect = true
): HeadsetButtonConfig {
  const isValid = (a: unknown): a is HeadsetButtonAction =>
    typeof a === 'string' && VALID_HEADSET_ACTIONS.includes(a as HeadsetButtonAction);

  const windowMs =
    typeof raw?.multiTapWindowMs === 'number' && Number.isFinite(raw.multiTapWindowMs)
      ? Math.max(250, Math.min(650, Math.round(raw.multiTapWindowMs)))
      : DEFAULT_HEADSET_CONFIG.multiTapWindowMs;

  return {
    singlePress: isValid(raw?.singlePress) ? raw.singlePress : DEFAULT_HEADSET_CONFIG.singlePress,
    doublePress: isValid(raw?.doublePress) ? raw.doublePress : DEFAULT_HEADSET_CONFIG.doublePress,
    triplePress: isValid(raw?.triplePress) ? raw.triplePress : DEFAULT_HEADSET_CONFIG.triplePress,
    longPress: isValid(raw?.longPress) ? raw.longPress : DEFAULT_HEADSET_CONFIG.longPress,
    multiTapWindowMs: windowMs,
    pauseOnDisconnect:
      typeof raw?.pauseOnDisconnect === 'boolean'
        ? raw.pauseOnDisconnect
        : legacyPauseOnDisconnect,
    resumeOnReconnect:
      typeof raw?.resumeOnReconnect === 'boolean' ? raw.resumeOnReconnect : false,
  };
}

export type HeadsetTapGesture = 'single' | 'double' | 'triple' | 'long_press';

export function resolveHeadsetAction(
  config: HeadsetButtonConfig,
  gesture: HeadsetTapGesture
): HeadsetButtonAction {
  if (gesture === 'single') return config.singlePress;
  if (gesture === 'double') return config.doublePress;
  if (gesture === 'triple') return config.triplePress;
  return config.longPress;
}

/**
 * Pure deterministic multi-tap window state machine mirroring the native Android
 * MediaSession media-button detector.
 */
export class HeadsetTapSequenceTracker {
  private tapCount = 0;
  private windowDeadlineMs = 0;

  registerTap(nowMs: number, windowMs: number): {
    actionReady: HeadsetTapGesture | null;
    pendingTaps: number;
  } {
    const safeWindow = Math.max(250, Math.min(650, windowMs));
    if (nowMs > this.windowDeadlineMs) {
      this.tapCount = 0;
    }
    this.tapCount += 1;
    this.windowDeadlineMs = nowMs + safeWindow;

    if (this.tapCount >= 3) {
      this.tapCount = 0;
      this.windowDeadlineMs = 0;
      return { actionReady: 'triple', pendingTaps: 0 };
    }
    return { actionReady: null, pendingTaps: this.tapCount };
  }

  flush(nowMs: number): HeadsetTapGesture | null {
    if (this.tapCount === 0) return null;
    if (nowMs < this.windowDeadlineMs) return null;
    const count = this.tapCount;
    this.tapCount = 0;
    this.windowDeadlineMs = 0;
    if (count === 1) return 'single';
    if (count === 2) return 'double';
    return 'triple';
  }

  reset(): void {
    this.tapCount = 0;
    this.windowDeadlineMs = 0;
  }
}
