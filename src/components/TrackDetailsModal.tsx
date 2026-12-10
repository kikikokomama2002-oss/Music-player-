import { useEffect, useRef } from 'react';
import { FileText, ImagePlus, Share2, Tag, X } from 'lucide-react';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import type { Track } from '../types/music';
import {
  estimateBitrateKbps,
  formatFileSize,
  formatTimecode,
} from '../utils/musicLogic';
import { CoverArt } from './CoverArt';

interface TrackDetailsModalProps {
  track: Track | null;
  playCount: number;
  onClose: () => void;
  onShare: (track: Track) => void;
  onSelectCustomCover: (track: Track) => void;
  onAssociateLyricsFile: (track: Track) => void;
  onEditTags?: (track: Track) => void;
}

export function TrackDetailsModal({
  track,
  playCount,
  onClose,
  onShare,
  onSelectCustomCover,
  onAssociateLyricsFile,
  onEditTags,
}: TrackDetailsModalProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const swipe = useSwipeDownDismiss({
    enabled: Boolean(track),
    onDismiss: onClose,
    scrollContainerRef: cardRef,
    boundaryRef: cardRef,
    distanceThresholdPx: 92,
    velocityThreshold: 0.52,
    mode: 'dismiss',
  });

  useEffect(() => {
    if (!track) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [track, onClose]);

  if (!track) return null;

  const effectiveBitrate = estimateBitrateKbps(
    track.sizeBytes,
    track.durationSec,
    track.bitrateKbps
  );

  const rows: { label: string; value: string }[] = [
    { label: 'Title', value: track.title },
    { label: 'Artist', value: track.artist },
    { label: 'Album', value: track.album },
    ...(track.albumArtist
      ? [{ label: 'Album Artist', value: track.albumArtist }]
      : []),
    ...(track.genre ? [{ label: 'Genre', value: track.genre }] : []),
    ...(track.year ? [{ label: 'Year', value: String(track.year) }] : []),
    {
      label: 'Track #',
      value: track.discNumber
        ? `${track.trackNumber} (Disc ${track.discNumber})`
        : String(track.trackNumber),
    },
    { label: 'Duration', value: formatTimecode(track.durationSec) },
    {
      label: 'Codec / Format',
      value: `${track.formatLabel} (${track.mimeType || 'audio'})`,
    },
    {
      label: 'Bitrate',
      value: effectiveBitrate > 0 ? `${effectiveBitrate} kbps` : 'Unavailable',
    },
    { label: 'File Size', value: formatFileSize(track.sizeBytes) },
    {
      label: 'File Location',
      value: track.filePath || track.folderPath || track.folderName,
    },
    {
      label: 'Source',
      value:
        track.source === 'android'
          ? 'Android Device Storage'
          : 'Offline Browser Import',
    },
    ...(track.replayGain?.trackGainDb !== undefined
      ? [
          {
            label: 'RG Track Gain',
            value: `${track.replayGain.trackGainDb >= 0 ? '+' : ''}${track.replayGain.trackGainDb.toFixed(2)} dB`,
          },
        ]
      : []),
    ...(track.replayGain?.trackPeak !== undefined
      ? [{ label: 'RG Track Peak', value: track.replayGain.trackPeak.toFixed(4) }]
      : []),
    ...(track.replayGain?.albumGainDb !== undefined
      ? [
          {
            label: 'RG Album Gain',
            value: `${track.replayGain.albumGainDb >= 0 ? '+' : ''}${track.replayGain.albumGainDb.toFixed(2)} dB`,
          },
        ]
      : []),
    ...(track.replayGain?.albumPeak !== undefined
      ? [{ label: 'RG Album Peak', value: track.replayGain.albumPeak.toFixed(4) }]
      : []),
    ...(track.replayGain
      ? [
          {
            label: 'RG Source',
            value:
              track.replayGain.source === 'tag'
                ? 'Embedded Metadata'
                : 'Estimated Fallback',
          },
        ]
      : []),
    { label: 'Play Count', value: String(playCount) },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Track Details"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        ref={cardRef}
        {...swipe.bindSwipeHandlers}
        style={{
          transform: `translate3d(0, ${swipe.dragOffsetPx}px, 0)`,
          opacity: Math.max(0.45, 1 - swipe.dragOffsetPx / 520),
          transition: swipe.isDragging
            ? 'none'
            : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease',
        }}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.08] dark:border-white/[0.1] p-6 pt-3 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto overscroll-contain touch-pan-y"
      >
        <div
          data-drag-handle="true"
          onPointerDown={swipe.onHandlePointerDown}
          className="pt-0.5 pb-1 flex justify-center cursor-grab active:cursor-grabbing"
        >
          <div className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/25" />
        </div>
        <div
          data-drag-handle="true"
          onPointerDown={swipe.onHandlePointerDown}
          className="flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <CoverArt
              src={track.artworkUrl}
              thumbnailSrc={track.thumbnailUrl}
              alt={`${track.album} artwork`}
              size="sm"
              className="w-12 h-12 rounded-xl shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#111114] dark:text-[#F4F4F7] truncate">
                Track Details
              </h2>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                {track.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close track details"
            className="p-2 rounded-lg text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <dl className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
          {rows.map((r) => (
            <div
              key={r.label}
              className="py-2.5 flex items-start justify-between gap-4"
            >
              <dt className="text-[#5C5C66] dark:text-[#9A9AA6] shrink-0">
                {r.label}
              </dt>
              <dd className="text-right font-mono text-[#111114] dark:text-[#F4F4F7] break-all">
                {r.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            {onEditTags && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditTags(track);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
              >
                <Tag className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span>Edit Tags</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectCustomCover(track)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Custom Cover</span>
            </button>
            <button
              type="button"
              onClick={() => onAssociateLyricsFile(track)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Load .LRC</span>
            </button>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => onShare(track)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
