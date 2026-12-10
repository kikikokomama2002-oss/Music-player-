import type { Track } from '../types/music';

export interface TrackSearchSuggestion {
  track: Track;
  matchedField: 'title' | 'artist' | 'album';
  score: number;
}

export function buildTrackSearchSuggestions(
  tracks: Track[],
  rawQuery: string,
  limit = 8
): TrackSearchSuggestion[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q || tracks.length === 0 || limit <= 0) {
    return [];
  }

  const seenIds = new Set<string>();
  const seenPaths = new Set<string>();
  const scored: TrackSearchSuggestion[] = [];

  for (const track of tracks) {
    if (seenIds.has(track.id)) continue;
    const normPath = (track.filePath || track.uri || '').trim().toLowerCase();
    if (normPath && seenPaths.has(normPath)) continue;

    const title = (track.title || '').toLowerCase();
    const artist = (track.artist || '').toLowerCase();
    const album = (track.album || '').toLowerCase();

    let score = 0;
    let matchedField: TrackSearchSuggestion['matchedField'] = 'title';

    if (title === q) {
      score = 120;
      matchedField = 'title';
    } else if (title.startsWith(q)) {
      score = 100;
      matchedField = 'title';
    } else if (title.includes(q)) {
      score = 75;
      matchedField = 'title';
    } else if (artist === q) {
      score = 65;
      matchedField = 'artist';
    } else if (artist.startsWith(q)) {
      score = 55;
      matchedField = 'artist';
    } else if (artist.includes(q)) {
      score = 40;
      matchedField = 'artist';
    } else if (album.startsWith(q)) {
      score = 30;
      matchedField = 'album';
    } else if (album.includes(q)) {
      score = 20;
      matchedField = 'album';
    }

    if (score > 0) {
      seenIds.add(track.id);
      if (normPath) seenPaths.add(normPath);
      scored.push({ track, matchedField, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.track.title.localeCompare(b.track.title);
  });

  return scored.slice(0, limit);
}

export function computeTrackScrollTargetTop(opts: {
  trackIndex: number;
  rowHeightPx: number;
  listOffsetTop: number;
  viewportHeight: number;
}): number {
  const safeIndex = Math.max(0, opts.trackIndex);
  const rowCenter =
    Math.max(0, opts.listOffsetTop) +
    safeIndex * opts.rowHeightPx +
    opts.rowHeightPx / 2;
  const centeredTop = rowCenter - Math.max(0, opts.viewportHeight) * 0.4;
  return Math.max(0, Math.round(centeredTop));
}
