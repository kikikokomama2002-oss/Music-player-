import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import type { Track, TrackTagEditResult, TrackTagPatch } from '../types/music';
import { detectImageMime } from '../utils/audioMetadataParser';
import { validateTagPatch } from '../utils/audioTagWriter';
import { CoverArt } from './CoverArt';

interface TagEditorModalProps {
  tracks: Track[];
  onClose: () => void;
  onSave: (
    trackIds: string[],
    patch: TrackTagPatch,
    isBatch: boolean
  ) => Promise<TrackTagEditResult>;
}

export function TagEditorModal({
  tracks,
  onClose,
  onSave,
}: TagEditorModalProps) {
  const isOpen = tracks.length > 0;
  const isBatch = tracks.length > 1;
  const primary = tracks[0] ?? null;

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [albumArtist, setAlbumArtist] = useState('');
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [discNumber, setDiscNumber] = useState('');

  // Batch field enable toggles (only enabled fields overwrite target tracks)
  const [applyArtist, setApplyArtist] = useState(false);
  const [applyAlbum, setApplyAlbum] = useState(false);
  const [applyAlbumArtist, setApplyAlbumArtist] = useState(false);
  const [applyGenre, setApplyGenre] = useState(false);
  const [applyYear, setApplyYear] = useState(false);
  const [applyDisc, setApplyDisc] = useState(false);

  const [artworkMode, setArtworkMode] = useState<'keep' | 'replace' | 'remove'>(
    'keep'
  );
  const [artworkBytes, setArtworkBytes] = useState<Uint8Array | undefined>(
    undefined
  );
  const [artworkMime, setArtworkMime] = useState<string | undefined>(undefined);
  const [artworkPreviewUrl, setArtworkPreviewUrl] = useState<string>('');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<TrackTagEditResult | null>(null);

  const artInputRef = useRef<HTMLInputElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const swipe = useSwipeDownDismiss({
    enabled: isOpen && !isSaving,
    onDismiss: onClose,
    scrollContainerRef: cardRef,
    boundaryRef: cardRef,
    distanceThresholdPx: 92,
    velocityThreshold: 0.52,
    mode: 'dismiss',
  });

  useEffect(() => {
    if (!primary) return;
    if (isBatch) {
      const common = <K extends keyof Track>(field: K) => {
        const firstVal = primary[field];
        return tracks.every((t) => t[field] === firstVal) ? firstVal : undefined;
      };
      setTitle('');
      setArtist(String(common('artist') ?? ''));
      setAlbum(String(common('album') ?? ''));
      setAlbumArtist(String(common('albumArtist') ?? ''));
      setGenre(String(common('genre') ?? ''));
      const cy = common('year');
      setYear(cy ? String(cy) : '');
      setTrackNumber('');
      const cd = common('discNumber');
      setDiscNumber(cd ? String(cd) : '');
      setApplyArtist(false);
      setApplyAlbum(false);
      setApplyAlbumArtist(false);
      setApplyGenre(false);
      setApplyYear(false);
      setApplyDisc(false);
    } else {
      setTitle(primary.title || '');
      setArtist(primary.artist || '');
      setAlbum(primary.album || '');
      setAlbumArtist(primary.albumArtist || '');
      setGenre(primary.genre || '');
      setYear(primary.year ? String(primary.year) : '');
      setTrackNumber(primary.trackNumber ? String(primary.trackNumber) : '');
      setDiscNumber(primary.discNumber ? String(primary.discNumber) : '');
    }
    setArtworkMode('keep');
    setArtworkBytes(undefined);
    setArtworkMime(undefined);
    setArtworkPreviewUrl('');
    setValidationError(null);
    setSaveResult(null);
  }, [tracks, primary, isBatch]);

  useEffect(() => {
    return () => {
      if (artworkPreviewUrl) {
        URL.revokeObjectURL(artworkPreviewUrl);
      }
    };
  }, [artworkPreviewUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen || !primary) return null;

  const parseOptionalInt = (raw: string): number | null | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : NaN;
  };

  const handleArtPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const mime = detectImageMime(bytes) || file.type;
      if (!detectImageMime(bytes)) {
        setValidationError(
          'Please select a valid JPEG, PNG, or WebP image for embedded cover art.'
        );
        return;
      }
      if (artworkPreviewUrl) URL.revokeObjectURL(artworkPreviewUrl);
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      setArtworkBytes(bytes);
      setArtworkMime(mime);
      setArtworkPreviewUrl(url);
      setArtworkMode('replace');
      setValidationError(null);
    } catch {
      setValidationError('Unable to read selected artwork image.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSaveResult(null);

    const patch: TrackTagPatch = {
      artworkMode,
      ...(artworkMode === 'replace' ? { artworkBytes, artworkMime } : {}),
    };

    if (!isBatch) {
      patch.title = title;
      patch.artist = artist;
      patch.album = album;
      patch.albumArtist = albumArtist;
      patch.genre = genre;
      patch.year = parseOptionalInt(year);
      patch.trackNumber = parseOptionalInt(trackNumber);
      patch.discNumber = parseOptionalInt(discNumber);
    } else {
      let hasChange = artworkMode !== 'keep';
      if (applyArtist) {
        patch.artist = artist;
        hasChange = true;
      }
      if (applyAlbum) {
        patch.album = album;
        hasChange = true;
      }
      if (applyAlbumArtist) {
        patch.albumArtist = albumArtist;
        hasChange = true;
      }
      if (applyGenre) {
        patch.genre = genre;
        hasChange = true;
      }
      if (applyYear) {
        patch.year = parseOptionalInt(year);
        hasChange = true;
      }
      if (applyDisc) {
        patch.discNumber = parseOptionalInt(discNumber);
        hasChange = true;
      }
      if (!hasChange) {
        setValidationError(
          'Select at least one tag field or artwork action to update.'
        );
        return;
      }
    }

    const check = validateTagPatch(patch, isBatch);
    if (!check.valid) {
      setValidationError(check.errors.join(' '));
      return;
    }

    setIsSaving(true);
    try {
      const result = await onSave(
        tracks.map((t) => t.id),
        patch,
        isBatch
      );
      setSaveResult(result);
      if (result.failedCount === 0 && result.succeededCount > 0) {
        onClose();
      }
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Unable to save audio tags.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBatch ? 'Batch Edit Audio Tags' : 'Edit Audio Tags'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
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
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.08] dark:border-white/[0.1] p-6 pt-3 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto overscroll-contain touch-pan-y"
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
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#111114] dark:text-[#F4F4F7] truncate">
                {isBatch
                  ? `Batch Edit Tags (${tracks.length} tracks)`
                  : 'Edit Audio Tags'}
              </h2>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                {isBatch
                  ? 'Only checked fields overwrite selected files; audio frames stay untouched.'
                  : `${primary.formatLabel} · ${primary.filePath}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close tag editor"
            className="p-2 rounded-lg text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={artInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleArtPicked}
        />

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Embedded Artwork Row */}
          <div className="p-3.5 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.06] dark:border-white/[0.07] flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-200 dark:bg-[#191920] shrink-0">
              {artworkMode === 'remove' ? (
                <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-[#8A8A94] text-center px-1">
                  Removed
                </div>
              ) : (
                <CoverArt
                  src={artworkPreviewUrl || primary.artworkUrl}
                  thumbnailSrc={artworkPreviewUrl || primary.thumbnailUrl}
                  alt="Embedded artwork preview"
                  size="sm"
                  className="w-full h-full"
                />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <p className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7]">
                Embedded Cover Artwork
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => artInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E1E25] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  <span>
                    {artworkMode === 'replace' ? 'Change Image' : 'Replace Cover'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setArtworkMode('remove');
                    setArtworkBytes(undefined);
                    setArtworkPreviewUrl('');
                  }}
                  className={`px-2.5 py-1.5 rounded-lg border hairline-border text-xs font-medium inline-flex items-center gap-1.5 ${
                    artworkMode === 'remove'
                      ? 'bg-red-600 border-red-600 text-white'
                      : 'border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#9A9AA6]'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Cover</span>
                </button>
                {artworkMode !== 'keep' && (
                  <button
                    type="button"
                    onClick={() => {
                      setArtworkMode('keep');
                      setArtworkBytes(undefined);
                      setArtworkPreviewUrl('');
                    }}
                    className="px-2 py-1 text-xs text-[#5C5C66] dark:text-[#9A9AA6] hover:underline"
                  >
                    Keep Existing
                  </button>
                )}
              </div>
            </div>
          </div>

          {!isBatch && (
            <div className="space-y-1">
              <label
                htmlFor="tag-input-title"
                className="block text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
              >
                Title
              </label>
              <input
                id="tag-input-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tag-input-artist"
                  className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                >
                  Artist
                </label>
                {isBatch && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Apply Artist"
                      checked={applyArtist}
                      onChange={(e) => setApplyArtist(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Apply</span>
                  </label>
                )}
              </div>
              <input
                id="tag-input-artist"
                type="text"
                value={artist}
                disabled={isBatch && !applyArtist}
                onChange={(e) => setArtist(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm text-[#111114] dark:text-[#F4F4F7] disabled:opacity-45 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tag-input-album"
                  className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                >
                  Album
                </label>
                {isBatch && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Apply Album"
                      checked={applyAlbum}
                      onChange={(e) => setApplyAlbum(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Apply</span>
                  </label>
                )}
              </div>
              <input
                id="tag-input-album"
                type="text"
                value={album}
                disabled={isBatch && !applyAlbum}
                onChange={(e) => setAlbum(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm text-[#111114] dark:text-[#F4F4F7] disabled:opacity-45 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tag-input-album-artist"
                  className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                >
                  Album Artist
                </label>
                {isBatch && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Apply Album Artist"
                      checked={applyAlbumArtist}
                      onChange={(e) => setApplyAlbumArtist(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Apply</span>
                  </label>
                )}
              </div>
              <input
                id="tag-input-album-artist"
                type="text"
                value={albumArtist}
                disabled={isBatch && !applyAlbumArtist}
                onChange={(e) => setAlbumArtist(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm text-[#111114] dark:text-[#F4F4F7] disabled:opacity-45 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tag-input-genre"
                  className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                >
                  Genre
                </label>
                {isBatch && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Apply Genre"
                      checked={applyGenre}
                      onChange={(e) => setApplyGenre(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Apply</span>
                  </label>
                )}
              </div>
              <input
                id="tag-input-genre"
                type="text"
                value={genre}
                disabled={isBatch && !applyGenre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g. Ambient, Electronic"
                className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm text-[#111114] dark:text-[#F4F4F7] disabled:opacity-45 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tag-input-year"
                  className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                >
                  Year
                </label>
                {isBatch && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Apply Year"
                      checked={applyYear}
                      onChange={(e) => setApplyYear(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Apply</span>
                  </label>
                )}
              </div>
              <input
                id="tag-input-year"
                type="number"
                inputMode="numeric"
                min={1900}
                max={2199}
                value={year}
                disabled={isBatch && !applyYear}
                onChange={(e) => setYear(e.target.value)}
                placeholder="2026"
                className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm font-mono text-[#111114] dark:text-[#F4F4F7] disabled:opacity-45 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {!isBatch && (
                <div className="space-y-1">
                  <label
                    htmlFor="tag-input-track"
                    className="block text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                  >
                    Track #
                  </label>
                  <input
                    id="tag-input-track"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    value={trackNumber}
                    onChange={(e) => setTrackNumber(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm font-mono text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}

              <div className={`space-y-1 ${isBatch ? 'col-span-2' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="tag-input-disc"
                    className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
                  >
                    Disc #
                  </label>
                  {isBatch && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label="Apply Disc Number"
                        checked={applyDisc}
                        onChange={(e) => setApplyDisc(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>Apply</span>
                    </label>
                  )}
                </div>
                <input
                  id="tag-input-disc"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  value={discNumber}
                  disabled={isBatch && !applyDisc}
                  onChange={(e) => setDiscNumber(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-[#F4F4F8] dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-sm font-mono text-[#111114] dark:text-[#F4F4F7] disabled:opacity-45 focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-500/10 border hairline-border border-red-500/30 text-xs text-red-600 dark:text-red-400 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {saveResult && saveResult.failedCount > 0 && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-amber-500/10 border hairline-border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 space-y-1.5"
            >
              <div className="flex items-center gap-2 font-semibold">
                {saveResult.succeededCount > 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <span>
                  {saveResult.succeededCount} updated & verified ·{' '}
                  {saveResult.failedCount} could not be written
                </span>
              </div>
              <ul className="space-y-1 pl-1">
                {saveResult.results
                  .filter((r) => !r.success)
                  .slice(0, 5)
                  .map((r) => {
                    const matched = tracks.find((t) => t.id === r.trackId);
                    return (
                      <li key={r.trackId} className="text-[11px] opacity-90">
                        {matched?.title || r.trackId}: {r.error || 'Write rejected'}
                      </li>
                    );
                  })}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[38px] px-5 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60 transition-colors"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSaving ? 'Writing & Verifying…' : 'Save & Verify Tags'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
