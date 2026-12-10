import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  FileText,
  Heart,
  ImagePlus,
  Info,
  ListEnd,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  ScanSearch,
  Share2,
  SlidersHorizontal,
  Square,
  Tag,
} from 'lucide-react';
import type {
  LibraryFilterState,
  Playlist,
  SortDirection,
  SortField,
  Track,
  ViewTab,
} from '../types/music';
import type { LibraryFilterFacets } from '../utils/libraryFilters';
import { computeVirtualWindow, formatTimecode } from '../utils/musicLogic';
import { computeTrackScrollTargetTop } from '../utils/searchSuggestions';
import { CoverArt, PlayingEqBars } from './CoverArt';
import { LibraryFilterBar } from './LibraryFilterBar';
import { LibraryTabs } from './LibraryTabs';

interface TrackListViewProps {
  title: string;
  subtitle?: string;
  activeView?: ViewTab;
  libraryCounts?: {
    tracks?: number;
    albums?: number;
    artists?: number;
    folders?: number;
    favorites?: number;
  };
  onSelectView?: (view: ViewTab) => void;
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  favoriteIds: string[];
  playlists: Playlist[];
  sortField: SortField;
  sortDirection: SortDirection;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  onChangeSort: (field: SortField) => void;
  onPlayTrack: (trackId: string, queueSourceIds: string[]) => void;
  onTogglePlayPause: () => void;
  onToggleFavorite: (trackId: string) => void;
  onPlayNext: (trackId: string) => void;
  onAddToQueue: (trackId: string) => void;
  onAddMultipleToQueue: (trackIds: string[]) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onAddMultipleToPlaylist: (playlistId: string, trackIds: string[]) => void;
  onOpenAlbum: (albumId: string) => void;
  onOpenArtist: (artistName: string) => void;
  onShowTrackDetails: (track: Track) => void;
  onShareTrack: (track: Track) => void;
  onSelectCustomCover: (track: Track) => void;
  onAssociateLyricsFile: (track: Track) => void;
  onEditTrackTags?: (track: Track) => void;
  onBatchEditTags?: (tracks: Track[]) => void;
  onOpenDuplicateFinder?: () => void;
  filterState?: LibraryFilterState;
  filterFacets?: LibraryFilterFacets;
  activeFilterCount?: number;
  totalUnfilteredCount?: number;
  onChangeFilters?: (next: LibraryFilterState) => void;
  onClearFilters?: () => void;
  highlightedTrackId?: string | null;
  highlightNonce?: number;
  emptyMessage?: string;
}

const TRACK_ROW_HEIGHT_PX = 62;
const VIRTUALIZE_THRESHOLD = 45;
const VIRTUAL_OVERSCAN = 8;

interface TrackRowProps {
  track: Track;
  index: number;
  openUpward: boolean;
  isCurrent: boolean;
  isHighlighted: boolean;
  isPlaying: boolean;
  isFavorite: boolean;
  multiSelectMode: boolean;
  isSelected: boolean;
  menuOpen: boolean;
  playlists: Playlist[];
  onToggleSelect: (id: string) => void;
  onPlayOrPause: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleMenu: (id: string) => void;
  onCloseMenu: () => void;
  onPlayNext: (id: string) => void;
  onAddToQueue: (id: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onOpenAlbum: (albumId: string) => void;
  onOpenArtist: (artistName: string) => void;
  onShowDetails: (track: Track) => void;
  onShare: (track: Track) => void;
  onSelectCustomCover: (track: Track) => void;
  onAssociateLyricsFile: (track: Track) => void;
  onEditTags?: (track: Track) => void;
}

const TrackRow = memo(function TrackRow({
  track,
  index,
  openUpward,
  isCurrent,
  isHighlighted,
  isPlaying,
  isFavorite,
  multiSelectMode,
  isSelected,
  menuOpen,
  playlists,
  onToggleSelect,
  onPlayOrPause,
  onToggleFavorite,
  onToggleMenu,
  onCloseMenu,
  onPlayNext,
  onAddToQueue,
  onAddToPlaylist,
  onOpenAlbum,
  onOpenArtist,
  onShowDetails,
  onShare,
  onSelectCustomCover,
  onAssociateLyricsFile,
  onEditTags,
}: TrackRowProps) {
  return (
    <li
      data-testid="track-row"
      data-track-id={track.id}
      data-highlighted={isHighlighted ? 'true' : undefined}
      className={`relative group h-[62px] grid grid-cols-[40px_1fr_auto] md:grid-cols-[40px_1fr_200px_76px_64px_88px] items-center gap-3 px-2 sm:px-3 rounded-xl transition-colors ${
        isHighlighted
          ? 'bg-[rgba(var(--accent-rgb),0.16)] dark:bg-[rgba(var(--accent-rgb),0.22)] ring-2 ring-[var(--accent)] ring-inset shadow-sm'
          : isCurrent
          ? 'bg-[rgba(var(--accent-rgb),0.08)] dark:bg-[rgba(var(--accent-rgb),0.12)]'
          : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
      }`}
    >
      {/* Subtle hairline divider inside full-bleed editorial row */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-0 hairline-divider bg-black/[0.04] dark:bg-white/[0.04] group-hover:opacity-0 transition-opacity"
      />

      {/* Index / Playing EQ / Play / Multi-select Checkbox */}
      <div className="flex items-center justify-center">
        {multiSelectMode ? (
          <button
            type="button"
            onClick={() => onToggleSelect(track.id)}
            aria-label={
              isSelected ? `Deselect '${track.title}'` : `Select '${track.title}'`
            }
            aria-pressed={isSelected}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)]"
          >
            {isSelected ? (
              <CheckSquare className="w-4 h-4 text-[var(--accent-ink)]" />
            ) : (
              <Square className="w-4 h-4" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onPlayOrPause(track.id)}
            aria-label={
              isCurrent && isPlaying
                ? `Pause '${track.title}'`
                : `Play '${track.title}'`
            }
            className="w-9 h-9 rounded-lg flex items-center justify-center font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
          >
            {isCurrent && isPlaying ? (
              <>
                <PlayingEqBars className="group-hover:hidden" />
                <Pause className="w-4 h-4 text-[var(--accent-ink)] hidden group-hover:block fill-current" />
              </>
            ) : (
              <>
                <span
                  className={
                    isCurrent
                      ? 'text-[var(--accent-ink)] font-semibold group-hover:hidden'
                      : 'group-hover:hidden'
                  }
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <Play className="w-4 h-4 hidden group-hover:block fill-current" />
              </>
            )}
          </button>
        )}
      </div>

      {/* Artwork (with quick play overlay) + Title + Artist */}
      <div className="flex items-center gap-3.5 min-w-0">
        <button
          type="button"
          onClick={() =>
            multiSelectMode ? onToggleSelect(track.id) : onPlayOrPause(track.id)
          }
          aria-label={`Play or pause ${track.title}`}
          className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 shadow-xs"
        >
          <CoverArt
            src={track.artworkUrl}
            thumbnailSrc={track.thumbnailUrl}
            alt={`${track.album} artwork`}
            size="sm"
            className="w-full h-full"
          />
          {!multiSelectMode && (
            <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
              {isCurrent && isPlaying ? (
                <Pause className="w-3.5 h-3.5 text-white fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 text-white fill-current ml-0.5" />
              )}
            </span>
          )}
        </button>

        <div className="min-w-0">
          <button
            type="button"
            onClick={() =>
              multiSelectMode ? onToggleSelect(track.id) : onPlayOrPause(track.id)
            }
            className={`text-sm font-semibold truncate block text-left w-full ${
              isCurrent
                ? 'text-[var(--accent-ink)]'
                : 'text-[#111114] dark:text-[#F4F4F7]'
            }`}
          >
            {track.title}
          </button>
          <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate mt-0.5">
            {track.artist}
            <span className="md:hidden"> · {track.formatLabel}</span>
          </p>
        </div>
      </div>

      {/* Album */}
      <button
        type="button"
        onClick={() => onOpenAlbum(track.albumId)}
        className="hidden md:block text-left text-xs text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:underline truncate"
      >
        {track.album}
      </button>

      {/* Format */}
      <span className="hidden md:block text-right font-mono text-[11px] text-[#8A8A94] dark:text-[#6C6C78] truncate">
        {track.formatLabel}
      </span>

      {/* Duration */}
      <span className="hidden md:block text-right font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
        {track.durationSec > 0 ? formatTimecode(track.durationSec) : '—'}
      </span>

      {/* Actions */}
      <div className="flex items-center justify-end gap-0.5">
        <button
          type="button"
          onClick={() => onToggleFavorite(track.id)}
          aria-label={
            isFavorite
              ? `Remove '${track.title}' from favorites`
              : `Add '${track.title}' to favorites`
          }
          aria-pressed={isFavorite}
          className={`min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors ${
            isFavorite
              ? 'text-[var(--accent-ink)]'
              : 'text-[#5C5C66] dark:text-[#9A9AA6] md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 hover:text-[#111114] dark:hover:text-[#F4F4F7]'
          } hover:bg-black/[0.05] dark:hover:bg-white/[0.06]`}
        >
          <Heart
            className={`w-4 h-4 ${
              isFavorite ? 'fill-[var(--accent-ink)] text-[var(--accent-ink)]' : ''
            }`}
            strokeWidth={1.75}
          />
        </button>

        <button
          type="button"
          data-track-menu-trigger="true"
          onClick={() => onToggleMenu(track.id)}
          aria-label={`More options for '${track.title}'`}
          aria-expanded={menuOpen}
          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors"
        >
          <MoreVertical className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* Context Menu */}
      {menuOpen && (
        <div
          role="menu"
          data-track-menu="true"
          aria-label={`Actions for ${track.title}`}
          className={`absolute right-3 ${
            openUpward ? 'bottom-12' : 'top-12'
          } z-40 w-56 rounded-2xl bg-white/95 dark:bg-[#191921]/95 backdrop-blur-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-2xl py-1.5 text-xs`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onPlayNext(track.id);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#111114] dark:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5"
          >
            <ListEnd className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            <span>Play Next</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddToQueue(track.id);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#111114] dark:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5"
          >
            <ListPlus className="w-3.5 h-3.5" />
            <span>Add to Queue</span>
          </button>

          {playlists.length > 0 && (
            <div className="border-y hairline-border-t hairline-border-b border-black/[0.06] dark:border-white/[0.07] my-1 py-1">
              <p className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8A8A94] dark:text-[#6C6C78]">
                Add to Playlist
              </p>
              {playlists.slice(0, 4).map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onAddToPlaylist(pl.id, track.id);
                    onCloseMenu();
                  }}
                  className="w-full px-3.5 py-2 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] truncate"
                >
                  {pl.name}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenAlbum(track.albumId);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
          >
            Go to Album
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenArtist(track.artist);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
          >
            Go to Artist
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onSelectCustomCover(track);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Set Custom Cover</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAssociateLyricsFile(track);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Load Lyrics (.lrc)</span>
          </button>

          {onEditTags && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onEditTags(track);
                onCloseMenu();
              }}
              className="w-full px-3.5 py-2.5 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5"
            >
              <Tag className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Edit Tags</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onShowDetails(track);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Track Details</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onShare(track);
              onCloseMenu();
            }}
            className="w-full px-3.5 py-2.5 text-left text-[#5C5C66] dark:text-[#C4C4CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share Audio File</span>
          </button>
        </div>
      )}
    </li>
  );
});

export const TrackListView = memo(function TrackListView({
  title,
  subtitle,
  activeView,
  libraryCounts,
  onSelectView,
  tracks,
  currentTrackId,
  isPlaying,
  favoriteIds,
  playlists,
  sortField,
  sortDirection,
  scrollContainerRef,
  onChangeSort,
  onPlayTrack,
  onTogglePlayPause,
  onToggleFavorite,
  onPlayNext,
  onAddToQueue,
  onAddMultipleToQueue,
  onAddTrackToPlaylist,
  onAddMultipleToPlaylist,
  onOpenAlbum,
  onOpenArtist,
  onShowTrackDetails,
  onShareTrack,
  onSelectCustomCover,
  onAssociateLyricsFile,
  onEditTrackTags,
  onBatchEditTags,
  onOpenDuplicateFinder,
  filterState,
  filterFacets,
  activeFilterCount = 0,
  totalUnfilteredCount,
  onChangeFilters,
  onClearFilters,
  highlightedTrackId = null,
  highlightNonce = 0,
  emptyMessage = 'No tracks found.',
}: TrackListViewProps) {
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMenuTrackId, setOpenMenuTrackId] = useState<string | null>(null);
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const hasFiltersSupport = Boolean(
    filterState && filterFacets && onChangeFilters && onClearFilters
  );

  useEffect(() => {
    if (filterState?.folderPath) {
      setFiltersOpen(true);
    }
  }, [filterState?.folderPath]);

  const listRef = useRef<HTMLUListElement | null>(null);
  const listOffsetTopRef = useRef(0);
  const [scrollViewport, setScrollViewport] = useState<{
    scrollTop: number;
    viewportHeight: number;
  }>({
    scrollTop: 0,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 900,
  });

  useEffect(() => {
    if (!openMenuTrackId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-track-menu="true"]') ||
        target?.closest('[data-track-menu-trigger="true"]')
      ) {
        return;
      }
      setOpenMenuTrackId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpenMenuTrackId(null);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [openMenuTrackId]);

  const allTrackIds = useMemo(() => tracks.map((t) => t.id), [tracks]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const allTrackIdsRef = useRef(allTrackIds);
  allTrackIdsRef.current = allTrackIds;
  const currentTrackIdRef = useRef(currentTrackId);
  currentTrackIdRef.current = currentTrackId;

  const shouldVirtualize = tracks.length > VIRTUALIZE_THRESHOLD;

  useEffect(() => {
    if (!shouldVirtualize) return;
    const container = scrollContainerRef?.current;
    const ulEl = listRef.current;
    if (!container || !ulEl) return;

    const measureOffsetAndViewport = () => {
      const containerRect = container.getBoundingClientRect();
      const ulRect = ulEl.getBoundingClientRect();
      listOffsetTopRef.current = Math.max(
        0,
        ulRect.top - containerRect.top + container.scrollTop
      );
      setScrollViewport({
        scrollTop: Math.max(0, container.scrollTop - listOffsetTopRef.current),
        viewportHeight: container.clientHeight || window.innerHeight || 900,
      });
    };

    measureOffsetAndViewport();

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const relScroll = Math.max(
          0,
          container.scrollTop - listOffsetTopRef.current
        );
        const vpH = container.clientHeight || window.innerHeight || 900;
        setScrollViewport((prev) =>
          Math.abs(prev.scrollTop - relScroll) < 12 &&
          prev.viewportHeight === vpH
            ? prev
            : { scrollTop: relScroll, viewportHeight: vpH }
        );
      });
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    const resizeObs =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(measureOffsetAndViewport)
        : null;
    resizeObs?.observe(container);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      container.removeEventListener('scroll', onScroll);
      resizeObs?.disconnect();
    };
  }, [shouldVirtualize, scrollContainerRef, tracks.length, multiSelectMode]);

  useEffect(() => {
    if (!highlightedTrackId || highlightNonce === 0) return;
    const idx = tracks.findIndex((t) => t.id === highlightedTrackId);
    if (idx < 0) return;

    const scrollTargetIntoView = () => {
      const items = listRef.current?.querySelectorAll<HTMLElement>('[data-track-id]');
      if (!items) return false;
      for (const item of items) {
        if (item.getAttribute('data-track-id') === highlightedTrackId) {
          item.scrollIntoView({ block: 'center', behavior: 'smooth' });
          return true;
        }
      }
      return false;
    };

    if (scrollTargetIntoView()) return;

    const container = scrollContainerRef?.current;
    if (container && shouldVirtualize) {
      const targetTop = computeTrackScrollTargetTop({
        trackIndex: idx,
        rowHeightPx: TRACK_ROW_HEIGHT_PX,
        listOffsetTop: listOffsetTopRef.current,
        viewportHeight: container.clientHeight || window.innerHeight || 900,
      });
      container.scrollTop = targetTop;
      const timer = window.setTimeout(() => {
        window.requestAnimationFrame(() => {
          scrollTargetIntoView();
        });
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [highlightedTrackId, highlightNonce, tracks, shouldVirtualize, scrollContainerRef]);

  const virtualWindow = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        startIndex: 0,
        endIndex: tracks.length,
        topSpacerPx: 0,
        bottomSpacerPx: 0,
        totalHeight: tracks.length * TRACK_ROW_HEIGHT_PX,
      };
    }
    return computeVirtualWindow({
      totalCount: tracks.length,
      itemHeight: TRACK_ROW_HEIGHT_PX,
      scrollTop: scrollViewport.scrollTop,
      viewportHeight: scrollViewport.viewportHeight,
      overscan: VIRTUAL_OVERSCAN,
    });
  }, [shouldVirtualize, tracks.length, scrollViewport]);

  const visibleTracks = useMemo(
    () => tracks.slice(virtualWindow.startIndex, virtualWindow.endIndex),
    [tracks, virtualWindow.startIndex, virtualWindow.endIndex]
  );

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handlePlayOrPause = useCallback(
    (id: string) => {
      if (id === currentTrackIdRef.current) {
        onTogglePlayPause();
      } else {
        onPlayTrack(id, allTrackIdsRef.current);
      }
    },
    [onTogglePlayPause, onPlayTrack]
  );

  const handleToggleMenu = useCallback((id: string) => {
    setOpenMenuTrackId((prev) => (prev === id ? null : id));
  }, []);

  const handleCloseMenu = useCallback(() => {
    setOpenMenuTrackId(null);
  }, []);

  const sortOptions: { field: SortField; label: string }[] = [
    { field: 'title', label: 'Title' },
    { field: 'artist', label: 'Artist' },
    { field: 'album', label: 'Album' },
    { field: 'duration', label: 'Duration' },
    { field: 'dateAdded', label: 'Date Added' },
  ];

  const SortIcon = sortDirection === 'asc' ? ArrowUp : ArrowDown;

  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-[1440px] mx-auto">
      {activeView && onSelectView && (
        <LibraryTabs
          activeView={activeView}
          counts={libraryCounts}
          onSelectView={onSelectView}
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7]">
            {title}
          </h1>
          <p className="text-xs font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mt-1.5">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
            {subtitle ? ` · ${subtitle}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasFiltersSupport && (
            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              className={`min-h-[40px] px-4 py-2 rounded-full border hairline-border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                filtersOpen || activeFilterCount > 0
                  ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.1)] text-[var(--accent-ink)]'
                  : 'bg-[#F4F4F8] dark:bg-[#191920] border-black/[0.06] dark:border-white/[0.08] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          )}

          {onOpenDuplicateFinder && (totalUnfilteredCount ?? tracks.length) > 0 && (
            <button
              type="button"
              onClick={onOpenDuplicateFinder}
              className="min-h-[40px] px-4 py-2 rounded-full border hairline-border border-black/[0.06] dark:border-white/[0.08] bg-[#F4F4F8] dark:bg-[#191920] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ScanSearch className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Find Duplicates</span>
            </button>
          )}

          {tracks.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onPlayTrack(tracks[0].id, allTrackIds)}
                className="min-h-[40px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-[0_6px_16px_rgba(var(--accent-rgb),0.3)] transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play All</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMultiSelectMode((m) => !m);
                  setSelectedIds([]);
                  setPlaylistPickerOpen(false);
                }}
                aria-pressed={multiSelectMode}
                className={`min-h-[40px] px-4 py-2 rounded-full border hairline-border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  multiSelectMode
                    ? 'bg-[#111114] dark:bg-white text-white dark:text-[#111114] border-transparent'
                    : 'bg-[#F4F4F8] dark:bg-[#191920] border-black/[0.06] dark:border-white/[0.08] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
                }`}
              >
                {multiSelectMode ? 'Done' : 'Select'}
              </button>
            </>
          )}
        </div>
      </div>

      {hasFiltersSupport && filtersOpen && filterState && filterFacets && onChangeFilters && onClearFilters && (
        <LibraryFilterBar
          filters={filterState}
          facets={filterFacets}
          activeCount={activeFilterCount}
          totalCount={totalUnfilteredCount ?? tracks.length}
          filteredCount={tracks.length}
          onChangeFilters={onChangeFilters}
          onClearFilters={onClearFilters}
        />
      )}

      {/* Sort & Multi-Select Bar */}
      {tracks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Sort tracks"
            className="flex items-center gap-1 p-1 bg-[#F2F2F6] dark:bg-[#16161C] border hairline-border border-black/[0.05] dark:border-white/[0.06] rounded-full overflow-x-auto"
          >
            {sortOptions.map((opt) => {
              const active = sortField === opt.field;
              return (
                <button
                  key={opt.field}
                  type="button"
                  onClick={() => onChangeSort(opt.field)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#24242C] text-[#111114] dark:text-[#F4F4F7] shadow-xs'
                      : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active && <SortIcon className="w-3 h-3 text-[var(--accent-ink)]" />}
                </button>
              );
            })}
          </div>

          {multiSelectMode && selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 relative">
              <span className="text-xs font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mr-1">
                {selectedIds.length} selected
              </span>
              {onBatchEditTags && (
                <button
                  type="button"
                  onClick={() => {
                    const selectedTracks = tracks.filter((t) =>
                      selectedSet.has(t.id)
                    );
                    if (selectedTracks.length > 0) {
                      onBatchEditTags(selectedTracks);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#191920] text-[#111114] dark:text-[#F4F4F7] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Tag className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  <span>Edit Tags</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onAddMultipleToQueue(selectedIds);
                  setMultiSelectMode(false);
                  setSelectedIds([]);
                }}
                className="px-3.5 py-1.5 rounded-full bg-[#111114] dark:bg-[#262630] text-white text-xs font-medium whitespace-nowrap"
              >
                Queue Selected
              </button>
              {playlists.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setPlaylistPickerOpen((o) => !o)}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Add to Playlist</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  {playlistPickerOpen && (
                    <div
                      role="menu"
                      aria-label="Choose playlist for selected tracks"
                      className="absolute right-0 top-10 z-40 w-52 rounded-2xl bg-white/95 dark:bg-[#191921]/95 backdrop-blur-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-2xl py-1.5 text-xs"
                    >
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onAddMultipleToPlaylist(pl.id, selectedIds);
                            setPlaylistPickerOpen(false);
                            setMultiSelectMode(false);
                            setSelectedIds([]);
                          }}
                          className="w-full px-3.5 py-2 text-left text-[#111114] dark:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] truncate"
                        >
                          {pl.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tracks.length === 0 ? (
        <div className="py-16 px-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.05] dark:border-white/[0.06] text-center space-y-3">
          <p className="text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
            {emptyMessage}
          </p>
          {activeFilterCount > 0 && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="px-4 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold"
            >
              Clear All Filters
            </button>
          )}
        </div>
      ) : (
        /* Borderless Editorial Track Table (Spotify / Apple Music Style) */
        <div>
          <div className="hidden md:grid grid-cols-[40px_1fr_200px_76px_64px_88px] items-center gap-3 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#8A8A94] dark:text-[#6C6C78] border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06] mb-1">
            <span className="text-center">#</span>
            <span>Title</span>
            <span>Album</span>
            <span className="text-right">Format</span>
            <span className="text-right">Time</span>
            <span className="text-right">Actions</span>
          </div>

          <ul
            ref={listRef}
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
              const globalIdx = virtualWindow.startIndex + localIdx;
              const openUpward =
                tracks.length > 3 && globalIdx >= tracks.length - 3;
              return (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={globalIdx}
                  openUpward={openUpward}
                  isCurrent={track.id === currentTrackId}
                  isHighlighted={track.id === highlightedTrackId}
                  isPlaying={isPlaying}
                  isFavorite={favoriteSet.has(track.id)}
                  multiSelectMode={multiSelectMode}
                  isSelected={selectedSet.has(track.id)}
                  menuOpen={openMenuTrackId === track.id}
                  playlists={playlists}
                  onToggleSelect={handleToggleSelect}
                  onPlayOrPause={handlePlayOrPause}
                  onToggleFavorite={onToggleFavorite}
                  onToggleMenu={handleToggleMenu}
                  onCloseMenu={handleCloseMenu}
                  onPlayNext={onPlayNext}
                  onAddToQueue={onAddToQueue}
                  onAddToPlaylist={onAddTrackToPlaylist}
                  onOpenAlbum={onOpenAlbum}
                  onOpenArtist={onOpenArtist}
                  onShowDetails={onShowTrackDetails}
                  onShare={onShareTrack}
                  onSelectCustomCover={onSelectCustomCover}
                  onAssociateLyricsFile={onAssociateLyricsFile}
                  onEditTags={onEditTrackTags}
                />
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
});
