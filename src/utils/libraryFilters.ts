import type { LibraryFilterState, Track } from '../types/music';
import { normalizeTimestampToSec } from './smartPlaylists';

export const DEFAULT_LIBRARY_FILTERS: LibraryFilterState = {
  genres: [],
  formats: [],
  durationPreset: 'all',
  dateAddedPreset: 'all',
  artist: '',
  album: '',
  folderPath: '',
};

export interface LibraryFilterFacets {
  genres: string[];
  formats: string[];
  artists: string[];
  albums: string[];
  folders: { path: string; name: string; pinned: boolean }[];
}

export function extractFilterFacets(
  tracks: Track[],
  pinnedFolders: string[] = []
): LibraryFilterFacets {
  const genreSet = new Set<string>();
  const formatSet = new Set<string>();
  const artistSet = new Set<string>();
  const albumSet = new Set<string>();
  const folderMap = new Map<string, string>();
  const pinnedSet = new Set(pinnedFolders);

  for (const t of tracks) {
    const genre = t.genre?.trim();
    if (genre && genre.toLowerCase() !== 'unknown') {
      genreSet.add(genre);
    }
    if (t.formatLabel?.trim()) {
      formatSet.add(t.formatLabel.trim().toUpperCase());
    }
    if (t.artist?.trim()) {
      artistSet.add(t.artist.trim());
    }
    if (t.album?.trim()) {
      albumSet.add(t.album.trim());
    }
    if (t.folderPath) {
      folderMap.set(t.folderPath, t.folderName || 'Music');
    }
  }

  const folders = Array.from(folderMap.entries())
    .map(([path, name]) => ({
      path,
      name,
      pinned: pinnedSet.has(path),
    }))
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  return {
    genres: Array.from(genreSet).sort((a, b) => a.localeCompare(b)),
    formats: Array.from(formatSet).sort((a, b) => a.localeCompare(b)),
    artists: Array.from(artistSet).sort((a, b) => a.localeCompare(b)),
    albums: Array.from(albumSet).sort((a, b) => a.localeCompare(b)),
    folders,
  };
}

export function applyLibraryFilters(
  tracks: Track[],
  filters: LibraryFilterState,
  nowSec = Math.floor(Date.now() / 1000)
): Track[] {
  const hasGenres = filters.genres.length > 0;
  const hasFormats = filters.formats.length > 0;
  const hasArtist = filters.artist.trim().length > 0;
  const hasAlbum = filters.album.trim().length > 0;
  const hasFolder = filters.folderPath.trim().length > 0;
  const hasDuration = filters.durationPreset !== 'all';
  const hasDateAdded = filters.dateAddedPreset !== 'all';

  if (
    !hasGenres &&
    !hasFormats &&
    !hasArtist &&
    !hasAlbum &&
    !hasFolder &&
    !hasDuration &&
    !hasDateAdded
  ) {
    return tracks;
  }

  const genreLookup = new Set(filters.genres.map((g) => g.trim().toLowerCase()));
  const formatLookup = new Set(filters.formats.map((f) => f.trim().toUpperCase()));
  const targetArtist = filters.artist.trim().toLowerCase();
  const targetAlbum = filters.album.trim().toLowerCase();
  const targetFolder = filters.folderPath.trim();

  return tracks.filter((t) => {
    if (hasGenres) {
      const g = (t.genre || '').trim().toLowerCase();
      if (!g || !genreLookup.has(g)) return false;
    }

    if (hasFormats) {
      const f = (t.formatLabel || '').trim().toUpperCase();
      if (!f || !formatLookup.has(f)) return false;
    }

    if (hasArtist && t.artist.trim().toLowerCase() !== targetArtist) {
      return false;
    }

    if (hasAlbum && t.album.trim().toLowerCase() !== targetAlbum) {
      return false;
    }

    if (hasFolder && t.folderPath !== targetFolder) {
      return false;
    }

    if (hasDuration) {
      const d = t.durationSec;
      if (filters.durationPreset === 'short' && !(d > 0 && d < 120)) return false;
      if (filters.durationPreset === 'medium' && !(d >= 120 && d <= 360)) return false;
      if (filters.durationPreset === 'long' && !(d > 360)) return false;
    }

    if (hasDateAdded) {
      const addedSec = normalizeTimestampToSec(t.dateAdded);
      const ageDays = (nowSec - addedSec) / 86400;
      if (filters.dateAddedPreset === '7d' && ageDays > 7) return false;
      if (filters.dateAddedPreset === '30d' && ageDays > 30) return false;
      if (filters.dateAddedPreset === '90d' && ageDays > 90) return false;
      if (filters.dateAddedPreset === 'older' && ageDays <= 90) return false;
    }

    return true;
  });
}

export function countActiveFilters(filters: LibraryFilterState): number {
  let count = 0;
  if (filters.genres.length > 0) count += filters.genres.length;
  if (filters.formats.length > 0) count += filters.formats.length;
  if (filters.durationPreset !== 'all') count += 1;
  if (filters.dateAddedPreset !== 'all') count += 1;
  if (filters.artist.trim()) count += 1;
  if (filters.album.trim()) count += 1;
  if (filters.folderPath.trim()) count += 1;
  return count;
}

export function togglePinnedFolder(pinnedFolders: string[], folderPath: string): string[] {
  const normalized = folderPath.trim();
  if (!normalized) return pinnedFolders;
  if (pinnedFolders.includes(normalized)) {
    return pinnedFolders.filter((p) => p !== normalized);
  }
  return [...pinnedFolders, normalized];
}
