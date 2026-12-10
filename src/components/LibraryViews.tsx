import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  FolderOpen,
  Heart,
  ImagePlus,
  ListPlus,
  Pause,
  Play,
  Shuffle,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import type {
  AlbumGroup,
  ArtistGroup,
  FolderGroup,
  Track,
  ViewTab,
} from '../types/music';
import { formatAlbumDuration, formatTimecode } from '../utils/musicLogic';
import { AmbientArtworkBackdrop, CoverArt, PlayingEqBars } from './CoverArt';
import { LibraryTabs } from './LibraryTabs';
import { ScrollRise } from './ScrollRise';

interface LibraryNavProps {
  activeView?: ViewTab;
  libraryCounts?: {
    tracks?: number;
    albums?: number;
    artists?: number;
    folders?: number;
    favorites?: number;
  };
  onSelectView?: (view: ViewTab) => void;
}

interface AlbumsGridViewProps extends LibraryNavProps {
  albums: AlbumGroup[];
  onOpenAlbum: (albumId: string) => void;
  onPlayAlbum: (albumId: string) => void;
}

export function AlbumsGridView({
  albums,
  activeView,
  libraryCounts,
  onSelectView,
  onOpenAlbum,
  onPlayAlbum,
}: AlbumsGridViewProps) {
  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-[1440px] mx-auto">
      {activeView && onSelectView && (
        <LibraryTabs
          activeView={activeView}
          counts={libraryCounts}
          onSelectView={onSelectView}
        />
      )}

      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7]">
          Albums
        </h1>
        <span className="font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
          {albums.length} {albums.length === 1 ? 'album' : 'albums'}
        </span>
      </div>

      {albums.length === 0 ? (
        <div className="py-16 px-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.05] dark:border-white/[0.06] text-center text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
          No albums found in your library.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {albums.map((album) => (
            <ScrollRise
              key={album.id}
              as="article"
              className="cv-auto"
              innerClassName="group flex flex-col h-full"
            >
              <div className="relative aspect-square rounded-2xl overflow-hidden border hairline-border border-black/[0.05] dark:border-white/[0.07] shadow-[0_10px_28px_rgba(0,0,0,0.08)] dark:shadow-[0_14px_30px_rgba(0,0,0,0.4)] mb-3 bg-zinc-200 dark:bg-[#191920]">
                <button
                  type="button"
                  onClick={() => onOpenAlbum(album.id)}
                  aria-label={`Open album ${album.title}`}
                  className="block w-full h-full"
                >
                  <CoverArt
                    src={album.artworkUrl}
                    thumbnailSrc={album.thumbnailUrl}
                    alt={`${album.title} cover`}
                    size="md"
                    className="w-full h-full transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onPlayAlbum(album.id)}
                  aria-label={`Play ${album.title}`}
                  className="absolute bottom-3 right-3 w-11 h-11 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-[0_8px_22px_rgba(var(--accent-rgb),0.4)] translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100 transition-[transform,opacity,background-color] duration-200"
                >
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => onOpenAlbum(album.id)}
                className="text-left"
              >
                <h2 className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] truncate group-hover:text-[var(--accent-ink)] transition-colors">
                  {album.title}
                </h2>
              </button>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate mt-0.5">
                {album.artist}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#8A8A94] dark:text-[#6C6C78] mt-0.5">
                {album.trackIds.length}{' '}
                {album.trackIds.length === 1 ? 'track' : 'tracks'}
              </p>
            </ScrollRise>
          ))}
        </div>
      )}
    </div>
  );
}

interface ArtistsGridViewProps extends LibraryNavProps {
  artists: ArtistGroup[];
  onOpenArtist: (artistName: string) => void;
}

export function ArtistsGridView({
  artists,
  activeView,
  libraryCounts,
  onSelectView,
  onOpenArtist,
}: ArtistsGridViewProps) {
  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-[1440px] mx-auto">
      {activeView && onSelectView && (
        <LibraryTabs
          activeView={activeView}
          counts={libraryCounts}
          onSelectView={onSelectView}
        />
      )}

      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7]">
          Artists
        </h1>
        <span className="font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
          {artists.length} {artists.length === 1 ? 'artist' : 'artists'}
        </span>
      </div>

      {artists.length === 0 ? (
        <div className="py-16 px-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.05] dark:border-white/[0.06] text-center text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
          No artists found in your library.
        </div>
      ) : (
        /* Circular Artist Portrait Gallery (Apple Music / Spotify Artist Style) */
        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {artists.map((artist) => (
            <ScrollRise
              key={artist.name}
              as="li"
              className="cv-auto"
              innerClassName="h-full"
            >
              <button
                type="button"
                onClick={() => onOpenArtist(artist.name)}
                className="group w-full h-full flex flex-col items-center text-center p-3 rounded-3xl hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-colors"
              >
                <div className="aspect-square w-full max-w-[176px] rounded-full overflow-hidden border hairline-border border-black/[0.06] dark:border-white/[0.1] shadow-[0_12px_30px_rgba(0,0,0,0.12)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.45)] mb-3.5">
                  <CoverArt
                    src={artist.artworkUrl}
                    thumbnailSrc={artist.thumbnailUrl}
                    alt={`${artist.name}`}
                    size="md"
                    className="w-full h-full transition-transform duration-300 group-hover:scale-[1.05]"
                  />
                </div>
                <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] truncate w-full group-hover:text-[var(--accent-ink)] transition-colors">
                  {artist.name}
                </p>
                <p className="text-xs font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                  {artist.albumIds.length}{' '}
                  {artist.albumIds.length === 1 ? 'album' : 'albums'} ·{' '}
                  {artist.trackIds.length}{' '}
                  {artist.trackIds.length === 1 ? 'track' : 'tracks'}
                </p>
              </button>
            </ScrollRise>
          ))}
        </ul>
      )}
    </div>
  );
}

interface FoldersViewProps extends LibraryNavProps {
  folders: FolderGroup[];
  tracks: Track[];
  pinnedFolders?: string[];
  selectedFolderPath?: string | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (trackId: string, queueIds: string[]) => void;
  onTogglePlayPause: () => void;
  onSelectFolder?: (folderPath: string | null) => void;
  onBackToAllFolders?: () => void;
  onTogglePinFolder?: (folderPath: string) => void;
  onFilterByFolder?: (folderPath: string) => void;
}

export function FoldersView({
  folders,
  tracks,
  pinnedFolders = [],
  selectedFolderPath: controlledFolderPath,
  activeView,
  libraryCounts,
  onSelectView,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onTogglePlayPause,
  onSelectFolder,
  onBackToAllFolders,
  onTogglePinFolder,
  onFilterByFolder,
}: FoldersViewProps) {
  const [uncontrolledFolderPath, setUncontrolledFolderPath] = useState<
    string | null
  >(null);

  const isControlled = controlledFolderPath !== undefined;
  const selectedFolderPath = isControlled
    ? controlledFolderPath
    : uncontrolledFolderPath;

  const openFolder = (folderPath: string) => {
    if (onSelectFolder) {
      onSelectFolder(folderPath);
    } else {
      setUncontrolledFolderPath(folderPath);
    }
  };

  const closeFolder = () => {
    if (onBackToAllFolders) {
      onBackToAllFolders();
    } else if (onSelectFolder) {
      onSelectFolder(null);
    } else {
      setUncontrolledFolderPath(null);
    }
  };

  const pinnedSet = useMemo(() => new Set(pinnedFolders), [pinnedFolders]);
  const pinnedFolderGroups = useMemo(
    () => folders.filter((f) => pinnedSet.has(f.path)),
    [folders, pinnedSet]
  );

  const trackMap = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );
  const activeFolder = useMemo(
    () => folders.find((f) => f.path === selectedFolderPath) ?? null,
    [folders, selectedFolderPath]
  );
  const folderTracks = useMemo(
    () =>
      activeFolder
        ? activeFolder.trackIds
            .map((id) => trackMap.get(id))
            .filter((t): t is Track => Boolean(t))
        : [],
    [activeFolder, trackMap]
  );

  if (activeFolder) {
    const queueIds = folderTracks.map((t) => t.id);
    const isPinned = pinnedSet.has(activeFolder.path);
    return (
      <div className="px-4 sm:px-8 py-6 space-y-6 max-w-[1440px] mx-auto">
        <button
          type="button"
          onClick={closeFolder}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>All Folders</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--accent-ink)]">
              Local Directory
            </p>
            <h1 className="text-3xl font-bold tracking-[-0.025em] text-[#111114] dark:text-[#F4F4F7] mt-1">
              {activeFolder.name}
            </h1>
            <p className="text-xs font-mono text-[#5C5C66] dark:text-[#9A9AA6] mt-1.5 break-all">
              {activeFolder.path} · {folderTracks.length} tracks ·{' '}
              {formatAlbumDuration(folderTracks)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {onTogglePinFolder && (
              <button
                type="button"
                aria-pressed={isPinned}
                aria-label={
                  isPinned
                    ? `Unpin '${activeFolder.name}'`
                    : `Pin '${activeFolder.name}'`
                }
                onClick={() => onTogglePinFolder(activeFolder.path)}
                className={`min-h-[42px] px-4 py-2 rounded-full border hairline-border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  isPinned
                    ? 'bg-[rgba(var(--accent-rgb),0.1)] border-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-black/[0.08] dark:border-white/[0.1] text-[#111114] dark:text-[#F4F4F7]'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 ${isPinned ? 'fill-[var(--accent-ink)]' : ''}`}
                />
                <span>{isPinned ? 'Pinned' : 'Pin Folder'}</span>
              </button>
            )}
            {onFilterByFolder && (
              <button
                type="button"
                onClick={() => onFilterByFolder(activeFolder.path)}
                className="min-h-[42px] px-4 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span>Filter in Tracks</span>
              </button>
            )}
            {folderTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(folderTracks[0].id, queueIds)}
                className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 shadow-[0_6px_16px_rgba(var(--accent-rgb),0.3)]"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play Folder</span>
              </button>
            )}
          </div>
        </div>

        <ul className="divide-y hairline-divide-y divide-black/[0.045] dark:divide-white/[0.045]">
          {folderTracks.map((track, idx) => {
            const isCurrent = track.id === currentTrackId;
            return (
              <li key={track.id}>
                <button
                  type="button"
                  onClick={() =>
                    isCurrent
                      ? onTogglePlayPause()
                      : onPlayTrack(track.id, queueIds)
                  }
                  className={`w-full flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl text-left transition-colors ${
                    isCurrent
                      ? 'bg-[rgba(var(--accent-rgb),0.08)]'
                      : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-6 text-center font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78]">
                      {isCurrent && isPlaying ? (
                        <PlayingEqBars className="mx-auto" />
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <CoverArt
                      src={track.artworkUrl}
                      thumbnailSrc={track.thumbnailUrl}
                      alt={`${track.album} artwork`}
                      size="sm"
                      className="w-10 h-10 rounded-lg shrink-0"
                    />
                    <div className="min-w-0">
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
                        {track.artist} · {track.formatLabel}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78]">
                    {formatTimecode(track.durationSec)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-[1440px] mx-auto">
      {activeView && onSelectView && (
        <LibraryTabs
          activeView={activeView}
          counts={libraryCounts}
          onSelectView={onSelectView}
        />
      )}

      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7]">
          Folders
        </h1>
        <span className="font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
          {folders.length} {folders.length === 1 ? 'folder' : 'folders'}
        </span>
      </div>

      {pinnedFolderGroups.length > 0 && (
        <ScrollRise>
          <section aria-labelledby="pinned-folders-heading" className="space-y-3">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-[var(--accent-ink)] fill-[var(--accent-ink)]" />
              <h2
                id="pinned-folders-heading"
                className="text-xs font-semibold uppercase tracking-[0.08em] text-[#111114] dark:text-[#F4F4F7]"
              >
                Pinned Folders
              </h2>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {pinnedFolderGroups.map((pf) => (
                <div
                  key={`pinned-${pf.path}`}
                  className="flex items-center rounded-2xl bg-[rgba(var(--accent-rgb),0.08)] dark:bg-[rgba(var(--accent-rgb),0.14)] border hairline-border border-[rgba(var(--accent-rgb),0.35)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => openFolder(pf.path)}
                    className="px-3.5 py-2 text-left inline-flex items-center gap-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                  >
                    <FolderOpen className="w-4 h-4 text-[var(--accent-ink)]" />
                    <span className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7]">
                      {pf.name}
                    </span>
                    <span className="font-mono text-[11px] text-[#5C5C66] dark:text-[#9A9AA6]">
                      ({pf.trackIds.length})
                    </span>
                  </button>
                  {onTogglePinFolder && (
                    <button
                      type="button"
                      onClick={() => onTogglePinFolder(pf.path)}
                      aria-label={`Unpin '${pf.name}' from quick access`}
                      className="px-2.5 py-2 text-[var(--accent-ink)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                    >
                      <Star className="w-3.5 h-3.5 fill-[var(--accent-ink)]" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </ScrollRise>
      )}

      {folders.length === 0 ? (
        <div className="py-16 px-6 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.05] dark:border-white/[0.06] text-center text-sm text-[#5C5C66] dark:text-[#9A9AA6]">
          No audio folders found.
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {folders.map((folder) => {
            const isPinned = pinnedSet.has(folder.path);
            return (
              <ScrollRise
                key={folder.path}
                as="li"
                innerClassName="h-full p-2 rounded-2xl bg-[#F4F4F8] dark:bg-[#17171D] border hairline-border border-black/[0.05] dark:border-white/[0.06] hover:bg-[#EAEAF0] dark:hover:bg-[#1F1F27] flex items-center justify-between gap-2 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => openFolder(folder.path)}
                  className="flex-1 min-w-0 p-2 flex items-center justify-between gap-4 text-left"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#23232C] border hairline-border border-black/[0.05] dark:border-white/[0.06] flex items-center justify-center text-[var(--accent-ink)] shrink-0">
                      <FolderOpen className="w-5 h-5" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                        {folder.name}
                      </p>
                      <p className="text-xs font-mono text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                        {folder.path}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
                      {folder.trackIds.length} tracks
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#8A8A94]" />
                  </div>
                </button>

                {onTogglePinFolder && (
                  <button
                    type="button"
                    aria-pressed={isPinned}
                    aria-label={
                      isPinned
                        ? `Unpin '${folder.name}'`
                        : `Pin '${folder.name}'`
                    }
                    onClick={() => onTogglePinFolder(folder.path)}
                    className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isPinned
                        ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.1)]'
                        : 'text-[#8A8A94] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${isPinned ? 'fill-[var(--accent-ink)]' : ''}`}
                    />
                  </button>
                )}
              </ScrollRise>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface AlbumDetailViewProps {
  album: AlbumGroup;
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  favoriteIds: string[];
  onBack: () => void;
  onPlayTracks: (startTrackId: string, queueIds: string[], shuffle?: boolean) => void;
  onTogglePlayPause: () => void;
  onToggleFavorite: (trackId: string) => void;
  onAddToQueue: (trackId: string) => void;
  onOpenArtist: (artistName: string) => void;
  onSelectCustomAlbumCover: (album: AlbumGroup) => void;
}

export function AlbumDetailView({
  album,
  tracks,
  currentTrackId,
  isPlaying,
  favoriteIds,
  onBack,
  onPlayTracks,
  onTogglePlayPause,
  onToggleFavorite,
  onAddToQueue,
  onOpenArtist,
  onSelectCustomAlbumCover,
}: AlbumDetailViewProps) {
  const orderedTracks = useMemo(
    () =>
      [...tracks].sort(
        (a, b) =>
          (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
          a.trackNumber - b.trackNumber ||
          a.title.localeCompare(b.title)
      ),
    [tracks]
  );
  const queueIds = useMemo(
    () => orderedTracks.map((t) => t.id),
    [orderedTracks]
  );
  const isAlbumPlaying =
    isPlaying && orderedTracks.some((t) => t.id === currentTrackId);

  return (
    <div className="px-4 sm:px-8 py-6 space-y-8 max-w-[1440px] mx-auto">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Albums</span>
      </button>

      {/* Immersive Ambient Album Hero */}
      <ScrollRise>
        <section className="relative overflow-hidden rounded-3xl border hairline-border border-black/[0.07] dark:border-white/[0.08] bg-[#F4F4F8] dark:bg-[#14141A] p-6 sm:p-8">
          <AmbientArtworkBackdrop src={album.artworkUrl} intensity="immersive" />

          <div className="relative z-10 grid grid-cols-1 md:grid-cols-[210px_1fr] gap-6 sm:gap-8 items-end">
            <div className="aspect-square w-full max-w-[210px] rounded-2xl overflow-hidden shadow-[0_24px_48px_-14px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:ring-white/15">
              <CoverArt
                src={album.artworkUrl}
                alt={`${album.title} cover`}
                size="lg"
                priority="high"
                className="w-full h-full"
              />
            </div>

            <div className="flex flex-col justify-between space-y-4">
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
                  Album
                </p>
                <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7] text-balance leading-tight">
                  {album.title}
                </h1>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-sm">
                  <button
                    type="button"
                    onClick={() => onOpenArtist(album.artist)}
                    className="font-semibold text-[#111114] dark:text-[#F4F4F7] hover:underline"
                  >
                    {album.artist}
                  </button>
                  <span className="text-[#8A8A94]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
                    {orderedTracks.length}{' '}
                    {orderedTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                    {formatAlbumDuration(orderedTracks)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                {orderedTracks.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        isAlbumPlaying
                          ? onTogglePlayPause()
                          : onPlayTracks(orderedTracks[0].id, queueIds, false)
                      }
                      className="min-h-[44px] px-6 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center gap-2 shadow-[0_8px_22px_rgba(var(--accent-rgb),0.35)]"
                    >
                      {isAlbumPlaying ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          <span>Play Album</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPlayTracks(orderedTracks[0].id, queueIds, true)
                      }
                      className="min-h-[44px] px-5 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-sm font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2"
                    >
                      <Shuffle className="w-4 h-4 text-[var(--accent-ink)]" />
                      <span>Shuffle</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onSelectCustomAlbumCover(album)}
                  className="min-h-[44px] px-4 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2"
                >
                  <ImagePlus className="w-4 h-4 text-[var(--accent-ink)]" />
                  <span>Set Custom Cover</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </ScrollRise>

      <ul className="divide-y hairline-divide-y divide-black/[0.045] dark:divide-white/[0.045]">
        {orderedTracks.map((track) => {
                const isCurrent = track.id === currentTrackId;
                const isFav = favoriteIds.includes(track.id);
                return (
                  <li
                    key={track.id}
                    className={`flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl transition-colors ${
                      isCurrent
                        ? 'bg-[rgba(var(--accent-rgb),0.08)]'
                        : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        isCurrent
                          ? onTogglePlayPause()
                          : onPlayTracks(track.id, queueIds, false)
                      }
                      className="flex items-center gap-4 min-w-0 flex-1 text-left"
                    >
                      <span className="w-7 text-center font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78]">
                        {isCurrent && isPlaying ? (
                          <PlayingEqBars className="mx-auto" />
                        ) : (
                          String(track.trackNumber).padStart(2, '0')
                        )}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isCurrent
                              ? 'text-[var(--accent-ink)]'
                              : 'text-[#111114] dark:text-[#F4F4F7]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p className="text-xs font-mono text-[#8A8A94] dark:text-[#6C6C78]">
                          {track.formatLabel}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mr-2">
                        {formatTimecode(track.durationSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(track.id)}
                        aria-label={
                          isFav
                            ? `Remove '${track.title}' from favorites`
                            : `Add '${track.title}' to favorites`
                        }
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#5C5C66] dark:text-[#9A9AA6]"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            isFav ? 'fill-[var(--accent-ink)] text-[var(--accent-ink)]' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddToQueue(track.id)}
                        aria-label={`Add '${track.title}' to queue`}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#5C5C66] dark:text-[#9A9AA6]"
                      >
                        <ListPlus className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
        })}
      </ul>
    </div>
  );
}

interface ArtistDetailViewProps {
  artistName: string;
  albums: AlbumGroup[];
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onBack: () => void;
  onOpenAlbum: (albumId: string) => void;
  onPlayTrack: (trackId: string, queueIds: string[]) => void;
  onTogglePlayPause: () => void;
}

export function ArtistDetailView({
  artistName,
  albums,
  tracks,
  currentTrackId,
  isPlaying,
  onBack,
  onOpenAlbum,
  onPlayTrack,
  onTogglePlayPause,
}: ArtistDetailViewProps) {
  const queueIds = tracks.map((t) => t.id);
  const portraitSrc = albums[0]?.artworkUrl ?? tracks[0]?.artworkUrl;

  return (
    <div className="px-4 sm:px-8 py-6 space-y-8 max-w-[1440px] mx-auto">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Artists</span>
      </button>

      {/* Ambient Circular Portrait Hero */}
      <ScrollRise>
        <section className="relative overflow-hidden rounded-3xl border hairline-border border-black/[0.07] dark:border-white/[0.08] bg-[#F4F4F8] dark:bg-[#14141A] p-6 sm:p-8">
          <AmbientArtworkBackdrop src={portraitSrc} intensity="immersive" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-6 min-w-0">
              <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden shadow-[0_20px_40px_-12px_rgba(0,0,0,0.45)] ring-2 ring-white/40 dark:ring-white/15 shrink-0">
                <CoverArt
                  src={portraitSrc}
                  alt={artistName}
                  size="lg"
                  priority="high"
                  className="w-full h-full"
                />
              </div>

              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
                  Artist
                </p>
                <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7] mt-1 truncate">
                  {artistName}
                </h1>
                <p className="text-xs font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mt-2">
                  {albums.length} {albums.length === 1 ? 'album' : 'albums'} ·{' '}
                  {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
                </p>
              </div>
            </div>

            {tracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(tracks[0].id, queueIds)}
                className="min-h-[44px] px-6 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center gap-2 self-start sm:self-auto shadow-[0_8px_22px_rgba(var(--accent-rgb),0.35)] shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play Artist</span>
              </button>
            )}
          </div>
        </section>
      </ScrollRise>

      {albums.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]">
            Albums
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-5">
            {albums.map((album) => (
              <ScrollRise key={album.id} innerClassName="h-full">
                <button
                  type="button"
                  onClick={() => onOpenAlbum(album.id)}
                  className="w-full h-full text-left group"
                >
                  <div className="aspect-square rounded-2xl overflow-hidden border hairline-border border-black/[0.05] dark:border-white/[0.07] shadow-md mb-2.5 bg-zinc-200 dark:bg-[#191920]">
                    <CoverArt
                      src={album.artworkUrl}
                      alt={`${album.title} cover`}
                      size="md"
                      className="w-full h-full group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  </div>
                  <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] truncate group-hover:text-[var(--accent-ink)] transition-colors">
                    {album.title}
                  </p>
                </button>
              </ScrollRise>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-xl font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]">
          All Tracks
        </h2>
        <ul className="divide-y hairline-divide-y divide-black/[0.045] dark:divide-white/[0.045]">
          {tracks.map((track, idx) => {
            const isCurrent = track.id === currentTrackId;
            return (
              <li key={track.id}>
                <button
                  type="button"
                  onClick={() =>
                    isCurrent
                      ? onTogglePlayPause()
                      : onPlayTrack(track.id, queueIds)
                  }
                  className={`w-full flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl text-left transition-colors ${
                    isCurrent
                      ? 'bg-[rgba(var(--accent-rgb),0.08)]'
                      : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-6 text-center font-mono text-xs tabular-nums text-[#8A8A94]">
                      {isCurrent && isPlaying ? (
                        <PlayingEqBars className="mx-auto" />
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <CoverArt
                      src={track.artworkUrl}
                      alt={`${track.album} cover`}
                      size="sm"
                      className="w-10 h-10 rounded-lg shrink-0"
                    />
                    <div className="min-w-0">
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
                        {track.album}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#8A8A94]">
                    {formatTimecode(track.durationSec)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
