import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import {
  SCROLL_RISE_DISTANCE_DIVISOR,
  computeScrollRiseState,
  hasIntermediateScrollContainer,
  type ScrollRiseState,
} from '../utils/scrollRise';

interface ContainerSnapshot {
  scrollEl: HTMLElement;
  containerTop: number;
  containerBottom: number;
  containerHeight: number;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  reducedMotion: boolean;
  recheckScroller: boolean;
}

type ScrollRiseItemCallback = (
  snapshot: ContainerSnapshot | null,
  isInitialMount: boolean
) => void;

interface ScrollRiseContextValue {
  enabled: boolean;
  resetKey: string;
  register: (cb: ScrollRiseItemCallback) => () => void;
  measureSingle: (cb: ScrollRiseItemCallback, isInitialMount: boolean) => void;
}

const DISABLED_CONTEXT: ScrollRiseContextValue = {
  enabled: false,
  resetKey: '',
  register: () => () => {},
  measureSingle: () => {},
};

const ScrollRiseContext = createContext<ScrollRiseContextValue>(DISABLED_CONTEXT);

function prefersReducedMotionNow(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function captureContainerSnapshot(
  scrollEl: HTMLElement | null,
  reducedMotion: boolean,
  recheckScroller: boolean
): ContainerSnapshot | null {
  if (!scrollEl || reducedMotion) return null;
  try {
    const rect = scrollEl.getBoundingClientRect();
    if (!rect || rect.height <= 0 || rect.width <= 0) {
      return null;
    }
    return {
      scrollEl,
      containerTop: rect.top,
      containerBottom: rect.bottom,
      containerHeight: rect.height,
      scrollTop: scrollEl.scrollTop,
      scrollHeight: scrollEl.scrollHeight,
      clientHeight: scrollEl.clientHeight,
      reducedMotion,
      recheckScroller,
    };
  } catch {
    return null;
  }
}

export function ScrollRiseProvider({
  scrollContainer,
  active,
  paused = false,
  resetKey,
  children,
}: {
  scrollContainer: HTMLElement | null;
  active: boolean;
  paused?: boolean;
  resetKey: string;
  children: ReactNode;
}) {
  const itemsRef = useRef<Set<ScrollRiseItemCallback>>(new Set());
  const rafIdRef = useRef<number | null>(null);
  const needsRecheckRef = useRef(false);
  const reducedMotionRef = useRef<boolean>(prefersReducedMotionNow());

  const enabled = Boolean(active && scrollContainer);

  const flushFrame = useCallback(
    (isInitialMount: boolean, recheckScroller: boolean) => {
      const snapshot =
        active && scrollContainer
          ? captureContainerSnapshot(
              scrollContainer,
              reducedMotionRef.current,
              recheckScroller
            )
          : null;

      itemsRef.current.forEach((cb) => {
        try {
          cb(snapshot, isInitialMount);
        } catch {
          // Fail safe inside item callback
        }
      });
    },
    [active, scrollContainer]
  );

  const scheduleUpdate = useCallback(
    (recheckScroller = false) => {
      if (!active || !scrollContainer || paused) return;
      if (recheckScroller) {
        needsRecheckRef.current = true;
      }
      if (
        typeof window === 'undefined' ||
        typeof window.requestAnimationFrame !== 'function'
      ) {
        const recheck = needsRecheckRef.current;
        needsRecheckRef.current = false;
        flushFrame(false, recheck);
        return;
      }
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const recheck = needsRecheckRef.current;
        needsRecheckRef.current = false;
        flushFrame(false, recheck);
      });
    },
    [active, flushFrame, paused, scrollContainer]
  );

  // Listen for live `prefers-reduced-motion` changes
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotionRef.current = mq.matches;
      if (mq.matches) {
        flushFrame(false, false);
      }
    };
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, [flushFrame]);

  // Synchronous initial pass on mount / navigation / pane activation so on-screen cards
  // are settled immediately with zero flash of empty content.
  useLayoutEffect(() => {
    flushFrame(true, true);
  }, [flushFrame, resetKey]);

  // Attach scroll-only listener on `<main>` plus resize observers. No idle rAF loop.
  useEffect(() => {
    if (!active || !scrollContainer || paused) {
      if (
        rafIdRef.current !== null &&
        typeof window !== 'undefined' &&
        typeof window.cancelAnimationFrame === 'function'
      ) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      return;
    }

    const onScroll = () => {
      scheduleUpdate(false);
    };
    const onResize = () => {
      scheduleUpdate(true);
    };

    scrollContainer.addEventListener('scroll', onScroll, { passive: true });
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', onResize, { passive: true });
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        scheduleUpdate(true);
      });
      resizeObserver.observe(scrollContainer);
    }

    return () => {
      scrollContainer.removeEventListener('scroll', onScroll);
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', onResize);
      }
      resizeObserver?.disconnect();
      if (
        rafIdRef.current !== null &&
        typeof window !== 'undefined' &&
        typeof window.cancelAnimationFrame === 'function'
      ) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [active, paused, scheduleUpdate, scrollContainer]);

  const register = useCallback((cb: ScrollRiseItemCallback) => {
    itemsRef.current.add(cb);
    return () => {
      itemsRef.current.delete(cb);
    };
  }, []);

  const measureSingle = useCallback(
    (cb: ScrollRiseItemCallback, isInitialMount: boolean) => {
      const snapshot =
        active && scrollContainer
          ? captureContainerSnapshot(
              scrollContainer,
              reducedMotionRef.current,
              true
            )
          : null;
      try {
        cb(snapshot, isInitialMount);
      } catch {
        // Fail safe to visible
      }
    },
    [active, scrollContainer]
  );

  const value = useMemo<ScrollRiseContextValue>(
    () => ({
      enabled,
      resetKey,
      register,
      measureSingle,
    }),
    [enabled, measureSingle, register, resetKey]
  );

  return (
    <ScrollRiseContext.Provider value={value}>
      {children}
    </ScrollRiseContext.Provider>
  );
}

type ScrollRiseTag = 'div' | 'article' | 'li' | 'section';

interface ScrollRiseProps {
  children: ReactNode;
  as?: ScrollRiseTag;
  className?: string;
  innerClassName?: string;
  disabled?: boolean;
  distanceDivisor?: number;
}

function clearInnerStyles(inner: HTMLDivElement | null) {
  if (!inner) return;
  if (inner.style.opacity !== '') inner.style.opacity = '';
  if (inner.style.transform !== '') inner.style.transform = '';
}

function applyInnerStyles(inner: HTMLDivElement | null, state: ScrollRiseState) {
  if (!inner) return;
  if (state.settled || (state.offsetY === 0 && state.opacity >= 0.999)) {
    clearInnerStyles(inner);
    return;
  }
  const nextOpacity = String(state.opacity);
  const nextTransform = `translate3d(0, ${state.offsetY}px, 0)`;
  if (inner.style.opacity !== nextOpacity) {
    inner.style.opacity = nextOpacity;
  }
  if (inner.style.transform !== nextTransform) {
    inner.style.transform = nextTransform;
  }
}

export function ScrollRise({
  children,
  as = 'div',
  className,
  innerClassName,
  disabled = false,
  distanceDivisor = SCROLL_RISE_DISTANCE_DIVISOR,
}: ScrollRiseProps) {
  const ctx = useContext(ScrollRiseContext);
  const outerRef = useRef<HTMLElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const settledRef = useRef(false);
  const intermediateScrollerRef = useRef<boolean | null>(null);

  const measureAndApply = useCallback<ScrollRiseItemCallback>(
    (snapshot, isInitialMount) => {
      const outer = outerRef.current;
      const inner = innerRef.current;
      if (!inner) return;

      if (disabled || !snapshot || !outer || snapshot.reducedMotion) {
        settledRef.current = true;
        clearInnerStyles(inner);
        return;
      }

      try {
        if (
          isInitialMount ||
          snapshot.recheckScroller ||
          intermediateScrollerRef.current === null
        ) {
          intermediateScrollerRef.current = hasIntermediateScrollContainer(
            outer,
            snapshot.scrollEl
          );
        }

        if (intermediateScrollerRef.current) {
          settledRef.current = true;
          clearInnerStyles(inner);
          return;
        }

        const rect = outer.getBoundingClientRect();
        const state = computeScrollRiseState({
          elementTop: rect.top,
          elementBottom: rect.bottom,
          elementWidth: rect.width,
          elementHeight: rect.height,
          containerTop: snapshot.containerTop,
          containerBottom: snapshot.containerBottom,
          containerHeight: snapshot.containerHeight,
          scrollTop: snapshot.scrollTop,
          scrollHeight: snapshot.scrollHeight,
          clientHeight: snapshot.clientHeight,
          wasSettled: settledRef.current,
          isInitialMount,
          disabled,
          reducedMotion: snapshot.reducedMotion,
          hasIntermediateScroller: false,
          distanceDivisor,
        });

        if (state.settled) {
          settledRef.current = true;
        }
        applyInnerStyles(inner, state);
      } catch {
        // Fail safe: keep content visible if anything fails during measurement.
        settledRef.current = true;
        clearInnerStyles(inner);
      }
    },
    [disabled, distanceDivisor]
  );

  // Reset settlement when navigating to a new key inside the same pane
  useLayoutEffect(() => {
    settledRef.current = false;
    intermediateScrollerRef.current = null;
  }, [ctx.resetKey, disabled]);

  useLayoutEffect(() => {
    if (!ctx.enabled || disabled) {
      settledRef.current = true;
      clearInnerStyles(innerRef.current);
      return;
    }

    const unregister = ctx.register(measureAndApply);
    ctx.measureSingle(measureAndApply, true);

    return () => {
      unregister();
    };
  }, [ctx, disabled, measureAndApply]);

  const setOuterRef = (node: HTMLElement | null) => {
    outerRef.current = node;
  };

  if (as === 'li') {
    return (
      <li ref={setOuterRef} className={className}>
        <div ref={innerRef} className={innerClassName}>
          {children}
        </div>
      </li>
    );
  }

  if (as === 'article') {
    return (
      <article ref={setOuterRef} className={className}>
        <div ref={innerRef} className={innerClassName}>
          {children}
        </div>
      </article>
    );
  }

  if (as === 'section') {
    return (
      <section ref={setOuterRef} className={className}>
        <div ref={innerRef} className={innerClassName}>
          {children}
        </div>
      </section>
    );
  }

  return (
    <div ref={setOuterRef} className={className}>
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </div>
  );
}
