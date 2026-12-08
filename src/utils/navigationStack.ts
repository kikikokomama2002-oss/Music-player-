import type { ViewTab } from '../types/music';

export interface NavEntry {
  view: ViewTab;
  albumId?: string | null;
  artistName?: string | null;
  folderPath?: string | null;
  playlistId?: string | null;
}

export interface NavState {
  current: NavEntry;
  stack: NavEntry[];
}

export const INITIAL_NAV_STATE: NavState = {
  current: { view: 'home' },
  stack: [],
};

export function sanitizeNavEntry(entry: NavEntry): NavEntry {
  switch (entry.view) {
    case 'album-detail':
      return {
        view: 'album-detail',
        albumId: entry.albumId ?? null,
      };
    case 'artist-detail':
      return {
        view: 'artist-detail',
        artistName: entry.artistName ?? null,
      };
    case 'folders':
      return {
        view: 'folders',
        folderPath: entry.folderPath ?? null,
      };
    case 'playlists':
      return {
        view: 'playlists',
        playlistId: entry.playlistId ?? null,
      };
    default:
      return { view: entry.view };
  }
}

export function areNavEntriesEqual(a: NavEntry, b: NavEntry): boolean {
  const sa = sanitizeNavEntry(a);
  const sb = sanitizeNavEntry(b);
  return (
    sa.view === sb.view &&
    (sa.albumId ?? null) === (sb.albumId ?? null) &&
    (sa.artistName ?? null) === (sb.artistName ?? null) &&
    (sa.folderPath ?? null) === (sb.folderPath ?? null) &&
    (sa.playlistId ?? null) === (sb.playlistId ?? null)
  );
}

export function getFallbackBackEntry(current: NavEntry): NavEntry | null {
  switch (current.view) {
    case 'home':
      return null;
    case 'album-detail':
      return { view: 'albums' };
    case 'artist-detail':
      return { view: 'artists' };
    case 'folders':
      if (current.folderPath) {
        return { view: 'folders', folderPath: null };
      }
      return { view: 'home' };
    default:
      return { view: 'home' };
  }
}

export function pushNavEntry(
  state: NavState,
  nextEntry: NavEntry,
  opts?: {
    maxDepth?: number;
    replaceIfSameView?: boolean;
  }
): NavState {
  const maxDepth = opts?.maxDepth ?? 24;
  const normalized = sanitizeNavEntry(nextEntry);

  if (normalized.view === 'home') {
    return INITIAL_NAV_STATE;
  }

  if (areNavEntriesEqual(state.current, normalized)) {
    return state;
  }

  if (opts?.replaceIfSameView && state.current.view === normalized.view) {
    return {
      current: normalized,
      stack: state.stack,
    };
  }

  const nextStack = [...state.stack];
  const top = nextStack[nextStack.length - 1];
  if (!top || !areNavEntriesEqual(top, state.current)) {
    nextStack.push(sanitizeNavEntry(state.current));
    if (nextStack.length > maxDepth) {
      nextStack.shift();
    }
  }

  return {
    current: normalized,
    stack: nextStack,
  };
}

export function replaceCurrentNavEntry(
  state: NavState,
  patch: Partial<NavEntry>
): NavState {
  const merged = sanitizeNavEntry({ ...state.current, ...patch });
  if (areNavEntriesEqual(state.current, merged)) {
    return state;
  }
  return {
    current: merged,
    stack: state.stack,
  };
}

export function getPreviousNavEntry(state: NavState): NavEntry | null {
  if (state.current.view === 'home') {
    return null;
  }

  for (let i = state.stack.length - 1; i >= 0; i -= 1) {
    const candidate = state.stack[i];
    if (!areNavEntriesEqual(candidate, state.current)) {
      return candidate;
    }
  }

  return getFallbackBackEntry(state.current);
}

export function popNavEntry(state: NavState): {
  state: NavState;
  dismissed: boolean;
} {
  if (state.current.view === 'home') {
    return { state, dismissed: false };
  }

  const nextStack = [...state.stack];
  while (nextStack.length > 0) {
    const popped = nextStack.pop()!;
    if (!areNavEntriesEqual(popped, state.current)) {
      return {
        state: {
          current: popped,
          stack: nextStack,
        },
        dismissed: true,
      };
    }
  }

  const fallback = getFallbackBackEntry(state.current);
  if (!fallback) {
    return { state, dismissed: false };
  }

  return {
    state: {
      current: fallback,
      stack: [],
    },
    dismissed: true,
  };
}

export function getNavEntryLabel(entry: NavEntry): string {
  switch (entry.view) {
    case 'home':
      return 'Home';
    case 'tracks':
      return 'Tracks';
    case 'albums':
      return 'Albums';
    case 'album-detail':
      return 'Album';
    case 'artists':
      return 'Artists';
    case 'artist-detail':
      return 'Artist';
    case 'folders':
      return entry.folderPath ? 'Folder' : 'All Folders';
    case 'playlists':
      return 'Playlists';
    case 'favorites':
      return 'Favorites';
    case 'bookmarks':
      return 'Bookmarks';
    case 'stats':
      return 'Stats';
    case 'eq':
      return 'Audio FX';
    case 'settings':
      return 'Settings';
    default:
      return 'Previous';
  }
}
