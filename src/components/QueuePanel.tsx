import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, ListMusic, Pause, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import type { SavedQueue, Track } from '../types/music';
import { computeVirtualWindow, formatTimecode } from '../utils/musicLogic';
import { CoverArt, PlayingEqBars } from './CoverArt';

interface QueuePanelProps {
  queueTracks: Track[];
  savedQueues: SavedQueue[];
  activeQueueId: string;
  currentTrackId: string | null;
  isPlaying: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSwitchQueue: (queueId: string) => void;
  onCreateQueue: (name: string) => { ok: boolean; error?: string };
  onRenameQueue: (queueId: string, newName: string) => { ok: boolean; error?: string };
  onDeleteQueue: (queueId: string) => void;
  onPlayTrack: (trackId: string) => void;
  onTogglePlayPause: () => void;
  onMoveItem: (fromIndex: number, toIndex: number) => void;
  onRemoveItem: (trackId: string) => void;
  onClearQueue: () => void;
}

const QUEUE_ROW_HEIGHT_PX = 60;
const QUEUE_VIRTUAL_THRESHOLD = 40;

export const QueuePanel = memo(function QueuePanel({
  queueTracks,
  savedQueues,
  activeQueueId,
  currentTrackId,
  isPlaying,
  isOpenMobile,
  onCloseMobile,
  onSwitchQueue,
  onCreateQueue,
  onRenameQueue,
  onDeleteQueue,
  onPlayTrack,
  onTogglePlayPause,
  onMoveItem,
  onRemoveItem,
  onClearQueue,
}: QueuePanelProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteQueue, setConfirmDeleteQueue] = useState(false);
  const [queueFormMode, setQueueFormMode] = useState<'create' | 'rename' | null>(
    null
  );
  const [queueNameInput, setQueueNameInput] = useState('');
  const [queueFormError, setQueueFormError] = useState<string | null>(null);

  const activeQueue =
    savedQueues.find((q) => q.id === activeQueueId) ?? savedQueues[0] ?? null;

  const drawerRef = useRef<HTMLElement | null>(null);
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] = useState<{
    scrollTop: number;
    viewportHeight: number;
  }>({ scrollTop: 0, viewportHeight: 600 });
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(max-width: 1023px)');
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const swipe = useSwipeDownDismiss({
    enabled: isOpenMobile && isMobileViewport,
    onDismiss: onCloseMobile,
    scrollContainerRef: scrollBoxRef,
    boundaryRef: drawerRef,
    distanceThresholdPx: 92,
    velocityThreshold: 0.52,
    mode: 'dismiss',
  });

  useEffect(() => {
    if (!isOpenMobile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpenMobile, onCloseMobile]);

  const shouldVirtualize =
    isOpenMobile && queueTracks.length > QUEUE_VIRTUAL_THRESHOLD;

  useEffect(() => {
    if (!shouldVirtualize) return;
    const el = scrollBoxRef.current;
    if (!el) return;

    const updateViewport = () => {
      setScrollState({
        scrollTop: el.scrollTop,
        viewportHeight: el.clientHeight || 600,
      });
    };
    updateViewport();

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const nextTop = el.scrollTop;
        const nextH = el.clientHeight || 600;
        setScrollState((prev) =>
          Math.abs(prev.scrollTop - nextTop) < 12 &&
          prev.viewportHeight === nextH
            ? prev
            : { scrollTop: nextTop, viewportHeight: nextH }
        );
      });
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateViewport)
        : null;
    ro?.observe(el);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
    };
  }, [shouldVirtualize, queueTracks.length, isOpenMobile]);

  const virtualWindow = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        startIndex: 0,
        endIndex: queueTracks.length,
        topSpacerPx: 0,
        bottomSpacerPx: 0,
        totalHeight: queueTracks.length * QUEUE_ROW_HEIGHT_PX,
      };
    }
    return computeVirtualWindow({
      totalCount: queueTracks.length,
      itemHeight: QUEUE_ROW_HEIGHT_PX,
      scrollTop: scrollState.scrollTop,
      viewportHeight: scrollState.viewportHeight,
      overscan: 6,
    });
  }, [shouldVirtualize, queueTracks.length, scrollState]);

  const visibleTracks = useMemo(() => {
    if (!isOpenMobile) return [];
    return queueTracks.slice(virtualWindow.startIndex, virtualWindow.endIndex);
  }, [
    isOpenMobile,
    queueTracks,
    virtualWindow.startIndex,
    virtualWindow.endIndex,
  ]);

  const handleQueueFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!queueFormMode) return;
    if (queueFormMode === 'create') {
      const res = onCreateQueue(queueNameInput);
      if (!res.ok) {
        setQueueFormError(res.error || 'Unable to create queue.');
        return;
      }
    } else if (queueFormMode === 'rename' && activeQueue) {
      const res = onRenameQueue(activeQueue.id, queueNameInput);
      if (!res.ok) {
        setQueueFormError(res.error || 'Unable to rename queue.');
        return;
      }
    }
    setQueueFormError(null);
    setQueueNameInput('');
    setQueueFormMode(null);
  };

  if (!isOpenMobile) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-30"
        onClick={onCloseMobile}
        aria-hidden="true"
      />

      <aside
        ref={drawerRef}
        aria-label="Playback Queue"
        {...(isMobileViewport ? swipe.bindSwipeHandlers : {})}
        style={
          isMobileViewport
            ? {
                transform: `translate3d(0, ${swipe.dragOffsetPx}px, 0)`,
                opacity: Math.max(0.45, 1 - swipe.dragOffsetPx / 560),
                transition: swipe.isDragging
                  ? 'none'
                  : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease',
              }
            : undefined
        }
        className="fixed top-0 lg:top-2 right-0 lg:right-2 bottom-[118px] lg:bottom-[94px] w-[352px] max-w-[92vw] z-40 flex flex-col pt-safe lg:pt-0 bg-white/95 dark:bg-[#131318]/95 backdrop-blur-2xl lg:rounded-2xl border-l hairline-border-l lg:border lg:border-[length:var(--hairline)] border-black/[0.08] dark:border-white/[0.08] shadow-2xl select-none overflow-hidden touch-pan-y"
      >
        <div
          data-drag-handle="true"
          onPointerDown={isMobileViewport ? swipe.onHandlePointerDown : undefined}
          className="pt-2 pb-0.5 flex justify-center lg:hidden shrink-0 cursor-grab active:cursor-grabbing"
        >
          <div className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/25" />
        </div>
        <div
          data-drag-handle="true"
          onPointerDown={isMobileViewport ? swipe.onHandlePointerDown : undefined}
          className="px-5 h-14 lg:h-16 flex items-center justify-between border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06] shrink-0 gap-2"
        >
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-bold tracking-tight text-[#111114] dark:text-[#F4F4F7]">
              Queues
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78]">
              {queueTracks.length}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {queueTracks.length > 0 &&
              (confirmClear ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClear(false);
                      onClearQueue();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 rounded-lg border hairline-border border-black/[0.1] dark:border-white/[0.12] text-[11px] text-[#5C5C66] dark:text-[#9A9AA6]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  aria-label="Clear queue"
                  className="px-2.5 py-1.5 rounded-lg text-xs text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              ))}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close queue drawer"
              className="p-2 rounded-lg text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Multi-Queue Switcher & Management Strip */}
        <div className="px-4 py-3 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06] bg-[#F7F7FA] dark:bg-[#0D0D12] space-y-2.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <label htmlFor="active-queue-select" className="sr-only">
              Active Playback Queue
            </label>
            <select
              id="active-queue-select"
              aria-label="Active queue"
              value={activeQueue?.id || ''}
              onChange={(e) => {
                setConfirmDeleteQueue(false);
                setQueueFormMode(null);
                onSwitchQueue(e.target.value);
              }}
              className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-white dark:bg-[#191922] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-semibold text-[#111114] dark:text-[#F4F4F7]"
            >
              {savedQueues.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({q.trackIds.length})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setQueueFormMode('create');
                setQueueNameInput('');
                setQueueFormError(null);
                setConfirmDeleteQueue(false);
              }}
              aria-label="Create new queue"
              className="w-9 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>

            {activeQueue && (
              <button
                type="button"
                onClick={() => {
                  setQueueFormMode('rename');
                  setQueueNameInput(activeQueue.name);
                  setQueueFormError(null);
                  setConfirmDeleteQueue(false);
                }}
                aria-label={`Rename queue '${activeQueue.name}'`}
                className="w-9 h-9 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#191922] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] flex items-center justify-center shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}

            {activeQueue && savedQueues.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteQueue((prev) => !prev);
                  setQueueFormMode(null);
                }}
                aria-label={`Delete queue '${activeQueue.name}'`}
                className="w-9 h-9 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#191922] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-red-500 flex items-center justify-center shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {queueFormMode && (
            <form onSubmit={handleQueueFormSubmit} noValidate className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={queueNameInput}
                  onChange={(e) => {
                    setQueueNameInput(e.target.value);
                    if (queueFormError) setQueueFormError(null);
                  }}
                  placeholder={
                    queueFormMode === 'create'
                      ? 'New queue name (e.g. Gym)'
                      : 'Queue name'
                  }
                  aria-label="Queue name"
                  autoFocus
                  className="flex-1 min-w-0 h-8 px-3 rounded-lg bg-white dark:bg-[#191922] border hairline-border border-[var(--accent)] text-xs text-[#111114] dark:text-[#F4F4F7] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Save queue name"
                  className="w-8 h-8 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQueueFormMode(null);
                    setQueueFormError(null);
                  }}
                  aria-label="Cancel queue edit"
                  className="w-8 h-8 rounded-lg border hairline-border border-black/[0.08] dark:border-white/[0.1] flex items-center justify-center shrink-0 text-[#5C5C66]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {queueFormError && (
                <p role="alert" className="text-[11px] text-red-500">
                  {queueFormError}
                </p>
              )}
            </form>
          )}

          {confirmDeleteQueue && activeQueue && savedQueues.length > 1 && (
            <div className="p-2.5 rounded-xl bg-red-500/10 border hairline-border border-red-500/30 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-red-600 dark:text-red-300 truncate">
                Delete "{activeQueue.name}"?
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteQueue(activeQueue.id);
                    setConfirmDeleteQueue(false);
                  }}
                  className="px-2.5 py-1 rounded-md bg-red-600 text-white font-semibold"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteQueue(false)}
                  className="px-2 py-1 rounded-md border hairline-border border-black/[0.1] dark:border-white/[0.12]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          ref={scrollBoxRef}
          className="flex-1 overflow-y-auto overscroll-contain px-2.5 py-3"
        >
          {queueTracks.length === 0 ? (
            <div className="py-16 px-4 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-[#ECECF0] dark:bg-[#1C1C24] text-[#8A8A94] dark:text-[#6C6C78] flex items-center justify-center mx-auto">
                <ListMusic className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7]">
                Queue is empty
              </p>
              <p className="text-xs text-[#8A8A94] dark:text-[#6C6C78] leading-relaxed">
                Select any track, album, or folder to start playback.
              </p>
            </div>
          ) : (
            <ul
              style={
                shouldVirtualize
                  ? {
                      paddingTop: virtualWindow.topSpacerPx,
                      paddingBottom: virtualWindow.bottomSpacerPx,
                    }
                  : undefined
              }
            >
              {visibleTracks.map((track, localIdx) => {
                const index = virtualWindow.startIndex + localIdx;
                const isCurrent = track.id === currentTrackId;
                return (
                  <li
                    key={`${track.id}-${index}`}
                    className={`group h-[60px] flex items-center gap-2.5 px-2.5 rounded-xl transition-colors ${
                      isCurrent
                        ? 'bg-[rgba(var(--accent-rgb),0.1)] dark:bg-[rgba(var(--accent-rgb),0.14)]'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isCurrent) onTogglePlayPause();
                        else onPlayTrack(track.id);
                      }}
                      aria-label={
                        isCurrent && isPlaying
                          ? `Pause '${track.title}'`
                          : `Play '${track.title}'`
                      }
                      className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 border hairline-border border-black/[0.06] dark:border-white/[0.08]"
                    >
                      <CoverArt
                        src={track.artworkUrl}
                        thumbnailSrc={track.thumbnailUrl}
                        alt={`${track.album} cover`}
                        size="sm"
                        className="w-full h-full"
                      />
                      <span
                        className={`absolute inset-0 bg-black/55 flex items-center justify-center transition-opacity ${
                          isCurrent
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {isCurrent && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-[var(--accent-ink)] fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-white fill-current ml-0.5" />
                        )}
                      </span>
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isCurrent && isPlaying && (
                          <PlayingEqBars className="shrink-0" />
                        )}
                        <p
                          className={`text-xs font-semibold truncate ${
                            isCurrent
                              ? 'text-[var(--accent-ink)]'
                              : 'text-[#111114] dark:text-[#F4F4F7]'
                          }`}
                        >
                          {track.title}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                        {track.artist}
                        {track.durationSec > 0 && (
                          <>
                            {' · '}
                            <span className="font-mono tabular-nums">
                              {formatTimecode(track.durationSec)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onMoveItem(index, index - 1)}
                        aria-label={`Move '${track.title}' up in queue`}
                        className="p-1.5 rounded text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] disabled:opacity-25"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === queueTracks.length - 1}
                        onClick={() => onMoveItem(index, index + 1)}
                        aria-label={`Move '${track.title}' down in queue`}
                        className="p-1.5 rounded text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] disabled:opacity-25"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(track.id)}
                        aria-label={`Remove '${track.title}' from queue`}
                        className="p-1.5 rounded text-[#5C5C66] dark:text-[#9A9AA6] hover:text-red-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
});
