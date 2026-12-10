import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Gauge,
  Heart,
  ImagePlus,
  Info,
  ListOrdered,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCoarsePlaybackProgress } from '../hooks/useCoarsePlaybackProgress';
import { useHorizontalSwipeNavigation } from '../hooks/useHorizontalSwipeNavigation';
import { usePlaybackProgress } from '../hooks/usePlaybackProgress';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import { playbackBridge } from '../services/playbackBridge';
import { HORIZONTAL_ARTWORK_SWIPE_DISTANCE_PX } from '../utils/swipeNavigation';
import type {
  LyricsTextSize,
  ParsedLyrics,
  PlaybackBookmark,
  RepeatMode,
  ReplayGainSettings,
  Track,
} from '../types/music';
import {
  LYRICS_AUTO_RESUME_IDLE_MS,
  LYRICS_SEEK_JUMP_THRESHOLD_SEC,
  computeAutoScrollDurationMs,
  computeLyricsTargetScrollTop,
  isSignificantSeekJump,
  shouldTreatScrollAsManual,
} from '../utils/lyricsSync';
import {
  findActiveLyricIndex,
  formatRemainingSleepTimer,
  formatTimecode,
  parseLrcLyrics,
} from '../utils/musicLogic';
import { computeReplayGainAdjustment } from '../utils/replayGain';
import {
  AmbientArtworkBackdrop,
  CoverArt,
  PlayingEqBars,
} from './CoverArt';

interface NowPlayingModalProps {
  isOpen: boolean;
  track: Track | null;
  rawLyrics: string;
  hasCustomLyrics: boolean;
  syncedLyricsEnabled: boolean;
  lyricsAutoScroll: boolean;
  lyricsTextSize: LyricsTextSize;
  isPlaying: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackSpeed: number;
  sleepTimerEndAtMs: number;
  isFavorite: boolean;
  queueTracks: Track[];
  bookmarksForTrack?: PlaybackBookmark[];
  replayGainSettings?: ReplayGainSettings;
  onClose: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: () => void;
  onChangeSpeed: (speed: number) => void;
  onSetSleepTimer: (minutes: number) => void;
  onPlayQueueTrack: (trackId: string) => void;
  onOpenEq: () => void;
  onShowDetails: (track: Track) => void;
  onShareTrack: (track: Track) => void;
  onAssociateLyricsFile: (track: Track) => void;
  onClearCustomLyrics: (track: Track) => void;
  onSelectCustomCover: (track: Track) => void;
  onCreateBookmark?: (input: {
    track: Track;
    positionSec: number;
    title?: string;
    description?: string;
  }) => void;
  onJumpToBookmark?: (bookmark: PlaybackBookmark) => void;
  onDeleteBookmark?: (bookmarkId: string) => void;
  onOpenAllBookmarks?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_OPTIONS = [15, 30, 45, 60];

const NowPlayingTimeReadout = memo(function NowPlayingTimeReadout() {
  const { positionSec } = useCoarsePlaybackProgress();
  return <span>{formatTimecode(positionSec)}</span>;
});

const NowPlayingDurationReadout = memo(function NowPlayingDurationReadout({
  trackDurationSec,
}: {
  trackDurationSec: number;
}) {
  const { durationSec } = useCoarsePlaybackProgress();
  const effectiveDuration =
    durationSec > 0 ? durationSec : trackDurationSec || 0;
  return <span>{formatTimecode(effectiveDuration)}</span>;
});

const NowPlayingRangeInput = memo(function NowPlayingRangeInput({
  trackDurationSec,
  onSeek,
}: {
  trackDurationSec: number;
  onSeek: (sec: number) => void;
}) {
  const { positionSec, durationSec } = usePlaybackProgress();
  const effectiveDuration =
    durationSec > 0 ? durationSec : trackDurationSec || 0;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, (positionSec / effectiveDuration) * 100)
      : 0;

  return (
    <input
      type="range"
      min={0}
      max={effectiveDuration || 1}
      step={0.1}
      value={Math.min(positionSec, effectiveDuration || 1)}
      onChange={(e) => onSeek(Number(e.target.value))}
      aria-label="Seek track progress"
      style={{
        background: `linear-gradient(to right, var(--accent) ${progressPct}%, rgba(160,160,175,0.28) ${progressPct}%)`,
      }}
      className="studio-range w-full h-1.5 rounded-full"
    />
  );
});

const NowPlayingProgressScrubber = memo(function NowPlayingProgressScrubber({
  trackDurationSec,
  onSeek,
}: {
  trackDurationSec: number;
  onSeek: (sec: number) => void;
}) {
  return (
    <div className="space-y-1.5 contain-layout-style">
      <NowPlayingRangeInput
        trackDurationSec={trackDurationSec}
        onSeek={onSeek}
      />
      <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#5C5C66] dark:text-white/60">
        <NowPlayingTimeReadout />
        <NowPlayingDurationReadout trackDurationSec={trackDurationSec} />
      </div>
    </div>
  );
});

const BookmarkPopoverPanel = memo(function BookmarkPopoverPanel({
  track,
  bookmarksForTrack,
  onCreateBookmark,
  onJumpToBookmark,
  onDeleteBookmark,
  onOpenAllBookmarks,
  onClosePopover,
}: {
  track: Track;
  bookmarksForTrack: PlaybackBookmark[];
  onCreateBookmark: (input: {
    track: Track;
    positionSec: number;
    title?: string;
    description?: string;
  }) => void;
  onJumpToBookmark?: (bookmark: PlaybackBookmark) => void;
  onDeleteBookmark?: (bookmarkId: string) => void;
  onOpenAllBookmarks?: () => void;
  onClosePopover: () => void;
}) {
  const { positionSec } = useCoarsePlaybackProgress();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const handleSave = () => {
    onCreateBookmark({
      track,
      positionSec,
      title: title.trim() || undefined,
      description: description.trim() || undefined,
    });
    setTitle('');
    setDescription('');
  };

  return (
    <div
      role="dialog"
      aria-label="Track playback bookmarks"
      className="absolute bottom-[calc(100%+8px)] right-0 z-30 w-full max-w-[340px] sm:w-80 rounded-2xl bg-white/95 dark:bg-[#191921]/95 backdrop-blur-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-2xl p-3.5 space-y-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[#111114] dark:text-[#F4F4F7]">
          Save Bookmark
        </span>
        <span className="px-2 py-0.5 rounded-md bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)] font-mono text-[11px] font-semibold tabular-nums">
          {formatTimecode(positionSec)}
        </span>
      </div>

      <div className="space-y-2">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave();
          }}
          placeholder={`Label (default: Moment @ ${formatTimecode(positionSec)})`}
          aria-label="New bookmark title"
          maxLength={120}
          className="w-full h-8 px-2.5 rounded-lg bg-[#F4F4F8] dark:bg-[#0D0D11] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave();
          }}
          placeholder="Optional note (solo, chorus, chapter...)"
          aria-label="New bookmark description"
          maxLength={300}
          className="w-full h-8 px-2.5 rounded-lg bg-[#F4F4F8] dark:bg-[#0D0D11] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={handleSave}
          className="w-full h-8 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] font-semibold transition-colors"
        >
          Add Bookmark at {formatTimecode(positionSec)}
        </button>
      </div>

      {bookmarksForTrack.length > 0 && (
        <div className="pt-2 border-t hairline-border-t border-black/[0.06] dark:border-white/[0.08] space-y-1.5 max-h-36 overflow-y-auto">
          <div className="flex items-center justify-between text-[11px] text-[#5C5C66] dark:text-[#9A9AA6]">
            <span>On This Track ({bookmarksForTrack.length})</span>
            {onOpenAllBookmarks && (
              <button
                type="button"
                onClick={() => {
                  onClosePopover();
                  onOpenAllBookmarks();
                }}
                className="text-[var(--accent-ink)] hover:underline font-medium"
              >
                Manage All
              </button>
            )}
          </div>
          {bookmarksForTrack.map((bm) => (
            <div
              key={bm.id}
              className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-black/[0.03] dark:bg-white/[0.04]"
            >
              <button
                type="button"
                onClick={() => {
                  if (onJumpToBookmark) onJumpToBookmark(bm);
                  onClosePopover();
                }}
                className="flex-1 min-w-0 text-left flex items-center gap-2 hover:text-[var(--accent-ink)]"
              >
                <span className="font-mono text-[11px] text-[var(--accent-ink)] tabular-nums shrink-0">
                  {formatTimecode(bm.positionSec)}
                </span>
                <span className="truncate font-medium">{bm.title}</span>
              </button>
              {onDeleteBookmark && (
                <button
                  type="button"
                  onClick={() => onDeleteBookmark(bm.id)}
                  aria-label={`Delete bookmark ${bm.title}`}
                  className="p-1 text-[#8A8A94] hover:text-red-500 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

const NowPlayingLyricsPanel = memo(function NowPlayingLyricsPanel({
  track,
  parsedLyrics,
  hasCustomLyrics,
  syncedLyricsEnabled,
  lyricsAutoScroll,
  lyricsTextSize,
  scrollContainerRef,
  isActiveVisible,
  autoScrollPaused,
  onResumeAutoScroll,
  onManualScroll,
  onSeek,
  onAssociateLyricsFile,
  onClearCustomLyrics,
}: {
  track: Track;
  parsedLyrics: ParsedLyrics;
  hasCustomLyrics: boolean;
  syncedLyricsEnabled: boolean;
  lyricsAutoScroll: boolean;
  lyricsTextSize: LyricsTextSize;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  isActiveVisible: boolean;
  autoScrollPaused: boolean;
  onResumeAutoScroll: () => void;
  onManualScroll: () => void;
  onSeek: (sec: number) => void;
  onAssociateLyricsFile: (track: Track) => void;
  onClearCustomLyrics: (track: Track) => void;
}) {
  const { positionSec } = useCoarsePlaybackProgress();
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const programmaticUntilRef = useRef<number>(0);
  const expectedTargetTopRef = useRef<number | null>(null);
  const prevPositionSecRef = useRef<number>(positionSec);
  const prevTrackIdRef = useRef<string>(track.id);
  const prevVisibleRef = useRef<boolean>(false);
  const prevActiveIndexRef = useRef<number>(-1);

  const activeLyricIndex = useMemo(
    () =>
      syncedLyricsEnabled && parsedLyrics.synced
        ? findActiveLyricIndex(parsedLyrics.lines, positionSec)
        : -1,
    [syncedLyricsEnabled, parsedLyrics, positionSec]
  );

  const performScrollToActive = useCallback(
    (instant: boolean) => {
      const container = scrollContainerRef.current;
      if (!container) return;

      let targetTop = 0;
      const lineEl = activeLineRef.current;
      if (activeLyricIndex >= 0 && lineEl) {
        const containerRect = container.getBoundingClientRect();
        const lineRect = lineEl.getBoundingClientRect();
        const elementOffsetInScroll =
          lineRect.top - containerRect.top + container.scrollTop;

        targetTop = computeLyricsTargetScrollTop({
          containerHeight: container.clientHeight,
          elementOffsetTop: elementOffsetInScroll,
          elementHeight: lineEl.clientHeight,
          scrollHeight: container.scrollHeight,
          activeIndex: activeLyricIndex,
        });
      }

      programmaticUntilRef.current =
        Date.now() + computeAutoScrollDurationMs(instant);
      expectedTargetTopRef.current = targetTop;

      if (typeof container.scrollTo === 'function') {
        container.scrollTo({
          top: targetTop,
          behavior: instant ? 'auto' : 'smooth',
        });
      } else {
        container.scrollTop = targetTop;
      }
    },
    [activeLyricIndex, scrollContainerRef]
  );

  // Detect user scroll / wheel / touch gesture directly on the real scroll container
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !isActiveVisible) return;

    const handleUserGesture = () => {
      if (syncedLyricsEnabled && parsedLyrics.synced && lyricsAutoScroll) {
        onManualScroll();
      }
    };

    const handleScroll = () => {
      if (!syncedLyricsEnabled || !parsedLyrics.synced || !lyricsAutoScroll) {
        return;
      }
      if (
        shouldTreatScrollAsManual({
          nowMs: Date.now(),
          programmaticUntilMs: programmaticUntilRef.current,
          currentScrollTop: container.scrollTop,
          expectedTargetTop: expectedTargetTopRef.current,
        })
      ) {
        onManualScroll();
      }
    };

    container.addEventListener('wheel', handleUserGesture, { passive: true });
    container.addEventListener('touchmove', handleUserGesture, { passive: true });
    container.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      container.removeEventListener('wheel', handleUserGesture);
      container.removeEventListener('touchmove', handleUserGesture);
      container.removeEventListener('scroll', handleScroll);
    };
  }, [
    isActiveVisible,
    lyricsAutoScroll,
    onManualScroll,
    parsedLyrics.synced,
    scrollContainerRef,
    syncedLyricsEnabled,
  ]);

  // Immediate positioning on panel open, track change, or significant seek jump; smooth follow otherwise
  useEffect(() => {
    const seekJumped = isSignificantSeekJump(
      prevPositionSecRef.current,
      positionSec,
      LYRICS_SEEK_JUMP_THRESHOLD_SEC
    );
    const trackChanged = prevTrackIdRef.current !== track.id;
    const justBecameVisible = isActiveVisible && !prevVisibleRef.current;
    const activeIndexChanged = prevActiveIndexRef.current !== activeLyricIndex;

    prevPositionSecRef.current = positionSec;
    prevTrackIdRef.current = track.id;
    prevVisibleRef.current = isActiveVisible;
    prevActiveIndexRef.current = activeLyricIndex;

    if (!isActiveVisible) return;

    if (seekJumped && autoScrollPaused) {
      onResumeAutoScroll();
    }

    if (!lyricsAutoScroll || !syncedLyricsEnabled) {
      if (justBecameVisible || trackChanged) {
        const rafId = window.requestAnimationFrame(() => {
          const container = scrollContainerRef.current;
          if (container) {
            programmaticUntilRef.current = Date.now() + 200;
            expectedTargetTopRef.current = 0;
            container.scrollTop = 0;
          }
        });
        return () => window.cancelAnimationFrame(rafId);
      }
      return;
    }

    if (autoScrollPaused && !seekJumped && !trackChanged && !justBecameVisible) {
      return;
    }

    if (
      !justBecameVisible &&
      !trackChanged &&
      !seekJumped &&
      !activeIndexChanged
    ) {
      return;
    }

    const useInstant = justBecameVisible || trackChanged || seekJumped;
    const rafId = window.requestAnimationFrame(() => {
      performScrollToActive(useInstant);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    activeLyricIndex,
    autoScrollPaused,
    isActiveVisible,
    lyricsAutoScroll,
    onResumeAutoScroll,
    parsedLyrics,
    performScrollToActive,
    positionSec,
    scrollContainerRef,
    syncedLyricsEnabled,
    track.id,
  ]);

  const activeSizeClass =
    lyricsTextSize === 'sm'
      ? 'text-lg sm:text-xl font-bold text-[#111114] dark:text-white bg-[rgba(var(--accent-rgb),0.15)] border-l-2 border-[var(--accent)]'
      : lyricsTextSize === 'lg'
      ? 'text-2xl sm:text-3xl font-bold text-[#111114] dark:text-white bg-[rgba(var(--accent-rgb),0.15)] border-l-2 border-[var(--accent)]'
      : 'text-xl sm:text-2xl font-bold text-[#111114] dark:text-white bg-[rgba(var(--accent-rgb),0.15)] border-l-2 border-[var(--accent)]';

  const inactiveSizeClass =
    lyricsTextSize === 'sm'
      ? 'text-sm sm:text-base text-[#5C5C66]/75 dark:text-white/50 hover:text-[#111114] dark:hover:text-white/90'
      : lyricsTextSize === 'lg'
      ? 'text-lg sm:text-xl text-[#5C5C66]/75 dark:text-white/50 hover:text-[#111114] dark:hover:text-white/90'
      : 'text-base sm:text-lg text-[#5C5C66]/75 dark:text-white/50 hover:text-[#111114] dark:hover:text-white/90';

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b hairline-border-b border-black/[0.07] dark:border-white/[0.08]">
        <div className="min-w-0">
          <p className="text-base font-bold truncate">{track.title}</p>
          <p className="text-xs text-[#5C5C66] dark:text-[#B4B4C2]">
            {track.artist}
            {parsedLyrics.synced ? ' · Synced LRC' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {autoScrollPaused &&
            syncedLyricsEnabled &&
            parsedLyrics.synced &&
            lyricsAutoScroll && (
              <button
                type="button"
                onClick={() => {
                  onResumeAutoScroll();
                  window.requestAnimationFrame(() => performScrollToActive(false));
                }}
                className="h-8 px-3 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Follow Lyrics</span>
              </button>
            )}

          <button
            type="button"
            onClick={() => onAssociateLyricsFile(track)}
            className="h-8 px-3.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.08] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            <span>Load .LRC</span>
          </button>

          {hasCustomLyrics && (
            <button
              type="button"
              onClick={() => onClearCustomLyrics(track)}
              aria-label="Clear custom lyrics for this track"
              className="h-8 px-3 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.12] text-xs text-[#5C5C66] dark:text-[#B4B4C2] hover:text-red-500 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {parsedLyrics.lines.length === 0 ? (
        <div className="py-14 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-black/[0.05] dark:bg-white/[0.08] text-[var(--accent-ink)] flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-base font-semibold">No Lyrics Associated</p>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] max-w-sm mx-auto leading-relaxed">
              Load a local .lrc or .txt lyrics file to associate synced lyrics
              with this track, or embed USLT/SYLT lyrics in the audio file
              metadata.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAssociateLyricsFile(track)}
            className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Load .LRC or .TXT Lyrics File</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2 py-2 pb-16">
          {parsedLyrics.lines.map((line, idx) => {
            const isActive = idx === activeLyricIndex;
            return (
              <button
                key={`${idx}-${line.text}`}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                data-lyric-active={isActive ? 'true' : undefined}
                disabled={line.timeSec === null || !syncedLyricsEnabled}
                onClick={() => {
                  if (line.timeSec !== null && syncedLyricsEnabled) {
                    onResumeAutoScroll();
                    onSeek(line.timeSec);
                  }
                }}
                className={`block w-full text-left py-2.5 px-4 rounded-2xl transition-[background-color,color,opacity] duration-200 leading-snug ${
                  isActive ? activeSizeClass : inactiveSizeClass
                }`}
              >
                {line.text}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});

export const NowPlayingModal = memo(function NowPlayingModal({
  isOpen,
  track,
  rawLyrics,
  hasCustomLyrics,
  syncedLyricsEnabled,
  lyricsAutoScroll,
  lyricsTextSize,
  isPlaying,
  shuffle,
  repeatMode,
  playbackSpeed,
  sleepTimerEndAtMs,
  isFavorite,
  queueTracks,
  bookmarksForTrack = [],
  replayGainSettings,
  onClose,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onChangeSpeed,
  onSetSleepTimer,
  onPlayQueueTrack,
  onOpenEq,
  onShowDetails,
  onShareTrack,
  onAssociateLyricsFile,
  onClearCustomLyrics,
  onSelectCustomCover,
  onCreateBookmark,
  onJumpToBookmark,
  onDeleteBookmark,
  onOpenAllBookmarks,
}: NowPlayingModalProps) {
  const [panel, setPanel] = useState<'player' | 'lyrics' | 'queue'>('player');
  const [desktopSideTab, setDesktopSideTab] = useState<'lyrics' | 'queue'>(
    'lyrics'
  );
  const [entered, setEntered] = useState(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [openPopover, setOpenPopover] = useState<
    'speed' | 'sleep' | 'bookmark' | null
  >(null);
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const artworkFrameRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const mobileLyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileQueueScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopSideScrollRef = useRef<HTMLDivElement | null>(null);
  const manualHoldTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktopViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const isPlayerStageVisible =
    isOpen && Boolean(track) && (isDesktopViewport || panel === 'player');

  useEffect(() => {
    playbackBridge.setNowPlayingVisible(isPlayerStageVisible);
    return () => {
      playbackBridge.setNowPlayingVisible(false);
    };
  }, [isPlayerStageVisible]);

  const activeMobileScrollRef = useMemo(() => {
    if (isDesktopViewport) return scrollContainerRef;
    if (panel === 'lyrics') return mobileLyricsScrollRef;
    if (panel === 'queue') return mobileQueueScrollRef;
    return scrollContainerRef;
  }, [isDesktopViewport, panel]);

  const handleCloseClean = useCallback(() => {
    setOpenPopover(null);
    onClose();
  }, [onClose]);

  const swipe = useSwipeDownDismiss({
    enabled: isOpen && Boolean(track) && openPopover === null,
    onDismiss: handleCloseClean,
    scrollContainerRef: activeMobileScrollRef,
    boundaryRef: dialogRef,
    distanceThresholdPx: 100,
    velocityThreshold: 0.52,
    mode: 'dismiss',
  });

  const artworkSwipe = useHorizontalSwipeNavigation({
    enabled:
      isOpen &&
      Boolean(track) &&
      openPopover === null &&
      (panel === 'player' || isDesktopViewport),
    canSwipeLeft: true,
    canSwipeRight: true,
    boundaryRef: artworkFrameRef,
    distanceThresholdPx: HORIZONTAL_ARTWORK_SWIPE_DISTANCE_PX,
    ignoreHorizontalScrollers: false,
    maxDragPx: 64,
    onSwipeLeft: onNext,
    onSwipeRight: onPrev,
  });

  useEffect(() => {
    if (isOpen) {
      setOpenPopover(null);
      const id = window.requestAnimationFrame(() => setEntered(true));
      return () => window.cancelAnimationFrame(id);
    } else {
      setEntered(false);
    }
  }, [isOpen]);

  useEffect(() => {
    setAutoScrollPaused(false);
    if (manualHoldTimerRef.current !== null) {
      window.clearTimeout(manualHoldTimerRef.current);
      manualHoldTimerRef.current = null;
    }
  }, [track?.id]);

  useEffect(() => {
    if (!isOpen || !sleepTimerEndAtMs || sleepTimerEndAtMs <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen, sleepTimerEndAtMs]);

  useEffect(() => {
    return () => {
      if (manualHoldTimerRef.current !== null) {
        window.clearTimeout(manualHoldTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-np-popover="true"]')) return;
      setOpenPopover(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpenPopover(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [openPopover]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !openPopover) {
        swipe.triggerAnimatedDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, openPopover, swipe]);

  const parsedLyrics = useMemo(() => {
    const parsed = parseLrcLyrics(rawLyrics);
    if (!syncedLyricsEnabled && parsed.synced) {
      return {
        synced: false,
        lines: parsed.lines.map((l) => ({ timeSec: null, text: l.text })),
      };
    }
    return parsed;
  }, [rawLyrics, syncedLyricsEnabled]);

  const registerManualLyricsScroll = useCallback(() => {
    setAutoScrollPaused(true);
    if (manualHoldTimerRef.current !== null) {
      window.clearTimeout(manualHoldTimerRef.current);
    }
    manualHoldTimerRef.current = window.setTimeout(() => {
      setAutoScrollPaused(false);
      manualHoldTimerRef.current = null;
    }, LYRICS_AUTO_RESUME_IDLE_MS);
  }, []);

  const resumeAutoScroll = useCallback(() => {
    setAutoScrollPaused(false);
    if (manualHoldTimerRef.current !== null) {
      window.clearTimeout(manualHoldTimerRef.current);
      manualHoldTimerRef.current = null;
    }
  }, []);

  const replayGainAdjustment = useMemo(() => {
    if (!replayGainSettings || !track) return null;
    const rg = computeReplayGainAdjustment(track, replayGainSettings);
    return rg.active ? rg : null;
  }, [track, replayGainSettings]);

  if (!isOpen || !track) return null;

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat;
  const sleepCountdown = formatRemainingSleepTimer(sleepTimerEndAtMs, nowMs);
  const sleepBadgeLabel = sleepCountdown || 'Timer';

  const sheetTranslateY =
    !entered && !swipe.isClosing && swipe.dragOffsetPx === 0
      ? 36
      : swipe.dragOffsetPx;
  const sheetOpacity = !entered && !swipe.isClosing ? 0 : 1;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
      {...swipe.bindSwipeHandlers}
      style={{
        transform: `translate3d(0, ${sheetTranslateY}px, 0)`,
        opacity: sheetOpacity,
        transition:
          swipe.isDragging || swipe.suppressTransition
            ? 'none'
            : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease',
        willChange: swipe.isDragging || !entered ? 'transform, opacity' : 'auto',
      }}
      className={`fixed inset-0 z-50 bg-[#F4F4F8] dark:bg-[#0A0A0E] text-[#111114] dark:text-[#F4F4F7] flex flex-col overflow-hidden touch-pan-y pt-safe pb-safe ${
        swipe.isDragging ? 'select-none' : ''
      } ${
        swipe.dragOffsetPx > 0
          ? 'rounded-t-2xl shadow-[0_-16px_44px_rgba(0,0,0,0.45)]'
          : ''
      }`}
    >
      {/* Full-Stage Adaptive Ambient Artwork Backdrop */}
      <AmbientArtworkBackdrop
        src={track.artworkUrl || track.thumbnailUrl}
        intensity="immersive"
      />

      {/* Drag Handle Strip (Mobile) */}
      <div
        data-drag-handle="true"
        onPointerDown={swipe.onHandlePointerDown}
        className="relative z-10 pt-2 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing lg:hidden"
      >
        <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/25" />
      </div>

      {/* Top Bar */}
      <div
        data-drag-handle="true"
        onPointerDown={swipe.onHandlePointerDown}
        className="relative z-10 px-4 sm:px-8 pb-2 pt-1.5 lg:pt-4 flex items-center justify-between gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={swipe.triggerAnimatedDismiss}
          aria-label="Close Now Playing"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center bg-black/[0.05] dark:bg-white/[0.08] text-[#111114] dark:text-white hover:bg-black/[0.1] dark:hover:bg-white/[0.14] shrink-0 transition-colors"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        {/* Tablet Sub-view Switcher (inline at sm..lg) */}
        <div className="hidden sm:flex lg:hidden items-center gap-0.5 p-1 bg-black/[0.06] dark:bg-white/[0.08] backdrop-blur-md rounded-full min-w-0">
          {[
            { id: 'player' as const, label: 'Player' },
            { id: 'lyrics' as const, label: 'Lyrics' },
            { id: 'queue' as const, label: `Queue (${queueTracks.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPanel(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                panel === tab.id
                  ? 'bg-white dark:bg-[#23232C] text-[#111114] dark:text-white shadow-xs'
                  : 'text-[#5C5C66] dark:text-white/65'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Desktop Stage Eyebrow */}
        <div className="hidden lg:flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#5C5C66] dark:text-white/60">
          {isPlaying && <PlayingEqBars />}
          <span>Cadence Stage · {track.formatLabel}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSelectCustomCover(track)}
            aria-label="Set custom artwork"
            title="Set custom artwork"
            className="hidden sm:flex w-10 h-10 rounded-full items-center justify-center bg-black/[0.05] dark:bg-white/[0.08] text-[#111114] dark:text-white/85 hover:bg-black/[0.1] dark:hover:bg-white/[0.14] transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onShowDetails(track)}
            aria-label="Track details"
            title="Track details"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center bg-black/[0.05] dark:bg-white/[0.08] text-[#111114] dark:text-white/85 hover:bg-black/[0.1] dark:hover:bg-white/[0.14] transition-colors"
          >
            <Info className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onShareTrack(track)}
            aria-label="Share track"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center bg-black/[0.05] dark:bg-white/[0.08] text-[#111114] dark:text-white/85 hover:bg-black/[0.1] dark:hover:bg-white/[0.14] transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Narrow Mobile Sub-view Switcher (<640px) */}
      <div className="relative z-10 sm:hidden px-4 pb-2 flex justify-center shrink-0">
        <div className="inline-flex items-center gap-0.5 p-1 bg-black/[0.06] dark:bg-white/[0.08] backdrop-blur-md rounded-full">
          {[
            { id: 'player' as const, label: 'Player' },
            { id: 'lyrics' as const, label: 'Lyrics' },
            { id: 'queue' as const, label: `Queue (${queueTracks.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPanel(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                panel === tab.id
                  ? 'bg-white dark:bg-[#23232C] text-[#111114] dark:text-white shadow-xs'
                  : 'text-[#5C5C66] dark:text-white/65'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Stage (Desktop Split-Stage / Mobile Single-Stage) */}
      <div className="relative z-10 flex-1 min-h-0 max-w-6xl w-full mx-auto px-4 sm:px-8 lg:px-12 flex flex-col lg:justify-center overflow-hidden">
        <div className="w-full h-full lg:h-auto min-h-0 flex flex-col lg:grid lg:grid-cols-[1.02fr_0.98fr] lg:gap-12 lg:items-center">
          {/* Left Stage / Mobile Player */}
          <div
            ref={scrollContainerRef}
            className={`${
              panel === 'player' ? 'flex' : 'hidden lg:flex'
            } flex-1 lg:flex-initial min-h-0 flex-col overflow-y-auto lg:overflow-visible overscroll-contain py-2 sm:py-4 w-full`}
          >
            <div className="my-auto w-full mx-auto space-y-3.5 sm:space-y-4 max-w-[476px]">
              {/* Sharp Uncropped Centered Album Artwork (Swipe Left -> Next, Swipe Right -> Previous) */}
              <div
                ref={artworkFrameRef}
                data-testid="now-playing-artwork-frame"
                {...artworkSwipe.bindHorizontalSwipeHandlers}
                style={{
                  transform:
                    artworkSwipe.dragOffsetX !== 0
                      ? `translate3d(${artworkSwipe.dragOffsetX}px, 0, 0)`
                      : undefined,
                  transition: artworkSwipe.isDragging
                    ? 'none'
                    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  willChange: artworkSwipe.isDragging ? 'transform' : 'auto',
                }}
                className="relative aspect-square w-full mx-auto rounded-3xl overflow-hidden bg-white dark:bg-[#16161B] shadow-[0_28px_56px_-16px_rgba(0,0,0,0.42)] ring-1 ring-black/[0.08] dark:ring-white/[0.14] touch-pan-y select-none cursor-grab active:cursor-grabbing max-w-[min(264px,64vw,31dvh)] sm:max-w-[min(330px,40dvh)] lg:max-w-[min(380px,44dvh)]"
              >
                <CoverArt
                  src={track.artworkUrl}
                  alt={`${track.album} artwork`}
                  size="lg"
                  fit="contain"
                  priority="high"
                  className="w-full h-full pointer-events-none"
                />
              </div>

              {/* Track Metadata + ReplayGain + Favorite */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl sm:text-3xl font-bold tracking-[-0.025em] truncate">
                    {track.title}
                  </h2>
                  <p className="text-sm sm:text-base text-[#5C5C66] dark:text-[#C4C4D0] truncate mt-0.5">
                    {track.artist} · {track.album}
                  </p>
                  <p className="text-[11px] font-mono text-[#6E6E78] dark:text-white/50 mt-1 flex flex-wrap items-center gap-1.5">
                    <span>
                      {track.formatLabel} ·{' '}
                      {track.source === 'android'
                        ? 'Device Storage'
                        : 'Offline Import'}
                    </span>
                    {replayGainAdjustment && (
                      <span className="px-1.5 py-0.5 rounded bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)] font-semibold">
                        RG {replayGainAdjustment.appliedGainDb >= 0 ? '+' : ''}
                        {replayGainAdjustment.appliedGainDb.toFixed(1)} dB
                        {replayGainAdjustment.source === 'fallback-estimated'
                          ? ' (Est)'
                          : ''}
                      </span>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onToggleFavorite}
                  aria-label={
                    isFavorite ? 'Remove from favorites' : 'Add to favorites'
                  }
                  aria-pressed={isFavorite}
                  className="min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center shrink-0 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <Heart
                    className={`w-[22px] h-[22px] ${
                      isFavorite
                        ? 'fill-[var(--accent)] text-[var(--accent-ink)]'
                        : 'text-[#5C5C66] dark:text-white/70'
                    }`}
                  />
                </button>
              </div>

              {/* Smooth Range Scrubber */}
              <NowPlayingProgressScrubber
                trackDurationSec={track.durationSec}
                onSeek={onSeek}
              />

              {/* Primary Transport Controls */}
              <div className="flex items-center justify-between pt-0.5">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label="Toggle shuffle"
                  aria-pressed={shuffle}
                  className={`min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full transition-colors ${
                    shuffle
                      ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.15)]'
                      : 'text-[#5C5C66] dark:text-white/70 hover:text-[#111114] dark:hover:text-white'
                  }`}
                >
                  <Shuffle className="w-[21px] h-[21px]" />
                </button>

                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous track"
                  className="min-w-[52px] min-h-[52px] flex items-center justify-center rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <SkipBack className="w-[26px] h-[26px] fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-[72px] h-[72px] rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-[0_12px_30px_rgba(var(--accent-rgb),0.42)] transition-transform active:scale-95"
                >
                  {isPlaying ? (
                    <Pause className="w-8 h-8 fill-current" />
                  ) : (
                    <Play className="w-8 h-8 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  className="min-w-[52px] min-h-[52px] flex items-center justify-center rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <SkipForward className="w-[26px] h-[26px] fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label={`Repeat mode: ${repeatMode}`}
                  className={`min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full transition-colors ${
                    repeatMode !== 'off'
                      ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.15)]'
                      : 'text-[#5C5C66] dark:text-white/70 hover:text-[#111114] dark:hover:text-white'
                  }`}
                >
                  <RepeatIcon className="w-[21px] h-[21px]" />
                </button>
              </div>

              {/* Clean 4-Item Secondary Utility Bar */}
              <div
                aria-label="Secondary playback tools"
                data-np-popover="true"
                className="relative pt-3 border-t hairline-border-t border-black/[0.07] dark:border-white/[0.08] grid grid-cols-4 gap-2 text-xs"
              >
                {/* Speed Popover */}
                <button
                  type="button"
                  aria-label="Playback speed"
                  aria-expanded={openPopover === 'speed'}
                  onClick={() =>
                    setOpenPopover((p) => (p === 'speed' ? null : 'speed'))
                  }
                  className={`min-w-0 w-full h-10 sm:h-11 px-1.5 sm:px-2.5 rounded-2xl border hairline-border text-[11px] sm:text-xs font-mono inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors ${
                    playbackSpeed !== 1
                      ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)]'
                      : 'border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.07] text-[#111114] dark:text-white'
                  }`}
                >
                  <Gauge className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span className="truncate">{playbackSpeed}x</span>
                </button>

                {openPopover === 'speed' && (
                  <div
                    role="menu"
                    aria-label="Select playback speed"
                    className="absolute bottom-[calc(100%+8px)] left-0 z-30 w-36 rounded-2xl bg-white/95 dark:bg-[#191921]/95 backdrop-blur-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-2xl py-1.5"
                  >
                    {SPEED_OPTIONS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        role="menuitemradio"
                        aria-checked={playbackSpeed === sp}
                        onClick={() => {
                          onChangeSpeed(sp);
                          setOpenPopover(null);
                        }}
                        className="w-full px-3.5 py-2 text-left font-mono text-xs flex items-center justify-between hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                      >
                        <span>{sp}x</span>
                        {playbackSpeed === sp && (
                          <Check className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {/* Sleep Timer Popover */}
                <button
                  type="button"
                  aria-label="Sleep timer"
                  aria-expanded={openPopover === 'sleep'}
                  onClick={() =>
                    setOpenPopover((p) => (p === 'sleep' ? null : 'sleep'))
                  }
                  className={`min-w-0 w-full h-10 sm:h-11 px-1.5 sm:px-2.5 rounded-2xl border hairline-border text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors ${
                    sleepCountdown
                      ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)] font-mono'
                      : 'border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.07] text-[#111114] dark:text-white'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span className="truncate">{sleepBadgeLabel}</span>
                </button>

                {openPopover === 'sleep' && (
                  <div
                    role="menu"
                    aria-label="Select sleep timer duration"
                    className="absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 sm:left-[26%] sm:translate-x-0 z-30 w-44 rounded-2xl bg-white/95 dark:bg-[#191921]/95 backdrop-blur-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-2xl py-1.5"
                  >
                    {SLEEP_OPTIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSetSleepTimer(mins);
                          setOpenPopover(null);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                      >
                        {mins} minutes
                      </button>
                    ))}
                    {sleepCountdown && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSetSleepTimer(0);
                          setOpenPopover(null);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-red-500 border-t hairline-border-t border-black/[0.06] dark:border-white/[0.07] mt-1 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                      >
                        Cancel Sleep Timer
                      </button>
                    )}
                  </div>
                )}

                {/* Bookmarks / Save Popover */}
                {onCreateBookmark ? (
                  <>
                    <button
                      type="button"
                      data-testid="now-playing-save-button"
                      aria-label="Track bookmarks"
                      aria-expanded={openPopover === 'bookmark'}
                      onClick={() =>
                        setOpenPopover((p) =>
                          p === 'bookmark' ? null : 'bookmark'
                        )
                      }
                      className={`min-w-0 w-full h-10 sm:h-11 px-1.5 sm:px-2.5 rounded-2xl border hairline-border text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors ${
                        bookmarksForTrack.length > 0
                          ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)]'
                          : 'border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.07] text-[#111114] dark:text-white'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      <span className="truncate">
                        {bookmarksForTrack.length > 0
                          ? `Save (${bookmarksForTrack.length})`
                          : 'Save'}
                      </span>
                    </button>

                    {openPopover === 'bookmark' && (
                      <BookmarkPopoverPanel
                        track={track}
                        bookmarksForTrack={bookmarksForTrack}
                        onCreateBookmark={onCreateBookmark}
                        onJumpToBookmark={onJumpToBookmark}
                        onDeleteBookmark={onDeleteBookmark}
                        onOpenAllBookmarks={
                          onOpenAllBookmarks
                            ? () => {
                                handleCloseClean();
                                onOpenAllBookmarks();
                              }
                            : undefined
                        }
                        onClosePopover={() => setOpenPopover(null)}
                      />
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPanel('lyrics')}
                    className="min-w-0 w-full h-10 sm:h-11 px-1.5 sm:px-3 rounded-2xl border hairline-border border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.07] inline-flex items-center justify-center gap-1.5 font-medium"
                  >
                    <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className="truncate">Lyrics</span>
                  </button>
                )}

                {/* Equalizer Shortcut */}
                <button
                  type="button"
                  aria-label="Equalizer"
                  onClick={() => {
                    handleCloseClean();
                    onOpenEq();
                  }}
                  className="min-w-0 w-full h-10 sm:h-11 px-1.5 sm:px-2.5 rounded-2xl border hairline-border border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.07] text-[11px] sm:text-xs inline-flex items-center justify-center gap-1 sm:gap-1.5 font-medium hover:border-[var(--accent)] transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--accent-ink)] shrink-0" />
                  <span className="sm:hidden truncate">EQ</span>
                  <span className="hidden sm:inline truncate">Equalizer</span>
                </button>
              </div>
            </div>
          </div>

          {/* Desktop Right Frosted Glass Side Stage */}
          <div className="hidden lg:flex flex-col h-[min(600px,calc(100vh-140px))] rounded-3xl bg-white/60 dark:bg-black/35 backdrop-blur-2xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-[0_24px_60px_rgba(0,0,0,0.12)] overflow-hidden">
            <div className="px-6 py-4 border-b hairline-border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-1 p-1 rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setDesktopSideTab('lyrics')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    desktopSideTab === 'lyrics'
                      ? 'bg-white dark:bg-[#24242E] text-[#111114] dark:text-white shadow-xs'
                      : 'text-[#5C5C66] dark:text-white/65 hover:text-[#111114] dark:hover:text-white'
                  }`}
                >
                  Lyrics
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopSideTab('queue')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    desktopSideTab === 'queue'
                      ? 'bg-white dark:bg-[#24242E] text-[#111114] dark:text-white shadow-xs'
                      : 'text-[#5C5C66] dark:text-white/65 hover:text-[#111114] dark:hover:text-white'
                  }`}
                >
                  Up Next ({queueTracks.length})
                </button>
              </div>
            </div>

            <div
              ref={desktopSideScrollRef}
              data-testid="desktop-lyrics-scroll"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6"
            >
              {desktopSideTab === 'lyrics' ? (
                <NowPlayingLyricsPanel
                  track={track}
                  parsedLyrics={parsedLyrics}
                  hasCustomLyrics={hasCustomLyrics}
                  syncedLyricsEnabled={syncedLyricsEnabled}
                  lyricsAutoScroll={lyricsAutoScroll}
                  lyricsTextSize={lyricsTextSize}
                  scrollContainerRef={desktopSideScrollRef}
                  isActiveVisible={
                    isOpen && isDesktopViewport && desktopSideTab === 'lyrics'
                  }
                  autoScrollPaused={autoScrollPaused}
                  onResumeAutoScroll={resumeAutoScroll}
                  onManualScroll={registerManualLyricsScroll}
                  onSeek={onSeek}
                  onAssociateLyricsFile={onAssociateLyricsFile}
                  onClearCustomLyrics={onClearCustomLyrics}
                />
              ) : (
                <ul className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {queueTracks.map((qt, idx) => {
                    const active = qt.id === track.id;
                    return (
                      <li key={`${qt.id}-${idx}`} className="cv-row">
                        <button
                          type="button"
                          onClick={() => onPlayQueueTrack(qt.id)}
                          className={`w-full py-2.5 px-3 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                            active
                              ? 'bg-[rgba(var(--accent-rgb),0.14)]'
                              : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <CoverArt
                              src={qt.artworkUrl}
                              thumbnailSrc={qt.thumbnailUrl}
                              alt={`${qt.album} cover`}
                              size="sm"
                              className="w-10 h-10 rounded-lg shrink-0"
                            />
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-semibold truncate ${
                                  active ? 'text-[var(--accent-ink)]' : ''
                                }`}
                              >
                                {qt.title}
                              </p>
                              <p className="text-xs text-[#5C5C66] dark:text-white/60 truncate">
                                {qt.artist}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-xs tabular-nums text-[#8A8A94] dark:text-white/50">
                            {qt.durationSec > 0
                              ? formatTimecode(qt.durationSec)
                              : '—'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Mobile-Only Lyrics Panel (Dedicated Top-Aligned Scrollable Viewport) */}
          {panel === 'lyrics' && (
            <div
              ref={mobileLyricsScrollRef}
              data-testid="mobile-lyrics-scroll"
              className="lg:hidden flex-1 min-h-0 overflow-y-auto overscroll-contain py-3 pb-10"
            >
              <NowPlayingLyricsPanel
                track={track}
                parsedLyrics={parsedLyrics}
                hasCustomLyrics={hasCustomLyrics}
                syncedLyricsEnabled={syncedLyricsEnabled}
                lyricsAutoScroll={lyricsAutoScroll}
                lyricsTextSize={lyricsTextSize}
                scrollContainerRef={mobileLyricsScrollRef}
                isActiveVisible={
                  isOpen && !isDesktopViewport && panel === 'lyrics'
                }
                autoScrollPaused={autoScrollPaused}
                onResumeAutoScroll={resumeAutoScroll}
                onManualScroll={registerManualLyricsScroll}
                onSeek={onSeek}
                onAssociateLyricsFile={onAssociateLyricsFile}
                onClearCustomLyrics={onClearCustomLyrics}
              />
            </div>
          )}

          {/* Mobile-Only Queue Panel (Dedicated Scrollable Viewport) */}
          {panel === 'queue' && (
            <div
              ref={mobileQueueScrollRef}
              data-testid="mobile-queue-scroll"
              className="lg:hidden flex-1 min-h-0 overflow-y-auto overscroll-contain py-3 pb-10 space-y-3"
            >
              <div className="flex items-center gap-2 pb-3 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.08]">
                <ListOrdered className="w-4 h-4 text-[var(--accent-ink)]" />
                <h2 className="text-sm font-semibold">
                  Up Next ({queueTracks.length})
                </h2>
              </div>
              <ul className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {queueTracks.map((qt, idx) => {
                  const active = qt.id === track.id;
                  return (
                    <li key={`${qt.id}-${idx}`} className="cv-row">
                      <button
                        type="button"
                        onClick={() => onPlayQueueTrack(qt.id)}
                        className={`w-full py-2.5 px-3 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                          active
                            ? 'bg-[rgba(var(--accent-rgb),0.14)]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CoverArt
                            src={qt.artworkUrl}
                            thumbnailSrc={qt.thumbnailUrl}
                            alt={`${qt.album} cover`}
                            size="sm"
                            className="w-10 h-10 rounded-lg shrink-0"
                          />
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-semibold truncate ${
                                active ? 'text-[var(--accent-ink)]' : ''
                              }`}
                            >
                              {qt.title}
                            </p>
                            <p className="text-xs text-[#5C5C66] dark:text-white/60 truncate">
                              {qt.artist}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[#8A8A94] dark:text-white/50">
                          {qt.durationSec > 0
                            ? formatTimecode(qt.durationSec)
                            : '—'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
