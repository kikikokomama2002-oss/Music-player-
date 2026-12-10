import type { ListeningStatsState, Track } from '../types/music';
import { formatTimecode } from './musicLogic';

export type WrappedPeriodMode = 'month' | 'year' | 'all';

export type WrappedSlideId =
  | 'opening'
  | 'rhythm'
  | 'top-artist'
  | 'top-tracks'
  | 'albums-discovery'
  | 'personality'
  | 'share';

export interface WrappedRankedItem {
  id: string;
  title: string;
  subtitle: string;
  artworkUrl?: string;
  plays: number;
  listenedSec: number;
  pctOfTotal: number;
}

export interface WrappedAvailableMonth {
  year: number;
  monthIndex: number;
  label: string;
  shortLabel: string;
  key: string;
}

export interface WrappedAvailablePeriods {
  hasAllTime: boolean;
  years: number[];
  months: WrappedAvailableMonth[];
}

export interface WrappedWeekdayBucket {
  dayIndex: number; // 0 = Mon .. 6 = Sun
  shortLabel: string;
  fullLabel: string;
  sec: number;
  plays: number;
  pct: number;
}

export interface WrappedPeakCalendarDay {
  dayKey: string;
  label: string;
  listenedSec: number;
  plays: number;
}

export interface WrappedMonthlyBreakdownItem {
  key: string;
  label: string;
  shortLabel: string;
  year: number;
  monthIndex: number;
  listenedSec: number;
  plays: number;
}

export interface WrappedGenreStat {
  genre: string;
  listenedSec: number;
  plays: number;
  pct: number;
}

export interface WrappedPersonality {
  id: string;
  archetype: string;
  tagline: string;
  description: string;
  traits: string[];
  evidence: string;
}

export interface CadenceWrappedRecap {
  mode: WrappedPeriodMode;
  year: number | null;
  monthIndex: number | null;
  periodLabel: string;
  periodSubtitle: string;
  hasData: boolean;
  zeroReason: 'no-history' | 'empty-period' | null;
  totalListenedSec: number;
  totalHoursLabel: string;
  qualifiedPlays: number;
  totalSessions: number;
  completionRatePct: number;
  uniqueTracks: number;
  uniqueArtists: number;
  uniqueAlbums: number;
  longestStreakDays: number;
  activeDaysCount: number;
  peakTimeBucket: 'Morning' | 'Afternoon' | 'Evening' | 'Night';
  timeBuckets: {
    label: 'Morning' | 'Afternoon' | 'Evening' | 'Night';
    hoursRange: string;
    sec: number;
    pct: number;
  }[];
  weekdayBreakdown: WrappedWeekdayBucket[];
  mostActiveWeekday: {
    label: string;
    shortLabel: string;
    sec: number;
    pct: number;
  } | null;
  peakCalendarDay: WrappedPeakCalendarDay | null;
  monthlyBreakdown: WrappedMonthlyBreakdownItem[];
  topTracks: WrappedRankedItem[];
  topArtists: WrappedRankedItem[];
  topAlbums: WrappedRankedItem[];
  topGenre: string | null;
  topGenres: WrappedGenreStat[];
  topDiscoveries: WrappedRankedItem[];
  personality: WrappedPersonality | null;
  milestones: string[];
}

const WEEKDAY_META: { shortLabel: string; fullLabel: string }[] = [
  { shortLabel: 'Mon', fullLabel: 'Monday' },
  { shortLabel: 'Tue', fullLabel: 'Tuesday' },
  { shortLabel: 'Wed', fullLabel: 'Wednesday' },
  { shortLabel: 'Thu', fullLabel: 'Thursday' },
  { shortLabel: 'Fri', fullLabel: 'Friday' },
  { shortLabel: 'Sat', fullLabel: 'Saturday' },
  { shortLabel: 'Sun', fullLabel: 'Sunday' },
];

function normalizeDateAddedMs(raw: number | undefined): number {
  if (!raw || !Number.isFinite(raw) || raw <= 0) return 0;
  return raw > 1e11 ? raw : raw * 1000;
}

function toDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatDayKeyLabel(dayKey: string): string {
  const [y, m, day] = dayKey.split('-').map(Number);
  const dt = new Date(y || 1970, (m || 1) - 1, day || 1);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function computeLongestDailyStreak(dayKeys: Set<string>): number {
  if (dayKeys.size === 0) return 0;
  const sortedDays = Array.from(dayKeys)
    .map((k) => {
      const [y, m, d] = k.split('-').map(Number);
      return Date.UTC(y, (m || 1) - 1, d || 1);
    })
    .sort((a, b) => a - b);

  let best = 1;
  let current = 1;
  for (let i = 1; i < sortedDays.length; i++) {
    const diffDays = Math.round((sortedDays[i] - sortedDays[i - 1]) / 86_400_000);
    if (diffDays === 1) {
      current += 1;
      if (current > best) best = current;
    } else if (diffDays > 1) {
      current = 1;
    }
  }
  return best;
}

function getEmptyTimeBuckets(): CadenceWrappedRecap['timeBuckets'] {
  return [
    { label: 'Morning', hoursRange: '5 AM – 12 PM', sec: 0, pct: 0 },
    { label: 'Afternoon', hoursRange: '12 PM – 5 PM', sec: 0, pct: 0 },
    { label: 'Evening', hoursRange: '5 PM – 10 PM', sec: 0, pct: 0 },
    { label: 'Night', hoursRange: '10 PM – 5 AM', sec: 0, pct: 0 },
  ];
}

function getEmptyWeekdayBreakdown(): WrappedWeekdayBucket[] {
  return WEEKDAY_META.map((meta, idx) => ({
    dayIndex: idx,
    shortLabel: meta.shortLabel,
    fullLabel: meta.fullLabel,
    sec: 0,
    plays: 0,
    pct: 0,
  }));
}

/**
 * Computes strictly real, non-empty time windows present in local listening history.
 * Never fabricates empty years or months.
 */
export function getAvailableWrappedPeriods(
  stats: ListeningStatsState
): WrappedAvailablePeriods {
  const validEvents = (stats?.events ?? []).filter(
    (ev) => ev && ev.listenedSec > 0 && Number.isFinite(ev.startedAtMs)
  );
  if (validEvents.length === 0) {
    return { hasAllTime: false, years: [], months: [] };
  }

  const yearSet = new Set<number>();
  const monthMap = new Map<string, WrappedAvailableMonth>();

  for (const ev of validEvents) {
    const dt = new Date(ev.startedAtMs);
    const year = dt.getFullYear();
    const monthIndex = dt.getMonth();
    yearSet.add(year);
    const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    if (!monthMap.has(key)) {
      const ref = new Date(year, monthIndex, 1);
      monthMap.set(key, {
        year,
        monthIndex,
        key,
        label: ref.toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        }),
        shortLabel: ref.toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
        }),
      });
    }
  }

  const years = Array.from(yearSet).sort((a, b) => b - a);
  const months = Array.from(monthMap.values()).sort(
    (a, b) => b.year - a.year || b.monthIndex - a.monthIndex
  );

  return {
    hasAllTime: true,
    years,
    months,
  };
}

function deriveListeningPersonality(params: {
  totalListenedSec: number;
  qualifiedPlays: number;
  completionRatePct: number;
  uniqueTracks: number;
  uniqueArtists: number;
  longestStreakDays: number;
  activeDaysCount: number;
  peakTimeBucket: 'Morning' | 'Afternoon' | 'Evening' | 'Night';
  timeBuckets: CadenceWrappedRecap['timeBuckets'];
  weekdayBreakdown: WrappedWeekdayBucket[];
  topArtists: WrappedRankedItem[];
  topTracks: WrappedRankedItem[];
}): WrappedPersonality {
  const {
    totalListenedSec,
    qualifiedPlays,
    completionRatePct,
    uniqueTracks,
    uniqueArtists,
    longestStreakDays,
    activeDaysCount,
    peakTimeBucket,
    timeBuckets,
    weekdayBreakdown,
    topArtists,
    topTracks,
  } = params;

  const bucketPctMap = new Map(timeBuckets.map((b) => [b.label, b.pct]));
  const morningPct = bucketPctMap.get('Morning') ?? 0;
  const nightPct = bucketPctMap.get('Night') ?? 0;
  const eveningPct = bucketPctMap.get('Evening') ?? 0;

  const weekendPct =
    (weekdayBreakdown[5]?.pct ?? 0) + (weekdayBreakdown[6]?.pct ?? 0);
  const topArtist = topArtists[0];
  const topTrack = topTracks[0];
  const topArtistShare = topArtist?.pctOfTotal ?? 0;
  const topTrackShare =
    qualifiedPlays > 0 && topTrack
      ? Math.round((topTrack.plays / qualifiedPlays) * 100)
      : 0;

  const peakLabelPct = bucketPctMap.get(peakTimeBucket) ?? 0;
  const commonTraits: string[] = [
    `${peakTimeBucket} Peak · ${peakLabelPct}%`,
    `${completionRatePct}% Full Plays`,
    `${uniqueArtists} ${uniqueArtists === 1 ? 'Artist' : 'Artists'}`,
  ];

  if (nightPct >= 36 && peakTimeBucket === 'Night') {
    return {
      id: 'nocturnal-curator',
      archetype: 'Nocturnal Soundscape',
      tagline: 'Your queue comes alive after dark.',
      description:
        'You gravitate toward quiet, late-evening playback sessions when the rest of the day winds down.',
      traits: [`After Dark · ${nightPct}%`, `${completionRatePct}% Completed`, `${uniqueTracks} Tracks`],
      evidence: `${nightPct}% of your listening time happened between 10 PM and 5 AM across ${activeDaysCount} active days.`,
    };
  }

  if (morningPct >= 36 && peakTimeBucket === 'Morning') {
    return {
      id: 'dawn-ritualist',
      archetype: 'Morning Ritualist',
      tagline: 'Music is how you open every day.',
      description:
        'You lean into offline audio early in the morning, setting your pace before noon.',
      traits: [`Morning Hours · ${morningPct}%`, `${longestStreakDays}d Best Streak`, `${uniqueArtists} Artists`],
      evidence: `${morningPct}% of your playback took place between 5 AM and 12 PM.`,
    };
  }

  if (weekendPct >= 48 && activeDaysCount >= 2) {
    return {
      id: 'weekend-immersive',
      archetype: 'Weekend Immersionist',
      tagline: 'Saturdays and Sundays carry your longest sessions.',
      description:
        'You save deep library dives and uninterrupted sessions for open weekend hours.',
      traits: [`Weekend Share · ${weekendPct}%`, `${completionRatePct}% Completed`, `${uniqueTracks} Tracks`],
      evidence: `${weekendPct}% of your total listening time occurred on Saturdays and Sundays.`,
    };
  }

  if (topArtist && topArtistShare >= 38 && qualifiedPlays >= 4) {
    return {
      id: 'deep-devotee',
      archetype: 'Catalog Devotee',
      tagline: `Anchored around ${topArtist.title}.`,
      description:
        'Rather than bouncing lightly across dozens of random tracks, you spend sustained hours deep inside your favorite catalog.',
      traits: [`#1 Artist · ${topArtistShare}%`, `${topArtist.plays} Plays`, `${completionRatePct}% Full Plays`],
      evidence: `${topArtist.title} accounted for ${topArtistShare}% (${formatTimecode(
        topArtist.listenedSec
      )}) of your listening time.`,
    };
  }

  if (uniqueArtists >= 8 && uniqueTracks >= 12) {
    return {
      id: 'sound-explorer',
      archetype: 'Vault Explorer',
      tagline: 'Restless curiosity across your local collection.',
      description:
        'You move widely across artists and albums, treating your offline library as an active crate to dig through.',
      traits: [`${uniqueArtists} Artists`, `${uniqueTracks} Tracks`, `${completionRatePct}% Completed`],
      evidence: `You spun ${uniqueTracks} unique tracks across ${uniqueArtists} different artists in this window.`,
    };
  }

  if (longestStreakDays >= 4) {
    return {
      id: 'streak-architect',
      archetype: 'Daily Architect',
      tagline: 'Steady playback habits built day after day.',
      description:
        'Your listening isn’t confined to occasional bursts—you return to your library with rare consistency.',
      traits: [`${longestStreakDays}-Day Streak`, `${activeDaysCount} Active Days`, `${peakTimeBucket} Peak`],
      evidence: `You maintained a ${longestStreakDays}-day consecutive listening streak across ${activeDaysCount} total active days.`,
    };
  }

  if (topTrack && topTrack.plays >= 3 && topTrackShare >= 22) {
    return {
      id: 'loop-connoisseur',
      archetype: 'Heavy Rotation',
      tagline: 'When a track clicks, you let it run.',
      description:
        'You keep signature favorites close and aren’t shy about spinning the right song again right away.',
      traits: [`Top Track · ${topTrack.plays}x`, `${topTrackShare}% of Plays`, `${peakTimeBucket} Peak`],
      evidence: `"${topTrack.title}" led your rotation with ${topTrack.plays} qualified plays.`,
    };
  }

  if (eveningPct >= 36 && peakTimeBucket === 'Evening') {
    return {
      id: 'golden-hour-listener',
      archetype: 'Evening Unwinder',
      tagline: 'Golden-hour listening is your anchor.',
      description:
        'You hit play most consistently between 5 PM and 10 PM, closing out your schedule with curated tracks.',
      traits: [`Evening Share · ${eveningPct}%`, `${completionRatePct}% Completed`, `${uniqueArtists} Artists`],
      evidence: `${eveningPct}% of your playback landed in the 5 PM – 10 PM evening window.`,
    };
  }

  return {
    id: 'intentional-listener',
    archetype: 'Intentional Listener',
    tagline: 'Focused, distraction-free offline playback.',
    description:
      'Every session in your stats comes from genuine listening on your device—no cloud noise or idle background fluff.',
    traits: commonTraits,
    evidence: `${formatTimecode(totalListenedSec)} active audio across ${activeDaysCount} ${
      activeDaysCount === 1 ? 'day' : 'days'
    } and ${uniqueTracks} tracks.`,
  };
}

export function buildCadenceWrappedRecap(
  stats: ListeningStatsState,
  tracks: Track[],
  opts: {
    mode: WrappedPeriodMode;
    year?: number;
    monthIndex?: number; // 0..11
  } = { mode: 'year' },
  nowMs = Date.now()
): CadenceWrappedRecap {
  const now = new Date(nowMs);
  const targetYear = opts.mode === 'all' ? null : opts.year ?? now.getFullYear();
  const targetMonth = opts.mode === 'month' ? opts.monthIndex ?? now.getMonth() : null;

  const periodLabel =
    opts.mode === 'month' && targetYear !== null && targetMonth !== null
      ? new Date(targetYear, targetMonth, 1).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        })
      : opts.mode === 'year' && targetYear !== null
      ? `${targetYear} Listening Recap`
      : 'All-Time Listening Recap';

  const periodSubtitle =
    opts.mode === 'month' && targetYear !== null && targetMonth !== null
      ? new Date(targetYear, targetMonth, 1).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        })
      : opts.mode === 'year' && targetYear !== null
      ? `Calendar Year ${targetYear}`
      : 'Full Local Device History';

  const allValidEvents = (stats?.events ?? []).filter(
    (ev) => ev && ev.listenedSec > 0 && Number.isFinite(ev.startedAtMs)
  );

  const events = allValidEvents.filter((ev) => {
    if (opts.mode === 'all') return true;
    const d = new Date(ev.startedAtMs);
    if (opts.mode === 'year') return d.getFullYear() === targetYear;
    return d.getFullYear() === targetYear && d.getMonth() === targetMonth;
  });

  if (events.length === 0) {
    return {
      mode: opts.mode,
      year: targetYear,
      monthIndex: targetMonth,
      periodLabel,
      periodSubtitle,
      hasData: false,
      zeroReason: allValidEvents.length > 0 ? 'empty-period' : 'no-history',
      totalListenedSec: 0,
      totalHoursLabel: '0.0 hrs',
      qualifiedPlays: 0,
      totalSessions: 0,
      completionRatePct: 0,
      uniqueTracks: 0,
      uniqueArtists: 0,
      uniqueAlbums: 0,
      longestStreakDays: 0,
      activeDaysCount: 0,
      peakTimeBucket: 'Evening',
      timeBuckets: getEmptyTimeBuckets(),
      weekdayBreakdown: getEmptyWeekdayBreakdown(),
      mostActiveWeekday: null,
      peakCalendarDay: null,
      monthlyBreakdown: [],
      topTracks: [],
      topArtists: [],
      topAlbums: [],
      topGenre: null,
      topGenres: [],
      topDiscoveries: [],
      personality: null,
      milestones: [],
    };
  }

  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const trackAgg = new Map<string, WrappedRankedItem>();
  const artistAgg = new Map<string, WrappedRankedItem>();
  const albumAgg = new Map<string, WrappedRankedItem>();
  const genreAgg = new Map<string, { listenedSec: number; plays: number }>();
  const activeDays = new Set<string>();
  const dayAgg = new Map<string, { listenedSec: number; plays: number }>();
  const monthAgg = new Map<string, WrappedMonthlyBreakdownItem>();
  const uniqueTrackIds = new Set<string>();
  const uniqueArtistsSet = new Set<string>();
  const uniqueAlbumsSet = new Set<string>();

  const bucketSec = {
    Morning: 0,
    Afternoon: 0,
    Evening: 0,
    Night: 0,
  };
  const weekdayBuckets = getEmptyWeekdayBreakdown();

  let totalListenedSec = 0;
  let qualifiedPlays = 0;

  for (const ev of events) {
    totalListenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) qualifiedPlays += 1;

    const liveTrack = trackMap.get(ev.trackId);
    const artistName = liveTrack?.artist || ev.artist || 'Unknown Artist';
    const albumName = liveTrack?.album || ev.album || 'Unknown Album';
    const albKey = liveTrack?.albumId || ev.albumId || `${albumName}::${artistName}`;

    uniqueTrackIds.add(ev.trackId);
    uniqueArtistsSet.add(artistName);
    uniqueAlbumsSet.add(albKey);

    const dayKey = toDayKey(ev.startedAtMs);
    activeDays.add(dayKey);
    const dEntry = dayAgg.get(dayKey) ?? { listenedSec: 0, plays: 0 };
    dEntry.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) dEntry.plays += 1;
    dayAgg.set(dayKey, dEntry);

    const dt = new Date(ev.startedAtMs);
    const hr = dt.getHours();
    if (hr >= 5 && hr < 12) bucketSec.Morning += ev.listenedSec;
    else if (hr >= 12 && hr < 17) bucketSec.Afternoon += ev.listenedSec;
    else if (hr >= 17 && hr < 22) bucketSec.Evening += ev.listenedSec;
    else bucketSec.Night += ev.listenedSec;

    // JS getDay(): 0 = Sun..6 = Sat -> convert to 0 = Mon..6 = Sun
    const monIdx = (dt.getDay() + 6) % 7;
    weekdayBuckets[monIdx].sec += ev.listenedSec;
    if (ev.qualifiedPlay) weekdayBuckets[monIdx].plays += 1;

    // Month aggregation
    const yr = dt.getFullYear();
    const mo = dt.getMonth();
    const moKey = `${yr}-${String(mo + 1).padStart(2, '0')}`;
    const mEntry = monthAgg.get(moKey) ?? {
      key: moKey,
      label: new Date(yr, mo, 1).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      }),
      shortLabel: new Date(yr, mo, 1).toLocaleDateString('en-US', {
        month: 'short',
      }),
      year: yr,
      monthIndex: mo,
      listenedSec: 0,
      plays: 0,
    };
    mEntry.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) mEntry.plays += 1;
    monthAgg.set(moKey, mEntry);

    // Strictly real genres from library tracks (never fabricated)
    const rawGenre = liveTrack?.genre?.trim();
    if (rawGenre) {
      const gEntry = genreAgg.get(rawGenre) ?? { listenedSec: 0, plays: 0 };
      gEntry.listenedSec += ev.listenedSec;
      if (ev.qualifiedPlay) gEntry.plays += 1;
      genreAgg.set(rawGenre, gEntry);
    }

    const tItem = trackAgg.get(ev.trackId) ?? {
      id: ev.trackId,
      title: liveTrack?.title || ev.trackTitle || 'Unknown Track',
      subtitle: artistName,
      artworkUrl: liveTrack?.artworkUrl || '',
      plays: 0,
      listenedSec: 0,
      pctOfTotal: 0,
    };
    tItem.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) tItem.plays += 1;
    if (!tItem.artworkUrl && liveTrack?.artworkUrl) {
      tItem.artworkUrl = liveTrack.artworkUrl;
    }
    trackAgg.set(ev.trackId, tItem);

    const aItem = artistAgg.get(artistName) ?? {
      id: artistName,
      title: artistName,
      subtitle: 'Artist',
      artworkUrl: liveTrack?.artworkUrl || '',
      plays: 0,
      listenedSec: 0,
      pctOfTotal: 0,
    };
    aItem.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) aItem.plays += 1;
    if (!aItem.artworkUrl && liveTrack?.artworkUrl) {
      aItem.artworkUrl = liveTrack.artworkUrl;
    }
    artistAgg.set(artistName, aItem);

    const albItem = albumAgg.get(albKey) ?? {
      id: albKey,
      title: albumName,
      subtitle: artistName,
      artworkUrl: liveTrack?.artworkUrl || '',
      plays: 0,
      listenedSec: 0,
      pctOfTotal: 0,
    };
    albItem.listenedSec += ev.listenedSec;
    if (ev.qualifiedPlay) albItem.plays += 1;
    if (!albItem.artworkUrl && liveTrack?.artworkUrl) {
      albItem.artworkUrl = liveTrack.artworkUrl;
    }
    albumAgg.set(albKey, albItem);
  }

  const safeTotalSec = Math.max(1, totalListenedSec);
  const withPct = (item: WrappedRankedItem): WrappedRankedItem => ({
    ...item,
    listenedSec: Math.round(item.listenedSec),
    pctOfTotal: Math.round((item.listenedSec / safeTotalSec) * 100),
  });

  const rankSort = (a: WrappedRankedItem, b: WrappedRankedItem) =>
    b.plays - a.plays || b.listenedSec - a.listenedSec;

  const topTracks = Array.from(trackAgg.values())
    .sort(rankSort)
    .slice(0, 5)
    .map(withPct);
  const topArtists = Array.from(artistAgg.values())
    .sort(rankSort)
    .slice(0, 5)
    .map(withPct);
  const topAlbums = Array.from(albumAgg.values())
    .sort(rankSort)
    .slice(0, 5)
    .map(withPct);

  const timeBuckets: CadenceWrappedRecap['timeBuckets'] = [
    {
      label: 'Morning',
      hoursRange: '5 AM – 12 PM',
      sec: Math.round(bucketSec.Morning),
      pct: Math.round((bucketSec.Morning / safeTotalSec) * 100),
    },
    {
      label: 'Afternoon',
      hoursRange: '12 PM – 5 PM',
      sec: Math.round(bucketSec.Afternoon),
      pct: Math.round((bucketSec.Afternoon / safeTotalSec) * 100),
    },
    {
      label: 'Evening',
      hoursRange: '5 PM – 10 PM',
      sec: Math.round(bucketSec.Evening),
      pct: Math.round((bucketSec.Evening / safeTotalSec) * 100),
    },
    {
      label: 'Night',
      hoursRange: '10 PM – 5 AM',
      sec: Math.round(bucketSec.Night),
      pct: Math.round((bucketSec.Night / safeTotalSec) * 100),
    },
  ];

  const peakBucket =
    [...timeBuckets].sort((a, b) => b.sec - a.sec)[0]?.label ?? 'Evening';

  const weekdayBreakdown: WrappedWeekdayBucket[] = weekdayBuckets.map((wb) => ({
    ...wb,
    sec: Math.round(wb.sec),
    pct: Math.round((wb.sec / safeTotalSec) * 100),
  }));
  const sortedWeekdays = [...weekdayBreakdown].sort(
    (a, b) => b.sec - a.sec || b.plays - a.plays
  );
  const bestWeekday = sortedWeekdays[0];
  const mostActiveWeekday =
    bestWeekday && bestWeekday.sec > 0
      ? {
          label: bestWeekday.fullLabel,
          shortLabel: bestWeekday.shortLabel,
          sec: bestWeekday.sec,
          pct: bestWeekday.pct,
        }
      : null;

  const peakDayEntry = Array.from(dayAgg.entries()).sort(
    (a, b) => b[1].listenedSec - a[1].listenedSec || b[1].plays - a[1].plays
  )[0];
  const peakCalendarDay: WrappedPeakCalendarDay | null = peakDayEntry
    ? {
        dayKey: peakDayEntry[0],
        label: formatDayKeyLabel(peakDayEntry[0]),
        listenedSec: Math.round(peakDayEntry[1].listenedSec),
        plays: peakDayEntry[1].plays,
      }
    : null;

  const monthlyBreakdown = Array.from(monthAgg.values())
    .sort((a, b) => a.year - b.year || a.monthIndex - b.monthIndex)
    .map((m) => ({
      ...m,
      listenedSec: Math.round(m.listenedSec),
    }));

  const topGenres: WrappedGenreStat[] = Array.from(genreAgg.entries())
    .sort((a, b) => b[1].listenedSec - a[1].listenedSec || b[1].plays - a[1].plays)
    .slice(0, 5)
    .map(([genre, gData]) => ({
      genre,
      listenedSec: Math.round(gData.listenedSec),
      plays: gData.plays,
      pct: Math.round((gData.listenedSec / safeTotalSec) * 100),
    }));
  const topGenre = topGenres[0]?.genre ?? null;

  // Discoveries: played tracks added within the active window (or any real dateAdded for 'all')
  let windowStartMs = 0;
  let windowEndMs = Number.POSITIVE_INFINITY;
  if (opts.mode === 'year' && targetYear !== null) {
    windowStartMs = new Date(targetYear, 0, 1).getTime();
    windowEndMs = new Date(targetYear + 1, 0, 1).getTime();
  } else if (
    opts.mode === 'month' &&
    targetYear !== null &&
    targetMonth !== null
  ) {
    windowStartMs = new Date(targetYear, targetMonth, 1).getTime();
    windowEndMs = new Date(targetYear, targetMonth + 1, 1).getTime();
  }

  const topDiscoveries: WrappedRankedItem[] = Array.from(trackAgg.values())
    .filter((item) => {
      const live = trackMap.get(item.id);
      if (!live) return false;
      const addedMs = normalizeDateAddedMs(live.dateAdded);
      if (addedMs <= 0) return false;
      if (opts.mode === 'all') return item.plays > 0;
      return addedMs >= windowStartMs && addedMs < windowEndMs;
    })
    .sort(rankSort)
    .slice(0, 4)
    .map(withPct);

  const longestStreakDays = computeLongestDailyStreak(activeDays);
  const roundedTotalSec = Math.round(totalListenedSec);
  const hours = roundedTotalSec / 3600;
  const totalSessions = events.length;
  const completionRatePct =
    totalSessions > 0 ? Math.round((qualifiedPlays / totalSessions) * 100) : 0;

  const milestones: string[] = [];
  if (hours >= 10) milestones.push(`${Math.floor(hours)}+ Hours Offline`);
  else if (roundedTotalSec >= 1800) {
    milestones.push(`${Math.round(roundedTotalSec / 60)} Mins Tuned In`);
  }
  if (longestStreakDays >= 3) {
    milestones.push(`${longestStreakDays}-Day Listening Streak`);
  }
  if (uniqueArtistsSet.size >= 5) {
    milestones.push(`${uniqueArtistsSet.size} Artists Explored`);
  }
  if (qualifiedPlays >= 25) {
    milestones.push(`${qualifiedPlays} Completed Plays`);
  }
  if (completionRatePct >= 80 && totalSessions >= 5) {
    milestones.push(`${completionRatePct}% Session Completion`);
  }

  const personality = deriveListeningPersonality({
    totalListenedSec: roundedTotalSec,
    qualifiedPlays,
    completionRatePct,
    uniqueTracks: uniqueTrackIds.size,
    uniqueArtists: uniqueArtistsSet.size,
    longestStreakDays,
    activeDaysCount: activeDays.size,
    peakTimeBucket: peakBucket,
    timeBuckets,
    weekdayBreakdown,
    topArtists,
    topTracks,
  });

  return {
    mode: opts.mode,
    year: targetYear,
    monthIndex: targetMonth,
    periodLabel,
    periodSubtitle,
    hasData: true,
    zeroReason: null,
    totalListenedSec: roundedTotalSec,
    totalHoursLabel:
      hours >= 1
        ? `${hours.toFixed(1)} hrs`
        : `${Math.max(1, Math.round(roundedTotalSec / 60))} min`,
    qualifiedPlays,
    totalSessions,
    completionRatePct,
    uniqueTracks: uniqueTrackIds.size,
    uniqueArtists: uniqueArtistsSet.size,
    uniqueAlbums: uniqueAlbumsSet.size,
    longestStreakDays,
    activeDaysCount: activeDays.size,
    peakTimeBucket: peakBucket,
    timeBuckets,
    weekdayBreakdown,
    mostActiveWeekday,
    peakCalendarDay,
    monthlyBreakdown,
    topTracks,
    topArtists,
    topAlbums,
    topGenre,
    topGenres,
    topDiscoveries,
    personality,
    milestones,
  };
}

export function getAvailableWrappedSlides(
  recap: CadenceWrappedRecap
): WrappedSlideId[] {
  if (!recap.hasData) return [];
  const slides: WrappedSlideId[] = ['opening', 'rhythm'];
  if (recap.topArtists.length > 0) slides.push('top-artist');
  if (recap.topTracks.length > 0) slides.push('top-tracks');
  if (
    recap.topAlbums.length > 0 ||
    recap.topGenres.length > 0 ||
    recap.topDiscoveries.length > 0
  ) {
    slides.push('albums-discovery');
  }
  if (recap.personality) slides.push('personality');
  slides.push('share');
  return slides;
}

export function formatWrappedShareText(recap: CadenceWrappedRecap): string {
  if (!recap.hasData) {
    return `Cadence Wrapped — ${recap.periodLabel}\nNo recorded offline sessions for this window yet.`;
  }

  const lines: string[] = [
    `Cadence Wrapped — ${recap.periodLabel}`,
    `${recap.totalHoursLabel} listened · ${recap.qualifiedPlays} completed plays · ${recap.uniqueTracks} tracks · ${recap.uniqueArtists} artists`,
  ];

  if (recap.topArtists[0]) {
    const a = recap.topArtists[0];
    lines.push(`#1 Artist: ${a.title} (${a.plays} plays · ${formatTimecode(a.listenedSec)})`);
  }
  if (recap.topTracks[0]) {
    const t = recap.topTracks[0];
    lines.push(`#1 Track: ${t.title} — ${t.subtitle} (${t.plays} plays)`);
  }
  if (recap.topAlbums[0]) {
    const alb = recap.topAlbums[0];
    lines.push(`#1 Album: ${alb.title} — ${alb.subtitle}`);
  }
  if (recap.topGenre) {
    lines.push(`Top Genre: ${recap.topGenre}`);
  }
  if (recap.personality) {
    lines.push(`Listening Archetype: ${recap.personality.archetype}`);
  }
  lines.push(`Peak Window: ${recap.peakTimeBucket} · Best Streak: ${recap.longestStreakDays}d`);
  lines.push('Computed 100% offline in Cadence Studio');
  return lines.join('\n');
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function clipTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let truncated = rest;
        while (
          truncated.length > 3 &&
          ctx.measureText(`${truncated}…`).width > maxWidth
        ) {
          truncated = truncated.slice(0, -1);
        }
        lines.push(truncated.length < rest.length ? `${truncated}…` : truncated);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

const SLIDE_PALETTES: Record<
  WrappedSlideId,
  { bgTop: string; bgMid: string; bgBottom: string; glowHex: string }
> = {
  opening: {
    bgTop: '#0E1018',
    bgMid: '#141B29',
    bgBottom: '#08090D',
    glowHex: '#0D9488',
  },
  rhythm: {
    bgTop: '#130F1E',
    bgMid: '#1C152E',
    bgBottom: '#09080E',
    glowHex: '#8B5CF6',
  },
  'top-artist': {
    bgTop: '#1A0F14',
    bgMid: '#28141C',
    bgBottom: '#0A080B',
    glowHex: '#F43F5E',
  },
  'top-tracks': {
    bgTop: '#0B1618',
    bgMid: '#112529',
    bgBottom: '#070B0D',
    glowHex: '#06B6D4',
  },
  'albums-discovery': {
    bgTop: '#17120C',
    bgMid: '#251B10',
    bgBottom: '#0B0907',
    glowHex: '#F59E0B',
  },
  personality: {
    bgTop: '#0D1712',
    bgMid: '#12271D',
    bgBottom: '#070B09',
    glowHex: '#10B981',
  },
  share: {
    bgTop: '#0D0E12',
    bgMid: '#151722',
    bgBottom: '#08090C',
    glowHex: '#0D9488',
  },
};

/**
 * Renders a share-ready 1080x1350 slide poster PNG onto an HTML5 Canvas
 * customized for the selected story chapter using only real local statistics.
 */
export function renderWrappedSlideCardToCanvas(
  canvas: HTMLCanvasElement,
  recap: CadenceWrappedRecap,
  slideId: WrappedSlideId,
  accentHex = '#0D9488'
): void {
  const width = 1080;
  const height = 1350;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const palette = SLIDE_PALETTES[slideId] ?? SLIDE_PALETTES.share;
  const highlightHex = slideId === 'share' ? accentHex : palette.glowHex;

  // Multi-stop dark gradient background
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(0.52, palette.bgMid);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft ambient glow orbs
  const orb1 = ctx.createRadialGradient(840, 210, 40, 840, 210, 560);
  orb1.addColorStop(0, `${highlightHex}60`);
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(210, 1120, 30, 210, 1120, 440);
  orb2.addColorStop(0, `${accentHex}38`);
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  // Outer editorial hairline frame
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, 48, 48, width - 96, height - 96, 36);
  ctx.stroke();

  // Header eyecatch
  ctx.fillStyle = highlightHex;
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('CADENCE STUDIO · WRAPPED', 96, 124);

  ctx.fillStyle = '#A1A1B2';
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(recap.periodSubtitle.toUpperCase(), width - 96, 124);
  ctx.textAlign = 'left';

  if (slideId === 'opening') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 62px system-ui, -apple-system, sans-serif';
    ctx.fillText(recap.periodLabel, 96, 214);

    ctx.fillStyle = '#A1A1B2';
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    ctx.fillText('TOTAL OFFLINE LISTENING TIME', 96, 340);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 128px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(recap.totalHoursLabel, 96, 474);

    ctx.fillStyle = highlightHex;
    ctx.font = '600 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${recap.activeDaysCount} active days · ${recap.completionRatePct}% session completion`,
      96,
      542
    );

    const gridCards = [
      { label: 'COMPLETED PLAYS', val: String(recap.qualifiedPlays) },
      { label: 'UNIQUE TRACKS', val: String(recap.uniqueTracks) },
      { label: 'ARTISTS HEARD', val: String(recap.uniqueArtists) },
      { label: 'BEST STREAK', val: `${recap.longestStreakDays} days` },
    ];
    gridCards.forEach((card, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = 96 + col * 456;
      const cy = 630 + row * 240;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      drawRoundedRectPath(ctx, cx, cy, 432, 210, 26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#9A9AA8';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(card.label, cx + 36, cy + 62);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 64px ui-monospace, monospace';
      ctx.fillText(card.val, cx + 36, cy + 150);
    });
  } else if (slideId === 'rhythm') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 60px system-ui, sans-serif';
    ctx.fillText('Your Listening Rhythm', 96, 212);

    ctx.fillStyle = highlightHex;
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText(
      `Peak Window: ${recap.peakTimeBucket}${
        recap.mostActiveWeekday ? ` · Favorite Day: ${recap.mostActiveWeekday.label}` : ''
      }`,
      96,
      270
    );

    // Time buckets bars
    recap.timeBuckets.forEach((b, i) => {
      const y = 356 + i * 116;
      ctx.fillStyle = '#F4F4F7';
      ctx.font = '600 30px system-ui, sans-serif';
      ctx.fillText(`${b.label} (${b.hoursRange})`, 96, y);

      ctx.fillStyle = b.label === recap.peakTimeBucket ? highlightHex : '#A1A1B2';
      ctx.font = '700 30px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${b.pct}%`, width - 96, y);
      ctx.textAlign = 'left';

      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      drawRoundedRectPath(ctx, 96, y + 22, width - 192, 26, 13);
      ctx.fill();

      const fillW = Math.max(b.pct > 0 ? 28 : 0, ((width - 192) * b.pct) / 100);
      if (fillW > 0) {
        ctx.fillStyle =
          b.label === recap.peakTimeBucket ? highlightHex : 'rgba(255,255,255,0.45)';
        drawRoundedRectPath(ctx, 96, y + 22, fillW, 26, 13);
        ctx.fill();
      }
    });

    // Weekday bars
    ctx.fillStyle = '#9A9AA8';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('WEEKLY CADENCE', 96, 865);

    const maxDaySec = Math.max(1, ...recap.weekdayBreakdown.map((d) => d.sec));
    recap.weekdayBreakdown.forEach((d, idx) => {
      const bx = 96 + idx * 128;
      const maxBarH = 190;
      const barH = d.sec > 0 ? Math.max(18, (d.sec / maxDaySec) * maxBarH) : 10;
      const isTop = recap.mostActiveWeekday?.shortLabel === d.shortLabel;
      ctx.fillStyle = isTop ? highlightHex : 'rgba(255,255,255,0.34)';
      drawRoundedRectPath(ctx, bx + 18, 1105 - barH, 72, barH, 14);
      ctx.fill();

      ctx.fillStyle = '#D4D4DF';
      ctx.font = '600 24px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(d.shortLabel, bx + 54, 1146);
      ctx.textAlign = 'left';
    });
  } else if (slideId === 'top-artist') {
    const hero = recap.topArtists[0];
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 58px system-ui, sans-serif';
    ctx.fillText('Your #1 Artist', 96, 212);

    if (hero) {
      ctx.fillStyle = highlightHex;
      ctx.font = '800 84px system-ui, sans-serif';
      const heroLines = clipTextLines(ctx, hero.title, width - 192, 2);
      heroLines.forEach((line, idx) => {
        ctx.fillText(line, 96, 336 + idx * 96);
      });

      const statsY = 360 + heroLines.length * 96;
      ctx.fillStyle = '#E4E4EE';
      ctx.font = '600 34px ui-monospace, monospace';
      ctx.fillText(
        `${hero.plays} completed plays · ${formatTimecode(hero.listenedSec)} · ${hero.pctOfTotal}% of listening`,
        96,
        statsY
      );
    }

    if (recap.topArtists.length > 1) {
      ctx.fillStyle = '#9A9AA8';
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText('ALSO IN YOUR TOP ROTATION', 96, 650);

      recap.topArtists.slice(1, 5).forEach((art, idx) => {
        const y = 730 + idx * 112;
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        drawRoundedRectPath(ctx, 96, y - 54, width - 192, 88, 20);
        ctx.fill();

        ctx.fillStyle = highlightHex;
        ctx.font = '700 32px ui-monospace, monospace';
        ctx.fillText(`0${idx + 2}`, 128, y);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 34px system-ui, sans-serif';
        ctx.fillText(art.title.slice(0, 26), 210, y);

        ctx.fillStyle = '#A1A1B2';
        ctx.font = '600 26px ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${art.plays} plays · ${formatTimecode(art.listenedSec)}`, width - 128, y);
        ctx.textAlign = 'left';
      });
    }
  } else if (slideId === 'top-tracks') {
    const hero = recap.topTracks[0];
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 58px system-ui, sans-serif';
    ctx.fillText('Your Soundtrack', 96, 212);

    if (hero) {
      ctx.fillStyle = highlightHex;
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText('#1 MOST PLAYED TRACK', 96, 290);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 58px system-ui, sans-serif';
      const titleLines = clipTextLines(ctx, hero.title, width - 192, 2);
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, 96, 362 + idx * 70);
      });

      ctx.fillStyle = '#A1A1B2';
      ctx.font = '500 30px system-ui, sans-serif';
      ctx.fillText(
        `${hero.subtitle.slice(0, 36)} · ${hero.plays} plays · ${formatTimecode(hero.listenedSec)}`,
        96,
        388 + titleLines.length * 70
      );
    }

    ctx.fillStyle = '#9A9AA8';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('TOP 5 TRACKS', 96, 600);

    recap.topTracks.slice(0, 5).forEach((trk, idx) => {
      const y = 678 + idx * 108;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      drawRoundedRectPath(ctx, 96, y - 56, width - 192, 90, 20);
      ctx.fill();

      ctx.fillStyle = highlightHex;
      ctx.font = '700 32px ui-monospace, monospace';
      ctx.fillText(`0${idx + 1}`, 128, y - 2);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 30px system-ui, sans-serif';
      ctx.fillText(trk.title.slice(0, 30), 206, y - 10);

      ctx.fillStyle = '#9A9AA8';
      ctx.font = '500 22px system-ui, sans-serif';
      ctx.fillText(trk.subtitle.slice(0, 36), 206, y + 22);

      ctx.fillStyle = '#E4E4EE';
      ctx.font = '700 26px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${trk.plays}x`, width - 128, y - 2);
      ctx.textAlign = 'left';
    });
  } else if (slideId === 'albums-discovery') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 56px system-ui, sans-serif';
    ctx.fillText('Albums & Collection', 96, 212);

    ctx.fillStyle = '#9A9AA8';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('TOP ALBUMS', 96, 304);

    recap.topAlbums.slice(0, 4).forEach((alb, idx) => {
      const y = 382 + idx * 120;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      drawRoundedRectPath(ctx, 96, y - 58, width - 192, 98, 22);
      ctx.fill();

      ctx.fillStyle = highlightHex;
      ctx.font = '700 34px ui-monospace, monospace';
      ctx.fillText(`#${idx + 1}`, 128, y - 4);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 32px system-ui, sans-serif';
      ctx.fillText(alb.title.slice(0, 28), 208, y - 14);

      ctx.fillStyle = '#9A9AA8';
      ctx.font = '500 24px system-ui, sans-serif';
      ctx.fillText(alb.subtitle.slice(0, 34), 208, y + 22);

      ctx.fillStyle = '#E4E4EE';
      ctx.font = '600 26px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${alb.plays} plays`, width - 128, y);
      ctx.textAlign = 'left';
    });

    if (recap.topGenres.length > 0) {
      ctx.fillStyle = '#9A9AA8';
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText('TAGGED GENRES', 96, 910);

      recap.topGenres.slice(0, 3).forEach((g, idx) => {
        const y = 966 + idx * 64;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 30px system-ui, sans-serif';
        ctx.fillText(g.genre.slice(0, 28), 96, y);

        ctx.fillStyle = highlightHex;
        ctx.font = '700 28px ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${g.pct}%`, width - 96, y);
        ctx.textAlign = 'left';
      });
    } else if (recap.topDiscoveries.length > 0) {
      ctx.fillStyle = '#9A9AA8';
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText('LIBRARY ADDITIONS PLAYED', 96, 910);

      recap.topDiscoveries.slice(0, 3).forEach((d, idx) => {
        const y = 966 + idx * 64;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 30px system-ui, sans-serif';
        ctx.fillText(`${d.title.slice(0, 28)} — ${d.subtitle.slice(0, 18)}`, 96, y);

        ctx.fillStyle = highlightHex;
        ctx.font = '700 28px ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${d.plays}x`, width - 96, y);
        ctx.textAlign = 'left';
      });
    }
  } else if (slideId === 'personality' && recap.personality) {
    ctx.fillStyle = highlightHex;
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText('LISTENING ARCHETYPE', 96, 260);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 84px system-ui, sans-serif';
    const archLines = clipTextLines(ctx, recap.personality.archetype, width - 192, 2);
    archLines.forEach((line, idx) => {
      ctx.fillText(line, 96, 376 + idx * 96);
    });

    const afterTitleY = 390 + archLines.length * 96;
    ctx.fillStyle = '#E4E4EE';
    ctx.font = '600 38px system-ui, sans-serif';
    const tagLines = clipTextLines(ctx, recap.personality.tagline, width - 192, 2);
    tagLines.forEach((line, idx) => {
      ctx.fillText(line, 96, afterTitleY + idx * 50);
    });

    ctx.fillStyle = '#A1A1B2';
    ctx.font = '400 30px system-ui, sans-serif';
    const descLines = clipTextLines(ctx, recap.personality.description, width - 192, 3);
    descLines.forEach((line, idx) => {
      ctx.fillText(line, 96, afterTitleY + tagLines.length * 50 + 54 + idx * 44);
    });

    // Evidence card
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    drawRoundedRectPath(ctx, 96, 860, width - 192, 250, 28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = highlightHex;
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('GROUNDED IN YOUR STATS', 136, 916);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '500 30px system-ui, sans-serif';
    const evLines = clipTextLines(ctx, recap.personality.evidence, width - 272, 3);
    evLines.forEach((line, idx) => {
      ctx.fillText(line, 136, 976 + idx * 44);
    });
  } else {
    // 'share' comprehensive summary poster
    ctx.fillStyle = '#F4F4F7';
    ctx.font = '700 60px system-ui, sans-serif';
    ctx.fillText(recap.periodLabel, 96, 208);

    const stats = [
      { label: 'LISTENING TIME', val: recap.totalHoursLabel },
      { label: 'QUALIFIED PLAYS', val: String(recap.qualifiedPlays) },
      { label: 'BEST STREAK', val: `${recap.longestStreakDays}d` },
    ];
    stats.forEach((s, idx) => {
      const x = 96 + idx * 305;
      ctx.fillStyle = '#9A9AA8';
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillText(s.label, x, 310);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 56px ui-monospace, monospace';
      ctx.fillText(s.val, x, 376);
    });

    ctx.fillStyle = '#9A9AA8';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('TOP ARTISTS', 96, 476);

    recap.topArtists.slice(0, 5).forEach((art, idx) => {
      const y = 536 + idx * 72;
      ctx.fillStyle = highlightHex;
      ctx.font = '700 32px ui-monospace, monospace';
      ctx.fillText(`0${idx + 1}`, 96, y);

      ctx.fillStyle = '#F4F4F7';
      ctx.font = '600 32px system-ui, sans-serif';
      ctx.fillText(art.title.slice(0, 24), 165, y);

      ctx.fillStyle = '#9A9AA8';
      ctx.font = '500 24px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${art.plays} plays · ${formatTimecode(art.listenedSec)}`, width - 96, y);
      ctx.textAlign = 'left';
    });

    ctx.fillStyle = '#9A9AA8';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('TOP TRACKS', 96, 932);

    recap.topTracks.slice(0, 3).forEach((trk, idx) => {
      const y = 988 + idx * 70;
      ctx.fillStyle = '#F4F4F7';
      ctx.font = '600 28px system-ui, sans-serif';
      ctx.fillText(`${idx + 1}. ${trk.title.slice(0, 34)}`, 96, y);
      ctx.fillStyle = '#9A9AA8';
      ctx.font = '400 22px system-ui, sans-serif';
      ctx.fillText(trk.subtitle.slice(0, 40), 132, y + 30);
    });

    if (recap.personality) {
      ctx.fillStyle = highlightHex;
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText(
        `ARCHETYPE: ${recap.personality.archetype.toUpperCase()}`,
        96,
        1210
      );
    }
  }

  // Footer
  ctx.fillStyle = '#7E7E8D';
  ctx.font = '500 22px system-ui, sans-serif';
  ctx.fillText(
    `Peak: ${recap.peakTimeBucket} · ${recap.uniqueArtists} artists · ${recap.uniqueAlbums} albums · 100% Offline Stats`,
    96,
    height - 92
  );
}

/**
 * Renders a share-ready 1080x1350 PNG summary recap card directly onto an HTML5 Canvas without network calls.
 */
export function renderWrappedCardToCanvas(
  canvas: HTMLCanvasElement,
  recap: CadenceWrappedRecap,
  accentHex = '#0D9488'
): void {
  renderWrappedSlideCardToCanvas(canvas, recap, 'share', accentHex);
}
