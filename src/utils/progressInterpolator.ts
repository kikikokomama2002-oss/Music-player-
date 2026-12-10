export interface ProgressAnchor {
  positionSec: number;
  anchoredAtMs: number;
  speed: number;
  durationSec: number;
  trackId: string | null;
  isPlaying: boolean;
}

export interface AnchorReconcileInput {
  prevAnchor: ProgressAnchor | null;
  displayedPositionSec: number;
  reportedPositionSec: number;
  durationSec: number;
  speed: number;
  trackId: string | null;
  isPlaying: boolean;
  nowMs: number;
}

export interface ProgressRafGateInput {
  isPlaying: boolean;
  hasListeners: boolean;
  isDocumentHidden: boolean;
  isNowPlayingVisible: boolean;
}

export interface CoarseProgressGateInput {
  nowMs: number;
  lastEmitMs: number;
  minIntervalMs?: number;
  structuralChanged: boolean;
  seeked: boolean;
}

export const COARSE_PROGRESS_INTERVAL_MS = 250;

/**
 * High-frequency rAF interpolation only runs while audio is actively playing,
 * at least one scrubber is subscribed, the page is in the foreground, and
 * the Now Playing UI scrubber is visible.
 */
export function shouldRunProgressRaf({
  isPlaying,
  hasListeners,
  isDocumentHidden,
  isNowPlayingVisible,
}: ProgressRafGateInput): boolean {
  return isPlaying && hasListeners && !isDocumentHidden && isNowPlayingVisible;
}

/**
 * Throttles text timestamps and synced lyrics updates to at most ~4Hz (250ms),
 * while allowing immediate updates on seeks, play/pause transitions, and track changes.
 */
export function shouldEmitCoarseProgress({
  nowMs,
  lastEmitMs,
  minIntervalMs = COARSE_PROGRESS_INTERVAL_MS,
  structuralChanged,
  seeked,
}: CoarseProgressGateInput): boolean {
  if (structuralChanged || seeked || lastEmitMs < 0) {
    return true;
  }
  return nowMs - lastEmitMs >= minIntervalMs;
}

/**
 * Reconciles an authoritative playback tick (from ExoPlayer or HTMLAudio) against
 * the currently displayed vsync-interpolated position. Micro-jitter (< 0.35s) during
 * continuous playback is prevented from snapping backward, while real seeks, restarts,
 * pauses, and track changes snap immediately.
 */
export function reconcileProgressAnchor({
  prevAnchor,
  displayedPositionSec,
  reportedPositionSec,
  durationSec,
  speed,
  trackId,
  isPlaying,
  nowMs,
}: AnchorReconcileInput): ProgressAnchor {
  const safeDuration =
    Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const safeSpeed =
    Number.isFinite(speed) && speed > 0 ? Math.max(0.25, Math.min(4, speed)) : 1;
  const safeReported = clampPosition(reportedPositionSec, safeDuration);

  const samePlayingStream =
    Boolean(prevAnchor) &&
    prevAnchor!.isPlaying &&
    isPlaying &&
    prevAnchor!.trackId === trackId &&
    trackId !== null;

  let nextPos = safeReported;
  if (samePlayingStream) {
    const drift = Math.abs(safeReported - displayedPositionSec);
    if (drift < 0.35 && displayedPositionSec > safeReported) {
      nextPos = clampPosition(displayedPositionSec, safeDuration);
    }
  }

  return {
    positionSec: nextPos,
    anchoredAtMs: nowMs,
    speed: safeSpeed,
    durationSec: safeDuration,
    trackId,
    isPlaying,
  };
}

export function computeInterpolatedPositionSec(
  anchor: ProgressAnchor,
  nowMs: number
): number {
  if (!anchor.isPlaying) {
    return clampPosition(anchor.positionSec, anchor.durationSec);
  }
  const elapsedSec = Math.max(0, (nowMs - anchor.anchoredAtMs) / 1000);
  const projected = anchor.positionSec + elapsedSec * anchor.speed;
  return roundMillis(clampPosition(projected, anchor.durationSec));
}

function clampPosition(posSec: number, durationSec: number): number {
  if (!Number.isFinite(posSec) || posSec <= 0) return 0;
  if (durationSec > 0) {
    return Math.min(durationSec, posSec);
  }
  return posSec;
}

function roundMillis(posSec: number): number {
  return Math.round(posSec * 1000) / 1000;
}
