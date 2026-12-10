export interface ArtworkResizeRequest {
  id: number;
  src: string;
  targetMaxDim: number;
  quality: number;
}

export interface ArtworkResizeResponse {
  id: number;
  blob?: Blob;
  unchanged?: boolean;
  error?: boolean;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ArtworkResizeRequest>) => void) | null;
  postMessage: (message: ArtworkResizeResponse) => void;
};

workerScope.onmessage = async (event: MessageEvent<ArtworkResizeRequest>) => {
  const { id, src, targetMaxDim, quality } = event.data;
  try {
    if (
      typeof fetch !== 'function' ||
      typeof createImageBitmap !== 'function' ||
      typeof OffscreenCanvas === 'undefined'
    ) {
      workerScope.postMessage({ id, error: true });
      return;
    }

    const res = await fetch(src);
    if (!res.ok) {
      workerScope.postMessage({ id, error: true });
      return;
    }

    const sourceBlob = await res.blob();
    const bitmap = await createImageBitmap(sourceBlob);
    const maxDim = Math.max(bitmap.width, bitmap.height);

    if (maxDim <= targetMaxDim + 16 || maxDim <= 0) {
      bitmap.close();
      workerScope.postMessage({ id, unchanged: true });
      return;
    }

    const scale = targetMaxDim / maxDim;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      workerScope.postMessage({ id, error: true });
      return;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    let outBlob: Blob;
    try {
      outBlob = await canvas.convertToBlob({
        type: 'image/webp',
        quality,
      });
    } catch {
      outBlob = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality,
      });
    }

    workerScope.postMessage({ id, blob: outBlob });
  } catch {
    workerScope.postMessage({ id, error: true });
  }
};
