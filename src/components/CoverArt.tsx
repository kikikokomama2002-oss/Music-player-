import { memo, useEffect, useState } from 'react';
import { Disc3, ListMusic } from 'lucide-react';
import type { Track } from '../types/music';
import {
  getCachedThumbnailSync,
  requestThumbnailUrl,
} from '../utils/artworkCache';

interface CoverArtProps {
  src?: string;
  thumbnailSrc?: string;
  alt: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  fit?: 'cover' | 'contain';
  priority?: 'high' | 'auto';
}

export const CoverArt = memo(function CoverArt({
  src,
  thumbnailSrc,
  alt,
  className = '',
  size = 'md',
  fit = 'cover',
  priority = 'auto',
}: CoverArtProps) {
  const useThumb = size === 'sm' && Boolean(src);
  const directThumb =
    thumbnailSrc && thumbnailSrc !== src ? thumbnailSrc : undefined;
  const cachedThumb =
    useThumb && !directThumb && src ? getCachedThumbnailSync(src) : undefined;
  const [asyncThumb, setAsyncThumb] = useState<{
    orig: string;
    url: string;
  } | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!useThumb || directThumb || !src) return;
    if (getCachedThumbnailSync(src)) return;

    let active = true;
    void requestThumbnailUrl(src).then((url) => {
      if (active && url && url !== src) {
        setAsyncThumb({ orig: src, url });
      }
    });
    return () => {
      active = false;
    };
  }, [useThumb, directThumb, src]);

  const resolvedSrc =
    size === 'lg'
      ? src
      : directThumb ||
        (src && cachedThumb) ||
        (src && asyncThumb?.orig === src ? asyncThumb.url : src);

  const failed = !resolvedSrc || failedSrc === resolvedSrc;

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`relative overflow-hidden flex items-center justify-center bg-gradient-to-br from-zinc-200 via-zinc-300/80 to-zinc-200 dark:from-[#202029] dark:via-[#17171E] dark:to-[#111116] text-zinc-500 dark:text-[#787886] border border-black/[0.06] dark:border-white/[0.07] ${className}`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-2 rounded-full border border-black/[0.05] dark:border-white/[0.05] pointer-events-none"
        />
        <Disc3
          className={
            size === 'sm'
              ? 'w-4 h-4 relative z-10'
              : size === 'lg'
              ? 'w-16 h-16 relative z-10'
              : 'w-8 h-8 relative z-10'
          }
          strokeWidth={1.35}
        />
      </div>
    );
  }

  const isEager = size === 'lg' || priority === 'high';

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={isEager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={isEager ? 'high' : 'low'}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(resolvedSrc)}
      className={`${
        fit === 'contain' ? 'object-contain' : 'object-cover'
      } bg-zinc-200 dark:bg-[#16161C] ${className}`}
    />
  );
});

export const PlaylistMosaicCover = memo(function PlaylistMosaicCover({
  tracks,
  alt,
  className = '',
}: {
  tracks: Track[];
  alt: string;
  className?: string;
}) {
  const uniqueCovers: Track[] = [];
  const seenUrls = new Set<string>();

  for (const t of tracks) {
    const key = t.artworkUrl || t.thumbnailUrl;
    if (key && !seenUrls.has(key)) {
      seenUrls.add(key);
      uniqueCovers.push(t);
    }
    if (uniqueCovers.length >= 4) break;
  }

  if (uniqueCovers.length === 0) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-gradient-to-br from-zinc-200 to-zinc-300/90 dark:from-[#202029] dark:to-[#131318] text-zinc-500 dark:text-[#787886] border border-black/[0.06] dark:border-white/[0.07] ${className}`}
      >
        <ListMusic className="w-7 h-7" strokeWidth={1.5} />
      </div>
    );
  }

  if (uniqueCovers.length < 4) {
    const primary = uniqueCovers[0];
    return (
      <CoverArt
        src={primary.artworkUrl}
        thumbnailSrc={primary.thumbnailUrl}
        alt={alt}
        size="sm"
        className={`border border-black/[0.06] dark:border-white/[0.08] ${className}`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt}
      className={`grid grid-cols-2 grid-rows-2 overflow-hidden bg-zinc-200 dark:bg-[#16161C] border border-black/[0.06] dark:border-white/[0.08] ${className}`}
    >
      {uniqueCovers.slice(0, 4).map((t) => (
        <CoverArt
          key={t.id}
          src={t.artworkUrl}
          thumbnailSrc={t.thumbnailUrl}
          alt=""
          size="sm"
          className="w-full h-full"
        />
      ))}
    </div>
  );
});

/**
 * Pure background ambient color wash derived from album/track artwork.
 * Never tints foreground artwork directly—strictly sits behind hero/modal containers
 * with calibrated scrims for Apple Music / Spotify-grade atmospheric depth.
 */
export const AmbientArtworkBackdrop = memo(function AmbientArtworkBackdrop({
  src,
  intensity = 'medium',
}: {
  src?: string;
  intensity?: 'subtle' | 'medium' | 'immersive';
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const opacityClass =
    intensity === 'immersive'
      ? 'opacity-40 dark:opacity-55'
      : intensity === 'subtle'
      ? 'opacity-20 dark:opacity-25'
      : 'opacity-25 dark:opacity-38';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full object-cover scale-150 blur-3xl saturate-150 transform-gpu ${opacityClass}`}
        />
      ) : (
        <div
          style={{
            backgroundImage:
              'radial-gradient(ellipse at top left, rgba(var(--accent-rgb), 0.24), transparent 58%)',
          }}
          className={`absolute inset-0 ${opacityClass}`}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-white/55 via-white/80 to-white dark:from-[#111115]/45 dark:via-[#111115]/80 dark:to-[#111115]" />
    </div>
  );
});

/**
 * Animated 3-bar equalizer indicator for active track rows and docks.
 */
export function PlayingEqBars({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-end justify-center gap-[2px] h-3.5 w-3.5 ${className}`}
    >
      <span className="w-[2.5px] h-full rounded-full bg-[var(--accent-ink)] eq-bar-1" />
      <span className="w-[2.5px] h-full rounded-full bg-[var(--accent-ink)] eq-bar-2" />
      <span className="w-[2.5px] h-full rounded-full bg-[var(--accent-ink)] eq-bar-3" />
    </span>
  );
}
