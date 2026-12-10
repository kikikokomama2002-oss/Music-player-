import type { ViewTab } from '../types/music';

export const SWIPE_DISMISS_DISTANCE_PX = 92;
export const SWIPE_DISMISS_VELOCITY = 0.52; // px per ms
export const SWIPE_ACTIVATION_THRESHOLD_PX = 10;
export const SWIPE_PAGE_BACK_TRIGGER_PX = 84;
export const HORIZONTAL_SWIPE_ACTIVATION_PX = 14;
export const HORIZONTAL_PAGE_SWIPE_DISTANCE_PX = 64;
export const HORIZONTAL_ARTWORK_SWIPE_DISTANCE_PX = 52;
export const HORIZONTAL_SWIPE_VELOCITY = 0.36; // px per ms
export const HORIZONTAL_TRANSITION_DURATION_MS = 340;
export const HORIZONTAL_TRANSITION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

export const MAIN_SWIPE_SECTIONS = [
  'home',
  'library',
  'playlists',
  'eq',
  'settings',
] as const;

export type MainSwipeSection = (typeof MAIN_SWIPE_SECTIONS)[number];

const LIBRARY_MAIN_VIEWS = new Set<ViewTab>([
  'tracks',
  'albums',
  'artists',
  'folders',
  'favorites',
]);

const LIBRARY_TAB_ORDER: ViewTab[] = [
  'tracks',
  'albums',
  'artists',
  'folders',
  'favorites',
];

export function getMainSectionIndexForView(view: ViewTab): number {
  if (view === 'home') return 0;
  if (LIBRARY_MAIN_VIEWS.has(view)) return 1;
  if (view === 'playlists') return 2;
  if (view === 'eq') return 3;
  if (view === 'settings') return 4;
  return -1;
}

export function resolveMainSwipeTargetView(
  currentView: ViewTab,
  direction: 'left' | 'right',
  preferredLibraryView: ViewTab = 'tracks'
): ViewTab | null {
  const idx = getMainSectionIndexForView(currentView);
  if (idx < 0) return null;
  // Swipe LEFT -> next section; Swipe RIGHT -> previous section
  const nextIdx = direction === 'left' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= MAIN_SWIPE_SECTIONS.length) {
    return null;
  }
  const targetSection = MAIN_SWIPE_SECTIONS[nextIdx];
  if (targetSection === 'library') {
    return LIBRARY_MAIN_VIEWS.has(preferredLibraryView)
      ? preferredLibraryView
      : 'tracks';
  }
  return targetSection;
}

export function resolveSectionTransitionDirection(
  fromView: ViewTab,
  toView: ViewTab
): 'left' | 'right' | null {
  if (fromView === toView) return null;
  const fromIdx = getMainSectionIndexForView(fromView);
  const toIdx = getMainSectionIndexForView(toView);
  if (fromIdx < 0 || toIdx < 0) return null;

  if (toIdx > fromIdx) return 'left';
  if (toIdx < fromIdx) return 'right';

  // Both are inside Library sub-tabs: animate smoothly left/right across tabs
  const fromTabIdx = LIBRARY_TAB_ORDER.indexOf(fromView);
  const toTabIdx = LIBRARY_TAB_ORDER.indexOf(toView);
  if (fromTabIdx >= 0 && toTabIdx >= 0 && fromTabIdx !== toTabIdx) {
    return toTabIdx > fromTabIdx ? 'left' : 'right';
  }
  return null;
}

export function computeHorizontalDragOffset(opts: {
  deltaX: number;
  canSwipeLeft: boolean;
  canSwipeRight: boolean;
  maxDragPx: number;
  fullWidthDrag?: boolean;
}): number {
  const { deltaX, canSwipeLeft, canSwipeRight, maxDragPx, fullWidthDrag } = opts;
  if (deltaX < 0 && !canSwipeLeft) {
    return -Math.min(22, Math.round(Math.abs(deltaX) * 0.16));
  }
  if (deltaX > 0 && !canSwipeRight) {
    return Math.min(22, Math.round(deltaX * 0.16));
  }
  if (fullWidthDrag) {
    const limit = Math.max(240, maxDragPx);
    return Math.max(-limit, Math.min(limit, Math.round(deltaX)));
  }
  const abs = Math.abs(deltaX);
  const damped = Math.round(
    maxDragPx * (1 - Math.exp(-abs / (maxDragPx * 1.45)))
  );
  return deltaX < 0 ? -damped : damped;
}

export function getNavEntryScrollKey(entry: {
  view: ViewTab;
  albumId?: string | null;
  artistName?: string | null;
  folderPath?: string | null;
  playlistId?: string | null;
}): string {
  switch (entry.view) {
    case 'album-detail':
      return `album-detail:${entry.albumId ?? ''}`;
    case 'artist-detail':
      return `artist-detail:${entry.artistName ?? ''}`;
    case 'folders':
      return `folders:${entry.folderPath ?? ''}`;
    case 'playlists':
      return `playlists:${entry.playlistId ?? ''}`;
    default:
      return entry.view;
  }
}

export function evaluateHorizontalSwipeMove(opts: {
  deltaX: number;
  deltaY: number;
  activationPx?: number;
}): 'pending' | 'horizontal' | 'cancel' {
  const threshold = opts.activationPx ?? HORIZONTAL_SWIPE_ACTIVATION_PX;
  const absX = Math.abs(opts.deltaX);
  const absY = Math.abs(opts.deltaY);

  if (absX < threshold && absY < threshold) {
    return 'pending';
  }
  // Vertical movement (scroll or pull-down Back) takes priority if significant
  if (absY >= threshold && absY >= absX * 0.85) {
    return 'cancel';
  }
  if (absX >= threshold && absX > absY * 1.3) {
    return 'horizontal';
  }
  return 'pending';
}

export function shouldCommitHorizontalSwipe(opts: {
  deltaX: number;
  velocityPxPerMs: number;
  distanceThresholdPx?: number;
  velocityThreshold?: number;
}): 'left' | 'right' | null {
  const distThresh = opts.distanceThresholdPx ?? HORIZONTAL_PAGE_SWIPE_DISTANCE_PX;
  const velThresh = opts.velocityThreshold ?? HORIZONTAL_SWIPE_VELOCITY;

  if (
    opts.deltaX <= -distThresh ||
    (opts.deltaX <= -28 && opts.velocityPxPerMs <= -velThresh)
  ) {
    return 'left';
  }
  if (
    opts.deltaX >= distThresh ||
    (opts.deltaX >= 28 && opts.velocityPxPerMs >= velThresh)
  ) {
    return 'right';
  }
  return null;
}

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
