import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  SWIPE_DISMISS_DISTANCE_PX,
  SWIPE_DISMISS_VELOCITY,
  canStartVerticalSwipe,
  computeDampedPullOffset,
  evaluateVerticalSwipeMove,
  inspectScrollAncestors,
  shouldBlockSwipeTarget,
  shouldCommitSwipe,
} from '../utils/swipeNavigation';

export interface UseSwipeDownDismissOptions {
  enabled: boolean;
  onDismiss: () => void;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  boundaryRef?: RefObject<HTMLElement | null>;
  distanceThresholdPx?: number;
  velocityThreshold?: number;
  /** 'dismiss' slides out to viewport height; 'pull' dampens offset and triggers on release */
  mode?: 'dismiss' | 'pull';
  maxPullPx?: number;
}

export function useSwipeDownDismiss({
  enabled,
  onDismiss,
  scrollContainerRef,
  boundaryRef,
  distanceThresholdPx = SWIPE_DISMISS_DISTANCE_PX,
  velocityThreshold = SWIPE_DISMISS_VELOCITY,
  mode = 'dismiss',
  maxPullPx = 136,
}: UseSwipeDownDismissOptions) {
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [suppressTransition, setSuppressTransition] = useState(false);

  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    lastY: number;
    fromHandle: boolean;
    locked: 'pending' | 'vertical' | 'cancel';
  } | null>(null);

  const touchDragRef = useRef<{
    touchId: number;
    targetNode: EventTarget | null;
    startX: number;
    startY: number;
    startTime: number;
    lastY: number;
    fromHandle: boolean;
    locked: 'pending' | 'vertical' | 'cancel';
  } | null>(null);

  const closeTimerRef = useRef<number | null>(null);
  const suppressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      dragRef.current = null;
      touchDragRef.current = null;
      setDragOffsetPx(0);
      setIsDragging(false);
      setIsClosing(false);
      setSuppressTransition(false);
    }
  }, [enabled]);

  const triggerAnimatedDismiss = useCallback(() => {
    if (mode === 'pull') {
      setDragOffsetPx(0);
      setIsDragging(false);
      onDismiss();
      return;
    }
    const measuredHeight = Math.max(
      boundaryRef?.current?.clientHeight ?? 0,
      scrollContainerRef?.current?.clientHeight ?? 0,
      typeof window !== 'undefined' ? window.innerHeight : 640,
      540
    );
    setIsClosing(true);
    setDragOffsetPx(measuredHeight);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setSuppressTransition(true);
      setIsClosing(false);
      setDragOffsetPx(0);
      onDismiss();
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
      suppressTimerRef.current = window.setTimeout(() => {
        suppressTimerRef.current = null;
        setSuppressTransition(false);
      }, 48);
    }, 185);
  }, [boundaryRef, mode, onDismiss, scrollContainerRef]);

  const latestConfigRef = useRef({
    enabled,
    isClosing,
    mode,
    maxPullPx,
    distanceThresholdPx,
    velocityThreshold,
    triggerAnimatedDismiss,
  });
  latestConfigRef.current = {
    enabled,
    isClosing,
    mode,
    maxPullPx,
    distanceThresholdPx,
    velocityThreshold,
    triggerAnimatedDismiss,
  };

  useEffect(() => {
    if (!enabled) return;
    const targetEl = boundaryRef?.current ?? scrollContainerRef?.current;
    if (!targetEl) return;

    const findMatchingTouch = (
      touchList: TouchList,
      touchId: number
    ): Touch | null => {
      for (let i = 0; i < touchList.length; i += 1) {
        const item = touchList.item(i);
        if (item && item.identifier === touchId) {
          return item;
        }
      }
      return null;
    };

    const onTouchStart = (e: TouchEvent) => {
      const cfg = latestConfigRef.current;
      if (!cfg.enabled || cfg.isClosing) return;
      if (e.touches.length !== 1) {
        touchDragRef.current = null;
        return;
      }
      const touch = e.changedTouches.item(0) ?? e.touches.item(0);
      if (!touch) return;
      if (shouldBlockSwipeTarget(e.target)) return;

      const targetElement = e.target instanceof Element ? e.target : null;
      const fromHandle = Boolean(targetElement?.closest('[data-drag-handle="true"]'));

      const boundary = boundaryRef?.current ?? scrollContainerRef?.current ?? targetEl;
      const { maxScrollTop } = inspectScrollAncestors(e.target, boundary);
      const containerTop = scrollContainerRef?.current?.scrollTop ?? 0;
      const effectiveScrollTop = Math.max(maxScrollTop, containerTop);

      const hasSelection =
        typeof window !== 'undefined' &&
        Boolean(window.getSelection()?.toString()?.trim());

      if (
        !canStartVerticalSwipe({
          blockedTarget: false,
          hasTextSelection: hasSelection,
          fromHandle,
          ancestorScrollTop: effectiveScrollTop,
        })
      ) {
        return;
      }

      touchDragRef.current = {
        touchId: touch.identifier,
        targetNode: e.target,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        lastY: touch.clientY,
        fromHandle,
        locked: 'pending',
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const state = touchDragRef.current;
      if (!state) return;

      if (e.touches.length > 1) {
        state.locked = 'cancel';
        touchDragRef.current = null;
        setDragOffsetPx(0);
        setIsDragging(false);
        return;
      }

      const activeTouch =
        findMatchingTouch(e.changedTouches, state.touchId) ??
        findMatchingTouch(e.touches, state.touchId);
      if (!activeTouch) return;
      if (state.locked === 'cancel') return;

      const deltaX = activeTouch.clientX - state.startX;
      const deltaY = activeTouch.clientY - state.startY;
      state.lastY = activeTouch.clientY;

      if (state.locked === 'pending') {
        const decision = evaluateVerticalSwipeMove({
          deltaX,
          deltaY,
          activationPx: 6,
        });
        if (decision === 'cancel') {
          state.locked = 'cancel';
          setDragOffsetPx(0);
          setIsDragging(false);
          return;
        }
        if (decision === 'pending') {
          return;
        }
        if (!state.fromHandle) {
          const boundary = boundaryRef?.current ?? scrollContainerRef?.current ?? targetEl;
          const { maxScrollTop } = inspectScrollAncestors(state.targetNode, boundary);
          const containerTop = scrollContainerRef?.current?.scrollTop ?? 0;
          if (Math.max(maxScrollTop, containerTop) > 2) {
            state.locked = 'cancel';
            return;
          }
        }
        state.locked = 'vertical';
        setIsDragging(true);
        if (typeof window !== 'undefined') {
          try {
            window.getSelection()?.removeAllRanges();
          } catch {
            // Ignore selection errors
          }
        }
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      const cfg = latestConfigRef.current;
      const rawY = Math.max(0, deltaY);
      setDragOffsetPx(
        cfg.mode === 'pull' ? computeDampedPullOffset(rawY, cfg.maxPullPx) : rawY
      );
    };

    const finishTouch = (e: TouchEvent, cancelled: boolean) => {
      const state = touchDragRef.current;
      if (!state) return;
      const endedTouch = findMatchingTouch(e.changedTouches, state.touchId);
      if (!endedTouch && e.touches.length > 0) return;

      touchDragRef.current = null;
      setIsDragging(false);

      if (cancelled || state.locked !== 'vertical') {
        setDragOffsetPx(0);
        return;
      }

      const finalY = endedTouch ? endedTouch.clientY : state.lastY;
      const deltaY = Math.max(0, finalY - state.startY);
      const elapsedMs = Math.max(1, Date.now() - state.startTime);
      const velocity = deltaY / elapsedMs;
      const cfg = latestConfigRef.current;

      if (
        shouldCommitSwipe({
          deltaY,
          velocityPxPerMs: velocity,
          distanceThresholdPx: cfg.distanceThresholdPx,
          velocityThreshold: cfg.velocityThreshold,
        })
      ) {
        cfg.triggerAnimatedDismiss();
      } else {
        setDragOffsetPx(0);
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
  }, [enabled, boundaryRef, scrollContainerRef]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, fromHandle = false) => {
      if (e.pointerType === 'touch') return;
      if (!enabled || isClosing) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (shouldBlockSwipeTarget(e.target)) return;

      const boundary = boundaryRef?.current ?? scrollContainerRef?.current ?? e.currentTarget;
      const { maxScrollTop } = inspectScrollAncestors(e.target, boundary);
      const containerTop = scrollContainerRef?.current?.scrollTop ?? 0;
      const effectiveScrollTop = Math.max(maxScrollTop, containerTop);

      const hasSelection =
        typeof window !== 'undefined' &&
        Boolean(window.getSelection()?.toString()?.trim());

      if (
        !canStartVerticalSwipe({
          blockedTarget: false,
          hasTextSelection: hasSelection,
          fromHandle,
          ancestorScrollTop: effectiveScrollTop,
        })
      ) {
        return;
      }

      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: Date.now(),
        lastY: e.clientY,
        fromHandle,
        locked: 'pending',
      };
    },
    [boundaryRef, enabled, isClosing, scrollContainerRef]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch') return;
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      if (state.locked === 'cancel') return;

      const deltaX = e.clientX - state.startX;
      const deltaY = e.clientY - state.startY;
      state.lastY = e.clientY;

      if (state.locked === 'pending') {
        const decision = evaluateVerticalSwipeMove({ deltaX, deltaY });
        if (decision === 'cancel') {
          state.locked = 'cancel';
          setDragOffsetPx(0);
          setIsDragging(false);
          return;
        }
        if (decision === 'pending') {
          return;
        }
        // Re-verify scroll top right as vertical gesture begins
        if (!state.fromHandle) {
          const boundary = boundaryRef?.current ?? scrollContainerRef?.current ?? e.currentTarget;
          const { maxScrollTop } = inspectScrollAncestors(e.target, boundary);
          const containerTop = scrollContainerRef?.current?.scrollTop ?? 0;
          if (Math.max(maxScrollTop, containerTop) > 2) {
            state.locked = 'cancel';
            return;
          }
        }
        state.locked = 'vertical';
        setIsDragging(true);
        if (typeof window !== 'undefined') {
          try {
            window.getSelection()?.removeAllRanges();
          } catch {
            // Ignore selection errors
          }
        }
        if (typeof e.currentTarget.setPointerCapture === 'function') {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors on synthetic events
          }
        }
      }

      const rawY = Math.max(0, deltaY);
      setDragOffsetPx(
        mode === 'pull' ? computeDampedPullOffset(rawY, maxPullPx) : rawY
      );
    },
    [boundaryRef, maxPullPx, mode, scrollContainerRef]
  );

  const finishPointer = useCallback(
    (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
      if (e.pointerType === 'touch') return;
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      dragRef.current = null;
      setIsDragging(false);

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

      if (cancelled || state.locked !== 'vertical') {
        setDragOffsetPx(0);
        return;
      }

      const deltaY = Math.max(0, e.clientY - state.startY);
      const elapsedMs = Math.max(1, Date.now() - state.startTime);
      const velocity = deltaY / elapsedMs;

      if (
        shouldCommitSwipe({
          deltaY,
          velocityPxPerMs: velocity,
          distanceThresholdPx,
          velocityThreshold,
        })
      ) {
        triggerAnimatedDismiss();
      } else {
        setDragOffsetPx(0);
      }
    },
    [distanceThresholdPx, triggerAnimatedDismiss, velocityThreshold]
  );

  const pullProgress = Math.min(1, dragOffsetPx / Math.max(1, distanceThresholdPx));
  const isReady = dragOffsetPx >= distanceThresholdPx;

  return {
    dragOffsetPx,
    isDragging,
    isClosing,
    suppressTransition,
    pullProgress,
    isReady,
    triggerAnimatedDismiss,
    bindSwipeHandlers: {
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) =>
        handlePointerDown(e, false),
      onPointerMove: handlePointerMove,
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) =>
        finishPointer(e, false),
      onPointerCancel: (e: ReactPointerEvent<HTMLElement>) =>
        finishPointer(e, true),
    },
    onHandlePointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch') return;
      e.stopPropagation();
      handlePointerDown(e, true);
    },
  };
}
