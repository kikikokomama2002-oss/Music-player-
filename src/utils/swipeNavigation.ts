export const SWIPE_DISMISS_DISTANCE_PX = 92;
export const SWIPE_DISMISS_VELOCITY = 0.52; // px per ms
export const SWIPE_ACTIVATION_THRESHOLD_PX = 10;
export const SWIPE_PAGE_BACK_TRIGGER_PX = 84;

const INTERACTIVE_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'BUTTON',
  'A',
  'LABEL',
]);

const INTERACTIVE_ROLES = new Set([
  'slider',
  'switch',
  'checkbox',
  'radio',
  'scrollbar',
]);

export function isInteractiveElementTag(
  tagName: string,
  role?: string | null
): boolean {
  if (INTERACTIVE_TAGS.has(tagName.toUpperCase())) return true;
  if (role && INTERACTIVE_ROLES.has(role.toLowerCase())) return true;
  return false;
}

export function canStartVerticalSwipe(opts: {
  blockedTarget: boolean;
  hasTextSelection: boolean;
  fromHandle: boolean;
  ancestorScrollTop: number;
  hasHorizontalConflict?: boolean;
}): boolean {
  if (opts.blockedTarget) return false;
  if (opts.hasTextSelection) return false;
  if (opts.fromHandle) return true;
  if (opts.ancestorScrollTop > 2) return false;
  return true;
}

export function evaluateVerticalSwipeMove(opts: {
  deltaX: number;
  deltaY: number;
  activationPx?: number;
}): 'pending' | 'vertical' | 'cancel' {
  const threshold = opts.activationPx ?? SWIPE_ACTIVATION_THRESHOLD_PX;
  const absX = Math.abs(opts.deltaX);
  const absY = Math.abs(opts.deltaY);

  if (absX < threshold && absY < threshold) {
    return 'pending';
  }
  // If user is swiping horizontally (e.g. horizontal carousels) or upwards (normal scroll down)
  if (opts.deltaY < -threshold) {
    return 'cancel';
  }
  if (absX > threshold && absX >= absY * 0.95) {
    return 'cancel';
  }
  if (opts.deltaY >= threshold && opts.deltaY > absX * 1.15) {
    return 'vertical';
  }
  return 'pending';
}

export function shouldCommitSwipe(opts: {
  deltaY: number;
  velocityPxPerMs: number;
  distanceThresholdPx?: number;
  velocityThreshold?: number;
}): boolean {
  const distThresh = opts.distanceThresholdPx ?? SWIPE_DISMISS_DISTANCE_PX;
  const velThresh = opts.velocityThreshold ?? SWIPE_DISMISS_VELOCITY;
  if (opts.deltaY >= distThresh) return true;
  if (opts.deltaY >= 40 && opts.velocityPxPerMs >= velThresh) return true;
  return false;
}

export function computeDampedPullOffset(
  deltaY: number,
  maxPullPx = 136
): number {
  if (deltaY <= 0) return 0;
  return Math.round(
    maxPullPx * (1 - Math.exp(-deltaY / (maxPullPx * 1.45)))
  );
}

export function shouldBlockSwipeTarget(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined') return false;
  const el = target instanceof Element ? target : null;
  if (!el) return false;
  if (
    el.closest(
      'input, textarea, select, option, button, a, label, [role="slider"], [role="switch"], [role="menu"], [role="menuitem"], [role="menuitemradio"], [contenteditable="true"], [data-no-swipe="true"], [data-np-popover="true"], [data-track-menu="true"], [data-track-menu-trigger="true"]'
    )
  ) {
    return true;
  }
  return false;
}

export function inspectScrollAncestors(
  target: EventTarget | null,
  boundary: HTMLElement | null
): { maxScrollTop: number; hasHorizontalScroller: boolean } {
  if (!target || typeof HTMLElement === 'undefined') {
    return { maxScrollTop: 0, hasHorizontalScroller: false };
  }
  let el: HTMLElement | null = target instanceof HTMLElement ? target : null;
  let maxScrollTop = 0;
  let hasHorizontalScroller = false;

  while (el && el !== boundary) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const overflowX = style.overflowX;

    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight + 2
    ) {
      maxScrollTop = Math.max(maxScrollTop, el.scrollTop);
    }

    if (
      (overflowX === 'auto' || overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 4
    ) {
      hasHorizontalScroller = true;
    }

    el = el.parentElement;
  }

  if (boundary) {
    maxScrollTop = Math.max(maxScrollTop, boundary.scrollTop);
  }

  return { maxScrollTop, hasHorizontalScroller };
}
