import type { TrackTagPatch } from '../types/music';
import { detectImageMime, parseAudioBinaryTags } from './audioMetadataParser';

export interface TagPatchValidationResult {
  valid: boolean;
  errors: string[];
}

export interface BinaryTagWriteResult {
  success: boolean;
  verified: boolean;
  bytes?: Uint8Array;
  format?: 'mp3' | 'flac' | 'mp4';
  error?: string;
}

export function validateTagPatch(
  patch: TrackTagPatch,
  isBatch = false
): TagPatchValidationResult {
  const errors: string[] = [];

  if (!isBatch && patch.title !== undefined && !patch.title.trim()) {
    errors.push('Title cannot be empty.');
  }
  if (patch.year !== undefined && patch.year !== null) {
    if (
      !Number.isInteger(patch.year) ||
      patch.year < 1900 ||
      patch.year > 2199
    ) {
      errors.push('Year must be a 4-digit year between 1900 and 2199.');
    }
  }
  if (patch.trackNumber !== undefined && patch.trackNumber !== null) {
    if (
      !Number.isInteger(patch.trackNumber) ||
      patch.trackNumber < 1 ||
      patch.trackNumber > 999
    ) {
      errors.push('Track number must be between 1 and 999.');
    }
  }
  if (patch.discNumber !== undefined && patch.discNumber !== null) {
    if (
      !Number.isInteger(patch.discNumber) ||
      patch.discNumber < 1 ||
      patch.discNumber > 99
    ) {
      errors.push('Disc number must be between 1 and 99.');
    }
  }
  if (patch.artworkMode === 'replace') {
    if (!patch.artworkBytes || patch.artworkBytes.length === 0) {
      errors.push('Replacement artwork image bytes are missing.');
    } else if (!detectImageMime(patch.artworkBytes)) {
      errors.push('Artwork file is not a supported JPEG, PNG, or WebP image.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function readUint24BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    ((bytes[offset + 3] << 24) >>> 0)
  );
}

function readSynchsafeInt(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function writeSynchsafeInt(value: number): [number, number, number, number] {
  return [
    (value >>> 21) & 0x7f,
    (value >>> 14) & 0x7f,
    (value >>> 7) & 0x7f,
    value & 0x7f,
  ];
}

function writeUint32BEBytes(value: number): [number, number, number, number] {
  return [
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ];
}

function writeUint32LEBytes(value: number): [number, number, number, number] {
  return [
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  ];
}

function concatArrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

const utf8Encoder = new TextEncoder();
const asciiDecoder = new TextDecoder('iso-8859-1');
const utf8Decoder = new TextDecoder('utf-8');

function detectAudioContainerFormat(
  bytes: Uint8Array,
  formatHint?: string
): 'mp3' | 'flac' | 'mp4' | 'ogg' | 'wav' | 'unknown' {
  if (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return 'mp3';
  }
  if (bytes.length >= 4 && bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
    return 'flac';
  }
  if (bytes.length >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return 'ogg';
  }
  if (bytes.length >= 12 && asciiDecoder.decode(bytes.subarray(4, 8)) === 'ftyp') {
    return 'mp4';
  }
  if (
    bytes.length >= 12 &&
    asciiDecoder.decode(bytes.subarray(0, 4)) === 'RIFF' &&
    asciiDecoder.decode(bytes.subarray(8, 12)) === 'WAVE'
  ) {
    return 'wav';
  }
  // Raw MP3 without existing ID3v2 header (sync frame FF FB / FF F3 / FF F2)
  if (
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) ||
    formatHint?.toUpperCase() === 'MP3'
  ) {
    return 'mp3';
  }
  const h = (formatHint || '').toUpperCase();
  if (h === 'FLAC') return 'flac';
  if (h === 'M4A' || h === 'M4A / AAC' || h === 'MP4') return 'mp4';
  if (h === 'OGG' || h === 'OPUS') return 'ogg';
  if (h === 'WAV') return 'wav';
  return 'unknown';
}

// ============================================================================
// 1. MP3 / ID3v2.3 Writer (Preserves existing non-edited frames like USLT/SYLT)
// ============================================================================

function buildId3v23TextFrame(frameId: string, text: string): Uint8Array {
  const textBytes = utf8Encoder.encode(text);
  // Use UTF-16 with BOM for ID3v2.3 widest compatibility? Wait: audioMetadataParser decodes encoding 3 (UTF-8) cleanly AND Media3/ExoPlayer supports ID3v2.3/2.4 UTF-8. Let's encode ID3v2.4 when writing UTF-8 cleanly OR encode UTF-16LE with BOM for ID3v2.3!
  // Encoding 1 (UTF-16LE with BOM 0xFF 0xFE) is strictly valid in BOTH ID3v2.3 and ID3v2.4 and parsed cleanly by Android MediaMetadataRetriever + Cadence parser.
  const utf16 = new Uint8Array(2 + text.length * 2);
  utf16[0] = 0xff;
  utf16[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    utf16[2 + i * 2] = code & 0xff;
    utf16[2 + i * 2 + 1] = (code >>> 8) & 0xff;
  }
  const payloadSize = 1 + utf16.length;
  const out = new Uint8Array(10 + payloadSize);
  for (let i = 0; i < 4; i++) out[i] = frameId.charCodeAt(i);
  const s = writeUint32BEBytes(payloadSize);
  out[4] = s[0];
  out[5] = s[1];
  out[6] = s[2];
  out[7] = s[3];
  out[8] = 0;
  out[9] = 0;
  out[10] = 1; // UTF-16 with BOM
  out.set(utf16, 11);
  // Silence unused warning
  void textBytes;
  return out;
}

function buildId3v23ApicFrame(imgBytes: Uint8Array, mime: string): Uint8Array {
  const mimeBytes = utf8Encoder.encode(mime || 'image/jpeg');
  const payloadLen = 1 + mimeBytes.length + 1 + 1 + 1 + imgBytes.length;
  const out = new Uint8Array(10 + payloadLen);
  out[0] = 0x41; // A
  out[1] = 0x50; // P
  out[2] = 0x49; // I
  out[3] = 0x43; // C
  const s = writeUint32BEBytes(payloadLen);
  out[4] = s[0];
  out[5] = s[1];
  out[6] = s[2];
  out[7] = s[3];
  out[8] = 0;
  out[9] = 0;
  let p = 10;
  out[p++] = 0; // Latin-1
  out.set(mimeBytes, p);
  p += mimeBytes.length;
  out[p++] = 0; // NUL
  out[p++] = 3; // Cover (front)
  out[p++] = 0; // empty description NUL
  out.set(imgBytes, p);
  return out;
}

function extractPreservedId3v23Frames(
  bytes: Uint8Array,
  replacedIds: Set<string>
): { audioOffset: number; preservedFrames: Uint8Array[] } {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return { audioOffset: 0, preservedFrames: [] };
  }
  const version = bytes[3];
  const flags = bytes[5];
  const tagSize = readSynchsafeInt(bytes, 6);
  const audioOffset = Math.min(bytes.length, 10 + tagSize);
  const preserved: Uint8Array[] = [];

  if ((version !== 3 && version !== 4) || (flags & 0x80) !== 0) {
    // Do not try to re-emit v2.2 or unsynchronized v2 raw frames blindly; audio starts cleanly at audioOffset
    return { audioOffset, preservedFrames: [] };
  }

  let pos = 10;
  const tagEnd = audioOffset;
  if ((flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
    const extSize = version === 4 ? readSynchsafeInt(bytes, pos) : readUint32BE(bytes, pos);
    pos += version === 4 ? extSize : 4 + extSize;
  }

  while (pos + 10 <= tagEnd) {
    const frameId = asciiDecoder.decode(bytes.subarray(pos, pos + 4));
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
    const rawSize =
      version === 4 ? readSynchsafeInt(bytes, pos + 4) : readUint32BE(bytes, pos + 4);
    if (rawSize <= 0 || pos + 10 + rawSize > tagEnd) break;
    const payload = bytes.subarray(pos + 10, pos + 10 + rawSize);

    if (!replacedIds.has(frameId)) {
      if (version === 3) {
        preserved.push(bytes.slice(pos, pos + 10 + rawSize));
      } else {
        // Re-header as v2.3 big-endian frame size
        const f = new Uint8Array(10 + payload.length);
        f.set(bytes.subarray(pos, pos + 4), 0);
        const s = writeUint32BEBytes(payload.length);
        f[4] = s[0];
        f[5] = s[1];
        f[6] = s[2];
        f[7] = s[3];
        f[8] = bytes[pos + 8] & 0xe0;
        f[9] = 0;
        f.set(payload, 10);
        preserved.push(f);
      }
    }
    pos += 10 + rawSize;
  }

  return { audioOffset, preservedFrames: preserved };
}

function writeMp3Tags(bytes: Uint8Array, patch: TrackTagPatch): Uint8Array {
  const existing = parseAudioBinaryTags(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);

  const mergedTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
  const mergedArtist = patch.artist !== undefined ? patch.artist.trim() : existing.artist;
  const mergedAlbum = patch.album !== undefined ? patch.album.trim() : existing.album;
  const mergedAlbumArtist =
    patch.albumArtist !== undefined ? patch.albumArtist.trim() : existing.albumArtist;
  const mergedGenre = patch.genre !== undefined ? patch.genre.trim() : existing.genre;
  const mergedYear =
    patch.year !== undefined ? (patch.year ?? undefined) : existing.year;
  const mergedTrack =
    patch.trackNumber !== undefined
      ? (patch.trackNumber ?? undefined)
      : existing.trackNumber;
  const mergedDisc =
    patch.discNumber !== undefined
      ? (patch.discNumber ?? undefined)
      : existing.discNumber;

  const replacedIds = new Set<string>([
    'TIT2',
    'TPE1',
    'TALB',
    'TPE2',
    'TCON',
    'TYER',
    'TDRC',
    'TRCK',
    'TPOS',
  ]);
  if (patch.artworkMode === 'replace' || patch.artworkMode === 'remove') {
    replacedIds.add('APIC');
  }

  const { audioOffset, preservedFrames } = extractPreservedId3v23Frames(
    bytes,
    replacedIds
  );

  const newFrames: Uint8Array[] = [];
  if (mergedTitle) newFrames.push(buildId3v23TextFrame('TIT2', mergedTitle));
  if (mergedArtist) newFrames.push(buildId3v23TextFrame('TPE1', mergedArtist));
  if (mergedAlbum) newFrames.push(buildId3v23TextFrame('TALB', mergedAlbum));
  if (mergedAlbumArtist) {
    newFrames.push(buildId3v23TextFrame('TPE2', mergedAlbumArtist));
  }
  if (mergedGenre) newFrames.push(buildId3v23TextFrame('TCON', mergedGenre));
  if (mergedYear) newFrames.push(buildId3v23TextFrame('TYER', String(mergedYear)));
  if (mergedTrack) {
    newFrames.push(buildId3v23TextFrame('TRCK', String(mergedTrack)));
  }
  if (mergedDisc) {
    newFrames.push(buildId3v23TextFrame('TPOS', String(mergedDisc)));
  }
  if (
    patch.artworkMode === 'replace' &&
    patch.artworkBytes &&
    patch.artworkBytes.length > 0
  ) {
    const mime =
      patch.artworkMime ||
      detectImageMime(patch.artworkBytes) ||
      'image/jpeg';
    newFrames.push(buildId3v23ApicFrame(patch.artworkBytes, mime));
  }

  const allFrames = [...newFrames, ...preservedFrames];
  const padding = new Uint8Array(128);
  const body = concatArrays([...allFrames, padding]);
  const header = new Uint8Array(10);
  header[0] = 0x49;
  header[1] = 0x44;
  header[2] = 0x33;
  header[3] = 3; // ID3v2.3
  header[4] = 0;
  header[5] = 0;
  const sync = writeSynchsafeInt(body.length);
  header[6] = sync[0];
  header[7] = sync[1];
  header[8] = sync[2];
  header[9] = sync[3];

  const audioFrames = bytes.subarray(audioOffset);
  return concatArrays([header, body, audioFrames]);
}

// ============================================================================
// 2. FLAC Writer (Preserves STREAMINFO, other metadata blocks, & audio frames)
// ============================================================================

function buildFlacPicturePayload(imgBytes: Uint8Array, mime: string): Uint8Array {
  const mimeBytes = utf8Encoder.encode(mime || 'image/jpeg');
  const out = new Uint8Array(32 + mimeBytes.length + imgBytes.length);
  let p = 0;
  out.set(writeUint32BEBytes(3), p); // Front cover
  p += 4;
  out.set(writeUint32BEBytes(mimeBytes.length), p);
  p += 4;
  out.set(mimeBytes, p);
  p += mimeBytes.length;
  // descLen(4), width(4), height(4), depth(4), colors(4) -> 20 zeros
  p += 20;
  out.set(writeUint32BEBytes(imgBytes.length), p);
  p += 4;
  out.set(imgBytes, p);
  return out;
}

function writeFlacTags(bytes: Uint8Array, patch: TrackTagPatch): Uint8Array {
  if (
    bytes.length < 42 ||
    bytes[0] !== 0x66 ||
    bytes[1] !== 0x4c ||
    bytes[2] !== 0x61 ||
    bytes[3] !== 0x43
  ) {
    throw new Error('Invalid FLAC stream header.');
  }

  let pos = 4;
  let isLast = false;
  let streamInfoPayload: Uint8Array | null = null;
  let existingVendor = 'Cadence Studio';
  const preservedComments: Array<{ key: string; rawEntry: string }> = [];
  const otherBlocks: Array<{ type: number; payload: Uint8Array }> = [];

  while (!isLast && pos + 4 <= bytes.length) {
    const header = bytes[pos];
    isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = readUint24BE(bytes, pos + 1);
    pos += 4;
    if (pos + blockLen > bytes.length) {
      throw new Error('Corrupted FLAC metadata block length.');
    }
    const payload = bytes.subarray(pos, pos + blockLen);
    pos += blockLen;

    if (blockType === 0) {
      streamInfoPayload = payload.slice();
    } else if (blockType === 1) {
      // Skip old padding; we'll append clean padding if needed
    } else if (blockType === 4 && payload.length >= 8) {
      let vp = 0;
      const vLen = readUint32LE(payload, vp);
      vp += 4;
      if (vp + vLen <= payload.length) {
        existingVendor = utf8Decoder.decode(payload.subarray(vp, vp + vLen)) || existingVendor;
        vp += vLen;
      }
      if (vp + 4 <= payload.length) {
        const count = readUint32LE(payload, vp);
        vp += 4;
        for (let i = 0; i < count && vp + 4 <= payload.length; i++) {
          const cLen = readUint32LE(payload, vp);
          vp += 4;
          if (vp + cLen > payload.length) break;
          const entry = utf8Decoder.decode(payload.subarray(vp, vp + cLen));
          vp += cLen;
          const eq = entry.indexOf('=');
          if (eq > 0) {
            preservedComments.push({
              key: entry.slice(0, eq).trim().toUpperCase(),
              rawEntry: entry,
            });
          }
        }
      }
    } else if (blockType === 6) {
      if (patch.artworkMode === 'keep' || patch.artworkMode === undefined) {
        otherBlocks.push({ type: 6, payload: payload.slice() });
      }
    } else {
      otherBlocks.push({ type: blockType, payload: payload.slice() });
    }
  }

  if (!streamInfoPayload) {
    throw new Error('FLAC file is missing STREAMINFO metadata block.');
  }
  const audioOffset = pos;

  const existingTags = parseAudioBinaryTags(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  );

  const managedKeys = new Set([
    'TITLE',
    'ARTIST',
    'ALBUM',
    'ALBUMARTIST',
    'ALBUM ARTIST',
    'GENRE',
    'DATE',
    'YEAR',
    'TRACKNUMBER',
    'DISCNUMBER',
    'DISC',
  ]);
  if (patch.artworkMode === 'remove' || patch.artworkMode === 'replace') {
    managedKeys.add('METADATA_BLOCK_PICTURE');
  }

  const finalCommentEntries: string[] = preservedComments
    .filter((c) => !managedKeys.has(c.key))
    .map((c) => c.rawEntry);

  const pushTag = (k: string, val: string | number | null | undefined) => {
    if (val === undefined || val === null) return;
    const str = String(val).trim();
    if (str) finalCommentEntries.push(`${k}=${str}`);
  };

  pushTag('TITLE', patch.title !== undefined ? patch.title : existingTags.title);
  pushTag('ARTIST', patch.artist !== undefined ? patch.artist : existingTags.artist);
  pushTag('ALBUM', patch.album !== undefined ? patch.album : existingTags.album);
  pushTag(
    'ALBUMARTIST',
    patch.albumArtist !== undefined ? patch.albumArtist : existingTags.albumArtist
  );
  pushTag('GENRE', patch.genre !== undefined ? patch.genre : existingTags.genre);
  pushTag('DATE', patch.year !== undefined ? patch.year : existingTags.year);
  pushTag(
    'TRACKNUMBER',
    patch.trackNumber !== undefined ? patch.trackNumber : existingTags.trackNumber
  );
  pushTag(
    'DISCNUMBER',
    patch.discNumber !== undefined ? patch.discNumber : existingTags.discNumber
  );

  const vendorBytes = utf8Encoder.encode(existingVendor);
  const entryBuffers = finalCommentEntries.map((s) => utf8Encoder.encode(s));
  const vorbisPayloadLen =
    4 +
    vendorBytes.length +
    4 +
    entryBuffers.reduce((sum, b) => sum + 4 + b.length, 0);
  const vorbisPayload = new Uint8Array(vorbisPayloadLen);
  let wp = 0;
  vorbisPayload.set(writeUint32LEBytes(vendorBytes.length), wp);
  wp += 4;
  vorbisPayload.set(vendorBytes, wp);
  wp += vendorBytes.length;
  vorbisPayload.set(writeUint32LEBytes(entryBuffers.length), wp);
  wp += 4;
  for (const eb of entryBuffers) {
    vorbisPayload.set(writeUint32LEBytes(eb.length), wp);
    wp += 4;
    vorbisPayload.set(eb, wp);
    wp += eb.length;
  }

  const outBlocks: Array<{ type: number; payload: Uint8Array }> = [
    { type: 0, payload: streamInfoPayload },
    { type: 4, payload: vorbisPayload },
    ...otherBlocks,
  ];

  if (
    patch.artworkMode === 'replace' &&
    patch.artworkBytes &&
    patch.artworkBytes.length > 0
  ) {
    const mime =
      patch.artworkMime ||
      detectImageMime(patch.artworkBytes) ||
      'image/jpeg';
    outBlocks.push({
      type: 6,
      payload: buildFlacPicturePayload(patch.artworkBytes, mime),
    });
  }

  outBlocks.push({ type: 1, payload: new Uint8Array(128) }); // PADDING

  const chunks: Uint8Array[] = [new Uint8Array([0x66, 0x4c, 0x61, 0x43])];
  for (let i = 0; i < outBlocks.length; i++) {
    const b = outBlocks[i];
    const lastBit = i === outBlocks.length - 1 ? 0x80 : 0x00;
    const len = b.payload.length;
    chunks.push(
      new Uint8Array([
        lastBit | (b.type & 0x7f),
        (len >>> 16) & 0xff,
        (len >>> 8) & 0xff,
        len & 0xff,
      ])
    );
    chunks.push(b.payload);
  }
  chunks.push(bytes.subarray(audioOffset));
  return concatArrays(chunks);
}

// ============================================================================
// 3. MP4 / M4A Writer (Updates moov.udta.meta.ilst & adjusts stco/co64 offsets)
// ============================================================================

function makeMp4Box(typeStr: string, payload: Uint8Array): Uint8Array {
  const box = new Uint8Array(8 + payload.length);
  box.set(writeUint32BEBytes(box.length), 0);
  for (let i = 0; i < 4; i++) {
    box[4 + i] = typeStr.charCodeAt(i) & 0xff;
  }
  box.set(payload, 8);
  return box;
}

function makeMp4DataAtom(dataTypeFlag: number, valueBytes: Uint8Array): Uint8Array {
  const payload = new Uint8Array(8 + valueBytes.length);
  payload.set(writeUint32BEBytes(dataTypeFlag), 0);
  // 4 bytes locale = 0
  payload.set(valueBytes, 8);
  return makeMp4Box('data', payload);
}

function buildMp4IlstItem(fourCc: string, dataFlag: number, valBytes: Uint8Array): Uint8Array {
  return makeMp4Box(fourCc, makeMp4DataAtom(dataFlag, valBytes));
}

function buildMp4IntPairBytes(num: number): Uint8Array {
  return new Uint8Array([0, 0, (num >>> 8) & 0xff, num & 0xff, 0, 0, 0, 0]);
}

function shiftMp4ChunkOffsetsInBoxTree(
  bytes: Uint8Array,
  start: number,
  end: number,
  delta: number,
  minOffsetThreshold: number
): void {
  if (delta === 0) return;
  let pos = start;
  while (pos + 8 <= end) {
    const size = readUint32BE(bytes, pos);
    if (size < 8 || pos + size > end) break;
    const type = asciiDecoder.decode(bytes.subarray(pos + 4, pos + 8));
    if (
      type === 'trak' ||
      type === 'mdia' ||
      type === 'minf' ||
      type === 'stbl'
    ) {
      shiftMp4ChunkOffsetsInBoxTree(bytes, pos + 8, pos + size, delta, minOffsetThreshold);
    } else if (type === 'stco' && size >= 16) {
      const entryCount = readUint32BE(bytes, pos + 12);
      for (let i = 0; i < entryCount && pos + 16 + (i + 1) * 4 <= pos + size; i++) {
        const off = pos + 16 + i * 4;
        const val = readUint32BE(bytes, off);
        if (val >= minOffsetThreshold) {
          const updated = Math.max(0, val + delta);
          bytes.set(writeUint32BEBytes(updated), off);
        }
      }
    } else if (type === 'co64' && size >= 16) {
      const entryCount = readUint32BE(bytes, pos + 12);
      for (let i = 0; i < entryCount && pos + 16 + (i + 1) * 8 <= pos + size; i++) {
        const off = pos + 16 + i * 8;
        const hi = readUint32BE(bytes, off);
        const lo = readUint32BE(bytes, off + 4);
        const val = hi * 0x100000000 + lo;
        if (val >= minOffsetThreshold) {
          const updated = Math.max(0, val + delta);
          const newHi = Math.floor(updated / 0x100000000);
          const newLo = updated >>> 0;
          bytes.set(writeUint32BEBytes(newHi), off);
          bytes.set(writeUint32BEBytes(newLo), off + 4);
        }
      }
    }
    pos += size;
  }
}

function writeMp4Tags(bytes: Uint8Array, patch: TrackTagPatch): Uint8Array {
  let pos = 0;
  let moovStart = -1;
  let moovEnd = -1;
  let mdatStart = -1;

  while (pos + 8 <= bytes.length) {
    let size = readUint32BE(bytes, pos);
    const type = asciiDecoder.decode(bytes.subarray(pos + 4, pos + 8));
    if (size === 0) size = bytes.length - pos;
    if (size < 8 || pos + size > bytes.length) break;
    if (type === 'moov') {
      moovStart = pos;
      moovEnd = pos + size;
    } else if (type === 'mdat' && mdatStart === -1) {
      mdatStart = pos;
    }
    pos += size;
  }

  if (moovStart < 0 || moovEnd <= moovStart + 8) {
    throw new Error('Invalid M4A/MP4 container: missing moov atom.');
  }

  const existing = parseAudioBinaryTags(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  );

  // Build new ilst children
  const ilstChildren: Uint8Array[] = [];
  const mergedTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
  const mergedArtist = patch.artist !== undefined ? patch.artist.trim() : existing.artist;
  const mergedAlbum = patch.album !== undefined ? patch.album.trim() : existing.album;
  const mergedAlbumArtist =
    patch.albumArtist !== undefined ? patch.albumArtist.trim() : existing.albumArtist;
  const mergedGenre = patch.genre !== undefined ? patch.genre.trim() : existing.genre;
  const mergedYear =
    patch.year !== undefined ? (patch.year ?? undefined) : existing.year;
  const mergedTrack =
    patch.trackNumber !== undefined
      ? (patch.trackNumber ?? undefined)
      : existing.trackNumber;
  const mergedDisc =
    patch.discNumber !== undefined
      ? (patch.discNumber ?? undefined)
      : existing.discNumber;

  if (mergedTitle) ilstChildren.push(buildMp4IlstItem('\xa9nam', 1, utf8Encoder.encode(mergedTitle)));
  if (mergedArtist) ilstChildren.push(buildMp4IlstItem('\xa9ART', 1, utf8Encoder.encode(mergedArtist)));
  if (mergedAlbumArtist) ilstChildren.push(buildMp4IlstItem('aART', 1, utf8Encoder.encode(mergedAlbumArtist)));
  if (mergedAlbum) ilstChildren.push(buildMp4IlstItem('\xa9alb', 1, utf8Encoder.encode(mergedAlbum)));
  if (mergedGenre) ilstChildren.push(buildMp4IlstItem('\xa9gen', 1, utf8Encoder.encode(mergedGenre)));
  if (mergedYear) ilstChildren.push(buildMp4IlstItem('\xa9day', 1, utf8Encoder.encode(String(mergedYear))));
  if (existing.lyrics) ilstChildren.push(buildMp4IlstItem('\xa9lyr', 1, utf8Encoder.encode(existing.lyrics)));
  if (mergedTrack) ilstChildren.push(buildMp4IlstItem('trkn', 0, buildMp4IntPairBytes(mergedTrack)));
  if (mergedDisc) ilstChildren.push(buildMp4IlstItem('disk', 0, buildMp4IntPairBytes(mergedDisc)));

  if (patch.artworkMode === 'replace' && patch.artworkBytes && patch.artworkBytes.length > 0) {
    const mime = patch.artworkMime || detectImageMime(patch.artworkBytes) || 'image/jpeg';
    const covrFlag = mime === 'image/png' ? 14 : 13;
    ilstChildren.push(buildMp4IlstItem('covr', covrFlag, patch.artworkBytes));
  } else if (
    (patch.artworkMode === 'keep' || patch.artworkMode === undefined) &&
    existing.artworkBytes &&
    existing.artworkBytes.length > 0
  ) {
    const covrFlag = existing.artworkMime === 'image/png' ? 14 : 13;
    ilstChildren.push(buildMp4IlstItem('covr', covrFlag, existing.artworkBytes));
  }

  const hdlrPayload = new Uint8Array([
    0, 0, 0, 0, // version/flags
    0, 0, 0, 0, // pre_defined
    0x6d, 0x64, 0x69, 0x72, // 'mdir'
    0x61, 0x70, 0x70, 0x6c, // 'appl'
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const hdlrBox = makeMp4Box('hdlr', hdlrPayload);
  const ilstBox = makeMp4Box('ilst', concatArrays(ilstChildren));
  const metaPayload = concatArrays([new Uint8Array(4), hdlrBox, ilstBox]);
  const metaBox = makeMp4Box('meta', metaPayload);
  const udtaBox = makeMp4Box('udta', metaBox);

  // Copy existing children of moov except udta
  const moovChildren: Uint8Array[] = [];
  let cp = moovStart + 8;
  while (cp + 8 <= moovEnd) {
    const cSize = readUint32BE(bytes, cp);
    if (cSize < 8 || cp + cSize > moovEnd) break;
    const cType = asciiDecoder.decode(bytes.subarray(cp + 4, cp + 8));
    if (cType !== 'udta') {
      moovChildren.push(bytes.slice(cp, cp + cSize));
    }
    cp += cSize;
  }
  moovChildren.push(udtaBox);

  const newMoov = makeMp4Box('moov', concatArrays(moovChildren));
  const oldMoovSize = moovEnd - moovStart;
  const delta = newMoov.length - oldMoovSize;

  // If moov comes before mdat, mdat shifts by delta -> update stco/co64 offsets >= moovEnd
  if (mdatStart > moovStart && delta !== 0) {
    shiftMp4ChunkOffsetsInBoxTree(newMoov, 8, newMoov.length, delta, moovEnd);
  }

  return concatArrays([
    bytes.subarray(0, moovStart),
    newMoov,
    bytes.subarray(moovEnd),
  ]);
}

// ============================================================================
// Public Entry: Lossless Rewrite + Mandatory Readback Verification
// ============================================================================

export function writeTagsToAudioBytes(
  sourceBytes: Uint8Array,
  patch: TrackTagPatch,
  formatHint?: string,
  isBatch = false
): BinaryTagWriteResult {
  const validation = validateTagPatch(patch, isBatch);
  if (!validation.valid) {
    return {
      success: false,
      verified: false,
      error: validation.errors.join(' '),
    };
  }

  const fmt = detectAudioContainerFormat(sourceBytes, formatHint);
  if (fmt !== 'mp3' && fmt !== 'flac' && fmt !== 'mp4') {
    const label =
      fmt === 'ogg'
        ? 'OGG/OPUS'
        : fmt === 'wav'
        ? 'WAV'
        : formatHint || 'this audio format';
    return {
      success: false,
      verified: false,
      error: `Lossless container tag writing is supported for MP3, FLAC, and M4A/MP4 files (${label} is read-only in this build).`,
    };
  }

  try {
    const rewritten =
      fmt === 'mp3'
        ? writeMp3Tags(sourceBytes, patch)
        : fmt === 'flac'
        ? writeFlacTags(sourceBytes, patch)
        : writeMp4Tags(sourceBytes, patch);

    // Mandatory readback verification before reporting success
    const verifiedTags = parseAudioBinaryTags(
      rewritten.buffer.slice(
        rewritten.byteOffset,
        rewritten.byteOffset + rewritten.byteLength
      ) as ArrayBuffer
    );

    const mismatches: string[] = [];
    if (patch.title !== undefined && patch.title.trim()) {
      if (verifiedTags.title !== patch.title.trim()) mismatches.push('title');
    }
    if (patch.artist !== undefined && patch.artist.trim()) {
      if (verifiedTags.artist !== patch.artist.trim()) mismatches.push('artist');
    }
    if (patch.album !== undefined && patch.album.trim()) {
      if (verifiedTags.album !== patch.album.trim()) mismatches.push('album');
    }
    if (patch.albumArtist !== undefined && patch.albumArtist.trim()) {
      if (verifiedTags.albumArtist !== patch.albumArtist.trim()) {
        mismatches.push('albumArtist');
      }
    }
    if (patch.genre !== undefined && patch.genre.trim()) {
      if (verifiedTags.genre !== patch.genre.trim()) mismatches.push('genre');
    }
    if (patch.year !== undefined && patch.year !== null) {
      if (verifiedTags.year !== patch.year) mismatches.push('year');
    }
    if (patch.trackNumber !== undefined && patch.trackNumber !== null) {
      if (verifiedTags.trackNumber !== patch.trackNumber) {
        mismatches.push('trackNumber');
      }
    }
    if (patch.discNumber !== undefined && patch.discNumber !== null) {
      if (verifiedTags.discNumber !== patch.discNumber) {
        mismatches.push('discNumber');
      }
    }
    if (patch.artworkMode === 'remove' && verifiedTags.artworkBytes) {
      mismatches.push('artwork removal');
    }
    if (patch.artworkMode === 'replace' && !verifiedTags.artworkBytes) {
      mismatches.push('artwork');
    }

    if (mismatches.length > 0) {
      return {
        success: false,
        verified: false,
        error: `Tag verification failed on readback for: ${mismatches.join(', ')}.`,
      };
    }

    return {
      success: true,
      verified: true,
      bytes: rewritten,
      format: fmt,
    };
  } catch (err) {
    return {
      success: false,
      verified: false,
      error:
        err instanceof Error ? err.message : 'Unable to write metadata tags.',
    };
  }
}

export async function writeTagsToAudioBlob(
  blob: Blob,
  patch: TrackTagPatch,
  formatHint?: string,
  isBatch = false
): Promise<{ result: BinaryTagWriteResult; updatedBlob?: Blob }> {
  const buf = await blob.arrayBuffer();
  const res = writeTagsToAudioBytes(
    new Uint8Array(buf),
    patch,
    formatHint,
    isBatch
  );
  if (!res.success || !res.bytes) {
    return { result: res };
  }
  const cleanBytes = new Uint8Array(res.bytes);
  return {
    result: res,
    updatedBlob: new Blob([cleanBytes], {
      type: blob.type || 'audio/mpeg',
    }),
  };
}
