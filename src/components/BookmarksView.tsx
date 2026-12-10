import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Edit3,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type { PlaybackBookmark, Track } from '../types/music';
import {
  resolveBookmarkTrack,
  sortBookmarks,
  type BookmarkSortMode,
} from '../utils/bookmarks';
import { formatTimecode } from '../utils/musicLogic';
import { CoverArt, PlayingEqBars } from './CoverArt';
import { ScrollRise } from './ScrollRise';

interface BookmarksViewProps {
  bookmarks: PlaybackBookmark[];
  tracks: Track[];
  searchQuery?: string;
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayBookmark: (bookmark: PlaybackBookmark) => void;
  onUpdateBookmark: (
    bookmarkId: string,
    patch: { title: string; description?: string }
  ) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onNavigateTracks: () => void;
}

const SORT_OPTIONS: { id: BookmarkSortMode; label: string }[] = [
  { id: 'newest', label: 'Newest' },
  { id: 'track', label: 'By Track' },
  { id: 'position', label: 'Timestamp' },
];

export function BookmarksView({
  bookmarks,
  tracks,
  searchQuery = '',
  currentTrackId,
  isPlaying,
  onPlayBookmark,
  onUpdateBookmark,
  onDeleteBookmark,
  onNavigateTracks,
}: BookmarksViewProps) {
  const [sortMode, setSortMode] = useState<BookmarkSortMode>('newest');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const visibleBookmarks = useMemo(() => {
    const sorted = sortBookmarks(bookmarks, sortMode);
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? sorted.filter(
          (b) =>
            b.title.toLowerCase().includes(q) ||
            (b.description || '').toLowerCase().includes(q) ||
            b.trackTitle.toLowerCase().includes(q) ||
            b.trackArtist.toLowerCase().includes(q) ||
            b.album.toLowerCase().includes(q)
        )
      : sorted;

    return filtered.map((b) => resolveBookmarkTrack(b, tracks));
  }, [bookmarks, tracks, sortMode, searchQuery]);

  const startEditing = (b: PlaybackBookmark) => {
    setEditingId(b.id);
    setEditTitle(b.title);
    setEditDesc(b.description || '');
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = (bookmarkId: string) => {
    const clean = editTitle.trim();
    if (!clean) return;
    onUpdateBookmark(bookmarkId, {
      title: clean,
      description: editDesc.trim() || undefined,
    });
    setEditingId(null);
  };

  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-5xl mx-auto">
      <header className="pb-4 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
            Saved Timestamps
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#111114] dark:text-[#F4F4F7] mt-0.5">
            Playback Bookmarks
          </h1>
          <p className="text-xs sm:text-sm text-[#5C5C66] dark:text-[#9A9AA6] mt-1">
            Jump straight to favorite guitar solos, podcast chapters, or study
            sections saved from Now Playing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Sort bookmarks"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06]"
          >
            {SORT_OPTIONS.map((opt) => {
              const active = sortMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSortMode(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#1E1E24] text-[var(--accent-ink)] font-semibold shadow-xs'
                        : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {bookmarks.length === 0 ? (
          <ScrollRise as="section">
            <div className="p-10 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent-ink)] flex items-center justify-center mx-auto">
                <Bookmark className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-lg font-semibold text-[#111114] dark:text-[#F4F4F7]">
                  No Playback Bookmarks Yet
                </h2>
                <p className="text-xs sm:text-sm text-[#5C5C66] dark:text-[#9A9AA6] leading-relaxed">
                  While playing any local track, open Now Playing and tap the
                  Bookmark icon to save exact timestamps with custom notes.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateTracks}
                className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Open Tracks Library</span>
              </button>
            </div>
          </ScrollRise>
      ) : visibleBookmarks.length === 0 ? (
        <ScrollRise>
          <div className="p-8 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] text-center text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
            No bookmarks match your search query.
          </div>
        </ScrollRise>
      ) : (
        <div className="space-y-3">
          {visibleBookmarks.map(({ bookmark, track, missing }) => {
            const isEditing = editingId === bookmark.id;
            const isConfirmingDelete = confirmDeleteId === bookmark.id;
            const isCurrent = Boolean(track && track.id === currentTrackId);

            return (
              <ScrollRise
                key={bookmark.id}
                as="article"
                innerClassName="p-4 sm:p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] transition-colors"
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--accent-ink)]">
                        Edit Bookmark · {formatTimecode(bookmark.positionSec)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel bookmark edit"
                        className="p-1.5 rounded-lg text-[#5C5C66] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Bookmark title"
                      aria-label="Bookmark title"
                      maxLength={120}
                      className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#0D0D11] border hairline-border border-black/[0.1] dark:border-white/[0.12] text-sm text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <input
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="Optional note or description"
                      aria-label="Bookmark description"
                      maxLength={300}
                      className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#0D0D11] border hairline-border border-black/[0.1] dark:border-white/[0.12] text-xs text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!editTitle.trim()}
                        onClick={() => handleSaveEdit(bookmark.id)}
                        className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <CoverArt
                        src={track?.artworkUrl}
                        thumbnailSrc={track?.thumbnailUrl}
                        alt={track?.album || bookmark.album}
                        size="sm"
                        className="w-12 h-12 rounded-xl shrink-0 mt-0.5"
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {isCurrent && isPlaying && <PlayingEqBars />}
                          <h2 className="text-sm sm:text-base font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                            {bookmark.title}
                          </h2>
                          <span className="px-2 py-0.5 rounded-md bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)] font-mono text-[11px] font-semibold tabular-nums shrink-0">
                            {formatTimecode(bookmark.positionSec)}
                            {bookmark.durationSec > 0
                              ? ` / ${formatTimecode(bookmark.durationSec)}`
                              : ''}
                          </span>
                          {missing && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-400 text-[10px] font-semibold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Track Unavailable
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                          {track?.title || bookmark.trackTitle} ·{' '}
                          {track?.artist || bookmark.trackArtist}
                        </p>

                        {bookmark.description && (
                          <p className="text-xs text-[#4A4A54] dark:text-[#B4B4C2] leading-relaxed">
                            {bookmark.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        disabled={missing}
                        onClick={() => onPlayBookmark(bookmark)}
                        aria-label={`Play bookmark ${bookmark.title} at ${formatTimecode(
                          bookmark.positionSec
                        )}`}
                        className="min-h-[40px] px-4 py-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Jump & Play</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => startEditing(bookmark)}
                        aria-label={`Edit bookmark ${bookmark.title}`}
                        className="min-w-[40px] min-h-[40px] rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1E1E24] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] flex items-center justify-center transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteBookmark(bookmark.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[40px] px-2.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(bookmark.id)}
                          aria-label={`Delete bookmark ${bookmark.title}`}
                          className="min-w-[40px] min-h-[40px] rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1E1E24] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-red-500 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </ScrollRise>
            );
          })}
        </div>
      )}
    </div>
  );
}
