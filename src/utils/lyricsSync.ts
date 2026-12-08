export const LYRICS_SEEK_JUMP_THRESHOLD_SEC = 1.8;
export const LYRICS_AUTO_RESUME_IDLE_MS = 6000;

export function computeLyricsTargetScrollTop(opts: {
  containerHeight: number;
  elementOffsetTop: number;
  elementHeight: number;
  scrollHeight: number;
  activeIndex: number;
  anchorRatio?: number;
}): number {
  const maxScrollTop = Math.max(0, opts.scrollHeight - opts.containerHeight);
  if (opts.activeIndex < 0) {
    return 0;
  }
  const ratio = opts.anchorRatio ?? 0.36;
  const idealTop =
    opts.elementOffsetTop -
    (opts.containerHeight * ratio - opts.elementHeight / 2);
  return Math.max(0, Math.min(maxScrollTop, Math.round(idealTop)));
}

export function isSignificantSeekJump(
  prevSec: number,
  nextSec: number,
  thresholdSec = LYRICS_SEEK_JUMP_THRESHOLD_SEC
): boolean {
  if (!Number.isFinite(prevSec) || !Number.isFinite(nextSec)) return false;
  return Math.abs(nextSec - prevSec) > thresholdSec;
}

export function shouldTreatScrollAsManual(opts: {
  nowMs: number;
  programmaticUntilMs: number;
  currentScrollTop?: number;
  expectedTargetTop?: number | null;
  tolerancePx?: number;
}): boolean {
  if (opts.nowMs <= opts.programmaticUntilMs) {
    return false;
  }
  if (
    typeof opts.currentScrollTop === 'number' &&
    typeof opts.expectedTargetTop === 'number'
  ) {
    const tolerance = opts.tolerancePx ?? 14;
    if (Math.abs(opts.currentScrollTop - opts.expectedTargetTop) <= tolerance) {
      return false;
    }
  }
  return true;
}

export function computeAutoScrollDurationMs(instant: boolean): number {
  return instant ? 220 : 520;
}
