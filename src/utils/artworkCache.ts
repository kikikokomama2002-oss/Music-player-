import type {
  ArtworkResizeRequest,
  ArtworkResizeResponse,
} from './artworkWorker';

export type ArtworkDprBucket = 1 | 2 | 3;
export type ArtworkSlotSize = 'sm' | 'md' | 'ambient';

const MAX_THUMB_CACHE_ENTRIES = 220;

const thumbUrlCache = new Map<string, string>();
const inFlightThumbs = new Map<string, Promise<string>>();

let artworkWorker: Worker | null = null;
let workerFailed = false;
let nextWorkerReqId = 1;
const workerCallbacks = new Map<
  number,
  (response: ArtworkResizeResponse) => void
>();

export function getCappedArtworkDprBucket(): ArtworkDprBucket {
  if (typeof window === 'undefined') return 1;
  const dpr = window.devicePixelRatio || 1;
  if (dpr >= 2.5) return 3;
  if (dpr >= 1.5) return 2;
  return 1;
}

export function getTargetDimForArtworkSlot(
  slot: ArtworkSlotSize,
  dprBucket: ArtworkDprBucket = getCappedArtworkDprBucket()
): number {
  if (slot === 'ambient') return 96;
  if (slot === 'md') return 200 * dprBucket;
  return 64 * dprBucket;
}

function buildCacheKey(
  src: string,
  slot: ArtworkSlotSize,
  dprBucket: ArtworkDprBucket
): string {
  return slot === 'ambient' ? `${slot}:${src}` : `${slot}:${dprBucket}x:${src}`;
}

function extractOrigSrcFromKey(key: string): string {
  const firstColon = key.indexOf(':');
  if (firstColon === -1) return key;
  if (key.startsWith('ambient:')) return key.slice(firstColon + 1);
  const secondColon = key.indexOf(':', firstColon + 1);
  return secondColon === -1 ? key : key.slice(secondColon + 1);
}

function getOrCreateWorker(): Worker | null {
  if (workerFailed) return null;
  if (artworkWorker) return artworkWorker;
  if (
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    return null;
  }

  try {
    const worker = new Worker(new URL('./artworkWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<ArtworkResizeResponse>) => {
      const payload = event.data;
      const cb = workerCallbacks.get(payload.id);
      if (cb) {
        workerCallbacks.delete(payload.id);
        cb(payload);
      }
    };
    worker.onerror = () => {
      workerFailed = true;
      workerCallbacks.forEach((cb, id) => {
        workerCallbacks.delete(id);
        cb({ id, error: true });
      });
      worker.terminate();
      artworkWorker = null;
    };
    artworkWorker = worker;
    return artworkWorker;
  } catch {
    workerFailed = true;
    return null;
  }
}

export function getCachedThumbnailSync(
  src: string,
  slot: ArtworkSlotSize = 'sm'
): string | undefined {
  if (!src) return undefined;
  const key = buildCacheKey(src, slot, getCappedArtworkDprBucket());
  const hit = thumbUrlCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU recency
  thumbUrlCache.delete(key);
  thumbUrlCache.set(key, hit);
  return hit;
}

export function clearCachedThumbnails(): void {
  thumbUrlCache.forEach((url, key) => {
    const orig = extractOrigSrcFromKey(key);
    if (url !== orig && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  });
  thumbUrlCache.clear();
  inFlightThumbs.clear();
}

function setCachedThumb(key: string, origSrc: string, thumbUrl: string): void {
  if (thumbUrlCache.has(key)) {
    thumbUrlCache.delete(key);
  } else if (thumbUrlCache.size >= MAX_THUMB_CACHE_ENTRIES) {
    const oldestKey = thumbUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestUrl = thumbUrlCache.get(oldestKey);
      const oldestOrig = extractOrigSrcFromKey(oldestKey);
      thumbUrlCache.delete(oldestKey);
      if (
        oldestUrl &&
        oldestUrl !== oldestOrig &&
        oldestUrl.startsWith('blob:')
      ) {
        URL.revokeObjectURL(oldestUrl);
      }
    }
  }
  thumbUrlCache.set(key, thumbUrl);
}

async function resizeViaWorker(
  worker: Worker,
  src: string,
  targetMaxDim: number,
  quality: number
): Promise<ArtworkResizeResponse> {
  return new Promise((resolve) => {
    const id = nextWorkerReqId++;
    workerCallbacks.set(id, resolve);
    const req: ArtworkResizeRequest = { id, src, targetMaxDim, quality };
    worker.postMessage(req);
  });
}

async function resizeOnMainThread(
  src: string,
  targetMaxDim: number,
  quality: number
): Promise<string> {
  if (
    typeof document === 'undefined' ||
    typeof createImageBitmap === 'undefined' ||
    typeof fetch === 'undefined'
  ) {
    return src;
  }

  const res = await fetch(src);
  if (!res.ok) return src;
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);
  const maxDim = Math.max(bitmap.width, bitmap.height);
  if (maxDim <= targetMaxDim + 16 || maxDim <= 0) {
    bitmap.close();
    return src;
  }

  const scale = targetMaxDim / maxDim;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return src;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const outBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
  );
  return outBlob ? URL.createObjectURL(outBlob) : src;
}

export function requestThumbnailUrl(
  src: string,
  slot: ArtworkSlotSize = 'sm'
): Promise<string> {
  if (!src) return Promise.resolve('');
  const dprBucket = getCappedArtworkDprBucket();
  const key = buildCacheKey(src, slot, dprBucket);
  const cached = thumbUrlCache.get(key);
  if (cached) {
    thumbUrlCache.delete(key);
    thumbUrlCache.set(key, cached);
    return Promise.resolve(cached);
  }

  const pending = inFlightThumbs.get(key);
  if (pending) return pending;

  const targetMaxDim = getTargetDimForArtworkSlot(slot, dprBucket);
  const quality = slot === 'ambient' ? 0.72 : slot === 'md' ? 0.88 : 0.85;

  const task = (async () => {
    try {
      const worker = getOrCreateWorker();
      if (worker) {
        const result = await resizeViaWorker(worker, src, targetMaxDim, quality);
        if (result.blob) {
          const url = URL.createObjectURL(result.blob);
          setCachedThumb(key, src, url);
          return url;
        }
        if (result.unchanged) {
          setCachedThumb(key, src, src);
          return src;
        }
      }

      const fallbackUrl = await resizeOnMainThread(src, targetMaxDim, quality);
      setCachedThumb(key, src, fallbackUrl);
      return fallbackUrl;
    } catch {
      setCachedThumb(key, src, src);
      return src;
    } finally {
      inFlightThumbs.delete(key);
    }
  })();

  inFlightThumbs.set(key, task);
  return task;
}
