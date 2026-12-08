import type {
  ListeningEventRecord,
  ListeningStatsState,
  StatsTimeRange,
  Track,
} from '../types/music';

export const EMPTY_LISTENING_STATS: ListeningStatsState = {
  events: [],
  totalListenedSec: 0,
  totalQualifiedPlays: 0,
};

export const MAX_STORED_LISTENING_EVENTS = 2500;

/**
 * Computes minimum accumulated active playback seconds required before a track
 * session qualifies as an intentional play. Prevents immediate skips or
 * accidental play button clicks from skewing statistics.
 */
export function computeQualifiedPlayThresholdSec(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 10;
  }
  if (durationSec <= 8) {
    return Math.max(2, Math.round(durationSec * 0.6));
  }
  return Math.min(30, Math.max(5, Math.round(durationSec * 0.4)));
}

export function sanitizeListeningStatsState(raw: unknown): ListeningStatsState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...EMPTY_LISTENING_STATS, events: [] };
  }
  const obj = raw as Partial<ListeningStatsState>;
  const rawEvents = Array.isArray(obj.events) ? obj.events : [];
  const events: ListeningEventRecord[] = [];
  for (const item of rawEvents) {
    if (!item || typeof item !== 'object') continue;
    const ev = item as Partial<ListeningEventRecord>;
    if (
      typeof ev.id === 'string' &&
      typeof ev.trackId === 'string' &&
      typeof ev.startedAtMs === 'number' &&
      typeof ev.endedAtMs === 'number' &&
      typeof ev.listenedSec === 'number' &&
      Number.isFinite(ev.listenedSec) &&
      ev.listenedSec > 0
    ) {
      events.push({
        id: ev.id,
        trackId: ev.trackId,
        trackTitle: typeof ev.trackTitle === 'string' ? ev.trackTitle : 'Unknown Track',
        artist: typeof ev.artist === 'string' ? ev.artist : 'Unknown Artist',
        album: typeof ev.album === 'string' ? ev.album : 'Unknown Album',
        albumId: typeof ev.albumId === 'string' ? ev.albumId : '',
        startedAtMs: ev.startedAtMs,
        endedAtMs: ev.endedAtMs,
        listenedSec: Math.round(ev.listenedSec * 10) / 10,
        qualifiedPlay: Boolean(ev.qualifiedPlay),
      });
    }
  }
  events.sort((a, b) => b.endedAtMs - a.endedAtMs);
  const trimmed = events.slice(0, MAX_STORED_LISTENING_EVENTS);
  const totalListenedSec = trimmed.reduce((sum, e) => sum + e.listenedSec, 0);
  const totalQualifiedPlays = trimmed.filter((e) => e.qualifiedPlay).length;
  return {
    events: trimmed,
    totalListenedSec: Math.round(totalListenedSec),
    totalQualifiedPlays,
  };
}

export interface ActiveSessionState {
  sessionId: string;
  trackId: string;
  trackTitle: string;
  artist: string;
  album: string;
  albumId: string;
  durationSec: number;
  startedAtMs: number;
  lastProgressTickMs: number;
  accumulatedPlayedSec: number;
  qualifiedCounted: boolean;
}

export interface SessionTickOutcome {
  newlyQualifiedTrack: Track | null;
  flushedEvent: ListeningEventRecord | null;
}

/**
 * Stateful offline playback session tracker that guarantees:
 * 1) Brief accidental taps / rapid skips (< qualified threshold) do NOT increment play counts.
 * 2) Pause/resume keeps the same session without double-counting plays.
 * 3) Accurate listened seconds are recorded only while audio is actively playing.
 */
export class ListeningSessionTracker {
  private active: ActiveSessionState | null = null;

  getActiveSession(): ActiveSessionState | null {
    return this.active ? { ...this.active } : null;
  }

  private finalizeCurrent(nowMs: number): ListeningEventRecord | null {
    const cur = this.active;
    this.active = null;
    if (!cur || cur.accumulatedPlayedSec < 2) {
      return null;
    }
    return {
      id: cur.sessionId,
      trackId: cur.trackId,
      trackTitle: cur.trackTitle,
      artist: cur.artist,
      album: cur.album,
      albumId: cur.albumId,
      startedAtMs: cur.startedAtMs,
      endedAtMs: Math.max(cur.startedAtMs, nowMs),
      listenedSec: Math.round(cur.accumulatedPlayedSec * 10) / 10,
      qualifiedPlay: cur.qualifiedCounted,
    };
  }

  /**
   * Advances active playback tracking.
   * Call on timer/progress ticks (~1s) or track/play-state transitions.
   */
  update(
    track: Track | null,
    isPlaying: boolean,
    nowMs = Date.now()
  ): SessionTickOutcome {
    if (!track) {
      return {
        newlyQualifiedTrack: null,
        flushedEvent: this.finalizeCurrent(nowMs),
      };
    }

    let flushedEvent: ListeningEventRecord | null = null;
    let newlyQualifiedTrack: Track | null = null;

    if (this.active && this.active.trackId !== track.id) {
      flushedEvent = this.finalizeCurrent(nowMs);
    }

    if (!isPlaying) {
      if (this.active) {
        this.active.lastProgressTickMs = 0;
      }
      return { newlyQualifiedTrack, flushedEvent };
    }

    if (!this.active) {
      this.active = {
        sessionId: `ls-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        trackId: track.id,
        trackTitle: track.title,
        artist: track.artist,
        album: track.album,
        albumId: track.albumId,
        durationSec: track.durationSec,
        startedAtMs: nowMs,
        lastProgressTickMs: nowMs,
        accumulatedPlayedSec: 0,
        qualifiedCounted: false,
      };
      return { newlyQualifiedTrack, flushedEvent };
    }

    if (this.active.lastProgressTickMs > 0) {
      const elapsedSec = Math.max(
        0,
        Math.min(5, (nowMs - this.active.lastProgressTickMs) / 1000)
      );
      this.active.accumulatedPlayedSec += elapsedSec;
    }
    this.active.lastProgressTickMs = nowMs;

    const threshold = computeQualifiedPlayThresholdSec(this.active.durationSec);
    if (!this.active.qualifiedCounted && this.active.accumulatedPlayedSec >= threshold) {
      this.active.qualifiedCounted = true;
      newlyQualifiedTrack = track;
    }

    return { newlyQualifiedTrack, flushedEvent };
  }

  flush(nowMs = Date.now()): ListeningEventRecord | null {
    return this.finalizeCurrent(nowMs);
  }
}

export function appendListeningEvent(
  state: ListeningStatsState,
  event: ListeningEventRecord
): ListeningStatsState {
  const nextEvents = [event, ...state.events].slice(0, MAX_STORED_LISTENING_EVENTS);
  return {
    events: nextEvents,
    totalListenedSec: Math.round(
      nextEvents.reduce((sum, e) => sum + e.listenedSec, 0)
    ),
    totalQualifiedPlays: nextEvents.filter((e) => e.qualifiedPlay).length,
  };
}

export interface RankedStatItem {
  key: string;
  label: string;
  subtitle?: string;
  playCount: number;
  listenedSec: number;
  trackId?: string;
  albumId?: string;
  artworkUrl?: string;
}

export interface ActivityBucket {
  key: string;
  label: string;
  listenedSec: number;
  playCount: number;
}

export interface ListeningStatsSummary {
  range: StatsTimeRange;
  totalListenedSec: number;
  totalPlays: number;
  totalSessions: number;
  avgSessionSec: number;
  uniqueTracks: number;
  topTracks: RankedStatItem[];
  topArtists: RankedStatItem[];
  topAlbums: RankedStatItem[];
  recentHistory: ListeningEventRecord[];
  dailyActivity: ActivityBucket[];
  weeklyActivity: ActivityBucket[];
}

function getRangeCutoffMs(range: StatsTimeRange, nowMs: number): number {
  const dayMs = 86_400_000;
  if (range === '7d') return nowMs - 7 * dayMs;
  if (range === '30d') return nowMs - 30 * dayMs;
  if (range === '90d') return nowMs - 90 * dayMs;
  return 0;
}

function toDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toShortDayLabel(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

function toWeekStartMs(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  return d.getTime();
}

export function buildListeningStatsSummary(
  state: ListeningStatsState,
  tracks: Track[],
  range: StatsTimeRange,
  nowMs = Date.now(),
  activeSession?: ActiveSessionState | null
): ListeningStatsSummary {
  const cutoff = getRangeCutoffMs(range, nowMs);
  const combinedEvents = [...state.events];
  if (activeSession && activeSession.accumulatedPlayedSec >= 2) {
    combinedEvents.unshift({
      id: activeSession.sessionId,
      trackId: activeSession.trackId,
      trackTitle: activeSession.trackTitle,
      artist: activeSession.artist,
      album: activeSession.album,
      albumId: activeSession.albumId,
      startedAtMs: activeSession.startedAtMs,
      endedAtMs: nowMs,
      listenedSec: Math.round(activeSession.accumulatedPlayedSec),
      qualifiedPlay: activeSession.qualifiedCounted,
    });
  }

  const filtered = combinedEvents.filter((e) => e.endedAtMs >= cutoff);
  const trackMap = new Map(tracks.map((t) => [t.id, t]));

  let totalListenedSec = 0;
  let totalPlays = 0;
  const uniqueTrackIds = new Set<string>();
  const trackAgg = new Map<string, RankedStatItem>();
  const artistAgg = new Map<string, RankedStatItem>();
  const albumAgg = new Map<string, RankedStatItem>();

  for (const ev of filtered) {
    totalListenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) {
      totalPlays += 1;
    }
    uniqueTrackIds.add(ev.trackId);

    const liveTrack = trackMap.get(ev.trackId);
    const title = liveTrack?.title || ev.trackTitle;
    const artist = liveTrack?.artist || ev.artist;
    const album = liveTrack?.album || ev.album;
    const albumId = liveTrack?.albumId || ev.albumId;
    const artwork = liveTrack?.thumbnailUrl || liveTrack?.artworkUrl || '';

    const tItem = trackAgg.get(ev.trackId) ?? {
      key: ev.trackId,
      label: title,
      subtitle: artist,
      playCount: 0,
      listenedSec: 0,
      trackId: ev.trackId,
      artworkUrl: artwork,
    };
    tItem.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) tItem.playCount += 1;
    if (!tItem.artworkUrl && artwork) tItem.artworkUrl = artwork;
    trackAgg.set(ev.trackId, tItem);

    const artistKey = artist.trim().toLowerCase() || 'unknown artist';
    const arItem = artistAgg.get(artistKey) ?? {
      key: artistKey,
      label: artist,
      playCount: 0,
      listenedSec: 0,
      artworkUrl: artwork,
    };
    arItem.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) arItem.playCount += 1;
    if (!arItem.artworkUrl && artwork) arItem.artworkUrl = artwork;
    artistAgg.set(artistKey, arItem);

    const albKey = albumId || `${album.toLowerCase()}__${artist.toLowerCase()}`;
    const alItem = albumAgg.get(albKey) ?? {
      key: albKey,
      label: album,
      subtitle: artist,
      playCount: 0,
      listenedSec: 0,
      albumId: albumId || undefined,
      artworkUrl: artwork,
    };
    alItem.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) alItem.playCount += 1;
    if (!alItem.artworkUrl && artwork) alItem.artworkUrl = artwork;
    albumAgg.set(albKey, alItem);
  }

  const sortRank = (a: RankedStatItem, b: RankedStatItem) => {
    if (b.playCount !== a.playCount) return b.playCount - a.playCount;
    return b.listenedSec - a.listenedSec;
  };

  // Build 7-day rolling daily activity bars
  const dayBucketsMap = new Map<string, ActivityBucket>();
  const dayCount = range === '7d' ? 7 : 14;
  for (let i = dayCount - 1; i >= 0; i--) {
    const dayMs = nowMs - i * 86_400_000;
    const key = toDayKey(dayMs);
    dayBucketsMap.set(key, {
      key,
      label:
        dayCount <= 7
          ? toShortDayLabel(dayMs)
          : new Date(dayMs).toLocaleDateString('en-US', {
              month: 'numeric',
              day: 'numeric',
            }),
      listenedSec: 0,
      playCount: 0,
    });
  }

  for (const ev of filtered) {
    const dk = toDayKey(ev.endedAtMs);
    const bucket = dayBucketsMap.get(dk);
    if (bucket) {
      bucket.listenedSec += ev.listenedSec;
      if (ev.qualifiedPlay) bucket.playCount += 1;
    }
  }

  // Build weekly activity buckets (last 6 weeks)
  const weekBucketsMap = new Map<number, ActivityBucket>();
  const currentWeekMs = toWeekStartMs(nowMs);
  for (let i = 5; i >= 0; i--) {
    const wMs = currentWeekMs - i * 7 * 86_400_000;
    weekBucketsMap.set(wMs, {
      key: String(wMs),
      label: new Date(wMs).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      }),
      listenedSec: 0,
      playCount: 0,
    });
  }
  for (const ev of filtered) {
    const wMs = toWeekStartMs(ev.endedAtMs);
    const wb = weekBucketsMap.get(wMs);
    if (wb) {
      wb.listenedSec += ev.listenedSec;
      if (ev.qualifiedPlay) wb.playCount += 1;
    }
  }

  const recentHistory = filtered
    .slice()
    .sort((a, b) => b.endedAtMs - a.endedAtMs)
    .slice(0, 60);

  return {
    range,
    totalListenedSec: Math.round(totalListenedSec),
    totalPlays,
    totalSessions: filtered.length,
    avgSessionSec:
      filtered.length > 0 ? Math.round(totalListenedSec / filtered.length) : 0,
    uniqueTracks: uniqueTrackIds.size,
    topTracks: Array.from(trackAgg.values()).sort(sortRank).slice(0, 10),
    topArtists: Array.from(artistAgg.values()).sort(sortRank).slice(0, 10),
    topAlbums: Array.from(albumAgg.values()).sort(sortRank).slice(0, 10),
    recentHistory,
    dailyActivity: Array.from(dayBucketsMap.values()),
    weeklyActivity: Array.from(weekBucketsMap.values()),
  };
}

export function mergeListeningStatsStates(
  existing: ListeningStatsState,
  incoming: ListeningStatsState,
  relinkTrackId: (oldId: string) => string | null
): ListeningStatsState {
  const byId = new Map<string, ListeningEventRecord>();
  for (const ev of existing.events) {
    byId.set(ev.id, ev);
  }
  for (const ev of incoming.events) {
    if (byId.has(ev.id)) continue;
    const mapped = relinkTrackId(ev.trackId);
    byId.set(ev.id, {
      ...ev,
      trackId: mapped ?? ev.trackId,
    });
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => b.endedAtMs - a.endedAtMs)
    .slice(0, MAX_STORED_LISTENING_EVENTS);
  return {
    events: merged,
    totalListenedSec: Math.round(merged.reduce((s, e) => s + e.listenedSec, 0)),
    totalQualifiedPlays: merged.filter((e) => e.qualifiedPlay).length,
  };
}

export function formatListeningDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  if (safe < 60) return `${safe}s`;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}
