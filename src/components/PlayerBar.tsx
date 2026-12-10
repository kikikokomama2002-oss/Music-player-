import { memo } from 'react';
import {
  ChevronUp,
  Heart,
  Home,
  ListMusic,
  ListOrdered,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCoarsePlaybackProgress } from '../hooks/useCoarsePlaybackProgress';
import { usePlaybackProgress } from '../hooks/usePlaybackProgress';
import type { RepeatMode, Track, ViewTab } from '../types/music';
import { formatTimecode } from '../utils/musicLogic';
import { AmbientArtworkBackdrop, CoverArt, PlayingEqBars } from './CoverArt';

interface PlayerBarProps {
  currentTrack: Track | null;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isFavorite: boolean;
  isQueueOpen: boolean;
  activeView: ViewTab;
  isNativeAndroid: boolean;
  onOpenNowPlaying: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: () => void;
  onToggleQueue: () => void;
  onSelectView: (view: ViewTab) => void;
}

const DesktopCurrentTimeReadout = memo(function DesktopCurrentTimeReadout() {
  const { positionSec } = useCoarsePlaybackProgress();
  return (
    <span className="font-mono text-[11px] tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] w-11 text-right shrink-0">
      {formatTimecode(positionSec)}
    </span>
  );
});

const DesktopDurationReadout = memo(function DesktopDurationReadout({
  trackDurationSec,
}: {
  trackDurationSec: number;
}) {
  const { durationSec } = useCoarsePlaybackProgress();
  const effectiveDuration =
    durationSec > 0 ? durationSec : trackDurationSec || 0;
  return (
    <span className="font-mono text-[11px] tabular-nums text-[#5C5C66] dark:text-[#9A9AA6] w-11 shrink-0">
      {formatTimecode(effectiveDuration)}
    </span>
  );
});

const DesktopProgressRange = memo(function DesktopProgressRange({
  trackDurationSec,
  hasTrack,
  onSeek,
}: {
  trackDurationSec: number;
  hasTrack: boolean;
  onSeek: (sec: number) => void;
}) {
  const { positionSec, durationSec } = usePlaybackProgress();
  const effectiveDuration =
    durationSec > 0 ? durationSec : trackDurationSec || 0;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, (positionSec / effectiveDuration) * 100)
      : 0;

  return (
    <input
      type="range"
      min={0}
      max={effectiveDuration || 1}
      step={0.1}
      value={Math.min(positionSec, effectiveDuration || 1)}
      disabled={!hasTrack}
      onChange={(e) => onSeek(Number(e.target.value))}
      aria-label="Seek playback position"
      style={{
        background: `linear-gradient(to right, var(--accent) ${progressPct}%, rgba(160,160,170,0.24) ${progressPct}%)`,
      }}
      className="studio-range flex-1 h-1 rounded-full disabled:opacity-40"
    />
  );
});

const DesktopProgressScrubber = memo(function DesktopProgressScrubber({
  trackDurationSec,
  hasTrack,
  onSeek,
}: {
  trackDurationSec: number;
  hasTrack: boolean;
  onSeek: (sec: number) => void;
}) {
  return (
    <div className="flex items-center gap-2.5 w-full contain-layout-style">
      <DesktopCurrentTimeReadout />
      <DesktopProgressRange
        trackDurationSec={trackDurationSec}
        hasTrack={hasTrack}
        onSeek={onSeek}
      />
      <DesktopDurationReadout trackDurationSec={trackDurationSec} />
    </div>
  );
});

const MobileMiniProgressLine = memo(function MobileMiniProgressLine({
  trackDurationSec,
}: {
  trackDurationSec: number;
}) {
  const { positionSec, durationSec } = usePlaybackProgress();
  const effectiveDuration =
    durationSec > 0 ? durationSec : trackDurationSec || 0;
  const ratio =
    effectiveDuration > 0
      ? Math.max(0, Math.min(1, positionSec / effectiveDuration))
      : 0;

  return (
    <div className="h-[2.5px] w-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden contain-paint">
      <div
        className="h-full w-full bg-[var(--accent)] origin-left"
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
});

const LIBRARY_VIEWS: ViewTab[] = [
  'tracks',
  'albums',
  'artists',
  'folders',
  'favorites',
  'album-detail',
  'artist-detail',
];

export const PlayerBar = memo(function PlayerBar({
  currentTrack,
  isPlaying,
  volume,
  muted,
  shuffle,
  repeatMode,
  isFavorite,
  isQueueOpen,
  activeView,
  isNativeAndroid,
  onOpenNowPlaying,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onToggleQueue,
  onSelectView,
}: PlayerBarProps) {
  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat;
  const trackDurationSec = currentTrack?.durationSec || 0;

  return (
    <>
      {/* Desktop Studio Transport Console */}
      <footer
        aria-label="Audio Transport Controls"
        className="hidden lg:grid grid-cols-[1fr_minmax(420px,560px)_1fr] items-center gap-6 px-6 h-[86px] bg-[#EFEFF4] dark:bg-[#08080A] border-t hairline-border-t border-black/[0.05] dark:border-white/[0.06] shrink-0 select-none z-30"
      >
        {/* Left: Active Track Card */}
        <div className="flex items-center gap-3 min-w-0">
          {currentTrack ? (
            <>
              <button
                type="button"
                onClick={onOpenNowPlaying}
                aria-label={`Open Now Playing for '${currentTrack.title}'`}
                className="flex items-center gap-3.5 min-w-0 text-left group rounded-xl p-1 -ml-1 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <div className="relative w-[54px] h-[54px] rounded-xl overflow-hidden shrink-0 shadow-md border hairline-border border-black/[0.06] dark:border-white/[0.08]">
                  <CoverArt
                    src={currentTrack.artworkUrl}
                    thumbnailSrc={currentTrack.thumbnailUrl}
                    alt={`${currentTrack.album} cover`}
                    size="sm"
                    className="w-full h-full"
                  />
                  <span className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <ChevronUp className="w-4 h-4 text-white" />
                  </span>
                </div>
                <div className="min-w-0 pr-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {isPlaying && <PlayingEqBars className="shrink-0" />}
                    <p className="text-[14px] font-semibold text-[#111114] dark:text-[#F4F4F7] truncate group-hover:text-[var(--accent-ink)] transition-colors">
                      {currentTrack.title}
                    </p>
                  </div>
                  <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate mt-0.5">
                    {currentTrack.artist} ·{' '}
                    <span className="font-mono text-[11px]">
                      {currentTrack.formatLabel}
                    </span>
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={onToggleFavorite}
                aria-label={
                  isFavorite
                    ? `Remove '${currentTrack.title}' from favorites`
                    : `Add '${currentTrack.title}' to favorites`
                }
                aria-pressed={isFavorite}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] shrink-0 transition-colors"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isFavorite ? 'fill-[var(--accent-ink)] text-[var(--accent-ink)]' : ''
                  }`}
                  strokeWidth={1.75}
                />
              </button>
            </>
          ) : (
            <p className="text-xs text-[#8A8A94] dark:text-[#666674]">
              Select a local track to play
            </p>
          )}
        </div>

        {/* Center: Primary Transport + Scrubber */}
        <div className="flex flex-col items-center gap-1.5 w-full">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Toggle shuffle"
              aria-pressed={shuffle}
              className={`min-w-[34px] min-h-[34px] rounded-full flex items-center justify-center transition-colors ${
                shuffle
                  ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.12)]'
                  : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
              }`}
            >
              <Shuffle className="w-4 h-4" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous track"
              disabled={!currentTrack}
              className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-[#111114] dark:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              disabled={!currentTrack}
              className="w-11 h-11 rounded-full bg-[#111114] dark:bg-[#F4F4F7] hover:scale-105 text-white dark:text-[#09090B] flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40 shadow-md"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Next track"
              disabled={!currentTrack}
              className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-[#111114] dark:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label={`Repeat mode: ${repeatMode}`}
              className={`min-w-[34px] min-h-[34px] rounded-full flex items-center justify-center transition-colors ${
                repeatMode !== 'off'
                  ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.12)]'
                  : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
              }`}
            >
              <RepeatIcon className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          <DesktopProgressScrubber
            trackDurationSec={trackDurationSec}
            hasTrack={Boolean(currentTrack)}
            onSeek={onSeek}
          />
        </div>

        {/* Right: Now Playing + EQ + Queue + Volume */}
        <div className="flex items-center justify-end gap-1.5">
          {currentTrack && (
            <button
              type="button"
              onClick={onOpenNowPlaying}
              aria-label="Expand Now Playing view"
              className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors"
            >
              <ChevronUp className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectView('eq')}
            aria-label="Open Audio Effects"
            className={`min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-colors ${
              activeView === 'eq'
                ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.12)]'
                : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => onSelectView('settings')}
            aria-label="Open Settings"
            className={`min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-colors ${
              activeView === 'settings'
                ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.12)]'
                : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
            }`}
          >
            <Settings className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={onToggleQueue}
            aria-label="Toggle queue panel"
            aria-pressed={isQueueOpen}
            className={`min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-colors ${
              isQueueOpen
                ? 'text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.12)]'
                : 'text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
            }`}
          >
            <ListOrdered className="w-4 h-4" strokeWidth={1.75} />
          </button>

          {!isNativeAndroid && (
            <div className="flex items-center gap-2 pl-1">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] transition-colors"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" strokeWidth={1.75} />
                ) : (
                  <Volume2 className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={muted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Master volume"
                style={{
                  background: `linear-gradient(to right, var(--accent) ${
                    (muted ? 0 : volume) * 100
                  }%, rgba(160,160,170,0.24) ${(muted ? 0 : volume) * 100}%)`,
                }}
                className="studio-range w-24 h-1 rounded-full"
              />
            </div>
          )}
        </div>
      </footer>

      {/* Mobile Floating Glass Mini Player + 5-Tab Bottom Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 pointer-events-none pb-safe">
        {/* Detached Floating Mini-Player Island */}
        {currentTrack && (
          <div className="px-2.5 pb-1.5 pointer-events-auto">
            <div className="relative overflow-hidden rounded-2xl bg-white/90 dark:bg-[#191922]/92 backdrop-blur-2xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-[0_10px_28px_rgba(0,0,0,0.28)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
              <AmbientArtworkBackdrop
                src={currentTrack.artworkUrl}
                intensity="subtle"
              />

              <div className="relative z-10 h-[56px] px-2.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onOpenNowPlaying}
                  aria-label="Open Now Playing view"
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                >
                  <CoverArt
                    src={currentTrack.artworkUrl}
                    thumbnailSrc={currentTrack.thumbnailUrl}
                    alt={`${currentTrack.album} cover`}
                    size="sm"
                    className="w-10 h-10 rounded-xl shrink-0 shadow-sm border hairline-border border-black/[0.06] dark:border-white/[0.1]"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isPlaying && <PlayingEqBars className="shrink-0" />}
                      <p className="text-[13px] font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                        {currentTrack.title}
                      </p>
                    </div>
                    <p className="text-[11px] text-[#5C5C66] dark:text-[#A4A4B2] truncate">
                      {currentTrack.artist} · {currentTrack.formatLabel}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={onToggleFavorite}
                    aria-label={
                      isFavorite ? 'Remove from favorites' : 'Add to favorites'
                    }
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full text-[#5C5C66] dark:text-[#A4A4B2]"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        isFavorite ? 'fill-[var(--accent-ink)] text-[var(--accent-ink)]' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePlayPause}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-[#111114] dark:bg-[#F4F4F7] text-white dark:text-[#09090B] shadow-sm"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    aria-label="Next track"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full text-[#5C5C66] dark:text-[#A4A4B2]"
                  >
                    <SkipForward className="w-4 h-4 fill-current" />
                  </button>
                </div>
              </div>

              <div className="relative z-10">
                <MobileMiniProgressLine trackDurationSec={trackDurationSec} />
              </div>
            </div>
          </div>
        )}

        {/* 5-Tab Bottom Navigation */}
        <nav
          aria-label="Mobile Navigation"
          className="pointer-events-auto grid grid-cols-5 h-[54px] bg-white/95 dark:bg-[#0D0D11]/95 backdrop-blur-xl border-t hairline-border-t border-black/[0.06] dark:border-white/[0.06]"
        >
          {[
            { id: 'home' as ViewTab, label: 'Home', icon: Home },
            { id: 'tracks' as ViewTab, label: 'Library', icon: Music2 },
            { id: 'playlists' as ViewTab, label: 'Playlists', icon: ListMusic },
            { id: 'eq' as ViewTab, label: 'EQ', icon: SlidersHorizontal },
            { id: 'settings' as ViewTab, label: 'Settings', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.id === 'tracks'
                ? LIBRARY_VIEWS.includes(activeView)
                : activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectView(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'text-[var(--accent-ink)]'
                    : 'text-[#5C5C66] dark:text-[#8E8E9B]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.15 : 1.75} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
});
