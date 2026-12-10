import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Flame,
  Headphones,
  Music2,
  Pause,
  Play,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import type { ListeningStatsState, Track } from '../types/music';
import {
  buildCadenceWrappedRecap,
  getAvailableWrappedPeriods,
  getAvailableWrappedSlides,
  renderWrappedSlideCardToCanvas,
  formatWrappedShareText,
  type WrappedPeriodMode,
  type WrappedSlideId,
} from '../utils/wrappedRecap';
import { formatListeningDuration } from '../utils/listeningStats';
import { CoverArt } from './CoverArt';

interface CadenceWrappedModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: ListeningStatsState;
  tracks: Track[];
  accentHex?: string;
  onPlayTrack: (trackId: string, queueIds: string[]) => void;
}

const PERIOD_OPTIONS: { id: WrappedPeriodMode; label: string }[] = [
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All Time' },
];

const SLIDE_TITLES: Record<WrappedSlideId, string> = {
  opening: 'Overview',
  rhythm: 'Rhythm',
  'top-artist': '#1 Artist',
  'top-tracks': 'Soundtrack',
  'albums-discovery': 'Albums & Tags',
  personality: 'Archetype',
  share: 'Summary Poster',
};

const SLIDE_DURATION_MS = 6500;

export function CadenceWrappedModal({
  isOpen,
  onClose,
  stats,
  tracks,
  accentHex = '#0D9488',
  onPlayTrack,
}: CadenceWrappedModalProps) {
  const [periodMode, setPeriodMode] = useState<WrappedPeriodMode>('year');
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number | null>(null);

  const availablePeriods = useMemo(
    () => getAvailableWrappedPeriods(stats),
    [stats]
  );

  // Default year/month selection when mode changes
  useMemo(() => {
    if (periodMode === 'year' && availablePeriods.years.length > 0) {
      if (!selectedYear || !availablePeriods.years.includes(selectedYear)) {
        setSelectedYear(availablePeriods.years[0]);
      }
    } else if (periodMode === 'month' && availablePeriods.months.length > 0) {
      const match = availablePeriods.months.find(
        (m) => m.year === selectedYear && m.monthIndex === selectedMonthIndex
      );
      if (!match) {
        setSelectedYear(availablePeriods.months[0].year);
        setSelectedMonthIndex(availablePeriods.months[0].monthIndex);
      }
    }
  }, [periodMode, availablePeriods, selectedYear, selectedMonthIndex]);

  const recap = useMemo(
    () =>
      buildCadenceWrappedRecap(stats, tracks, {
        mode: periodMode,
        year: selectedYear ?? undefined,
        monthIndex: selectedMonthIndex ?? undefined,
      }),
    [stats, tracks, periodMode, selectedYear, selectedMonthIndex]
  );

  const slides = useMemo(() => getAvailableWrappedSlides(recap), [recap]);
  const [currentSlideIdx, setCurrentSlideIdx] = useState(0);
  const [isPlayingStory, setIsPlayingStory] = useState(true);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Reset slide index when recap changes or opens
  useEffect(() => {
    setCurrentSlideIdx(0);
  }, [periodMode, selectedYear, selectedMonthIndex, stats]);

  // Story auto-advance timer
  useEffect(() => {
    if (!isOpen || !recap.hasData || !isPlayingStory || slides.length <= 1) {
      return;
    }
    const timer = window.setTimeout(() => {
      setCurrentSlideIdx((prev) => (prev + 1) % slides.length);
    }, SLIDE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen, recap.hasData, isPlayingStory, currentSlideIdx, slides.length]);

  const trackLookup = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );

  const handleExportSlidePng = useCallback(
    (slideId: WrappedSlideId) => {
      const canvas = canvasRef.current ?? document.createElement('canvas');
      renderWrappedSlideCardToCanvas(canvas, recap, slideId, accentHex);
      canvas.toBlob((blob) => {
        if (!blob) {
          setExportStatus('Unable to generate image in this browser.');
          return;
        }
        const slug = slideId;
        const filename = `cadence-wrapped-${slug}.png`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        setExportStatus(`Saved ${filename}`);
        window.setTimeout(() => setExportStatus(null), 3000);
      }, 'image/png');
    },
    [recap, accentHex]
  );

  const handleCopyShareText = useCallback(async () => {
    const text = formatWrappedShareText(recap);
    try {
      await navigator.clipboard.writeText(text);
      setExportStatus('Copied summary to clipboard!');
      window.setTimeout(() => setExportStatus(null), 3000);
    } catch {
      setExportStatus('Unable to copy summary.');
    }
  }, [recap]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setCurrentSlideIdx((prev) => Math.min(slides.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentSlideIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, slides.length, onClose]);

  if (!isOpen) return null;

  const currentSlideId = slides[currentSlideIdx] || 'share';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wrapped-modal-title"
      className="fixed inset-0 z-[72] flex items-center justify-center p-0 sm:p-6 bg-black/85 backdrop-blur-xl"
    >
      <div className="relative w-full h-full sm:h-auto sm:max-w-4xl sm:max-h-[92vh] overflow-y-auto sm:rounded-3xl bg-[#0B0C10] dark:bg-[#0B0C10] border hairline-border border-white/10 shadow-2xl flex flex-col">
        {/* Ambient Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 w-96 h-96 rounded-full opacity-30 blur-3xl"
          style={{ background: accentHex }}
        />

        {/* Top Story Header & Progress Bars */}
        <div className="relative z-20 pt-4 px-4 sm:px-6 shrink-0 space-y-3 bg-gradient-to-b from-black/80 to-transparent">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[rgba(var(--accent-rgb),0.2)] text-[var(--accent-ink)] text-xs font-bold uppercase tracking-wider border hairline-border border-[rgba(var(--accent-rgb),0.4)]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Cadence Wrapped</span>
              </span>
              <span className="text-xs font-mono text-zinc-400">
                {recap.periodLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {recap.hasData && slides.length > 1 && (
                <button
                  type="button"
                  onClick={() => setIsPlayingStory((p) => !p)}
                  aria-label={isPlayingStory ? 'Pause story' : 'Play story'}
                  className="w-9 h-9 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center transition-colors"
                >
                  {isPlayingStory ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Cadence Wrapped"
                className="w-9 h-9 rounded-full bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Segmented Progress Bars */}
          {recap.hasData && slides.length > 1 && (
            <div
              role="tablist"
              aria-label="Wrapped story chapters"
              className="flex items-center gap-1.5 w-full pt-1"
            >
              {slides.map((sId, idx) => {
                const active = idx === currentSlideIdx;
                const passed = idx < currentSlideIdx;
                return (
                  <button
                    key={sId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={SLIDE_TITLES[sId]}
                    onClick={() => setCurrentSlideIdx(idx)}
                    className="flex-1 h-1.5 rounded-full bg-white/20 overflow-hidden relative cursor-pointer"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-[var(--accent)] transition-all duration-300"
                      style={{
                        width: active
                          ? isPlayingStory
                            ? '100%'
                            : '50%'
                          : passed
                          ? '100%'
                          : '0%',
                        transitionDuration:
                          active && isPlayingStory ? `${SLIDE_DURATION_MS}ms` : '300ms',
                        transitionTimingFunction: 'linear',
                      }}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Period selector toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-2 border-b hairline-border-b border-white/10">
            <div
              role="tablist"
              aria-label="Wrapped timeframe"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/5 border hairline-border border-white/10"
            >
              {PERIOD_OPTIONS.map((opt) => {
                const active = periodMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPeriodMode(opt.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {periodMode === 'year' && availablePeriods.years.length > 0 && (
              <select
                aria-label="Select Wrapped Year"
                value={selectedYear ?? availablePeriods.years[0]}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-3 py-1 rounded-xl bg-white/10 text-white text-xs font-semibold border hairline-border border-white/15 outline-none cursor-pointer"
              >
                {availablePeriods.years.map((y) => (
                  <option key={y} value={y} className="bg-[#111] text-white">
                    {y} Recap
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'month' && availablePeriods.months.length > 0 && (
              <select
                aria-label="Select Wrapped Month"
                value={`${selectedYear}-${selectedMonthIndex}`}
                onChange={(e) => {
                  const [yr, mo] = e.target.value.split('-').map(Number);
                  setSelectedYear(yr);
                  setSelectedMonthIndex(mo);
                }}
                className="px-3 py-1 rounded-xl bg-white/10 text-white text-xs font-semibold border hairline-border border-white/15 outline-none cursor-pointer"
              >
                {availablePeriods.months.map((m) => (
                  <option key={m.key} value={`${m.year}-${m.monthIndex}`} className="bg-[#111] text-white">
                    {m.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Modal Body / Story Stage */}
        <div
          className="relative z-10 flex-1 p-5 sm:p-8 overflow-y-auto text-white flex flex-col justify-between"
          onClick={(e) => {
            // Click right half -> next slide, click left half -> prev slide (unless clicking interactive button)
            const target = e.target as HTMLElement;
            if (target.closest('button') || target.closest('select') || target.closest('a')) {
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            if (clickX > rect.width / 2) {
              setCurrentSlideIdx((prev) => Math.min(slides.length - 1, prev + 1));
            } else {
              setCurrentSlideIdx((prev) => Math.max(0, prev - 1));
            }
          }}
        >
          {!recap.hasData ? (
            <div className="py-16 px-6 rounded-3xl bg-white/[0.04] border hairline-border border-white/10 text-center space-y-4 my-auto">
              <div className="w-16 h-16 rounded-2xl bg-[rgba(var(--accent-rgb),0.2)] text-[var(--accent-ink)] flex items-center justify-center mx-auto">
                <Headphones className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-white">
                No Qualified Listening History in {recap.periodLabel}
              </h3>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                {recap.zeroReason === 'empty-period'
                  ? 'You have recorded playback sessions in Cadence Studio, but none fall inside this specific time window. Try selecting "All Time" or another year above.'
                  : 'Listen to tracks across your offline library to unlock your personalized Cadence Wrapped summary, streaks, time-of-day habits, and shareable recap poster.'}
              </p>
            </div>
          ) : (
            <div className="space-y-6 my-auto">
              {/* CHAPTER 1: OVERVIEW */}
              {currentSlideId === 'opening' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                      {recap.periodSubtitle}
                    </p>
                    <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight mt-1 text-white">
                      {recap.periodLabel}
                    </h2>
                  </div>

                  <div className="p-6 rounded-3xl bg-gradient-to-br from-white/10 to-white/[0.03] border hairline-border border-white/15 space-y-2">
                    <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                      Total Offline Listening Time
                    </p>
                    <p className="text-4xl sm:text-6xl font-extrabold font-mono tabular-nums text-white">
                      {recap.totalHoursLabel}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {formatListeningDuration(recap.totalListenedSec)} exact ·{' '}
                      {recap.completionRatePct}% session completion rate
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Completed Plays', val: recap.qualifiedPlays },
                      { label: 'Unique Tracks', val: recap.uniqueTracks },
                      { label: 'Artists Heard', val: recap.uniqueArtists },
                      { label: 'Best Streak', val: `${recap.longestStreakDays}d` },
                    ].map((card) => (
                      <div
                        key={card.label}
                        className="p-4 rounded-2xl bg-white/5 border hairline-border border-white/10 space-y-1"
                      >
                        <p className="text-[11px] text-zinc-400 font-medium">
                          {card.label}
                        </p>
                        <p className="text-2xl font-bold font-mono text-white">
                          {card.val}
                        </p>
                      </div>
                    ))}
                  </div>

                  {recap.milestones.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {recap.milestones.map((m) => (
                        <span
                          key={m}
                          className="px-3 py-1 rounded-xl bg-[rgba(var(--accent-rgb),0.2)] border hairline-border border-[rgba(var(--accent-rgb),0.4)] text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1.5"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>{m}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* CHAPTER 2: RHYTHM */}
              {currentSlideId === 'rhythm' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                      Listening Habits
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1 text-white">
                      When You Tune In
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                      Peak activity window: <strong className="text-white">{recap.peakTimeBucket}</strong>
                      {recap.mostActiveWeekday ? ` · Most active day: ${recap.mostActiveWeekday.label}` : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {recap.timeBuckets.map((b) => (
                      <div
                        key={b.label}
                        className={`p-4 rounded-2xl border hairline-border ${
                          b.label === recap.peakTimeBucket
                            ? 'bg-[rgba(var(--accent-rgb),0.18)] border-[rgba(var(--accent-rgb),0.5)]'
                            : 'bg-white/5 border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold text-white">
                          <span>{b.label}</span>
                          <span className="font-mono text-[var(--accent-ink)]">
                            {b.pct}%
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-0.5">
                          {b.hoursRange}
                        </p>
                        <div className="mt-3 h-2 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.max(b.pct > 0 ? 8 : 0, b.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="p-5 rounded-2xl bg-white/5 border hairline-border border-white/10 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Weekly Cadence
                    </h3>
                    <div className="grid grid-cols-7 gap-2 pt-2">
                      {recap.weekdayBreakdown.map((d) => {
                        const isTop = recap.mostActiveWeekday?.shortLabel === d.shortLabel;
                        return (
                          <div key={d.shortLabel} className="text-center space-y-2">
                            <div className="h-28 flex items-end justify-center bg-black/30 rounded-xl p-1">
                              <div
                                className={`w-full rounded-lg transition-all ${
                                  isTop ? 'bg-[var(--accent)]' : 'bg-white/30'
                                }`}
                                style={{ height: `${Math.max(12, d.pct)}%` }}
                              />
                            </div>
                            <span className="text-xs font-mono font-semibold text-zinc-300">
                              {d.shortLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* CHAPTER 3: TOP ARTIST */}
              {currentSlideId === 'top-artist' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                      Spotlight
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1 text-white">
                      Your #1 Artist
                    </h2>
                  </div>

                  {recap.topArtists[0] && (() => {
                    const hero = recap.topArtists[0];
                    return (
                      <div className="p-6 rounded-3xl bg-gradient-to-br from-[rgba(var(--accent-rgb),0.25)] via-white/5 to-white/[0.02] border hairline-border border-[rgba(var(--accent-rgb),0.4)] flex flex-col sm:flex-row items-center gap-6">
                        <CoverArt
                          src={hero.artworkUrl}
                          alt={hero.title}
                          size="lg"
                          className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl shadow-xl shrink-0"
                        />
                        <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                          <span className="px-3 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] font-mono text-xs font-bold">
                            #1 Artist
                          </span>
                          <h3 className="text-2xl sm:text-4xl font-extrabold text-white truncate">
                            {hero.title}
                          </h3>
                          <p className="text-sm font-mono text-zinc-300">
                            {hero.plays} completed plays · {formatListeningDuration(hero.listenedSec)} listened ({hero.pctOfTotal}% of total)
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {recap.topArtists.length > 1 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Top Rotation
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {recap.topArtists.slice(1, 5).map((art, idx) => (
                          <div
                            key={art.id}
                            className="p-3 rounded-2xl bg-white/5 border hairline-border border-white/10 flex items-center gap-3"
                          >
                            <span className="font-mono text-xs font-bold text-[var(--accent-ink)] w-5">
                              0{idx + 2}
                            </span>
                            <CoverArt
                              src={art.artworkUrl}
                              alt={art.title}
                              size="sm"
                              className="w-10 h-10 rounded-xl shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-white truncate">
                                {art.title}
                              </p>
                              <p className="text-[11px] font-mono text-zinc-400">
                                {art.plays} plays · {formatListeningDuration(art.listenedSec)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* CHAPTER 4: TRACKS */}
              {currentSlideId === 'top-tracks' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                      Soundtrack
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1 text-white">
                      Most Played Tracks
                    </h2>
                  </div>

                  <div className="space-y-2.5">
                    {recap.topTracks.map((trk, idx) => {
                      const live = trackLookup.get(trk.id);
                      const queue = recap.topTracks.map((t) => t.id).filter((id) => trackLookup.has(id));
                      return (
                        <div
                          key={trk.id}
                          className="p-3.5 rounded-2xl bg-white/5 border hairline-border border-white/10 flex items-center gap-3.5 group hover:bg-white/10 transition-colors"
                        >
                          <span className="font-mono text-sm font-bold text-[var(--accent-ink)] w-6">
                            0{idx + 1}
                          </span>
                          <CoverArt
                            src={trk.artworkUrl}
                            alt={trk.title}
                            size="sm"
                            className="w-12 h-12 rounded-xl shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white truncate">
                              {trk.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              {trk.subtitle} · <span className="font-mono">{trk.plays}x</span> ({formatListeningDuration(trk.listenedSec)})
                            </p>
                          </div>
                          {live && (
                            <button
                              type="button"
                              onClick={() => onPlayTrack(live.id, queue.length > 0 ? queue : [live.id])}
                              aria-label={`Play ${trk.title}`}
                              className="w-10 h-10 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0 shadow-md transition-transform active:scale-95"
                            >
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* CHAPTER 5: ALBUMS & DISCOVERIES */}
              {currentSlideId === 'albums-discovery' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                      Crate Digging
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1 text-white">
                      Albums & Collection
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {recap.topAlbums.slice(0, 4).map((alb, idx) => (
                      <div
                        key={alb.id}
                        className="p-3.5 rounded-2xl bg-white/5 border hairline-border border-white/10 flex items-center gap-3.5"
                      >
                        <CoverArt
                          src={alb.artworkUrl}
                          alt={alb.title}
                          size="sm"
                          className="w-12 h-12 rounded-xl shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-mono font-bold text-[var(--accent-ink)]">
                            #{idx + 1} Album
                          </p>
                          <p className="text-xs font-semibold text-white truncate">
                            {alb.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {alb.subtitle} · {alb.plays} plays
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {recap.topGenres.length > 0 && (
                    <div className="p-4 rounded-2xl bg-white/5 border hairline-border border-white/10 space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Top Genres
                      </h3>
                      <div className="space-y-2">
                        {recap.topGenres.map((g) => (
                          <div key={g.genre} className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-white">{g.genre}</span>
                            <span className="font-mono text-[var(--accent-ink)] font-bold">
                              {g.pct}% ({g.plays} plays)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* CHAPTER 6: PERSONALITY */}
              {currentSlideId === 'personality' && recap.personality && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                      Listening Archetype
                    </p>
                    <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight mt-1 text-white">
                      {recap.personality.archetype}
                    </h2>
                  </div>

                  <div className="p-6 rounded-3xl bg-gradient-to-br from-[rgba(var(--accent-rgb),0.3)] via-white/5 to-transparent border hairline-border border-[rgba(var(--accent-rgb),0.5)] space-y-3">
                    <p className="text-lg font-bold text-white">
                      {recap.personality.tagline}
                    </p>
                    <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                      {recap.personality.description}
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-white/5 border hairline-border border-white/10 space-y-2">
                    <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                      Grounded In Your Stats
                    </p>
                    <p className="text-xs sm:text-sm text-white font-medium">
                      {recap.personality.evidence}
                    </p>
                  </div>
                </div>
              )}

              {/* CHAPTER 7: SHARE / SUMMARY POSTER */}
              {currentSlideId === 'share' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                      Export & Share
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1 text-white">
                      Your Summary Poster
                    </h2>
                  </div>

                  <div className="p-6 rounded-3xl bg-[#111218] border hairline-border border-white/15 space-y-5 shadow-2xl">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-[var(--accent-ink)]">
                          CADENCE STUDIO · WRAPPED
                        </p>
                        <h4 className="text-xl font-extrabold text-white mt-0.5">
                          {recap.periodLabel}
                        </h4>
                      </div>
                      <span className="font-mono text-2xl font-bold text-white">
                        {recap.totalHoursLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs border-y hairline-border-y border-white/10 py-3">
                      <div>
                        <span className="text-zinc-400">#1 Artist</span>
                        <p className="font-bold text-white truncate">
                          {recap.topArtists[0]?.title ?? 'N/A'}
                        </p>
                      </div>
                      <div>
                        <span className="text-zinc-400">#1 Track</span>
                        <p className="font-bold text-white truncate">
                          {recap.topTracks[0]?.title ?? 'N/A'}
                        </p>
                      </div>
                    </div>

                    {exportStatus && (
                      <p className="text-xs font-mono text-emerald-400 text-center">
                        {exportStatus}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => handleExportSlidePng(currentSlideId)}
                        className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95"
                      >
                        <Download className="w-4 h-4" />
                        <span>Save Chapter PNG</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyShareText}
                        className="min-h-[42px] px-5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Copy Summary Text</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Story Navigation Footer */}
          {recap.hasData && slides.length > 1 && (
            <div className="flex items-center justify-between pt-6 mt-4 border-t hairline-border-t border-white/10 shrink-0">
              <button
                type="button"
                disabled={currentSlideIdx === 0}
                onClick={() => setCurrentSlideIdx((prev) => Math.max(0, prev - 1))}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev Chapter</span>
              </button>

              <span className="text-xs font-mono text-zinc-400">
                {currentSlideIdx + 1} of {slides.length} · {SLIDE_TITLES[currentSlideId]}
              </span>

              <button
                type="button"
                disabled={currentSlideIdx === slides.length - 1}
                onClick={() => setCurrentSlideIdx((prev) => Math.min(slides.length - 1, prev + 1))}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <span>Next Chapter</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      </div>
    </div>
  );
}
