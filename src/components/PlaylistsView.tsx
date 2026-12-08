import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EvaluatedSmartPlaylist,
  Playlist,
  SmartPlaylistSettings,
  Track,
} from '../types/music';
import {
  formatAlbumDuration,
  formatTimecode,
  validatePlaylistInput,
} from '../utils/musicLogic';
import { DEFAULT_SMART_PLAYLIST_SETTINGS } from '../utils/smartPlaylists';
import {
  AmbientArtworkBackdrop,
  CoverArt,
  PlayingEqBars,
  PlaylistMosaicCover,
} from './CoverArt';

interface PlaylistsViewProps {
  playlists: Playlist[];
  smartPlaylists: EvaluatedSmartPlaylist[];
  smartPlaylistSettings: SmartPlaylistSettings;
  selectedPlaylistId: string | null;
  allTracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  createTrigger?: number;
  onSelectPlaylist: (playlistId: string | null) => void;
  onCreatePlaylist: (name: string, description: string) => void;
  onRenamePlaylist: (playlistId: string, newName: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onMovePlaylistTrack?: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => void;
  onUpdateSmartPlaylistSettings: (patch: Partial<SmartPlaylistSettings>) => void;
  onPlayPlaylist: (trackIds: string[], shuffle: boolean) => void;
  onPlayTrack: (trackId: string, queueSourceIds: string[]) => void;
}

export function PlaylistsView({
  playlists,
  smartPlaylists,
  smartPlaylistSettings,
  selectedPlaylistId,
  allTracks,
  currentTrackId,
  isPlaying,
  createTrigger = 0,
  onSelectPlaylist,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onMovePlaylistTrack,
  onUpdateSmartPlaylistSettings,
  onPlayPlaylist,
  onPlayTrack,
}: PlaylistsViewProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isAddingTrack, setIsAddingTrack] = useState(false);
  const [trackFilter, setTrackFilter] = useState('');
  const [showSmartRules, setShowSmartRules] = useState(false);

  useEffect(() => {
    if (createTrigger > 0) {
      setIsCreating(true);
      setError(null);
    }
  }, [createTrigger]);

  const activeSmartPlaylist =
    smartPlaylists.find((sp) => sp.id === selectedPlaylistId) ?? null;

  const activePlaylist = activeSmartPlaylist
    ? null
    : playlists.find((p) => p.id === selectedPlaylistId) ??
      (selectedPlaylistId ? null : playlists[0] ?? null);

  const trackMap = useMemo(
    () => new Map(allTracks.map((t) => [t.id, t])),
    [allTracks]
  );

  const activeEntries = activePlaylist
    ? activePlaylist.trackIds.map((id) => ({
        id,
        track: trackMap.get(id) ?? null,
      }))
    : [];

  const playableTracks = activeEntries
    .map((e) => e.track)
    .filter((t): t is Track => Boolean(t));
  const playableIds = playableTracks.map((t) => t.id);

  const heroArtSrc = activeSmartPlaylist
    ? activeSmartPlaylist.tracks[0]?.artworkUrl ||
      activeSmartPlaylist.tracks[0]?.thumbnailUrl
    : playableTracks[0]?.artworkUrl || playableTracks[0]?.thumbnailUrl;

  const availableTracksToAdd = useMemo(() => {
    if (!activePlaylist) return [];
    const base = allTracks.filter((t) => !activePlaylist.trackIds.includes(t.id));
    const q = trackFilter.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [activePlaylist, allTracks, trackFilter]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validation = validatePlaylistInput(name, playlists);
    if (!validation.valid) {
      setError(validation.error ?? 'Invalid playlist name.');
      return;
    }
    setError(null);
    onCreatePlaylist(validation.trimmedName, '');
    setName('');
    setIsCreating(false);
  };

  const handleSaveRename = (playlistId: string) => {
    const validation = validatePlaylistInput(renameText, playlists, playlistId);
    if (!validation.valid) {
      setRenameError(validation.error ?? 'Invalid playlist name.');
      return;
    }
    setRenameError(null);
    onRenamePlaylist(playlistId, validation.trimmedName);
    setRenamingId(null);
  };

  const showCreateForm = isCreating || playlists.length === 0;

  return (
    <div className="px-4 sm:px-8 py-6 space-y-8 max-w-[1440px] mx-auto">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7]">
            Playlists
          </h1>
          <p className="text-xs font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mt-1">
            {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSmartRules((v) => !v)}
            aria-expanded={showSmartRules}
            className={`min-h-[40px] px-3.5 py-2 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              showSmartRules
                ? 'bg-[#111114] dark:bg-white text-white dark:text-[#111114] border-transparent'
                : 'border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Smart Rules</span>
          </button>

          {!showCreateForm && (
            <button
              type="button"
              onClick={() => {
                setIsCreating(true);
                setError(null);
              }}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_6px_16px_rgba(var(--accent-rgb),0.28)] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Playlist</span>
            </button>
          )}
        </div>
      </div>

      {showSmartRules && (
        <section
          aria-label="Smart Playlist Rule Thresholds"
          className="p-4 sm:p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161C] border border-black/[0.06] dark:border-white/[0.07] space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--accent-ink)]" />
              <h2 className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7]">
                Smart Playlist Rules
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSmartPlaylistSettings(DEFAULT_SMART_PLAYLIST_SETTINGS)
              }
              className="text-xs font-medium text-[var(--accent-ink)] inline-flex items-center gap-1 hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C66] dark:text-[#9A9AA6] block">
                Recently Added Window (days)
              </span>
              <input
                type="number"
                min={1}
                max={365}
                value={smartPlaylistSettings.recentlyAddedDays}
                onChange={(e) =>
                  onUpdateSmartPlaylistSettings({
                    recentlyAddedDays: Number(e.target.value) || 14,
                  })
                }
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.1] font-mono text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C66] dark:text-[#9A9AA6] block">
                Recently Played Cap (tracks)
              </span>
              <input
                type="number"
                min={5}
                max={250}
                value={smartPlaylistSettings.recentlyPlayedLimit}
                onChange={(e) =>
                  onUpdateSmartPlaylistSettings({
                    recentlyPlayedLimit: Number(e.target.value) || 50,
                  })
                }
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.1] font-mono text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C66] dark:text-[#9A9AA6] block">
                Most Played Minimum (plays)
              </span>
              <input
                type="number"
                min={1}
                max={500}
                value={smartPlaylistSettings.mostPlayedMinPlays}
                onChange={(e) =>
                  onUpdateSmartPlaylistSettings({
                    mostPlayedMinPlays: Number(e.target.value) || 1,
                  })
                }
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.1] font-mono text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C66] dark:text-[#9A9AA6] block">
                Frequently Played Minimum (plays)
              </span>
              <input
                type="number"
                min={2}
                max={500}
                value={smartPlaylistSettings.frequentlyPlayedMinPlays}
                onChange={(e) =>
                  onUpdateSmartPlaylistSettings({
                    frequentlyPlayedMinPlays: Number(e.target.value) || 3,
                  })
                }
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.1] font-mono text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C66] dark:text-[#9A9AA6] block">
                Short Tracks Max Duration (sec)
              </span>
              <input
                type="number"
                min={15}
                max={600}
                value={smartPlaylistSettings.shortTrackMaxSec}
                onChange={(e) =>
                  onUpdateSmartPlaylistSettings({
                    shortTrackMaxSec: Number(e.target.value) || 120,
                  })
                }
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.1] font-mono text-xs"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-[#5C5C66] dark:text-[#9A9AA6] block">
                Long Tracks Min Duration (sec)
              </span>
              <input
                type="number"
                min={120}
                max={3600}
                value={smartPlaylistSettings.longTrackMinSec}
                onChange={(e) =>
                  onUpdateSmartPlaylistSettings({
                    longTrackMinSec: Number(e.target.value) || 360,
                  })
                }
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.1] font-mono text-xs"
              />
            </label>
          </div>
        </section>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-4 sm:p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161C] border border-black/[0.06] dark:border-white/[0.07] space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <label htmlFor="playlist-name-input" className="sr-only">
              Playlist Name
            </label>
            <input
              id="playlist-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="New playlist name..."
              autoFocus={isCreating}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'playlist-name-error' : undefined}
              className="flex-1 h-10 px-4 rounded-full bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.1] text-sm text-[#111114] dark:text-[#F4F4F7] placeholder-[#8A8A94] dark:placeholder-[#6C6C78] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                className="flex-1 sm:flex-initial min-h-[40px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-contrast)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create</span>
              </button>
              {playlists.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setName('');
                    setError(null);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-full border border-black/[0.08] dark:border-white/[0.08] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] whitespace-nowrap"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
          {error && (
            <p
              id="playlist-name-error"
              role="alert"
              className="text-xs text-red-500 pl-1"
            >
              {error}
            </p>
          )}
        </form>
      )}

      {/* Smart Playlists Shelf (Auto-Updated) */}
      <section aria-labelledby="smart-playlists-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent-ink)]" />
            <h2
              id="smart-playlists-heading"
              className="text-sm font-bold uppercase tracking-[0.08em] text-[#111114] dark:text-[#F4F4F7]"
            >
              Smart Playlists
            </h2>
          </div>
          <span className="text-[11px] font-mono text-[#5C5C66] dark:text-[#9A9AA6]">
            Auto-updated from your library
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Smart playlists"
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3"
        >
          {smartPlaylists.map((sp) => {
            const isSelected = activeSmartPlaylist?.id === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  onSelectPlaylist(sp.id);
                  setRenamingId(null);
                  setIsAddingTrack(false);
                  setConfirmDeleteId(null);
                }}
                className={`group text-left p-2.5 rounded-2xl transition-all border ${
                  isSelected
                    ? 'bg-[rgba(var(--accent-rgb),0.1)] dark:bg-[rgba(var(--accent-rgb),0.15)] border-[rgba(var(--accent-rgb),0.65)] shadow-sm'
                    : 'bg-[#F4F4F8] dark:bg-[#16161C] hover:bg-[#EAEAF2] dark:hover:bg-[#1E1E26] border-black/[0.05] dark:border-white/[0.06]'
                }`}
              >
                <div className="relative aspect-square w-full rounded-xl overflow-hidden shadow-xs mb-2">
                  <PlaylistMosaicCover
                    tracks={sp.tracks}
                    alt=""
                    className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-sm text-[9px] font-bold uppercase tracking-wider text-white">
                    Auto
                  </span>
                </div>
                <p
                  className={`text-xs font-semibold truncate ${
                    isSelected
                      ? 'text-[var(--accent-ink)]'
                      : 'text-[#111114] dark:text-[#F4F4F7]'
                  }`}
                >
                  {sp.name}
                </p>
                <p className="text-[10px] font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5 truncate">
                  {sp.trackIds.length}{' '}
                  {sp.trackIds.length === 1 ? 'track' : 'tracks'}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Manual Playlists Shelf */}
      <section aria-labelledby="manual-playlists-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="manual-playlists-heading"
            className="text-sm font-bold uppercase tracking-[0.08em] text-[#111114] dark:text-[#F4F4F7]"
          >
            Your Playlists
          </h2>
          <span className="text-[11px] font-mono text-[#5C5C66] dark:text-[#9A9AA6]">
            {playlists.length} manual
          </span>
        </div>

        {playlists.length > 0 && (
          <div
            role="tablist"
            aria-label="Your playlists"
            className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4"
          >
            {playlists.map((pl) => {
              const isSelected = activePlaylist?.id === pl.id;
              const plTracks = pl.trackIds
                .map((id) => trackMap.get(id))
                .filter((t): t is Track => Boolean(t));
              return (
                <button
                  key={pl.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelectPlaylist(pl.id);
                    setRenamingId(null);
                    setIsAddingTrack(false);
                    setConfirmDeleteId(null);
                  }}
                  className={`group text-left p-2.5 rounded-2xl transition-all border ${
                    isSelected
                      ? 'bg-[rgba(var(--accent-rgb),0.08)] dark:bg-[rgba(var(--accent-rgb),0.12)] border-[rgba(var(--accent-rgb),0.6)] shadow-sm'
                      : 'bg-transparent hover:bg-black/[0.03] dark:hover:bg-white/[0.04] border-transparent'
                  }`}
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden shadow-sm mb-2">
                    <PlaylistMosaicCover
                      tracks={plTracks}
                      alt=""
                      className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <p
                    className={`text-sm font-semibold truncate ${
                      isSelected
                        ? 'text-[var(--accent-ink)]'
                        : 'text-[#111114] dark:text-[#F4F4F7]'
                    }`}
                  >
                    {pl.name}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                    {pl.trackIds.length}{' '}
                    {pl.trackIds.length === 1 ? 'track' : 'tracks'}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {activeSmartPlaylist ? (
        <div className="space-y-6">
          <section className="relative overflow-hidden rounded-3xl border border-black/[0.07] dark:border-white/[0.08] bg-[#F4F4F8] dark:bg-[#14141A] p-5 sm:p-8">
            <AmbientArtworkBackdrop src={heroArtSrc} intensity="immersive" />

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end gap-6">
              <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-2xl overflow-hidden shadow-[0_22px_45px_-12px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:ring-white/15 shrink-0">
                <PlaylistMosaicCover
                  tracks={activeSmartPlaylist.tracks}
                  alt={`${activeSmartPlaylist.name} cover`}
                  className="w-full h-full"
                />
              </div>

              <div className="flex-1 min-w-0 space-y-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-[rgba(var(--accent-rgb),0.15)] text-[var(--accent-ink)] text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Smart Playlist · Auto</span>
                    </span>
                    <span className="text-[11px] font-mono text-[#5C5C66] dark:text-[#9A9AA6]">
                      {activeSmartPlaylist.ruleSummary}
                    </span>
                  </div>
                  <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7] truncate">
                    {activeSmartPlaylist.name}
                  </h2>
                  <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
                    {activeSmartPlaylist.subtitle} ·{' '}
                    <span className="font-mono tabular-nums">
                      {activeSmartPlaylist.tracks.length}{' '}
                      {activeSmartPlaylist.tracks.length === 1
                        ? 'track'
                        : 'tracks'}{' '}
                      · {formatAlbumDuration(activeSmartPlaylist.tracks)}
                    </span>
                  </p>
                </div>

                {activeSmartPlaylist.trackIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onPlayPlaylist(activeSmartPlaylist.trackIds, false)
                      }
                      className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 shadow-[0_8px_20px_rgba(var(--accent-rgb),0.32)] whitespace-nowrap transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPlayPlaylist(activeSmartPlaylist.trackIds, true)
                      }
                      className="min-h-[42px] px-4 py-2 rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2 whitespace-nowrap transition-colors"
                    >
                      <Shuffle className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                      <span>Shuffle</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {activeSmartPlaylist.tracks.length === 0 ? (
            <div className="py-14 px-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border border-black/[0.05] dark:border-white/[0.06] text-center">
              <p className="text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
                No tracks currently match the "{activeSmartPlaylist.name}" rule. This list updates automatically as you import or play music.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-black/[0.045] dark:divide-white/[0.045]">
              {activeSmartPlaylist.tracks.map((track, idx) => {
                const isCurrent = track.id === currentTrackId;
                return (
                  <li
                    key={track.id}
                    className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors ${
                      isCurrent
                        ? 'bg-[rgba(var(--accent-rgb),0.08)]'
                        : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onPlayTrack(track.id, activeSmartPlaylist.trackIds)
                      }
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
                    >
                      <span className="w-6 text-center font-mono text-xs tabular-nums text-[#8A8A94] shrink-0">
                        {isCurrent && isPlaying ? (
                          <PlayingEqBars className="mx-auto" />
                        ) : (
                          String(idx + 1).padStart(2, '0')
                        )}
                      </span>
                      <CoverArt
                        src={track.artworkUrl}
                        thumbnailSrc={track.thumbnailUrl}
                        alt={`${track.album} cover`}
                        size="sm"
                        className="w-10 h-10 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isCurrent
                              ? 'text-[var(--accent-ink)]'
                              : 'text-[#111114] dark:text-[#F4F4F7]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                          {track.artist} · {track.album}
                        </p>
                      </div>
                      {track.durationSec > 0 && (
                        <span className="font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78] shrink-0 mr-1">
                          {formatTimecode(track.durationSec)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : activePlaylist ? (
        <div className="space-y-6">
          {/* Active Playlist Ambient Hero Banner */}
          <section className="relative overflow-hidden rounded-3xl border border-black/[0.07] dark:border-white/[0.08] bg-[#F4F4F8] dark:bg-[#14141A] p-5 sm:p-8">
            <AmbientArtworkBackdrop src={heroArtSrc} intensity="immersive" />

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end gap-6">
              <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-2xl overflow-hidden shadow-[0_22px_45px_-12px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:ring-white/15 shrink-0">
                <PlaylistMosaicCover
                  tracks={playableTracks}
                  alt={`${activePlaylist.name} cover`}
                  className="w-full h-full"
                />
              </div>

              <div className="flex-1 min-w-0 space-y-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
                    Playlist
                  </p>
                  {renamingId === activePlaylist.id ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          aria-label="Rename playlist"
                          autoFocus
                          className="h-10 px-4 rounded-full bg-white dark:bg-[#0B0B0E] border border-[var(--accent)] text-sm text-[#111114] dark:text-[#F4F4F7] min-w-0 flex-1 max-w-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRename(activePlaylist.id)}
                          aria-label="Save playlist name"
                          className="min-w-[38px] min-h-[38px] rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(null);
                            setRenameError(null);
                          }}
                          aria-label="Cancel rename"
                          className="min-w-[38px] min-h-[38px] rounded-full border border-black/[0.08] dark:border-white/[0.1] flex items-center justify-center shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      {renameError && (
                        <p role="alert" className="text-xs text-red-500">
                          {renameError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7] truncate">
                        {activePlaylist.name}
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(activePlaylist.id);
                          setRenameText(activePlaylist.name);
                          setRenameError(null);
                        }}
                        aria-label={`Rename '${activePlaylist.name}'`}
                        className="min-w-[36px] min-h-[36px] rounded-full text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <p className="text-xs font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
                    {playableTracks.length}{' '}
                    {playableTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                    {formatAlbumDuration(playableTracks)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {playableIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => onPlayPlaylist(playableIds, false)}
                        className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-contrast)] inline-flex items-center gap-2 shadow-[0_8px_20px_rgba(var(--accent-rgb),0.32)] whitespace-nowrap transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayPlaylist(playableIds, true)}
                        className="min-h-[42px] px-4 py-2 rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2 whitespace-nowrap transition-colors"
                      >
                        <Shuffle className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                        <span>Shuffle</span>
                      </button>
                    </>
                  )}

                  {allTracks.length > activePlaylist.trackIds.length && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingTrack((prev) => !prev);
                        setTrackFilter('');
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Track</span>
                    </button>
                  )}

                  {confirmDeleteId === activePlaylist.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeletePlaylist(activePlaylist.id);
                        }}
                        className="min-h-[42px] px-4 py-2 rounded-full bg-red-600 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[42px] px-4 py-2 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.08] text-xs font-medium whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(activePlaylist.id)}
                      aria-label={`Delete playlist '${activePlaylist.name}'`}
                      className="min-h-[42px] px-4 py-2 rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.06] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-red-500 hover:border-red-500/40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Interactive Searchable Track Picker */}
          {isAddingTrack && (
            <div className="p-4 sm:p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161C] border border-black/[0.06] dark:border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#8A8A94] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={trackFilter}
                    onChange={(e) => setTrackFilter(e.target.value)}
                    placeholder="Filter tracks to add..."
                    aria-label="Filter tracks to add to playlist"
                    className="w-full h-9 pl-10 pr-3 rounded-full bg-white dark:bg-[#0B0B0E] border border-black/[0.08] dark:border-white/[0.08] text-xs text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddingTrack(false)}
                  aria-label="Close add track"
                  className="min-w-[36px] min-h-[36px] rounded-full border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center text-[#5C5C66] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {availableTracksToAdd.length === 0 ? (
                <p className="text-xs text-[#8A8A94] py-3 text-center">
                  No matching tracks available to add.
                </p>
              ) : (
                <ul className="max-h-56 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {availableTracksToAdd.slice(0, 25).map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-3 py-2 px-1"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CoverArt
                          src={t.artworkUrl}
                          thumbnailSrc={t.thumbnailUrl}
                          alt={`${t.album} cover`}
                          size="sm"
                          className="w-9 h-9 rounded-md shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                            {t.title}
                          </p>
                          <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                            {t.artist}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAddTrackToPlaylist(activePlaylist.id, t.id)
                        }
                        className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold shrink-0"
                      >
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeEntries.length === 0 ? (
            <div className="py-14 px-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border border-black/[0.05] dark:border-white/[0.06] text-center">
              <p className="text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
                No tracks in this playlist yet. Use Add Track above or add songs from Tracks.
              </p>
            </div>
          ) : (
            /* Borderless Editorial Playlist Tracklist */
            <ul className="divide-y divide-black/[0.045] dark:divide-white/[0.045]">
              {activeEntries.map(({ id, track }, idx) => {
                const isCurrent = id === currentTrackId;
                return (
                  <li
                    key={`${id}-${idx}`}
                    className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors ${
                      isCurrent
                        ? 'bg-[rgba(var(--accent-rgb),0.08)]'
                        : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    {track ? (
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track.id, playableIds)}
                        className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
                      >
                        <span className="w-6 text-center font-mono text-xs tabular-nums text-[#8A8A94] shrink-0">
                          {isCurrent && isPlaying ? (
                            <PlayingEqBars className="mx-auto" />
                          ) : (
                            String(idx + 1).padStart(2, '0')
                          )}
                        </span>
                        <CoverArt
                          src={track.artworkUrl}
                          thumbnailSrc={track.thumbnailUrl}
                          alt={`${track.album} cover`}
                          size="sm"
                          className="w-10 h-10 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold truncate ${
                              isCurrent
                                ? 'text-[var(--accent-ink)]'
                                : 'text-[#111114] dark:text-[#F4F4F7]'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                            {track.artist}
                          </p>
                        </div>
                        {track.durationSec > 0 && (
                          <span className="font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78] shrink-0 mr-1">
                            {formatTimecode(track.durationSec)}
                          </span>
                        )}
                      </button>
                    ) : (
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-6 text-center font-mono text-xs tabular-nums text-[#8A8A94] shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <p className="text-sm text-[#8A8A94] line-through truncate">
                          Unavailable track
                        </p>
                      </div>
                    )}

                    <div className="flex items-center gap-0.5 shrink-0">
                      {onMovePlaylistTrack && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              onMovePlaylistTrack(
                                activePlaylist.id,
                                idx,
                                idx - 1
                              )
                            }
                            aria-label={`Move '${
                              track?.title ?? 'track'
                            }' up in playlist`}
                            className="p-2 rounded-lg text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeEntries.length - 1}
                            onClick={() =>
                              onMovePlaylistTrack(
                                activePlaylist.id,
                                idx,
                                idx + 1
                              )
                            }
                            aria-label={`Move '${
                              track?.title ?? 'track'
                            }' down in playlist`}
                            className="p-2 rounded-lg text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onRemoveTrackFromPlaylist(activePlaylist.id, id)
                        }
                        aria-label={
                          track
                            ? `Remove '${track.title}' from playlist`
                            : 'Remove unavailable track from playlist'
                        }
                        className="p-2 rounded-lg text-[#5C5C66] dark:text-[#9A9AA6] hover:text-red-500 shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="py-14 px-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border border-black/[0.05] dark:border-white/[0.06] text-center">
          <p className="text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
            No playlists yet. Enter a name above to create one.
          </p>
        </div>
      )}
    </div>
  );
}
