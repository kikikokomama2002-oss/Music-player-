import { useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Disc,
  Headphones,
  Mic2,
  Music2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  ListeningStatsState,
  StatsTimeRange,
  Track,
} from '../types/music';
import {
  buildListeningStatsSummary,
  formatListeningDuration,
  type ActiveSessionState,
} from '../utils/listeningStats';
import { CoverArt, PlayingEqBars } from './CoverArt';
import { ScrollRise } from './ScrollRise';

interface ListeningStatsViewProps {
  stats: ListeningStatsState;
  activeSession?: ActiveSessionState | null;
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (trackId: string, queueIds: string[]) => void;
  onOpenAlbum: (albumId: string) => void;
  onOpenArtist: (artistName: string) => void;
  onResetStats: () => void;
  onNavigateTracks: () => void;
  onOpenWrapped?: () => void;
}

const TIME_RANGES: { id: StatsTimeRange; label: string }[] = [
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: '90d', label: '90 Days' },
  { id: 'all', label: 'All Time' },
];

export function ListeningStatsView({
  stats,
  activeSession = null,
  tracks,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onOpenAlbum,
  onOpenArtist,
  onResetStats,
  onNavigateTracks,
  onOpenWrapped,
}: ListeningStatsViewProps) {
  const [range, setRange] = useState<StatsTimeRange>('30d');
  const [confirmReset, setConfirmReset] = useState(false);

  const summary = useMemo(
    () =>
      buildListeningStatsSummary(
        stats,
        tracks,
        range,
        Date.now(),
        activeSession
      ),
    [stats, tracks, range, activeSession]
  );

  const dailyMaxSec = useMemo(
    () => Math.max(1, ...summary.dailyActivity.map((d) => d.listenedSec)),
    [summary.dailyActivity]
  );
  const weeklyMaxSec = useMemo(
    () => Math.max(1, ...summary.weeklyActivity.map((w) => w.listenedSec)),
    [summary.weeklyActivity]
  );

  const trackLookup = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );
  const topTrackIds = useMemo(
    () =>
      summary.topTracks
        .map((t) => t.trackId)
        .filter((id): id is string => Boolean(id && trackLookup.has(id))),
    [summary.topTracks, trackLookup]
  );

  const hasAnyData = summary.totalSessions > 0;

  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-6xl mx-auto">
      <header className="pb-4 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
            Offline Analytics
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#111114] dark:text-[#F4F4F7] mt-0.5">
            Listening Statistics
          </h1>
          <p className="text-xs sm:text-sm text-[#5C5C66] dark:text-[#9A9AA6] mt-1">
            Qualified playback sessions tracked locally on your device. Quick
            skips are filtered out automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenWrapped && (
            <button
              type="button"
              onClick={onOpenWrapped}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Open Cadence Wrapped</span>
            </button>
          )}
          <div
            role="tablist"
            aria-label="Statistics timeframe"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06]"
          >
            {TIME_RANGES.map((r) => {
              const active = range === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRange(r.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#1E1E24] text-[var(--accent-ink)] font-semibold shadow-xs'
                      : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>

          {stats.events.length > 0 &&
            (confirmReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetStats();
                    setConfirmReset(false);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-red-500 inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            ))}
        </div>
      </header>

      {/* KPI Summary Cards */}
      <section
        aria-label="Listening overview metrics"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        {[
          {
            label: 'Total Listening',
            value: formatListeningDuration(summary.totalListenedSec),
            sub: `${summary.totalSessions} ${
              summary.totalSessions === 1 ? 'session' : 'sessions'
            }`,
            icon: Clock,
          },
          {
            label: 'Qualified Plays',
            value: String(summary.totalPlays),
            sub: 'Excludes rapid skips',
            icon: Headphones,
          },
          {
            label: 'Unique Tracks',
            value: String(summary.uniqueTracks),
            sub: `${tracks.length} in library`,
            icon: Music2,
          },
          {
            label: 'Avg Session',
            value: formatListeningDuration(summary.avgSessionSec),
            sub:
              range === 'all'
                ? 'Lifetime average'
                : `Last ${range.replace('d', ' days')}`,
            icon: BarChart3,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <ScrollRise key={kpi.label} innerClassName="h-full">
              <div className="h-full p-4 sm:p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between text-[#5C5C66] dark:text-[#9A9AA6]">
                  <span className="text-xs font-medium">{kpi.label}</span>
                  <Icon className="w-4 h-4 text-[var(--accent-ink)]" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-[-0.02em] text-[#111114] dark:text-[#F4F4F7]">
                  {kpi.value}
                </p>
                <p className="text-[11px] text-[#8A8A94] dark:text-[#787886]">
                  {kpi.sub}
                </p>
              </div>
            </ScrollRise>
          );
        })}
      </section>

      {!hasAnyData ? (
        <ScrollRise as="section">
          <div className="p-10 rounded-3xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent-ink)] flex items-center justify-center mx-auto">
              <BarChart3 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-lg font-semibold text-[#111114] dark:text-[#F4F4F7]">
                No Listening Activity in This Window
              </h2>
              <p className="text-xs sm:text-sm text-[#5C5C66] dark:text-[#9A9AA6] leading-relaxed">
                Play songs from your local library to build daily activity trends,
                top artists, and qualified play counts. Brief skips under a few
                seconds are ignored automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateTracks}
              className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Browse Tracks</span>
            </button>
          </div>
        </ScrollRise>
      ) : (
        <>
          {/* Activity Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            {/* Daily Bar Chart */}
            <ScrollRise as="section" innerClassName="h-full">
              <div className="h-full p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                    Daily Activity
                  </h2>
                  <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
                    Last {summary.dailyActivity.length} days listening time
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#8A8A94] dark:text-[#787886]">
                  Peak: {formatListeningDuration(dailyMaxSec)}
                </span>
              </div>

              <div
                aria-label="Daily listening chart"
                className="flex items-end gap-1.5 sm:gap-2 h-40 pt-4 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06]"
              >
                {summary.dailyActivity.map((bucket) => {
                  const pct =
                    bucket.listenedSec > 0
                      ? Math.max(8, Math.round((bucket.listenedSec / dailyMaxSec) * 100))
                      : 0;
                  return (
                    <div
                      key={bucket.key}
                      title={`${bucket.label}: ${formatListeningDuration(
                        bucket.listenedSec
                      )} (${bucket.playCount} plays)`}
                      className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 group min-w-0"
                    >
                      <div className="w-full flex-1 flex items-end justify-center">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full max-w-[26px] rounded-t-md transition-[height,background-color] ${
                            bucket.listenedSec > 0
                              ? 'bg-[var(--accent)] group-hover:bg-[var(--accent-hover)]'
                              : 'h-[3px] bg-black/[0.08] dark:bg-white/[0.08]'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                {summary.dailyActivity.map((bucket) => (
                  <span
                    key={bucket.key}
                    className="flex-1 text-center font-mono text-[10px] text-[#8A8A94] dark:text-[#787886] truncate"
                  >
                    {bucket.label}
                  </span>
                ))}
              </div>
              </div>
            </ScrollRise>

            {/* Weekly Bar Chart */}
            <ScrollRise as="section" innerClassName="h-full">
              <div className="h-full p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                    Weekly Trend
                  </h2>
                  <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
                    Last 6 weeks rolling listening hours
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#8A8A94] dark:text-[#787886]">
                  Peak: {formatListeningDuration(weeklyMaxSec)}
                </span>
              </div>

              <div className="space-y-2.5 pt-1">
                {summary.weeklyActivity.map((wb) => {
                  const pct =
                    wb.listenedSec > 0
                      ? Math.max(4, Math.round((wb.listenedSec / weeklyMaxSec) * 100))
                      : 0;
                  return (
                    <div key={wb.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-[#5C5C66] dark:text-[#9A9AA6]">
                          Week of {wb.label}
                        </span>
                        <span className="font-mono tabular-nums text-[#111114] dark:text-[#F4F4F7] font-medium">
                          {formatListeningDuration(wb.listenedSec)} ·{' '}
                          {wb.playCount} plays
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-black/[0.06] dark:bg-white/[0.07] overflow-hidden">
                        <div
                          style={{ transform: `scaleX(${pct / 100})` }}
                          className="w-full origin-left h-full rounded-full bg-[var(--accent)] transition-transform duration-300"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              </div>
            </ScrollRise>
          </div>

          {/* Top Tracks, Artists, Albums */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
            {/* Top Tracks */}
            <ScrollRise as="section" innerClassName="h-full">
              <div className="h-full p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-3">
              <div className="flex items-center gap-2">
                <Music2 className="w-4 h-4 text-[var(--accent-ink)]" />
                <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                  Top Tracks
                </h2>
              </div>
              {summary.topTracks.length === 0 ? (
                <p className="text-xs text-[#8A8A94]">No tracks recorded yet.</p>
              ) : (
                <ul className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {summary.topTracks.slice(0, 7).map((item, idx) => {
                    const liveTrack = item.trackId
                      ? trackLookup.get(item.trackId)
                      : undefined;
                    const isCurrent = item.trackId === currentTrackId;
                    return (
                      <li key={item.key} className="py-2 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          disabled={!liveTrack}
                          onClick={() => {
                            if (liveTrack) {
                              onPlayTrack(
                                liveTrack.id,
                                topTrackIds.length > 0
                                  ? topTrackIds
                                  : [liveTrack.id]
                              );
                            }
                          }}
                          className="w-full flex items-center gap-2.5 text-left group disabled:opacity-60"
                        >
                          <span className="w-5 font-mono text-xs tabular-nums text-[#8A8A94] shrink-0">
                            {isCurrent && isPlaying ? (
                              <PlayingEqBars />
                            ) : (
                              String(idx + 1).padStart(2, '0')
                            )}
                          </span>
                          <CoverArt
                            src={item.artworkUrl}
                            alt={item.label}
                            size="sm"
                            className="w-9 h-9 rounded-lg shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-xs font-semibold truncate ${
                                isCurrent
                                  ? 'text-[var(--accent-ink)]'
                                  : 'text-[#111114] dark:text-[#F4F4F7] group-hover:text-[var(--accent-ink)]'
                              }`}
                            >
                              {item.label}
                            </p>
                            <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                              {item.subtitle || 'Unknown Artist'}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono text-xs tabular-nums font-semibold text-[#111114] dark:text-[#F4F4F7]">
                              {item.playCount}x
                            </p>
                            <p className="font-mono text-[10px] tabular-nums text-[#8A8A94]">
                              {formatListeningDuration(item.listenedSec)}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              </div>
            </ScrollRise>

            {/* Top Artists */}
            <ScrollRise as="section" innerClassName="h-full">
              <div className="h-full p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-3">
              <div className="flex items-center gap-2">
                <Mic2 className="w-4 h-4 text-[var(--accent-ink)]" />
                <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                  Top Artists
                </h2>
              </div>
              {summary.topArtists.length === 0 ? (
                <p className="text-xs text-[#8A8A94]">No artists recorded yet.</p>
              ) : (
                <ul className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {summary.topArtists.slice(0, 7).map((item, idx) => (
                    <li key={item.key} className="py-2 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => onOpenArtist(item.label)}
                        className="w-full flex items-center gap-2.5 text-left group"
                      >
                        <span className="w-5 font-mono text-xs tabular-nums text-[#8A8A94] shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <CoverArt
                          src={item.artworkUrl}
                          alt={item.label}
                          size="sm"
                          className="w-9 h-9 rounded-full shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] group-hover:text-[var(--accent-ink)] truncate">
                            {item.label}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
                            {formatListeningDuration(item.listenedSec)} listened
                          </p>
                        </div>
                        <span className="font-mono text-xs tabular-nums font-semibold text-[#111114] dark:text-[#F4F4F7] shrink-0">
                          {item.playCount} plays
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              </div>
            </ScrollRise>

            {/* Top Albums */}
            <ScrollRise as="section" innerClassName="h-full">
              <div className="h-full p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-3">
              <div className="flex items-center gap-2">
                <Disc className="w-4 h-4 text-[var(--accent-ink)]" />
                <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                  Top Albums
                </h2>
              </div>
              {summary.topAlbums.length === 0 ? (
                <p className="text-xs text-[#8A8A94]">No albums recorded yet.</p>
              ) : (
                <ul className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {summary.topAlbums.slice(0, 7).map((item, idx) => (
                    <li key={item.key} className="py-2 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        disabled={!item.albumId}
                        onClick={() => {
                          if (item.albumId) onOpenAlbum(item.albumId);
                        }}
                        className="w-full flex items-center gap-2.5 text-left group disabled:opacity-70"
                      >
                        <span className="w-5 font-mono text-xs tabular-nums text-[#8A8A94] shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <CoverArt
                          src={item.artworkUrl}
                          alt={item.label}
                          size="sm"
                          className="w-9 h-9 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] group-hover:text-[var(--accent-ink)] truncate">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                            {item.subtitle || 'Unknown Artist'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-xs tabular-nums font-semibold text-[#111114] dark:text-[#F4F4F7]">
                            {item.playCount}x
                          </p>
                          <p className="font-mono text-[10px] tabular-nums text-[#8A8A94]">
                            {formatListeningDuration(item.listenedSec)}
                          </p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              </div>
            </ScrollRise>
          </div>

          {/* Recent Listening Sessions */}
          <ScrollRise as="section">
            <div className="p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.07] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[var(--accent-ink)]" />
                <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                  Recent Listening History
                </h2>
              </div>
              <span className="font-mono text-xs text-[#8A8A94]">
                Showing {Math.min(15, summary.recentHistory.length)} of{' '}
                {summary.recentHistory.length}
              </span>
            </div>

            <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {summary.recentHistory.slice(0, 15).map((ev) => {
                const live = trackLookup.get(ev.trackId);
                return (
                  <div
                    key={ev.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                        {live?.title || ev.trackTitle}
                      </p>
                      <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                        {live?.artist || ev.artist} · {live?.album || ev.album}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold ${
                          ev.qualifiedPlay
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#5C5C66] dark:text-[#9A9AA6]'
                        }`}
                      >
                        {ev.qualifiedPlay ? 'Played' : 'Partial'}
                      </span>
                      <span className="font-mono tabular-nums text-[#111114] dark:text-[#F4F4F7]">
                        {formatListeningDuration(ev.listenedSec)}
                      </span>
                      <span className="hidden sm:inline font-mono text-[11px] text-[#8A8A94] dark:text-[#787886]">
                        {new Date(ev.endedAtMs).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}{' '}
                        {new Date(ev.endedAtMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            </div>
          </ScrollRise>
        </>
      )}
    </div>
  );
}
