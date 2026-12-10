import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  EyeOff,
  Loader2,
  Pause,
  Play,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import type { DuplicateGroup, DuplicateScanResult, Track } from '../types/music';
import {
  estimateBitrateKbps,
  formatFileSize,
  formatTimecode,
} from '../utils/musicLogic';
import { CoverArt } from './CoverArt';

interface DuplicateFinderModalProps {
  isOpen: boolean;
  tracks: Track[];
  scanResult: DuplicateScanResult | null;
  isScanning: boolean;
  progress: { processed: number; total: number; stage: string } | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  onStartScan: () => void;
  onAuditionTrack: (trackId: string) => void;
  onHideTracks: (trackIds: string[]) => void;
  onDeleteTracksPermanently: (trackIds: string[]) => Promise<{
    deletedCount: number;
    failedCount: number;
    cancelled?: boolean;
  }>;
  onClose: () => void;
}

export function DuplicateFinderModal({
  isOpen,
  tracks,
  scanResult,
  isScanning,
  progress,
  currentTrackId,
  isPlaying,
  onStartScan,
  onAuditionTrack,
  onHideTracks,
  onDeleteTracksPermanently,
  onClose,
}: DuplicateFinderModalProps) {
  const [keepSelections, setKeepSelections] = useState<Record<string, string>>(
    {}
  );
  const [selectedRemovalIds, setSelectedRemovalIds] = useState<string[]>([]);
  const [confirmMode, setConfirmMode] = useState<'hide' | 'delete' | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const resultsScrollRef = useRef<HTMLDivElement | null>(null);

  const swipe = useSwipeDownDismiss({
    enabled: isOpen && !isDeleting,
    onDismiss: onClose,
    scrollContainerRef: resultsScrollRef,
    boundaryRef: cardRef,
    distanceThresholdPx: 92,
    velocityThreshold: 0.52,
    mode: 'dismiss',
  });

  useEffect(() => {
    if (!scanResult) return;
    const nextKeep: Record<string, string> = {};
    const defaultRemove: string[] = [];
    for (const grp of scanResult.groups) {
      nextKeep[grp.id] = grp.recommendedKeepId;
      if (grp.confidence === 'confirmed') {
        for (const t of grp.tracks) {
          if (t.id !== grp.recommendedKeepId) {
            defaultRemove.push(t.id);
          }
        }
      }
    }
    setKeepSelections(nextKeep);
    setSelectedRemovalIds(Array.from(new Set(defaultRemove)));
    setConfirmMode(null);
  }, [scanResult]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isDeleting, onClose]);

  const confirmedGroups = useMemo(
    () => scanResult?.groups.filter((g) => g.confidence === 'confirmed') ?? [],
    [scanResult]
  );
  const possibleGroups = useMemo(
    () => scanResult?.groups.filter((g) => g.confidence === 'possible') ?? [],
    [scanResult]
  );

  if (!isOpen) return null;

  const selectedSet = new Set(selectedRemovalIds);

  const toggleRemoval = (trackId: string) => {
    setSelectedRemovalIds((prev) =>
      prev.includes(trackId)
        ? prev.filter((id) => id !== trackId)
        : [...prev, trackId]
    );
    setConfirmMode(null);
  };

  const selectAllNonKeepConfirmed = () => {
    const ids: string[] = [];
    for (const grp of confirmedGroups) {
      const keepId = keepSelections[grp.id] || grp.recommendedKeepId;
      for (const t of grp.tracks) {
        if (t.id !== keepId) ids.push(t.id);
      }
    }
    setSelectedRemovalIds(Array.from(new Set(ids)));
    setConfirmMode(null);
  };

  const handleSetKeep = (grp: DuplicateGroup, keepTrackId: string) => {
    setKeepSelections((prev) => ({ ...prev, [grp.id]: keepTrackId }));
    // Never leave the newly selected Keep track marked for removal
    setSelectedRemovalIds((prev) => prev.filter((id) => id !== keepTrackId));
  };

  const selectedTracks = tracks.filter((t) => selectedSet.has(t.id));

  const renderGroupCard = (grp: DuplicateGroup) => {
    const keepId = keepSelections[grp.id] || grp.recommendedKeepId;
    return (
      <div
        key={grp.id}
        className="rounded-2xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.06] dark:border-white/[0.07] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider ${
                grp.confidence === 'confirmed'
                  ? 'bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)]'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              {grp.confidence === 'confirmed'
                ? 'Confirmed Duplicate'
                : 'Possible Match'}
            </span>
            <span className="text-xs font-mono text-[#5C5C66] dark:text-[#9A9AA6]">
              {grp.tracks.length} copies
            </span>
          </div>
          <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6]">
            {grp.reason}
          </p>
        </div>

        <ul className="space-y-2">
          {grp.tracks.map((track) => {
            const isKeep = keepId === track.id;
            const isMarkedRemove = selectedSet.has(track.id);
            const isAuditionPlaying = isPlaying && currentTrackId === track.id;
            const bitrate = estimateBitrateKbps(
              track.sizeBytes,
              track.durationSec,
              track.bitrateKbps
            );

            return (
              <li
                key={track.id}
                className={`p-3 rounded-xl border hairline-border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isKeep
                    ? 'bg-emerald-500/[0.06] border-emerald-500/35'
                    : isMarkedRemove
                    ? 'bg-red-500/[0.06] border-red-500/35'
                    : 'bg-white dark:bg-[#16161C] border-black/[0.06] dark:border-white/[0.06]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onAuditionTrack(track.id)}
                    aria-label={
                      isAuditionPlaying
                        ? `Pause audition for ${track.title}`
                        : `Audition ${track.title}`
                    }
                    className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 border hairline-border border-black/[0.08] dark:border-white/[0.1]"
                  >
                    <CoverArt
                      src={track.artworkUrl}
                      thumbnailSrc={track.thumbnailUrl}
                      alt={`${track.album} cover`}
                      size="sm"
                      className="w-full h-full"
                    />
                    <span className="absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                      {isAuditionPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                        {track.title}
                      </p>
                      <span className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono text-[10px] font-semibold">
                        {track.formatLabel}
                      </span>
                      {bitrate > 0 && (
                        <span className="font-mono text-[10px] text-[#5C5C66] dark:text-[#9A9AA6]">
                          {bitrate} kbps
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-[#5C5C66] dark:text-[#9A9AA6]">
                        {formatFileSize(track.sizeBytes)}
                      </span>
                      <span className="font-mono text-[10px] text-[#5C5C66] dark:text-[#9A9AA6]">
                        {formatTimecode(track.durationSec)}
                      </span>
                      {track.id === grp.recommendedKeepId && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>Best Copy</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-[#5C5C66] dark:text-[#9A9AA6] truncate mt-0.5">
                      {track.artist} · {track.filePath || track.folderName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSetKeep(grp, track.id)}
                    aria-pressed={isKeep}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border hairline-border transition-colors ${
                      isKeep
                        ? 'bg-emerald-600 border-emerald-600 text-white font-semibold'
                        : 'border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#9A9AA6]'
                    }`}
                  >
                    {isKeep ? 'Keeping' : 'Keep Copy'}
                  </button>

                  <button
                    type="button"
                    disabled={isKeep}
                    onClick={() => toggleRemoval(track.id)}
                    aria-pressed={isMarkedRemove}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border hairline-border transition-colors disabled:opacity-35 ${
                      isMarkedRemove
                        ? 'bg-red-600 border-red-600 text-white font-semibold'
                        : 'border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#9A9AA6]'
                    }`}
                  >
                    {isMarkedRemove ? 'Selected' : 'Select Copy'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Duplicate Songs Finder"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onClose();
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
        className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.08] dark:border-white/[0.1] p-5 sm:p-6 pt-3 space-y-5 shadow-2xl max-h-[90vh] flex flex-col touch-pan-y"
      >
        <div
          data-drag-handle="true"
          onPointerDown={swipe.onHandlePointerDown}
          className="pt-0.5 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing"
        >
          <div className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/25" />
        </div>
        <div
          data-drag-handle="true"
          onPointerDown={swipe.onHandlePointerDown}
          className="flex items-start justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <CopyCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-[#111114] dark:text-[#F4F4F7]">
                Duplicate Songs Finder
              </h2>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
                On-demand check using partial audio byte fingerprints and metadata. Nothing is removed automatically.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            aria-label="Close duplicate finder"
            className="p-2 rounded-lg text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action & Progress Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.06] dark:border-white/[0.07] shrink-0">
          <div className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
            {isScanning && progress ? (
              <span className="inline-flex items-center gap-2 text-[#111114] dark:text-[#F4F4F7] font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-ink)]" />
                <span>
                  {progress.stage} ({progress.processed}/{progress.total})
                </span>
              </span>
            ) : scanResult ? (
              <span>
                Scanned <strong className="font-mono">{scanResult.scannedTracks}</strong> tracks · Hashed{' '}
                <strong className="font-mono">{scanResult.hashedTracks}</strong> candidates · Found{' '}
                <strong className="font-mono">{confirmedGroups.length}</strong> confirmed &{' '}
                <strong className="font-mono">{possibleGroups.length}</strong> possible groups
              </span>
            ) : (
              <span>
                Ready to scan <strong className="font-mono">{tracks.length}</strong> library tracks on demand.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={isScanning || tracks.length < 2}
            onClick={() => {
              setActionMessage(null);
              onStartScan();
            }}
            className="min-h-[38px] px-4 py-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 transition-colors"
          >
            {isScanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ScanSearch className="w-3.5 h-3.5" />
            )}
            <span>
              {isScanning
                ? 'Scanning…'
                : scanResult
                ? 'Rescan Duplicates'
                : 'Scan Library for Duplicates'}
            </span>
          </button>
        </div>

        {actionMessage && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border hairline-border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionMessage}</span>
          </div>
        )}

        {/* Scrollable Results Area */}
        <div
          ref={resultsScrollRef}
          className="flex-1 overflow-y-auto overscroll-contain space-y-5 pr-1"
        >
          {!scanResult && !isScanning && (
            <div className="py-12 px-6 rounded-2xl border hairline-border border-dashed border-black/[0.1] dark:border-white/[0.1] text-center space-y-2">
              <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7]">
                No Duplicate Scan Run Yet
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] max-w-md mx-auto leading-relaxed">
                Click <strong>Scan Library for Duplicates</strong> above to compare audio byte fingerprints for identical files and spot cross-format duplicates by title, artist, and duration.
              </p>
            </div>
          )}

          {scanResult && scanResult.groups.length === 0 && !isScanning && (
            <div className="py-12 px-6 rounded-2xl bg-[#F4F4F8] dark:bg-[#0D0D12] text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7]">
                No Duplicates Detected
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
                Every track in your active library appears unique by file fingerprint and track metadata.
              </p>
            </div>
          )}

          {confirmedGroups.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-ink)]">
                  Confirmed Duplicates ({confirmedGroups.length})
                </h3>
                <button
                  type="button"
                  onClick={selectAllNonKeepConfirmed}
                  className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[var(--accent-ink)]"
                >
                  Select Extra Copies in Confirmed
                </button>
              </div>
              <div className="space-y-3">
                {confirmedGroups.map(renderGroupCard)}
              </div>
            </section>
          )}

          {possibleGroups.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-amber-600 dark:text-amber-400">
                Possible Matches ({possibleGroups.length})
              </h3>
              <div className="space-y-3">
                {possibleGroups.map(renderGroupCard)}
              </div>
            </section>
          )}
        </div>

        {/* Bottom Cleanup Footer with Two Separate Explicit Confirmations */}
        {scanResult && scanResult.groups.length > 0 && (
          <div className="pt-3 border-t hairline-border-t border-black/[0.06] dark:border-white/[0.08] space-y-3 shrink-0">
            {confirmMode === 'hide' && (
              <div className="p-3.5 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#111114] dark:text-[#F4F4F7]">
                  Hide <strong>{selectedTracks.length}</strong> selected track
                  {selectedTracks.length === 1 ? '' : 's'} from your Cadence library? Audio files remain untouched on disk and can be restored from Settings.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const ids = selectedTracks.map((t) => t.id);
                      onHideTracks(ids);
                      setSelectedRemovalIds([]);
                      setConfirmMode(null);
                      setActionMessage(
                        `Removed ${ids.length} duplicate track${
                          ids.length === 1 ? '' : 's'
                        } from library view (files kept safely on disk).`
                      );
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#111114] dark:bg-white text-white dark:text-[#111114] text-xs font-semibold"
                  >
                    Confirm Remove from Library
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMode(null)}
                    className="px-3 py-1.5 rounded-lg border hairline-border border-black/[0.1] dark:border-white/[0.12] text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {confirmMode === 'delete' && (
              <div className="p-3.5 rounded-xl bg-red-500/10 border hairline-border border-red-500/35 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      Permanently delete {selectedTracks.length} audio file
                      {selectedTracks.length === 1 ? '' : 's'}?
                    </p>
                    <p className="mt-0.5 opacity-90">
                      This permanently deletes the selected copy file(s) from storage and removes them from queues and playlists.
                    </p>
                    <ul className="mt-1.5 space-y-0.5 font-mono text-[10px] max-h-20 overflow-y-auto">
                      {selectedTracks.slice(0, 6).map((t) => (
                        <li key={t.id} className="truncate">
                          • {t.filePath || t.title}
                        </li>
                      ))}
                      {selectedTracks.length > 6 && (
                        <li>…and {selectedTracks.length - 6} more</li>
                      )}
                    </ul>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setConfirmMode(null)}
                    className="px-3 py-1.5 rounded-lg border hairline-border border-black/[0.1] dark:border-white/[0.12] text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={async () => {
                      setIsDeleting(true);
                      try {
                        const res = await onDeleteTracksPermanently(
                          selectedTracks.map((t) => t.id)
                        );
                        setSelectedRemovalIds([]);
                        setConfirmMode(null);
                        if (res.cancelled) {
                          setActionMessage(
                            'Permanent file deletion was cancelled at system prompt.'
                          );
                        } else {
                          setActionMessage(
                            `Permanently deleted ${res.deletedCount} file${
                              res.deletedCount === 1 ? '' : 's'
                            }${
                              res.failedCount > 0
                                ? ` (${res.failedCount} failed)`
                                : ''
                            }.`
                          );
                        }
                      } finally {
                        setIsDeleting(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {isDeleting && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>Confirm Permanent Delete</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono text-[#5C5C66] dark:text-[#9A9AA6]">
                {selectedTracks.length} selected for cleanup
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedTracks.length === 0 || isDeleting}
                  onClick={() => setConfirmMode('hide')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.1] dark:border-white/[0.12] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Remove from Library</span>
                </button>
                <button
                  type="button"
                  disabled={selectedTracks.length === 0 || isDeleting}
                  onClick={() => setConfirmMode('delete')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Files Permanently</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
