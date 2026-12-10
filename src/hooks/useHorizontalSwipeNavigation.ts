import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  HORIZONTAL_PAGE_SWIPE_DISTANCE_PX,
  HORIZONTAL_SWIPE_ACTIVATION_PX,
  HORIZONTAL_SWIPE_VELOCITY,
  computeHorizontalDragOffset,
  evaluateHorizontalSwipeMove,
  inspectScrollAncestors,
  shouldBlockSwipeTarget,
  shouldCommitHorizontalSwipe,
} from '../utils/swipeNavigation';

export interface UseHorizontalSwipeNavigationOptions {
  enabled: boolean;
  canSwipeLeft: boolean;
  canSwipeRight: boolean;
  boundaryRef?: RefObject<HTMLElement | null>;
  distanceThresholdPx?: number;
  velocityThreshold?: number;
  ignoreHorizontalScrollers?: boolean;
  maxDragPx?: number;
  fullWidthDrag?: boolean;
  onSwipeLeft?: (releaseOffsetX: number) => void;
  onSwipeRight?: (releaseOffsetX: number) => void;
  onSwipeCancel?: (releaseOffsetX: number) => void;
}

export function useHorizontalSwipeNavigation({
  enabled,
  canSwipeLeft,
  canSwipeRight,
  boundaryRef,
  distanceThresholdPx = HORIZONTAL_PAGE_SWIPE_DISTANCE_PX,
  velocityThreshold = HORIZONTAL_SWIPE_VELOCITY,
  ignoreHorizontalScrollers = true,
  maxDragPx = 92,
  fullWidthDrag = false,
  onSwipeLeft,
  onSwipeRight,
  onSwipeCancel,
}: UseHorizontalSwipeNavigationOptions) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragOffsetRef = useRef(0);
  const setDragOffset = useCallback((next: number) => {
    dragOffsetRef.current = next;
    setDragOffsetX(next);
  }, []);

  const pointerDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
    locked: 'pending' | 'horizontal' | 'cancel';
  } | null>(null);

  const touchDragRef = useRef<{
    touchId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
    locked: 'pending' | 'horizontal' | 'cancel';
  } | null>(null);

  useEffect(() => {
    if (!enabled) {
      pointerDragRef.current = null;
      touchDragRef.current = null;
      setDragOffset(0);
      setIsDragging(false);
    }
  }, [enabled, setDragOffset]);

  const latestRef = useRef({
    enabled,
    canSwipeLeft,
    canSwipeRight,
    distanceThresholdPx,
    velocityThreshold,
    ignoreHorizontalScrollers,
    maxDragPx,
    fullWidthDrag,
    onSwipeLeft,
    onSwipeRight,
    onSwipeCancel,
  });
  latestRef.current = {
    enabled,
    canSwipeLeft,
    canSwipeRight,
    distanceThresholdPx,
    velocityThreshold,
    ignoreHorizontalScrollers,
    maxDragPx,
    fullWidthDrag,
    onSwipeLeft,
    onSwipeRight,
    onSwipeCancel,
  };

  const computeOffsetForDelta = useCallback(
    (deltaX: number) => {
      const cfg = latestRef.current;
      const dynamicWidth = cfg.fullWidthDrag
        ? boundaryRef?.current?.clientWidth ||
          (typeof window !== 'undefined' ? window.innerWidth : 400)
        : cfg.maxDragPx;
      return computeHorizontalDragOffset({
        deltaX,
        canSwipeLeft: cfg.canSwipeLeft,
        canSwipeRight: cfg.canSwipeRight,
        maxDragPx: dynamicWidth,
        fullWidthDrag: cfg.fullWidthDrag,
      });
    },
    [boundaryRef]
  );

  useEffect(() => {
    if (!enabled) return;
    const targetEl = boundaryRef?.current;
    if (!targetEl) return;

    const findMatchingTouch = (
      list: TouchList,
      touchId: number
    ): Touch | null => {
      for (let i = 0; i < list.length; i += 1) {
        const item = list.item(i);
        if (item && item.identifier === touchId) return item;
      }
      return null;
    };

    const onTouchStart = (e: TouchEvent) => {
      const cfg = latestRef.current;
      if (!cfg.enabled) return;
      if (e.touches.length !== 1) {
        touchDragRef.current = null;
        return;
      }
      const touch = e.changedTouches.item(0) ?? e.touches.item(0);
      if (!touch) return;
      if (shouldBlockSwipeTarget(e.target)) return;

      const hasSelection =
        typeof window !== 'undefined' &&
        Boolean(window.getSelection()?.toString()?.trim());
      if (hasSelection) return;

      if (cfg.ignoreHorizontalScrollers) {
        const { hasHorizontalScroller } = inspectScrollAncestors(
          e.target,
          targetEl
        );
        if (hasHorizontalScroller) return;
      }

      touchDragRef.current = {
        touchId: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        lastX: touch.clientX,
        locked: 'pending',
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const state = touchDragRef.current;
      if (!state) return;
      if (e.touches.length > 1) {
        const prevOffset = dragOffsetRef.current;
        state.locked = 'cancel';
        touchDragRef.current = null;
        setDragOffset(0);
        setIsDragging(false);
        if (prevOffset !== 0) {
          latestRef.current.onSwipeCancel?.(prevOffset);
        }
        return;
      }
      const activeTouch =
        findMatchingTouch(e.changedTouches, state.touchId) ??
        findMatchingTouch(e.touches, state.touchId);
      if (!activeTouch) return;
      if (state.locked === 'cancel') return;

      const deltaX = activeTouch.clientX - state.startX;
      const deltaY = activeTouch.clientY - state.startY;
      state.lastX = activeTouch.clientX;

      if (state.locked === 'pending') {
        const decision = evaluateHorizontalSwipeMove({
          deltaX,
          deltaY,
          activationPx: HORIZONTAL_SWIPE_ACTIVATION_PX,
        });
        if (decision === 'cancel') {
          state.locked = 'cancel';
          setDragOffset(0);
          setIsDragging(false);
          return;
        }
        if (decision === 'pending') return;

        state.locked = 'horizontal';
        setIsDragging(true);
        if (typeof window !== 'undefined') {
          try {
            window.getSelection()?.removeAllRanges();
          } catch {
            // Ignore
          }
        }
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      setDragOffset(computeOffsetForDelta(deltaX));
    };

    const finishTouch = (e: TouchEvent, cancelled: boolean) => {
      const state = touchDragRef.current;
      if (!state) return;
      const ended = findMatchingTouch(e.changedTouches, state.touchId);
      if (!ended && e.touches.length > 0) return;

      const releaseOffsetX = dragOffsetRef.current;
      touchDragRef.current = null;
      setIsDragging(false);
      setDragOffset(0);

      if (cancelled || state.locked !== 'horizontal') {
        if (releaseOffsetX !== 0) {
          latestRef.current.onSwipeCancel?.(releaseOffsetX);
        }
        return;
      }

      const finalX = ended ? ended.clientX : state.lastX;
      const deltaX = finalX - state.startX;
      const elapsedMs = Math.max(1, Date.now() - state.startTime);
      const velocity = deltaX / elapsedMs;
      const cfg = latestRef.current;

      const dir = shouldCommitHorizontalSwipe({
        deltaX,
        velocityPxPerMs: velocity,
        distanceThresholdPx: cfg.distanceThresholdPx,
        velocityThreshold: cfg.velocityThreshold,
      });

      if (dir === 'left' && cfg.canSwipeLeft) {
        cfg.onSwipeLeft?.(releaseOffsetX);
      } else if (dir === 'right' && cfg.canSwipeRight) {
        cfg.onSwipeRight?.(releaseOffsetX);
      } else if (releaseOffsetX !== 0) {
        cfg.onSwipeCancel?.(releaseOffsetX);
      }
    };

    const onTouchEnd = (e: TouchEvent) => finishTouch(e, false);
    const onTouchCancel = (e: TouchEvent) => finishTouch(e, true);

    targetEl.addEventListener('touchstart', onTouchStart, { passive: true });
    targetEl.addEventListener('touchmove', onTouchMove, { passive: false });
    targetEl.addEventListener('touchend', onTouchEnd, { passive: true });
    targetEl.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      targetEl.removeEventListener('touchstart', onTouchStart);
      targetEl.removeEventListener('touchmove', onTouchMove);
      targetEl.removeEventListener('touchend', onTouchEnd);
      targetEl.removeEventListener('touchcancel', onTouchCancel);
      touchDragRef.current = null;
    };
  }, [boundaryRef, computeOffsetForDelta, enabled, setDragOffset]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch') return;
      if (!enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (shouldBlockSwipeTarget(e.target)) return;

      const hasSelection =
        typeof window !== 'undefined' &&
        Boolean(window.getSelection()?.toString()?.trim());
      if (hasSelection) return;

      if (ignoreHorizontalScrollers) {
        const boundary = boundaryRef?.current ?? e.currentTarget;
        const { hasHorizontalScroller } = inspectScrollAncestors(
          e.target,
          boundary
        );
        if (hasHorizontalScroller) return;
      }

      pointerDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: Date.now(),
        lastX: e.clientX,
        locked: 'pending',
      };
    },
    [boundaryRef, enabled, ignoreHorizontalScrollers]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch') return;
      const state = pointerDragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      if (state.locked === 'cancel') return;

      const deltaX = e.clientX - state.startX;
      const deltaY = e.clientY - state.startY;
      state.lastX = e.clientX;

      if (state.locked === 'pending') {
        const decision = evaluateHorizontalSwipeMove({
          deltaX,
          deltaY,
          activationPx: HORIZONTAL_SWIPE_ACTIVATION_PX,
        });
        if (decision === 'cancel') {
          state.locked = 'cancel';
          setDragOffset(0);
          setIsDragging(false);
          return;
        }
        if (decision === 'pending') return;

        state.locked = 'horizontal';
        setIsDragging(true);
        if (typeof window !== 'undefined') {
          try {
            window.getSelection()?.removeAllRanges();
          } catch {
            // Ignore
          }
        }
        if (typeof e.currentTarget.setPointerCapture === 'function') {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
        }
      }

      setDragOffset(computeOffsetForDelta(deltaX));
    },
    [computeOffsetForDelta, setDragOffset]
  );

  const finishPointer = useCallback(
    (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
      if (e.pointerType === 'touch') return;
      const state = pointerDragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      const releaseOffsetX = dragOffsetRef.current;
      pointerDragRef.current = null;
      setIsDragging(false);
      setDragOffset(0);

      if (
        typeof e.currentTarget.hasPointerCapture === 'function' &&
        e.currentTarget.hasPointerCapture(e.pointerId)
      ) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }

      if (cancelled || state.locked !== 'horizontal') {
        if (releaseOffsetX !== 0) {
          latestRef.current.onSwipeCancel?.(releaseOffsetX);
        }
        return;
      }

      const deltaX = e.clientX - state.startX;
      const elapsedMs = Math.max(1, Date.now() - state.startTime);
      const velocity = deltaX / elapsedMs;
      const cfg = latestRef.current;

      const dir = shouldCommitHorizontalSwipe({
        deltaX,
        velocityPxPerMs: velocity,
        distanceThresholdPx: cfg.distanceThresholdPx,
        velocityThreshold: cfg.velocityThreshold,
      });

      if (dir === 'left' && cfg.canSwipeLeft) {
        cfg.onSwipeLeft?.(releaseOffsetX);
      } else if (dir === 'right' && cfg.canSwipeRight) {
        cfg.onSwipeRight?.(releaseOffsetX);
      } else if (releaseOffsetX !== 0) {
        cfg.onSwipeCancel?.(releaseOffsetX);
      }
    },
    [setDragOffset]
  );

  return {
    dragOffsetX,
    isDragging,
    bindHorizontalSwipeHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) =>
        finishPointer(e, false),
      onPointerCancel: (e: ReactPointerEvent<HTMLElement>) =>
        finishPointer(e, true),
    },
  };
}
