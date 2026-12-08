import type { PlaybackBookmark, Track } from '../types/music';
import { formatTimecode } from './musicLogic';

export type BookmarkSortMode = 'newest' | 'track' | 'position';

export function sanitizeBookmarks(raw: unknown): PlaybackBookmark[] {
  if (!Array.isArray(raw)) return [];
  const out: PlaybackBookmark[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Partial<PlaybackBookmark>;
    if (typeof b.id !== 'string' || seenIds.has(b.id) || typeof b.trackId !== 'string') {
      continue;
    }
    const pos =
      typeof b.positionSec === 'number' && Number.isFinite(b.positionSec) && b.positionSec >= 0
        ? Math.round(b.positionSec * 10) / 10
        : 0;
    const dur =
      typeof b.durationSec === 'number' && Number.isFinite(b.durationSec) && b.durationSec >= 0
        ? b.durationSec
        : 0;
    const title =
      typeof b.title === 'string' && b.title.trim()
        ? b.title.trim().slice(0, 120)
        : `Bookmark @ ${formatTimecode(pos)}`;
    seenIds.add(b.id);
    out.push({
      id: b.id,
      trackId: b.trackId,
      trackTitle: typeof b.trackTitle === 'string' ? b.trackTitle : 'Unknown Track',
      trackArtist: typeof b.trackArtist === 'string' ? b.trackArtist : 'Unknown Artist',
      album: typeof b.album === 'string' ? b.album : 'Unknown Album',
      filePath: typeof b.filePath === 'string' ? b.filePath : '',
      durationSec: dur,
      positionSec: dur > 0 ? Math.min(dur, pos) : pos,
      title,
      description:
        typeof b.description === 'string' && b.description.trim()
          ? b.description.trim().slice(0, 300)
          : undefined,
      createdAt: typeof b.createdAt === 'string' ? b.createdAt : new Date().toISOString(),
      updatedAt: typeof b.updatedAt === 'string' ? b.updatedAt : new Date().toISOString(),
    });
  }
  return out;
}

export function createPlaybackBookmark(input: {
  track: Pick<
    Track,
    'id' | 'title' | 'artist' | 'album' | 'filePath' | 'durationSec'
  >;
  positionSec: number;
  title?: string;
  description?: string;
  nowIso?: string;
}): PlaybackBookmark {
  const safePos = Math.max(
    0,
    Math.min(
      input.track.durationSec > 0 ? input.track.durationSec : Number.MAX_SAFE_INTEGER,
      Math.round((Number.isFinite(input.positionSec) ? input.positionSec : 0) * 10) / 10
    )
  );
  const now = input.nowIso ?? new Date().toISOString();
  const cleanTitle = (input.title || '').trim();
  const cleanDesc = (input.description || '').trim();
  return {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    trackId: input.track.id,
    trackTitle: input.track.title,
    trackArtist: input.track.artist,
    album: input.track.album,
    filePath: input.track.filePath,
    durationSec: input.track.durationSec,
    positionSec: safePos,
    title: cleanTitle || `Moment @ ${formatTimecode(safePos)}`,
    description: cleanDesc || undefined,
    createdAt: now,
    updatedAt: now,
  };
}

export function updatePlaybackBookmark(
  bookmarks: PlaybackBookmark[],
  bookmarkId: string,
  patch: { title: string; description?: string }
): PlaybackBookmark[] {
  const nextTitle = patch.title.trim();
  if (!nextTitle) return bookmarks;
  const nextDesc = patch.description?.trim() || undefined;
  const now = new Date().toISOString();
  return bookmarks.map((b) =>
    b.id === bookmarkId
      ? {
          ...b,
          title: nextTitle.slice(0, 120),
          description: nextDesc ? nextDesc.slice(0, 300) : undefined,
          updatedAt: now,
        }
      : b
  );
}

export function removePlaybackBookmark(
  bookmarks: PlaybackBookmark[],
  bookmarkId: string
): PlaybackBookmark[] {
  return bookmarks.filter((b) => b.id !== bookmarkId);
}

export interface ResolvedBookmark {
  bookmark: PlaybackBookmark;
  track: Track | null;
  missing: boolean;
}

export function resolveBookmarkTrack(
  bookmark: PlaybackBookmark,
  tracks: Track[]
): ResolvedBookmark {
  const byId = tracks.find((t) => t.id === bookmark.trackId);
  if (byId) {
    return { bookmark, track: byId, missing: false };
  }
  const cleanPath = bookmark.filePath.trim().toLowerCase();
  if (cleanPath) {
    const byPath = tracks.find(
      (t) => t.filePath && t.filePath.trim().toLowerCase() === cleanPath
    );
    if (byPath) {
      return { bookmark, track: byPath, missing: false };
    }
  }
  const byMeta = tracks.find(
    (t) =>
      t.title.trim().toLowerCase() === bookmark.trackTitle.trim().toLowerCase() &&
      t.artist.trim().toLowerCase() === bookmark.trackArtist.trim().toLowerCase()
  );
  if (byMeta) {
    return { bookmark, track: byMeta, missing: false };
  }
  return { bookmark, track: null, missing: true };
}

export function sortBookmarks(
  bookmarks: PlaybackBookmark[],
  mode: BookmarkSortMode
): PlaybackBookmark[] {
  const copy = [...bookmarks];
  if (mode === 'track') {
    copy.sort((a, b) => {
      const cmp = a.trackTitle.localeCompare(b.trackTitle);
      if (cmp !== 0) return cmp;
      return a.positionSec - b.positionSec;
    });
  } else if (mode === 'position') {
    copy.sort((a, b) => a.positionSec - b.positionSec);
  } else {
    copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return copy;
}

export function mergeBookmarks(
  existing: PlaybackBookmark[],
  incoming: PlaybackBookmark[],
  relinkTrackId: (oldId: string) => string | null
): PlaybackBookmark[] {
  const map = new Map<string, PlaybackBookmark>();
  for (const b of existing) {
    map.set(b.id, b);
  }
  for (const b of incoming) {
    if (map.has(b.id)) continue;
    const mappedId = relinkTrackId(b.trackId) ?? b.trackId;
    map.set(b.id, {
      ...b,
      trackId: mappedId,
    });
  }
  return sortBookmarks(Array.from(map.values()), 'newest');
}
