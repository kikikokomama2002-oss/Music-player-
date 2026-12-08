import type {
  EvaluatedSmartPlaylist,
  SmartPlaylistDefinition,
  SmartPlaylistId,
  SmartPlaylistSettings,
  Track,
} from '../types/music';

export const DEFAULT_SMART_PLAYLIST_SETTINGS: SmartPlaylistSettings = {
  recentlyAddedDays: 14,
  recentlyPlayedLimit: 50,
  mostPlayedMinPlays: 1,
  frequentlyPlayedMinPlays: 3,
  shortTrackMaxSec: 120,
  longTrackMinSec: 360,
};

export const SMART_PLAYLIST_DEFINITIONS: SmartPlaylistDefinition[] = [
  {
    id: 'smart-recently-added',
    name: 'Recently Added',
    subtitle: 'Fresh arrivals in your offline library',
    ruleSummary: 'Added in last 14 days',
  },
  {
    id: 'smart-recently-played',
    name: 'Recently Played',
    subtitle: 'Ordered from your latest listening session',
    ruleSummary: 'Latest played tracks',
  },
  {
    id: 'smart-most-played',
    name: 'Most Played',
    subtitle: 'Ranked by total playback count',
    ruleSummary: 'Top played tracks',
  },
  {
    id: 'smart-never-played',
    name: 'Never Played',
    subtitle: 'Unheard tracks waiting in your collection',
    ruleSummary: '0 plays recorded',
  },
  {
    id: 'smart-frequently-played',
    name: 'Frequently Played',
    subtitle: 'High-rotation tracks played repeatedly',
    ruleSummary: '3+ plays in rotation',
  },
  {
    id: 'smart-short-tracks',
    name: 'Short Tracks',
    subtitle: 'Intros, interludes, and quick listens',
    ruleSummary: '2:00 or shorter',
  },
  {
    id: 'smart-long-tracks',
    name: 'Long Tracks',
    subtitle: 'Extended mixes, suites, and live recordings',
    ruleSummary: '6:00 or longer',
  },
];

export function normalizeTimestampToSec(ts: number | undefined): number {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return 0;
  return ts > 1e11 ? Math.floor(ts / 1000) : Math.floor(ts);
}

export function sanitizeSmartPlaylistSettings(
  input?: Partial<SmartPlaylistSettings> | null
): SmartPlaylistSettings {
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
    return Math.max(min, Math.min(max, n));
  };
  return {
    recentlyAddedDays: clamp(
      input?.recentlyAddedDays,
      DEFAULT_SMART_PLAYLIST_SETTINGS.recentlyAddedDays,
      1,
      365
    ),
    recentlyPlayedLimit: clamp(
      input?.recentlyPlayedLimit,
      DEFAULT_SMART_PLAYLIST_SETTINGS.recentlyPlayedLimit,
      5,
      250
    ),
    mostPlayedMinPlays: clamp(
      input?.mostPlayedMinPlays,
      DEFAULT_SMART_PLAYLIST_SETTINGS.mostPlayedMinPlays,
      1,
      500
    ),
    frequentlyPlayedMinPlays: clamp(
      input?.frequentlyPlayedMinPlays,
      DEFAULT_SMART_PLAYLIST_SETTINGS.frequentlyPlayedMinPlays,
      2,
      500
    ),
    shortTrackMaxSec: clamp(
      input?.shortTrackMaxSec,
      DEFAULT_SMART_PLAYLIST_SETTINGS.shortTrackMaxSec,
      15,
      600
    ),
    longTrackMinSec: clamp(
      input?.longTrackMinSec,
      DEFAULT_SMART_PLAYLIST_SETTINGS.longTrackMinSec,
      120,
      3600
    ),
  };
}

export interface SmartPlaylistEvaluationContext {
  recentIds: string[];
  playCounts: Record<string, number>;
  lastPlayedAt: Record<string, number>;
  settings?: Partial<SmartPlaylistSettings>;
  trackMap?: Map<string, Track>;
}

function formatDurationRuleLabel(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function getSmartPlaylistDefinitionsWithRules(
  rawSettings?: Partial<SmartPlaylistSettings>
): SmartPlaylistDefinition[] {
  const settings = sanitizeSmartPlaylistSettings(rawSettings);
  return SMART_PLAYLIST_DEFINITIONS.map((def) => {
    switch (def.id) {
      case 'smart-recently-added':
        return { ...def, ruleSummary: `Added in last ${settings.recentlyAddedDays} days` };
      case 'smart-recently-played':
        return { ...def, ruleSummary: `Up to ${settings.recentlyPlayedLimit} latest tracks` };
      case 'smart-most-played':
        return {
          ...def,
          ruleSummary:
            settings.mostPlayedMinPlays <= 1
              ? '1+ plays, ranked highest'
              : `${settings.mostPlayedMinPlays}+ plays, ranked highest`,
        };
      case 'smart-never-played':
        return { ...def, ruleSummary: '0 plays recorded' };
      case 'smart-frequently-played':
        return {
          ...def,
          ruleSummary: `${settings.frequentlyPlayedMinPlays}+ plays in heavy rotation`,
        };
      case 'smart-short-tracks':
        return {
          ...def,
          ruleSummary: `${formatDurationRuleLabel(settings.shortTrackMaxSec)} or shorter`,
        };
      case 'smart-long-tracks':
        return {
          ...def,
          ruleSummary: `${formatDurationRuleLabel(settings.longTrackMinSec)} or longer`,
        };
    }
  });
}

function dedupeTrackList(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const unique: Track[] = [];
  for (const t of tracks) {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      unique.push(t);
    }
  }
  return unique;
}

export function evaluateSmartPlaylist(
  id: SmartPlaylistId,
  tracks: Track[],
  context: SmartPlaylistEvaluationContext,
  nowSec = Math.floor(Date.now() / 1000)
): EvaluatedSmartPlaylist {
  const settings = sanitizeSmartPlaylistSettings(context.settings);
  const defs = getSmartPlaylistDefinitionsWithRules(settings);
  const def = defs.find((d) => d.id === id) ?? defs[0];
  const trackMap = context.trackMap ?? new Map(tracks.map((t) => [t.id, t]));
  const playCounts = context.playCounts || {};
  const lastPlayedAt = context.lastPlayedAt || {};
  const recentIds = context.recentIds || [];

  let matched: Track[] = [];

  switch (id) {
    case 'smart-recently-added': {
      const cutoffSec = nowSec - settings.recentlyAddedDays * 86400;
      const withinWindow = tracks.filter(
        (t) => normalizeTimestampToSec(t.dateAdded) >= cutoffSec
      );
      matched = [...withinWindow].sort(
        (a, b) => normalizeTimestampToSec(b.dateAdded) - normalizeTimestampToSec(a.dateAdded)
      );
      break;
    }

    case 'smart-recently-played': {
      const seen = new Set<string>();
      const ordered: Track[] = [];
      const stampedEntries = Object.entries(lastPlayedAt)
        .filter(([tid, ts]) => ts > 0 && trackMap.has(tid))
        .sort((a, b) => b[1] - a[1]);

      for (const [tid] of stampedEntries) {
        const track = trackMap.get(tid);
        if (track && !seen.has(track.id)) {
          seen.add(track.id);
          ordered.push(track);
        }
      }
      for (const tid of recentIds) {
        const track = trackMap.get(tid);
        if (track && !seen.has(track.id)) {
          seen.add(track.id);
          ordered.push(track);
        }
      }
      matched = ordered.slice(0, settings.recentlyPlayedLimit);
      break;
    }

    case 'smart-most-played': {
      matched = tracks
        .filter((t) => (playCounts[t.id] ?? 0) >= settings.mostPlayedMinPlays)
        .sort((a, b) => {
          const diff = (playCounts[b.id] ?? 0) - (playCounts[a.id] ?? 0);
          if (diff !== 0) return diff;
          const timeDiff = (lastPlayedAt[b.id] ?? 0) - (lastPlayedAt[a.id] ?? 0);
          if (timeDiff !== 0) return timeDiff;
          return a.title.localeCompare(b.title);
        });
      break;
    }

    case 'smart-never-played': {
      matched = tracks
        .filter((t) => (playCounts[t.id] ?? 0) === 0)
        .sort((a, b) => a.title.localeCompare(b.title));
      break;
    }

    case 'smart-frequently-played': {
      matched = tracks
        .filter((t) => (playCounts[t.id] ?? 0) >= settings.frequentlyPlayedMinPlays)
        .sort((a, b) => {
          const scoreA = (playCounts[a.id] ?? 0) * 10 + (lastPlayedAt[a.id] ? 1 : 0);
          const scoreB = (playCounts[b.id] ?? 0) * 10 + (lastPlayedAt[b.id] ? 1 : 0);
          if (scoreB !== scoreA) return scoreB - scoreA;
          return (lastPlayedAt[b.id] ?? 0) - (lastPlayedAt[a.id] ?? 0);
        });
      break;
    }

    case 'smart-short-tracks': {
      matched = tracks
        .filter((t) => t.durationSec > 0 && t.durationSec <= settings.shortTrackMaxSec)
        .sort((a, b) => a.durationSec - b.durationSec || a.title.localeCompare(b.title));
      break;
    }

    case 'smart-long-tracks': {
      matched = tracks
        .filter((t) => t.durationSec >= settings.longTrackMinSec)
        .sort((a, b) => b.durationSec - a.durationSec || a.title.localeCompare(b.title));
      break;
    }
  }

  const deduped = dedupeTrackList(matched);
  return {
    ...def,
    trackIds: deduped.map((t) => t.id),
    tracks: deduped,
  };
}

export function evaluateAllSmartPlaylists(
  tracks: Track[],
  context: SmartPlaylistEvaluationContext,
  nowSec = Math.floor(Date.now() / 1000)
): EvaluatedSmartPlaylist[] {
  const trackMap = context.trackMap ?? new Map(tracks.map((t) => [t.id, t]));
  const sharedContext: SmartPlaylistEvaluationContext = { ...context, trackMap };
  return SMART_PLAYLIST_DEFINITIONS.map((def) =>
    evaluateSmartPlaylist(def.id, tracks, sharedContext, nowSec)
  );
}

export function isSmartPlaylistId(id: string | null | undefined): id is SmartPlaylistId {
  return Boolean(id && SMART_PLAYLIST_DEFINITIONS.some((def) => def.id === id));
}
