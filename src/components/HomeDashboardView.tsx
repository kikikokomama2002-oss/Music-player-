import { useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  Disc,
  FolderOpen,
  FolderPlus,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Settings,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Star,
} from 'lucide-react';
import type {
  AlbumGroup,
  ArtistGroup,
  EvaluatedSmartPlaylist,
  FolderGroup,
  PermissionStatus,
  Playlist,
  SmartPlaylistId,
  Track,
  ViewTab,
} from '../types/music';
import {
  formatTimecode,
  getGreetingForHour,
  getRecentlyAddedTracks,
} from '../utils/musicLogic';
import {
  AmbientArtworkBackdrop,
  CoverArt,
  PlayingEqBars,
  PlaylistMosaicCover,
} from './CoverArt';
import { ScrollRise } from './ScrollRise';

interface HomeDashboardViewProps {
  tracks: Track[];
  allTracks?: Track[];
  albums: AlbumGroup[];
  artists: ArtistGroup[];
  folders: FolderGroup[];
  pinnedFolders?: string[];
  playlists: Playlist[];
  smartPlaylists?: EvaluatedSmartPlaylist[];
  recentlyPlayed: Track[];
  mostPlayed: { track: Track; count: number }[];
  bookmarkCount?: number;
  totalPlaysCount?: number;
  currentTrack: Track | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  isScanning: boolean;
  scanError: string | null;
  permissionStatus: PermissionStatus;
  isNativeAndroid: boolean;
  onRequestPermissions: () => void;
  onOpenSettings: () => void;
  onRescan: () => void;
  onImportFiles: () => void;
  onImportFolder: () => void;
  onPlayTrack: (trackId: string, queueIds: string[]) => void;
  onTogglePlayPause: () => void;
  onShuffleAll: () => void;
  onOpenAlbum: (albumId: string) => void;
  onPlayAlbum?: (albumId: string) => void;
  onOpenNowPlaying?: () => void;
  onNavigateView: (view: ViewTab) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectSmartPlaylist?: (playlistId: SmartPlaylistId) => void;
  onOpenFolderInTracks?: (folderPath: string) => void;
  onOpenWrapped?: () => void;
}

export function HomeDashboardView({
  tracks,
  allTracks,
  albums,
  artists,
  folders,
  pinnedFolders = [],
  playlists,
  smartPlaylists = [],
  recentlyPlayed,
  mostPlayed,
  bookmarkCount = 0,
  totalPlaysCount = 0,
  currentTrack,
  currentTrackId,
  isPlaying,
  isScanning,
  scanError,
  permissionStatus,
  isNativeAndroid,
  onRequestPermissions,
  onOpenSettings,
  onRescan,
  onImportFiles,
  onImportFolder,
  onPlayTrack,
  onTogglePlayPause,
  onShuffleAll,
  onOpenAlbum,
  onPlayAlbum,
  onOpenNowPlaying,
  onNavigateView,
  onSelectPlaylist,
  onSelectSmartPlaylist,
  onOpenFolderInTracks,
  onOpenWrapped,
}: HomeDashboardViewProps) {
  const pinnedFolderGroups = useMemo(() => {
    const pinnedSet = new Set(pinnedFolders);
    return folders.filter((f) => pinnedSet.has(f.path));
  }, [folders, pinnedFolders]);

  const highlightedSmartPlaylists = useMemo(
    () =>
      smartPlaylists.filter((sp) =>
        [
          'smart-recently-added',
          'smart-recently-played',
          'smart-most-played',
          'smart-frequently-played',
        ].includes(sp.id)
      ),
    [smartPlaylists]
  );

  const allTrackIds = useMemo(() => tracks.map((t) => t.id), [tracks]);
  const recentlyAdded = useMemo(
    () => getRecentlyAddedTracks(tracks, 6),
    [tracks]
  );
  const trackLookup = useMemo(
    () => new Map((allTracks ?? tracks).map((t) => [t.id, t])),
    [allTracks, tracks]
  );

  const heroTrack = currentTrack ?? tracks[0] ?? null;
  const heroArtwork =
    heroTrack?.artworkUrl ||
    heroTrack?.thumbnailUrl ||
    albums[0]?.artworkUrl ||
    albums[0]?.thumbnailUrl;

  const quickPickTracks =
    recentlyPlayed.length > 0 ? recentlyPlayed.slice(0, 6) : tracks.slice(0, 6);
  const quickPickListIds = quickPickTracks.map((t) => t.id);

  const handlePlayOrPauseTrack = (track: Track, listIds: string[]) => {
    if (track.id === currentTrackId) {
      onTogglePlayPause();
    } else {
      onPlayTrack(track.id, listIds);
    }
  };

  return (
    <div className="px-4 sm:px-8 py-6 sm:py-8 space-y-10 max-w-[1440px] mx-auto">
      {/* Populated Studio Asymmetric Hero Stage */}
      {tracks.length > 0 ? (
        <section
          aria-label="Studio Spotlight"
          className="grid grid-cols-1 xl:grid-cols-[1.55fr_0.95fr] gap-5"
        >
          {/* Left: Ambient Artwork Spotlight */}
          <ScrollRise className="h-full" innerClassName="h-full">
            <div className="relative h-full overflow-hidden rounded-3xl border hairline-border border-black/[0.07] dark:border-white/[0.08] bg-[#F7F7FA] dark:bg-[#14141A] p-5 sm:p-7 flex flex-col justify-between min-h-[224px] shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
              <AmbientArtworkBackdrop src={heroArtwork} intensity="immersive" />

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-6">
              {heroTrack && (
                <button
                  type="button"
                  onClick={() => {
                    if (currentTrack && onOpenNowPlaying) {
                      onOpenNowPlaying();
                    } else if (heroTrack) {
                      handlePlayOrPauseTrack(heroTrack, allTrackIds);
                    }
                  }}
                  aria-label={
                    currentTrack ? 'Open Now Playing' : `Play ${heroTrack.title}`
                  }
                  className="group relative w-28 h-28 sm:w-36 sm:h-36 rounded-2xl overflow-hidden shrink-0 shadow-[0_20px_40px_-12px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:ring-white/15"
                >
                  <CoverArt
                    src={heroTrack.artworkUrl}
                    thumbnailSrc={heroTrack.thumbnailUrl}
                    alt={heroTrack.title}
                    size="lg"
                    priority="high"
                    className="w-full h-full transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                  <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    {currentTrack && onOpenNowPlaying ? (
                      <Maximize2 className="w-5 h-5 text-white" />
                    ) : (
                      <Play className="w-6 h-6 text-white fill-current ml-0.5" />
                    )}
                  </span>
                </button>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
                  {currentTrack && isPlaying && <PlayingEqBars />}
                  <span>
                    {currentTrack
                      ? isPlaying
                        ? 'Now Playing'
                        : 'Continue Listening'
                      : getGreetingForHour()}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7] leading-tight line-clamp-2">
                  {currentTrack ? currentTrack.title : 'Ready to Listen'}
                </h1>

                {heroTrack && (
                  <p className="text-sm text-[#4A4A54] dark:text-[#B4B4C2] truncate">
                    {currentTrack ? (
                      <>
                        <span className="font-medium text-[#111114] dark:text-[#F4F4F7]">
                          {currentTrack.artist}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <button
                          type="button"
                          onClick={() => onOpenAlbum(currentTrack.albumId)}
                          className="hover:underline"
                        >
                          {currentTrack.album}
                        </button>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono text-xs">
                          {currentTrack.formatLabel}
                        </span>
                      </>
                    ) : (
                      `${tracks.length} local lossless and compressed tracks indexed offline`
                    )}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  {currentTrack ? (
                    <button
                      type="button"
                      onClick={onTogglePlayPause}
                      className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 shadow-[0_6px_16px_rgba(0,0,0,0.22)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.5)] transition-[transform,background-color] active:scale-[0.98]"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onPlayTrack(tracks[0].id, allTrackIds)}
                      className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 shadow-[0_6px_16px_rgba(0,0,0,0.22)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.5)] transition-[transform,background-color] active:scale-[0.98]"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Play Library</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onShuffleAll}
                    className="min-h-[42px] px-4 py-2 rounded-full bg-white/85 dark:bg-white/[0.08] hover:bg-white dark:hover:bg-white/[0.14] border hairline-border border-black/[0.08] dark:border-white/[0.12] backdrop-blur-md text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2 transition-colors"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                    <span>Shuffle All</span>
                  </button>

                  {currentTrack && onOpenNowPlaying && (
                    <button
                      type="button"
                      onClick={onOpenNowPlaying}
                      className="min-h-[42px] px-3.5 py-2 rounded-full bg-black/[0.05] dark:bg-white/[0.06] hover:bg-black/[0.09] dark:hover:bg-white/[0.12] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Full Stage</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
            </div>
          </ScrollRise>

          {/* Right: Editorial Library Pulse & Quick Import/Scan Actions */}
          <ScrollRise className="h-full" innerClassName="h-full">
            <div className="h-full rounded-3xl bg-[#F4F4F8] dark:bg-[#17171D] border hairline-border border-black/[0.06] dark:border-white/[0.07] p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#8A8A94] dark:text-[#787886]">
                    Local Studio
                  </p>
                  <h2 className="text-xl font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7] mt-0.5">
                    {getGreetingForHour()}
                  </h2>
                </div>
              </div>

              {/* Clean typographic stats bar */}
              <div className="grid grid-cols-4 gap-2 pt-1">
                {[
                  { label: 'Tracks', count: tracks.length, view: 'tracks' as ViewTab },
                  { label: 'Albums', count: albums.length, view: 'albums' as ViewTab },
                  { label: 'Artists', count: artists.length, view: 'artists' as ViewTab },
                  { label: 'Folders', count: folders.length, view: 'folders' as ViewTab },
                ].map((stat) => (
                  <button
                    key={stat.view}
                    type="button"
                    onClick={() => onNavigateView(stat.view)}
                    className="group text-left p-2.5 rounded-2xl bg-white/80 dark:bg-white/[0.03] hover:bg-white dark:hover:bg-white/[0.07] border hairline-border border-black/[0.05] dark:border-white/[0.05] transition-colors"
                  >
                    <p className="text-lg font-bold font-mono tabular-nums text-[#111114] dark:text-[#F4F4F7] group-hover:text-[var(--accent-ink)] transition-colors">
                      {stat.count}
                    </p>
                    <p className="text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]">
                      {stat.label}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateView('stats')}
                  className="min-h-[42px] px-3 py-2 rounded-2xl bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] border hairline-border border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <BarChart3 className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                    <span className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                      Listening Stats
                    </span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
                    {totalPlaysCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateView('bookmarks')}
                  className="min-h-[42px] px-3 py-2 rounded-2xl bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] border hairline-border border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Bookmark className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                    <span className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                      Bookmarks
                    </span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
                    {bookmarkCount}
                  </span>
                </button>
              </div>

              {onOpenWrapped && (
                <button
                  type="button"
                  onClick={onOpenWrapped}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[rgba(var(--accent-rgb),0.1)] hover:bg-[rgba(var(--accent-rgb),0.16)] border hairline-border border-[rgba(var(--accent-rgb),0.28)] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                    <span className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                      Cadence Wrapped
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-[var(--accent-ink)] shrink-0">
                    Open Story
                  </span>
                </button>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isNativeAndroid && permissionStatus !== 'granted' ? (
                  <>
                    <button
                      type="button"
                      onClick={onRequestPermissions}
                      className="min-h-[38px] px-4 py-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Grant Audio Permission</span>
                    </button>
                    {permissionStatus === 'denied' && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1E1E25] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>App Settings</span>
                      </button>
                    )}
                  </>
                ) : isNativeAndroid ? (
                  <button
                    type="button"
                    onClick={onRescan}
                    disabled={isScanning}
                    className="min-h-[38px] px-4 py-1.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1E1E25] hover:bg-black/[0.03] dark:hover:bg-[#25252D] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`}
                    />
                    <span>{isScanning ? 'Scanning…' : 'Rescan Device'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onImportFiles}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1E1E25] hover:bg-black/[0.03] dark:hover:bg-[#25252D] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                      <span>Import Audio Files</span>
                    </button>
                    <button
                      type="button"
                      onClick={onImportFolder}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1E1E25] hover:bg-black/[0.03] dark:hover:bg-[#25252D] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#5C5C66] dark:text-[#9A9AA6]" />
                      <span>Select Folder</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            </div>
          </ScrollRise>
        </section>
      ) : (
        /* Empty / Scanning / Permission Header */
        <section className="pb-4 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
              Offline Audio Studio
            </p>
            <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7] mt-1">
              {getGreetingForHour()}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateView('stats')}
              className="min-h-[40px] px-3.5 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#16161B] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Stats</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('bookmarks')}
              className="min-h-[40px] px-3.5 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#16161B] hover:bg-black/[0.03] dark:hover:bg-[#1F1F27] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 transition-colors"
            >
              <Bookmark className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Bookmarks ({bookmarkCount})</span>
            </button>
          </div>
        </section>
      )}

      {scanError && tracks.length > 0 && (
        <div className="p-4 rounded-2xl bg-red-500/10 border hairline-border border-red-500/30 text-xs text-red-600 dark:text-red-400">
          {scanError}
        </div>
      )}

      {/* Native Android Permission Gate (Prompt / Denied) */}
      {isNativeAndroid && permissionStatus !== 'granted' && tracks.length === 0 && (
        <ScrollRise>
          <section
            aria-label="Audio permission required"
            className="p-6 sm:p-8 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[rgba(var(--accent-rgb),0.1)] text-[var(--accent-ink)] flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-[#111114] dark:text-[#F4F4F7]">
                {permissionStatus === 'denied'
                  ? 'Audio Permission Denied'
                  : 'Audio Library Access Required'}
              </h2>
              <p className="text-xs sm:text-sm text-[#5C5C66] dark:text-[#9A9AA6] max-w-xl leading-relaxed">
                {permissionStatus === 'denied'
                  ? 'Cadence Studio needs audio storage permission to automatically scan MP3, FLAC, WAV, M4A, AAC, and OGG files on your device. Retry the prompt or open Android App Settings to allow audio access.'
                  : 'Grant audio storage permission so Cadence Studio can automatically scan your local music library, albums, folders, embedded artwork, and LRC lyrics.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onRequestPermissions}
                className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>
                  {permissionStatus === 'denied'
                    ? 'Retry Audio Permission'
                    : 'Grant Audio Permission'}
                </span>
              </button>
              {permissionStatus === 'denied' && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[42px] px-4 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1E1E24] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2"
                >
                  <Settings className="w-4 h-4" />
                  <span>Open App Settings</span>
                </button>
              )}
            </div>
          </section>
        </ScrollRise>
      )}

      {/* Active Initial Scan State */}
      {isScanning && tracks.length === 0 && (
        <ScrollRise>
          <section
            aria-live="polite"
            className="p-10 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.06] dark:border-white/[0.06] text-center space-y-3"
          >
            <Loader2 className="w-8 h-8 text-[var(--accent-ink)] animate-spin mx-auto" />
            <h2 className="text-lg font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Scanning Local Audio Library
            </h2>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] max-w-md mx-auto leading-relaxed">
              Automatically detecting audio tracks, folders, metadata, and album artwork stored on your device.
            </p>
          </section>
        </ScrollRise>
      )}

      {/* Scan Error Retry Callout */}
      {scanError && tracks.length === 0 && !isScanning && (
        <ScrollRise>
          <section className="p-6 sm:p-8 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-red-300 dark:border-red-500/30 space-y-3">
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-semibold">Unable to Scan Local Library</h2>
            </div>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">{scanError}</p>
            <button
              type="button"
              onClick={onRescan}
              className="min-h-[40px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry Scan</span>
            </button>
          </section>
        </ScrollRise>
      )}

      {/* Empty Library Architectural Studio Welcome */}
      {!isScanning &&
        !scanError &&
        tracks.length === 0 &&
        (!isNativeAndroid || permissionStatus === 'granted') && (
          <ScrollRise>
            <section className="relative overflow-hidden p-7 sm:p-10 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.06] dark:border-white/[0.07] grid grid-cols-1 md:grid-cols-[1.2fr_0.8fr] gap-8 items-center">
              <div className="space-y-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
                  Zero-Network Playback
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#111114] dark:text-[#F4F4F7]">
                  {isNativeAndroid
                    ? 'No Audio Files Found on Device'
                    : 'Your Offline Listening Studio'}
                </h2>
                <p className="text-sm text-[#5C5C66] dark:text-[#9A9AA6] max-w-lg leading-relaxed">
                  {isNativeAndroid
                    ? 'Add MP3, FLAC, WAV, M4A, AAC, or OGG files to your device Music or Downloads folder, then rescan your library.'
                    : 'Import your personal MP3, FLAC, WAV, M4A, or OGG collection along with .lrc synced lyrics. Artwork, playlists, and EQ tuning stay strictly on your device.'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  {isNativeAndroid ? (
                    <button
                      type="button"
                      onClick={onRescan}
                      className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Rescan Device Storage</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={onImportFiles}
                        className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2"
                      >
                        <FolderPlus className="w-4 h-4" />
                        <span>Import Audio Files</span>
                      </button>
                      <button
                        type="button"
                        onClick={onImportFolder}
                        className="min-h-[42px] px-4 py-2 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1E1E24] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-2"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>Select Music Folder</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="hidden md:flex items-center justify-center">
                <div className="relative overflow-hidden w-44 h-44 rounded-full bg-gradient-to-br from-zinc-200 to-zinc-300 dark:from-[#22222B] dark:to-[#101014] border hairline-border border-black/[0.08] dark:border-white/[0.1] ring-1 ring-inset ring-white/40 dark:ring-white/[0.05] shadow-2xl flex items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="dither-overlay absolute inset-0 pointer-events-none"
                  />
                  <div className="relative z-10 w-36 h-36 rounded-full border hairline-border border-black/[0.05] dark:border-white/[0.04] flex items-center justify-center">
                    <div className="w-24 h-24 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-[rgba(var(--accent-rgb),0.14)] border hairline-border border-[rgba(var(--accent-rgb),0.35)] flex items-center justify-center text-[var(--accent-ink)]">
                        <Disc className="w-6 h-6" strokeWidth={1.6} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </ScrollRise>
        )}

      {/* Jump Back In / Quick Picks (Spotify-style edge-flush cover tiles) */}
      {quickPickTracks.length > 0 && (
        <section aria-labelledby="recent-heading" className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2
              id="recent-heading"
              className="text-xl font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]"
            >
              {recentlyPlayed.length > 0 ? 'Jump Back In' : 'Quick Picks'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigateView('tracks')}
              className="text-xs font-semibold text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)] transition-colors"
            >
              View All Tracks
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {quickPickTracks.map((track) => {
              const isCurrent = track.id === currentTrackId;
              return (
                <ScrollRise key={track.id} innerClassName="h-full">
                  <button
                    type="button"
                    onClick={() => handlePlayOrPauseTrack(track, quickPickListIds)}
                    className={`w-full h-full group flex items-center gap-3.5 pr-3.5 rounded-xl overflow-hidden text-left transition-colors ${
                      isCurrent
                        ? 'bg-[rgba(var(--accent-rgb),0.1)] dark:bg-[rgba(var(--accent-rgb),0.14)]'
                        : 'bg-[#F2F2F6] dark:bg-[#191920] hover:bg-[#E7E7EE] dark:hover:bg-[#22222B]'
                    }`}
                  >
                    <div className="relative w-14 h-14 shrink-0 bg-zinc-200 dark:bg-[#121216]">
                      <CoverArt
                        src={track.artworkUrl}
                        thumbnailSrc={track.thumbnailUrl}
                        alt={track.title}
                        size="sm"
                        className="w-full h-full"
                      />
                      <span
                        className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                          isCurrent
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {isCurrent && isPlaying ? (
                          <PlayingEqBars />
                        ) : (
                          <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                        )}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 py-1.5">
                      <p
                        className={`text-sm font-semibold truncate ${
                          isCurrent
                            ? 'text-[var(--accent-ink)]'
                            : 'text-[#111114] dark:text-[#F4F4F7]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate mt-0.5">
                        {track.artist}
                      </p>
                    </div>
                  </button>
                </ScrollRise>
              );
            })}
          </div>
        </section>
      )}

      {/* Local Albums Showcase */}
      {albums.length > 0 && (
        <section aria-labelledby="home-albums-heading" className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2
              id="home-albums-heading"
              className="text-xl font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]"
            >
              Local Albums
            </h2>
            <button
              type="button"
              onClick={() => onNavigateView('albums')}
              className="text-xs font-semibold text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)] transition-colors"
            >
              See All
            </button>
          </div>
          <div className="flex sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5 overflow-x-auto sm:overflow-visible snap-x snap-mandatory pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
            {albums.slice(0, 5).map((album) => (
              <ScrollRise
                key={album.id}
                as="article"
                className="w-[156px] sm:w-auto shrink-0 snap-start"
                innerClassName="group flex flex-col h-full"
              >
                <div className="relative aspect-square w-full rounded-2xl overflow-hidden shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.4)] mb-3 bg-zinc-200 dark:bg-[#191920]">
                  <button
                    type="button"
                    onClick={() => onOpenAlbum(album.id)}
                    aria-label={`Open album ${album.title}`}
                    className="block w-full h-full"
                  >
                    <CoverArt
                      src={album.artworkUrl}
                      thumbnailSrc={album.thumbnailUrl}
                      alt={album.title}
                      size="md"
                      className="w-full h-full transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (onPlayAlbum) {
                        onPlayAlbum(album.id);
                      } else if (album.trackIds.length > 0) {
                        onPlayTrack(album.trackIds[0], album.trackIds);
                      }
                    }}
                    aria-label={`Play ${album.title}`}
                    className="absolute bottom-2.5 right-2.5 w-11 h-11 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-[0_8px_20px_rgba(0,0,0,0.32)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.6)] translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100 transition-[transform,opacity,background-color] duration-200"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAlbum(album.id)}
                  className="text-left"
                >
                  <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] truncate group-hover:text-[var(--accent-ink)] transition-colors">
                    {album.title}
                  </p>
                </button>
                <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate mt-0.5">
                  {album.artist}
                </p>
              </ScrollRise>
            ))}
          </div>
        </section>
      )}

      {/* Your Playlists Mosaic Shelf */}
      {playlists.length > 0 && (
        <section aria-labelledby="home-your-playlists" className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2
              id="home-your-playlists"
              className="text-xl font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]"
            >
              Your Playlists
            </h2>
            <button
              type="button"
              onClick={() => onNavigateView('playlists')}
              className="text-xs font-semibold text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)] transition-colors"
            >
              Manage
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {playlists.slice(0, 5).map((pl) => {
              const plTracks = pl.trackIds
                .map((id) => trackLookup.get(id))
                .filter((t): t is Track => Boolean(t));
              return (
                <ScrollRise key={pl.id} innerClassName="h-full">
                  <button
                    type="button"
                    onClick={() => onSelectPlaylist(pl.id)}
                    className="group w-full h-full text-left flex flex-col"
                  >
                    <div className="relative aspect-square w-full rounded-2xl overflow-hidden shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.4)] mb-2.5">
                      <PlaylistMosaicCover
                        tracks={plTracks}
                        alt={`${pl.name} playlist cover`}
                        className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] truncate group-hover:text-[var(--accent-ink)] transition-colors">
                      {pl.name}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                      {pl.trackIds.length}{' '}
                      {pl.trackIds.length === 1 ? 'track' : 'tracks'}
                    </p>
                  </button>
                </ScrollRise>
              );
            })}
          </div>
        </section>
      )}

      {/* Pinned Folders & Smart Playlists Quick Access */}
      {(pinnedFolderGroups.length > 0 || (highlightedSmartPlaylists.length > 0 && tracks.length > 0)) && (
        <section aria-label="Pinned Folders and Smart Mixes" className="space-y-6">
          {pinnedFolderGroups.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <div className="flex items-center gap-2">
                  <Star className="w-4 h-4 text-[var(--accent-ink)] fill-[var(--accent-ink)]" />
                  <h2 className="text-lg font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]">
                    Pinned Folders
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateView('folders')}
                  className="text-xs font-semibold text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)] transition-colors"
                >
                  All Folders
                </button>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {pinnedFolderGroups.map((pf) => (
                  <button
                    key={pf.path}
                    type="button"
                    onClick={() =>
                      onOpenFolderInTracks
                        ? onOpenFolderInTracks(pf.path)
                        : onNavigateView('folders')
                    }
                    className="px-4 py-2.5 rounded-2xl bg-[#F4F4F8] dark:bg-[#17171D] hover:bg-[#EAEAF0] dark:hover:bg-[#1F1F27] border hairline-border border-[rgba(var(--accent-rgb),0.25)] inline-flex items-center gap-2.5 transition-colors"
                  >
                    <FolderOpen className="w-4 h-4 text-[var(--accent-ink)]" />
                    <span className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7]">
                      {pf.name}
                    </span>
                    <span className="font-mono text-[11px] text-[#5C5C66] dark:text-[#9A9AA6]">
                      {pf.trackIds.length}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {highlightedSmartPlaylists.length > 0 && tracks.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--accent-ink)]" />
                  <h2 className="text-lg font-bold tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]">
                    Smart Playlists
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateView('playlists')}
                  className="text-xs font-semibold text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)] transition-colors"
                >
                  View All
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {highlightedSmartPlaylists.map((sp) => (
                  <ScrollRise key={sp.id} innerClassName="h-full">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectSmartPlaylist
                          ? onSelectSmartPlaylist(sp.id)
                          : onNavigateView('playlists')
                      }
                      className="w-full h-full p-3.5 rounded-2xl bg-[#F4F4F8] dark:bg-[#17171D] hover:bg-[#EAEAF0] dark:hover:bg-[#1F1F27] border hairline-border border-black/[0.05] dark:border-white/[0.06] text-left transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[rgba(var(--accent-rgb),0.15)] text-[var(--accent-ink)] font-semibold">
                          Auto
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
                          {sp.trackIds.length}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] mt-2 truncate">
                        {sp.name}
                      </p>
                      <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] truncate mt-0.5">
                        {sp.ruleSummary}
                      </p>
                    </button>
                  </ScrollRise>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Most Played & Recently Added (Borderless Hairline Editorial Columns) */}
      {(mostPlayed.length > 0 || recentlyAdded.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2">
          {mostPlayed.length > 0 && (
            <ScrollRise as="section" className="min-w-0">
              <div aria-labelledby="most-played-heading" className="space-y-3">
                <h2
                  id="most-played-heading"
                  className="text-lg font-bold tracking-[-0.015em] text-[#111114] dark:text-[#F4F4F7]"
                >
                  Most Played
                </h2>
                <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {mostPlayed.slice(0, 5).map(({ track, count }, idx) => {
                    const isCurrent = track.id === currentTrackId;
                    const listIds = mostPlayed.map((m) => m.track.id);
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => handlePlayOrPauseTrack(track, listIds)}
                        className="group w-full flex items-center gap-3.5 py-2.5 px-2 -mx-2 rounded-xl hover:bg-black/[0.035] dark:hover:bg-white/[0.04] text-left transition-colors"
                      >
                        <span className="w-5 text-center font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78] shrink-0">
                          {isCurrent && isPlaying ? (
                            <PlayingEqBars className="mx-auto" />
                          ) : (
                            String(idx + 1).padStart(2, '0')
                          )}
                        </span>
                        <CoverArt
                          src={track.artworkUrl}
                          thumbnailSrc={track.thumbnailUrl}
                          alt={track.title}
                          size="sm"
                          className="w-11 h-11 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium truncate ${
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
                        <span className="font-mono text-[11px] tabular-nums text-[#8A8A94] dark:text-[#6C6C78] shrink-0">
                          {count} {count === 1 ? 'play' : 'plays'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </ScrollRise>
          )}

          {recentlyAdded.length > 0 && (
            <ScrollRise as="section" className="min-w-0">
              <div
                aria-labelledby="recently-added-heading"
                className="space-y-3"
              >
                <div className="flex items-baseline justify-between">
                  <h2
                    id="recently-added-heading"
                    className="text-lg font-bold tracking-[-0.015em] text-[#111114] dark:text-[#F4F4F7]"
                  >
                    Recently Added
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigateView('tracks')}
                    className="text-xs font-semibold text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)] transition-colors"
                  >
                    All Tracks
                  </button>
                </div>
                <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {recentlyAdded.slice(0, 5).map((track, idx) => {
                    const isCurrent = track.id === currentTrackId;
                    const listIds = recentlyAdded.map((t) => t.id);
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => handlePlayOrPauseTrack(track, listIds)}
                        className="group w-full flex items-center gap-3.5 py-2.5 px-2 -mx-2 rounded-xl hover:bg-black/[0.035] dark:hover:bg-white/[0.04] text-left transition-colors"
                      >
                        <span className="w-5 text-center font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78] shrink-0">
                          {isCurrent && isPlaying ? (
                            <PlayingEqBars className="mx-auto" />
                          ) : (
                            String(idx + 1).padStart(2, '0')
                          )}
                        </span>
                        <CoverArt
                          src={track.artworkUrl}
                          thumbnailSrc={track.thumbnailUrl}
                          alt={track.title}
                          size="sm"
                          className="w-11 h-11 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium truncate ${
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
                        <span className="font-mono text-xs tabular-nums text-[#8A8A94] dark:text-[#6C6C78] shrink-0">
                          {track.durationSec > 0
                            ? formatTimecode(track.durationSec)
                            : '—'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </ScrollRise>
          )}
        </div>
      )}
    </div>
  );
}
