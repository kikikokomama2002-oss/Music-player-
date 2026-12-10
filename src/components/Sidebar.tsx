import { useMemo } from 'react';
import {
  BarChart3,
  Bookmark,
  Disc,
  FolderOpen,
  Heart,
  Home,
  ListMusic,
  Mic2,
  Moon,
  Music2,
  Plus,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { Playlist, ThemeMode, Track, ViewTab } from '../types/music';
import { PlaylistMosaicCover } from './CoverArt';

interface SidebarProps {
  activeView: ViewTab;
  selectedPlaylistId: string | null;
  playlists: Playlist[];
  allTracks?: Track[];
  trackCount: number;
  favoriteCount: number;
  bookmarkCount?: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSelectView: (view: ViewTab) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onOpenCreatePlaylist: () => void;
}

export function Sidebar({
  activeView,
  selectedPlaylistId,
  playlists,
  allTracks = [],
  trackCount,
  favoriteCount,
  bookmarkCount = 0,
  theme,
  onToggleTheme,
  onSelectView,
  onSelectPlaylist,
  onOpenCreatePlaylist,
}: SidebarProps) {
  const trackMap = useMemo(
    () => new Map(allTracks.map((t) => [t.id, t])),
    [allTracks]
  );

  const browseItems: {
    id: ViewTab;
    label: string;
    icon: typeof Home;
    meta?: string;
    matchViews?: ViewTab[];
  }[] = [
    { id: 'home', label: 'Home', icon: Home },
    {
      id: 'tracks',
      label: 'Tracks',
      icon: Music2,
      meta: trackCount > 0 ? String(trackCount) : undefined,
    },
    {
      id: 'albums',
      label: 'Albums',
      icon: Disc,
      matchViews: ['albums', 'album-detail'],
    },
    {
      id: 'artists',
      label: 'Artists',
      icon: Mic2,
      matchViews: ['artists', 'artist-detail'],
    },
    { id: 'folders', label: 'Folders', icon: FolderOpen },
    {
      id: 'favorites',
      label: 'Favorites',
      icon: Heart,
      meta: favoriteCount > 0 ? String(favoriteCount) : undefined,
    },
  ];

  const studioItems: {
    id: ViewTab;
    label: string;
    icon: typeof Home;
    meta?: string;
  }[] = [
    { id: 'playlists', label: 'Playlists', icon: ListMusic },
    {
      id: 'bookmarks',
      label: 'Bookmarks',
      icon: Bookmark,
      meta: bookmarkCount > 0 ? String(bookmarkCount) : undefined,
    },
    { id: 'stats', label: 'Listening Stats', icon: BarChart3 },
    { id: 'eq', label: 'Audio Effects', icon: SlidersHorizontal },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderNavButton = (item: {
    id: ViewTab;
    label: string;
    icon: typeof Home;
    meta?: string;
    matchViews?: ViewTab[];
  }) => {
    const Icon = item.icon;
    const matches = item.matchViews
      ? item.matchViews.includes(activeView)
      : activeView === item.id;
    const isActive =
      matches && !(item.id === 'playlists' && selectedPlaylistId !== null);

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectView(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
          isActive
            ? 'bg-white dark:bg-[#1B1B22] text-[#111114] dark:text-[#F4F4F7] shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-none'
            : 'text-[#5C5C66] dark:text-[#8E8E9B] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-[17px] h-[17px] shrink-0 ${
              isActive
                ? 'text-[var(--accent-ink)]'
                : 'text-[#8A8A94] dark:text-[#666674]'
            }`}
            strokeWidth={isActive ? 2.1 : 1.75}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {item.meta && (
          <span
            className={`font-mono text-[11px] tabular-nums ${
              isActive
                ? 'text-[var(--accent-ink)] font-semibold'
                : 'text-[#8A8A94] dark:text-[#666674]'
            }`}
          >
            {item.meta}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      aria-label="Primary Sidebar"
      className="hidden lg:flex flex-col w-[240px] shrink-0 bg-[#ECECF1] dark:bg-[#08080A] border-r hairline-border-r border-black/[0.05] dark:border-white/[0.06] h-full select-none"
    >
      {/* Brand Lockup */}
      <div className="px-4 h-16 flex items-center justify-between shrink-0">
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('home');
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-lg px-1 py-1"
        >
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-sm">
            <svg
              viewBox="0 0 20 20"
              aria-hidden="true"
              className="w-4 h-4 fill-none stroke-current"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <line x1="4" y1="12" x2="4" y2="8" />
              <line x1="8" y1="15" x2="8" y2="5" />
              <line x1="12" y1="13" x2="12" y2="7" />
              <line x1="16" y1="16" x2="16" y2="4" />
            </svg>
          </span>
          <span className="font-bold text-[18px] tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7]">
            Cadence
          </span>
        </a>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
          }
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#5C5C66] dark:text-[#8E8E9B] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <Moon className="w-4 h-4" strokeWidth={1.75} />
          )}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-6">
        <nav aria-label="Library Navigation" className="space-y-0.5">
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-[#8A8A94] dark:text-[#666674]">
            Library
          </p>
          {browseItems.map(renderNavButton)}
        </nav>

        <nav aria-label="Studio Navigation" className="space-y-0.5">
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-[#8A8A94] dark:text-[#666674]">
            Studio
          </p>
          {studioItems.map(renderNavButton)}
        </nav>

        <div className="pt-3 border-t hairline-border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center justify-between px-3 mb-2">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.09em] text-[#8A8A94] dark:text-[#666674]">
              Playlists
            </h2>
            <button
              type="button"
              onClick={onOpenCreatePlaylist}
              aria-label="New playlist"
              className="w-6 h-6 rounded-lg flex items-center justify-center text-[#5C5C66] dark:text-[#8E8E9B] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
            </button>
          </div>

          {playlists.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[#8A8A94] dark:text-[#666674]">
              No playlists created yet.
            </p>
          ) : (
            <ul className="space-y-1">
              {playlists.map((pl) => {
                const isSelected =
                  activeView === 'playlists' && selectedPlaylistId === pl.id;
                const plTracks = pl.trackIds
                  .map((id) => trackMap.get(id))
                  .filter((t): t is Track => Boolean(t));
                return (
                  <li key={pl.id}>
                    <button
                      type="button"
                      onClick={() => onSelectPlaylist(pl.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition-colors duration-150 text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                        isSelected
                          ? 'bg-white dark:bg-[#1B1B22] text-[#111114] dark:text-[#F4F4F7] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-none'
                          : 'text-[#5C5C66] dark:text-[#8E8E9B] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 pr-2">
                        <PlaylistMosaicCover
                          tracks={plTracks}
                          alt=""
                          className="w-6 h-6 rounded-md shrink-0"
                        />
                        <span className="truncate">{pl.name}</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#8A8A94] dark:text-[#666674] shrink-0">
                        {pl.trackIds.length}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}
