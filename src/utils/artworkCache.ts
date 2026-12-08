/**
 * Bounded LRU thumbnail cache that downscales high-resolution cover URLs to ~256px
 * for list rows and queue items without holding hundreds of 1024px decoded textures.
 */
const MAX_THUMB_CACHE_ENTRIES = 160;
const THUMB_MAX_DIM = 256;

const thumbUrlCache = new Map<string, string>();
const inFlightThumbs = new Map<string, Promise<string>>();

export function getCachedThumbnailSync(src: string): string | undefined {
  const hit = thumbUrlCache.get(src);
  if (!hit) return undefined;
  // Refresh LRU recency
  thumbUrlCache.delete(src);
  thumbUrlCache.set(src, hit);
  return hit;
}

export function clearCachedThumbnails(): void {
  thumbUrlCache.forEach((url, orig) => {
    if (url !== orig && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  });
  thumbUrlCache.clear();
  inFlightThumbs.clear();
}

function setCachedThumb(src: string, thumbUrl: string): void {
  if (thumbUrlCache.has(src)) {
    thumbUrlCache.delete(src);
  } else if (thumbUrlCache.size >= MAX_THUMB_CACHE_ENTRIES) {
    const oldestKey = thumbUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestUrl = thumbUrlCache.get(oldestKey);
      thumbUrlCache.delete(oldestKey);
      if (oldestUrl && oldestUrl !== oldestKey && oldestUrl.startsWith('blob:')) {
        URL.revokeObjectURL(oldestUrl);
      }
    }
  }
  thumbUrlCache.set(src, thumbUrl);
}

export function requestThumbnailUrl(src: string): Promise<string> {
  if (!src) return Promise.resolve('');
  const cached = getCachedThumbnailSync(src);
  if (cached) return Promise.resolve(cached);

  const pending = inFlightThumbs.get(src);
  if (pending) return pending;

  const task = (async () => {
    if (
      typeof document === 'undefined' ||
      typeof createImageBitmap === 'undefined' ||
      typeof fetch === 'undefined'
    ) {
      setCachedThumb(src, src);
      return src;
    }

    try {
      const res = await fetch(src);
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob);
      const maxDim = Math.max(bitmap.width, bitmap.height);
      if (maxDim <= THUMB_MAX_DIM + 32) {
        bitmap.close();
        setCachedThumb(src, src);
        return src;
      }

      const scale = THUMB_MAX_DIM / maxDim;
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        setCachedThumb(src, src);
        return src;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();

      const outBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
      );
      if (!outBlob) {
        setCachedThumb(src, src);
        return src;
      }
      const thumbUrl = URL.createObjectURL(outBlob);
      setCachedThumb(src, thumbUrl);
      return thumbUrl;
    } catch {
      setCachedThumb(src, src);
      return src;
    } finally {
      inFlightThumbs.delete(src);
    }
  })();

  inFlightThumbs.set(src, task);
  return task;
}
