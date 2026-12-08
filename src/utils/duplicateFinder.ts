import type { DuplicateGroup, DuplicateScanResult, Track } from '../types/music';
import { estimateBitrateKbps } from './musicLogic';

const CHUNK_SIZE = 16 * 1024; // 16 KB head + middle + tail slices

function formatRank(formatLabel: string): number {
  const f = (formatLabel || '').trim().toUpperCase();
  switch (f) {
    case 'FLAC':
      return 6;
    case 'WAV':
    case 'ALAC':
      return 5;
    case 'M4A':
    case 'AAC':
      return 4;
    case 'MP3':
      return 3;
    case 'OGG':
    case 'OPUS':
      return 2;
    default:
      return 1;
  }
}

export function pickRecommendedKeepTrackId(tracks: Track[]): string {
  if (tracks.length === 0) return '';
  const sorted = [...tracks].sort((a, b) => {
    const rankDiff = formatRank(b.formatLabel) - formatRank(a.formatLabel);
    if (rankDiff !== 0) return rankDiff;

    const bitrateA = estimateBitrateKbps(a.sizeBytes, a.durationSec, a.bitrateKbps);
    const bitrateB = estimateBitrateKbps(b.sizeBytes, b.durationSec, b.bitrateKbps);
    if (bitrateB !== bitrateA) return bitrateB - bitrateA;

    if (b.sizeBytes !== a.sizeBytes) return b.sizeBytes - a.sizeBytes;
    return (a.dateAdded || 0) - (b.dateAdded || 0);
  });
  return sorted[0].id;
}

export function normalizeTextKey(value: string | undefined): string {
  return (value || '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sampleHeadMiddleTailBytes(bytes: Uint8Array): Uint8Array {
  const len = bytes.length;
  if (len <= CHUNK_SIZE * 3) {
    return bytes;
  }
  const midStart = Math.max(0, Math.floor(len / 2 - CHUNK_SIZE / 2));
  const tailStart = Math.max(0, len - CHUNK_SIZE);
  const out = new Uint8Array(CHUNK_SIZE * 3);
  out.set(bytes.subarray(0, CHUNK_SIZE), 0);
  out.set(bytes.subarray(midStart, midStart + CHUNK_SIZE), CHUNK_SIZE);
  out.set(bytes.subarray(tailStart, tailStart + CHUNK_SIZE), CHUNK_SIZE * 2);
  return out;
}

export async function hashAudioSampleBytes(
  totalSizeBytes: number,
  sampleBytes: Uint8Array
): Promise<string> {
  const header = new Uint8Array(8);
  const dv = new DataView(header.buffer);
  dv.setUint32(0, Math.floor(totalSizeBytes / 0x100000000), false);
  dv.setUint32(4, totalSizeBytes >>> 0, false);

  const combined = new Uint8Array(8 + sampleBytes.length);
  combined.set(header, 0);
  combined.set(sampleBytes, 8);

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', combined);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Deterministic 128-bit dual FNV-1a fallback if subtle crypto is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < combined.length; i++) {
    h1 ^= combined[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= combined[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export interface DuplicateFinderDependencies {
  getFingerprints?: (trackIds: string[]) => Promise<Record<string, string>>;
  onProgress?: (processed: number, total: number, stage: string) => void;
  yieldEvery?: number;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function findDuplicateTracks(
  tracks: Track[],
  deps: DuplicateFinderDependencies = {}
): Promise<DuplicateScanResult> {
  const startedAt = Date.now();
  const totalTracks = tracks.length;

  if (totalTracks < 2) {
    return {
      groups: [],
      scannedTracks: totalTracks,
      hashedTracks: 0,
      durationMs: 0,
    };
  }

  deps.onProgress?.(0, totalTracks, 'Indexing file sizes and metadata...');

  // Pass 1: Bucket by exact sizeBytes (> 0) for fast byte-fingerprint candidate detection
  const sizeBuckets = new Map<number, Track[]>();
  const pathBuckets = new Map<string, Track[]>();

  for (const t of tracks) {
    if (t.sizeBytes > 0) {
      const list = sizeBuckets.get(t.sizeBytes) ?? [];
      list.push(t);
      sizeBuckets.set(t.sizeBytes, list);
    }
    const cleanPath = (t.filePath || '').trim().toLowerCase();
    if (cleanPath) {
      const pList = pathBuckets.get(cleanPath) ?? [];
      pList.push(t);
      pathBuckets.set(cleanPath, pList);
    }
  }

  // Gather candidate track IDs that share an exact file size
  const candidateTrackIds: string[] = [];
  const candidateSeen = new Set<string>();
  for (const bucket of sizeBuckets.values()) {
    if (bucket.length >= 2) {
      for (const t of bucket) {
        if (!candidateSeen.has(t.id)) {
          candidateSeen.add(t.id);
          candidateTrackIds.push(t.id);
        }
      }
    }
  }

  // Pass 2: Chunked partial fingerprinting on candidate matches only
  const fingerprints: Record<string, string> = {};
  const batchSize = Math.max(8, deps.yieldEvery ?? 24);

  if (deps.getFingerprints && candidateTrackIds.length > 0) {
    for (let i = 0; i < candidateTrackIds.length; i += batchSize) {
      const batch = candidateTrackIds.slice(i, i + batchSize);
      const batchHashes = await deps.getFingerprints(batch);
      Object.assign(fingerprints, batchHashes);
      deps.onProgress?.(
        Math.min(candidateTrackIds.length, i + batch.length),
        candidateTrackIds.length,
        'Fingerprinting audio candidates...'
      );
      await yieldToEventLoop();
    }
  }

  const groups: DuplicateGroup[] = [];
  const confirmedTrackIds = new Set<string>();
  const confirmedRepresentativeIds = new Set<string>();
  let groupCounter = 1;

  // 2A. Confirmed groups by identical partial content hash + sizeBytes
  const hashBuckets = new Map<string, Track[]>();
  for (const id of candidateTrackIds) {
    const hash = fingerprints[id];
    const track = tracks.find((t) => t.id === id);
    if (hash && track) {
      const key = `${track.sizeBytes}:${hash}`;
      const list = hashBuckets.get(key) ?? [];
      list.push(track);
      hashBuckets.set(key, list);
    }
  }

  for (const [key, list] of hashBuckets.entries()) {
    if (list.length >= 2) {
      const recommendedKeepId = pickRecommendedKeepTrackId(list);
      for (const t of list) confirmedTrackIds.add(t.id);
      if (recommendedKeepId) confirmedRepresentativeIds.add(recommendedKeepId);
      groups.push({
        id: `dup-confirmed-${groupCounter++}`,
        confidence: 'confirmed',
        reason: 'Identical file size and binary audio content hash',
        fingerprint: key.split(':')[1],
        recommendedKeepId,
        tracks: list,
      });
    }
  }

  // 2B. Confirmed groups by exact normalized filePath (if somehow indexed twice)
  for (const list of pathBuckets.values()) {
    const remaining = list.filter((t) => !confirmedTrackIds.has(t.id));
    if (remaining.length >= 2) {
      const recommendedKeepId = pickRecommendedKeepTrackId(remaining);
      for (const t of remaining) confirmedTrackIds.add(t.id);
      if (recommendedKeepId) confirmedRepresentativeIds.add(recommendedKeepId);
      groups.push({
        id: `dup-confirmed-${groupCounter++}`,
        confidence: 'confirmed',
        reason: 'Duplicate file path references',
        recommendedKeepId,
        tracks: remaining,
      });
    }
  }

  // Pass 3: Possible matches
  // 3A. Same exact file size + duration (within 1s) when binary hash wasn't matched/available
  const possibleTrackIds = new Set<string>();
  for (const list of sizeBuckets.values()) {
    const remaining = list.filter((t) => !confirmedTrackIds.has(t.id));
    if (remaining.length < 2) continue;

    // Sub-bucket by rounded durationSec (±1s tolerance via 2s bucket or direct diff check)
    const firstDur = Math.round(remaining[0].durationSec);
    const sameDuration = remaining.filter((t) => Math.abs(Math.round(t.durationSec) - firstDur) <= 1);
    if (sameDuration.length >= 2) {
      for (const t of sameDuration) possibleTrackIds.add(t.id);
      groups.push({
        id: `dup-possible-${groupCounter++}`,
        confidence: 'possible',
        reason: 'Identical file size and duration (metadata or tag bytes may differ)',
        recommendedKeepId: pickRecommendedKeepTrackId(sameDuration),
        tracks: sameDuration,
      });
    }
  }

  // 3B. Same normalized Title + Artist + Duration (±3s) across different encodes/formats/folders.
  // Keep each confirmed group's recommended representative eligible so a 3rd FLAC/different-bitrate copy is still detected.
  const metaBuckets = new Map<string, Track[]>();
  for (const t of tracks) {
    if (
      (confirmedTrackIds.has(t.id) && !confirmedRepresentativeIds.has(t.id)) ||
      possibleTrackIds.has(t.id)
    ) {
      continue;
    }
    const normTitle = normalizeTextKey(t.title);
    const normArtist = normalizeTextKey(t.artist);
    if (!normTitle || normTitle === 'untitled track') continue;

    // Use artist if known; avoid false positives on "unknown artist"
    const artistKey =
      normArtist && normArtist !== 'unknown artist' ? normArtist : '__unknown__';
    const key = `${normTitle}|${artistKey}`;
    const list = metaBuckets.get(key) ?? [];
    list.push(t);
    metaBuckets.set(key, list);
  }

  for (const bucket of metaBuckets.values()) {
    if (bucket.length < 2) continue;
    const sorted = [...bucket].sort((a, b) => a.durationSec - b.durationSec);
    let cluster: Track[] = [sorted[0]];
    const flushCluster = (items: Track[]) => {
      if (items.length < 2) return;
      const allUnknownArtist = items.every(
        (t) => normalizeTextKey(t.artist) === 'unknown artist' || !t.artist.trim()
      );
      if (allUnknownArtist) {
        const sameDurExact = items.every(
          (t) => Math.abs(t.durationSec - items[0].durationSec) <= 1
        );
        if (!sameDurExact) return;
      }
      groups.push({
        id: `dup-possible-${groupCounter++}`,
        confidence: 'possible',
        reason: 'Matching title, artist, and track duration (possibly different bitrate or format)',
        recommendedKeepId: pickRecommendedKeepTrackId(items),
        tracks: items,
      });
    };

    for (let i = 1; i < sorted.length; i++) {
      const prev = cluster[cluster.length - 1];
      const cur = sorted[i];
      if (Math.abs(cur.durationSec - prev.durationSec) <= 3) {
        cluster.push(cur);
      } else {
        flushCluster(cluster);
        cluster = [cur];
      }
    }
    flushCluster(cluster);
  }

  groups.sort((a, b) => {
    if (a.confidence !== b.confidence) {
      return a.confidence === 'confirmed' ? -1 : 1;
    }
    return b.tracks.length - a.tracks.length;
  });

  deps.onProgress?.(totalTracks, totalTracks, 'Scan complete');

  return {
    groups,
    scannedTracks: totalTracks,
    hashedTracks: Object.keys(fingerprints).length,
    durationMs: Date.now() - startedAt,
  };
}
