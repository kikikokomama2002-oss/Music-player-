/**
 * Distance divisor for ScrollRise vertical progress normalization against the
 * visible `<main>` viewport height.
 *
 * Lower values (e.g. 0.55–0.65) make cards finish rising sooner near the bottom;
 * higher values (e.g. 0.78–0.90) stretch the travel span for a calmer, slightly
 * slower rise.
 */
export const SCROLL_RISE_DISTANCE_DIVISOR = 0.78;
export const SCROLL_RISE_MAX_OFFSET_PX = 24;
export const SCROLL_RISE_MIN_OPACITY = 0.28;
export const SCROLL_RISE_BOTTOM_SETTLE_PX = 120;
export const SCROLL_RISE_INITIAL_VISIBLE_MARGIN_PX = 2;

export interface ScrollRiseMeasureInput {
  elementTop: number;
  elementBottom: number;
  elementWidth: number;
  elementHeight: number;
  containerTop: number;
  containerBottom: number;
  containerHeight: number;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  wasSettled: boolean;
  isInitialMount: boolean;
  disabled?: boolean;
  reducedMotion?: boolean;
  hasIntermediateScroller?: boolean;
  distanceDivisor?: number;
  maxOffsetPx?: number;
  minOpacity?: number;
}

export interface ScrollRiseState {
  progress: number;
  opacity: number;
  offsetY: number;
  settled: boolean;
}

const VISIBLE_SETTLED_STATE: ScrollRiseState = {
  progress: 1,
  opacity: 1,
  offsetY: 0,
  settled: true,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 1;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function easeOutQuad(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c);
}

export function computeScrollRiseState(
  input: ScrollRiseMeasureInput
): ScrollRiseState {
  try {
    const {
      elementTop,
      elementBottom,
      elementWidth,
      elementHeight,
      containerTop,
      containerBottom,
      containerHeight,
      scrollTop,
      scrollHeight,
      clientHeight,
      wasSettled,
      isInitialMount,
      disabled = false,
      reducedMotion = false,
      hasIntermediateScroller = false,
      distanceDivisor = SCROLL_RISE_DISTANCE_DIVISOR,
      maxOffsetPx = SCROLL_RISE_MAX_OFFSET_PX,
      minOpacity = SCROLL_RISE_MIN_OPACITY,
    } = input;

    if (disabled || reducedMotion || hasIntermediateScroller) {
      return VISIBLE_SETTLED_STATE;
    }

    if (
      !Number.isFinite(elementTop) ||
      !Number.isFinite(elementBottom) ||
      !Number.isFinite(elementWidth) ||
      !Number.isFinite(elementHeight) ||
      !Number.isFinite(containerTop) ||
      !Number.isFinite(containerBottom) ||
      !Number.isFinite(containerHeight) ||
      !Number.isFinite(scrollTop) ||
      !Number.isFinite(scrollHeight) ||
      !Number.isFinite(clientHeight) ||
      containerHeight <= 0 ||
      elementWidth <= 0 ||
      elementHeight <= 0
    ) {
      // Fail safe: never hide content when measurements are unavailable or invalid.
      return VISIBLE_SETTLED_STATE;
    }

    if (wasSettled) {
      return VISIBLE_SETTLED_STATE;
    }

    const safeMinOpacity = Number.isFinite(minOpacity)
      ? Math.max(0.05, Math.min(1, minOpacity))
      : SCROLL_RISE_MIN_OPACITY;
    const safeMaxOffset = Number.isFinite(maxOffsetPx)
      ? Math.max(0, maxOffsetPx)
      : SCROLL_RISE_MAX_OFFSET_PX;

    // Cards already on screen or scrolled above the fold on initial mount/navigation
    // start settled and fully visible with zero flash or pop-in.
    if (isInitialMount) {
      if (elementTop < containerBottom - SCROLL_RISE_INITIAL_VISIBLE_MARGIN_PX) {
        return VISIBLE_SETTLED_STATE;
      }
      return {
        progress: 0,
        opacity: safeMinOpacity,
        offsetY: safeMaxOffset,
        settled: false,
      };
    }

    const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
    const remainingScrollPx = Math.max(
      0,
      maxScrollTop - Math.max(0, scrollTop)
    );

    // Cards visible near the very bottom of `<main>` must finish rising cleanly.
    if (
      elementTop < containerBottom - SCROLL_RISE_INITIAL_VISIBLE_MARGIN_PX &&
      remainingScrollPx <= 4
    ) {
      return VISIBLE_SETTLED_STATE;
    }

    const safeDivisor =
      Number.isFinite(distanceDivisor) && distanceDivisor > 0
        ? distanceDivisor
        : SCROLL_RISE_DISTANCE_DIVISOR;
    const divisorPx = Math.max(1, containerHeight * safeDivisor);
    const distanceFromBottom = containerBottom - elementTop;
    const linear = clamp01(distanceFromBottom / divisorPx);

    const bottomBoost =
      elementTop < containerBottom - SCROLL_RISE_INITIAL_VISIBLE_MARGIN_PX &&
      remainingScrollPx < SCROLL_RISE_BOTTOM_SETTLE_PX
        ? clamp01(1 - remainingScrollPx / SCROLL_RISE_BOTTOM_SETTLE_PX)
        : 0;

    const raw = Math.max(linear, bottomBoost);
    if (raw >= 0.995 || elementBottom <= containerTop) {
      return VISIBLE_SETTLED_STATE;
    }

    const eased = easeOutQuad(raw);
    const opacity = Number(
      (safeMinOpacity + (1 - safeMinOpacity) * eased).toFixed(3)
    );
    const offsetY = Number(((1 - eased) * safeMaxOffset).toFixed(2));

    return {
      progress: eased,
      opacity,
      offsetY,
      settled: false,
    };
  } catch {
    return VISIBLE_SETTLED_STATE;
  }
}

export function hasIntermediateScrollContainer(
  element: HTMLElement | null,
  rootMain: HTMLElement | null
): boolean {
  try {
    if (
      typeof window === 'undefined' ||
      !element ||
      !rootMain ||
      element === rootMain
    ) {
      return true;
    }

    let node: HTMLElement | null = element.parentElement;
    while (node && node !== rootMain) {
      const style = window.getComputedStyle(node);
      const isHorizontalScroller =
        (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
        node.scrollWidth > node.clientWidth + 1;
      const isVerticalScroller =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight + 1;

      if (isHorizontalScroller || isVerticalScroller) {
        return true;
      }
      node = node.parentElement;
    }

    // Only participate in ScrollRise if element is actually inside `rootMain`.
    return node !== rootMain;
  } catch {
    return true;
  }
}
