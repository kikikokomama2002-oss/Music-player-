import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppSettings, Playlist, Track } from '../types/music';
import { parseAudioBinaryTags } from './audioMetadataParser';
import { validateTagPatch, writeTagsToAudioBytes } from './audioTagWriter';
import {
  CADENCE_BACKUP_VERSION,
  applyBackupRestore,
  buildBackupPayload,
  buildBackupRestorePreview,
  validateAndParseBackup,
} from './backupRestore';
import {
  findDuplicateTracks,
  hashAudioSampleBytes,
  pickRecommendedKeepTrackId,
  sampleHeadMiddleTailBytes,
} from './duplicateFinder';
import {
  DEFAULT_LIBRARY_FILTERS,
  applyLibraryFilters,
  countActiveFilters,
  extractFilterFacets,
  togglePinnedFolder,
} from './libraryFilters';
import {
  createInitialQueues,
  createNamedQueue,
  deleteSavedQueue,
  pruneMissingQueueTracks,
  renameSavedQueue,
  switchSavedQueue,
  syncActiveQueueSnapshot,
  validateQueueName,
} from './queueManager';
import {
  DEFAULT_SMART_PLAYLIST_SETTINGS,
  evaluateAllSmartPlaylists,
  evaluateSmartPlaylist,
} from './smartPlaylists';

function makeTrack(overrides: Partial<Track> = {}): Track {
  const id = overrides.id ?? 'tr-1';
  return {
    id,
    uri: `blob:cadence/${id}`,
    filePath: `/storage/emulated/0/Music/Studio/${id}.mp3`,
    title: 'Midnight Signal',
    artist: 'Elena Vance',
    album: 'Nocturne',
    albumId: 'alb-nocturne',
    albumArtist: 'Elena Vance',
    genre: 'Ambient',
    year: 2024,
    durationSec: 210,
    durationMs: 210000,
    trackNumber: 1,
    discNumber: 1,
    mimeType: 'audio/mpeg',
    formatLabel: 'MP3',
    sizeBytes: 5_040_000,
    bitrateKbps: 192,
    dateAdded: 1_750_000_000,
    folderPath: 'Music/Studio/',
    folderName: 'Studio',
    artworkPath: '',
    artworkUrl: '',
    source: 'web-file',
    ...overrides,
  };
}

const DEFAULT_TEST_SETTINGS: AppSettings = {
  themePreference: 'dark',
  gaplessPlayback: true,
  resumeOnStartup: true,
  audioFocusMode: 'pause',
  pauseOnHeadphoneDisconnect: true,
  defaultPlaybackSpeed: 1,
  crossfadeSec: 0,
  loadEmbeddedArtwork: true,
  excludedFolders: [],
  syncedLyricsEnabled: true,
  lyricsAutoScroll: true,
  lyricsTextSize: 'md',
};

function buildMinimalMp3(audioPayload: Uint8Array, usltText?: string): Uint8Array {
  const enc = new TextEncoder();
  const frames: Uint8Array[] = [];

  const addTextFrame = (id: string, text: string) => {
    const strBytes = enc.encode(text);
    const body = new Uint8Array(1 + strBytes.length);
    body[0] = 0x03; // UTF-8
    body.set(strBytes, 1);
    const frame = new Uint8Array(10 + body.length);
    frame.set(enc.encode(id), 0);
    frame[4] = (body.length >>> 24) & 0xff;
    frame[5] = (body.length >>> 16) & 0xff;
    frame[6] = (body.length >>> 8) & 0xff;
    frame[7] = body.length & 0xff;
    frame.set(body, 10);
    frames.push(frame);
  };

  addTextFrame('TIT2', 'Original Title');
  addTextFrame('TPE1', 'Original Artist');

  if (usltText) {
    const lyricBytes = enc.encode(usltText);
    const body = new Uint8Array(5 + lyricBytes.length);
    body[0] = 0x03; // UTF-8
    body[1] = 0x65; // 'e'
    body[2] = 0x6e; // 'n'
    body[3] = 0x67; // 'g'
    body[4] = 0x00; // empty descriptor terminator
    body.set(lyricBytes, 5);
    const frame = new Uint8Array(10 + body.length);
    frame.set(enc.encode('USLT'), 0);
    frame[4] = (body.length >>> 24) & 0xff;
    frame[5] = (body.length >>> 16) & 0xff;
    frame[6] = (body.length >>> 8) & 0xff;
    frame[7] = body.length & 0xff;
    frame.set(body, 10);
    frames.push(frame);
  }

  const tagSize = frames.reduce((s, f) => s + f.length, 0);
  const out = new Uint8Array(10 + tagSize + audioPayload.length);
  out.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00], 0);
  out[6] = (tagSize >>> 21) & 0x7f;
  out[7] = (tagSize >>> 14) & 0x7f;
  out[8] = (tagSize >>> 7) & 0x7f;
  out[9] = tagSize & 0x7f;
  let pos = 10;
  for (const f of frames) {
    out.set(f, pos);
    pos += f.length;
  }
  out.set(audioPayload, pos);
  return out;
}

function buildMinimalFlac(audioPayload: Uint8Array): Uint8Array {
  // fLaC + STREAMINFO (last block flag = 1, type = 0, len = 34) + audioPayload
  const out = new Uint8Array(4 + 4 + 34 + audioPayload.length);
  out.set([0x66, 0x4c, 0x61, 0x43], 0); // "fLaC"
  out[4] = 0x80; // isLast=1, type=0 (STREAMINFO)
  out[5] = 0x00;
  out[6] = 0x00;
  out[7] = 34;
  out.set(audioPayload, 42);
  return out;
}

function makeFakePngBytes(): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  ]);
}

// ---------------------------------------------------------------------------
// 1. Smart Playlists
// ---------------------------------------------------------------------------
test('Smart Playlists evaluate all 7 rules accurately without duplicate IDs', () => {
  const nowSec = 1_750_100_000;
  const tracks: Track[] = [
    makeTrack({ id: 't-recent', dateAdded: nowSec - 86400, durationSec: 90 }), // recent + short
    makeTrack({ id: 't-top', dateAdded: nowSec - 86400 * 40, durationSec: 420 }), // long + most played
    makeTrack({ id: 't-never', dateAdded: nowSec - 86400 * 2, durationSec: 180 }), // recent + never played
    makeTrack({ id: 't-freq', dateAdded: nowSec - 86400 * 25, durationSec: 200 }), // frequently played
  ];

  const results = evaluateAllSmartPlaylists(
    tracks,
    {
      recentIds: ['t-top', 't-freq', 't-top'], // intentionally contains duplicate
      playCounts: { 't-top': 9, 't-freq': 4, 't-recent': 1 },
      lastPlayedAt: { 't-top': nowSec - 10, 't-freq': nowSec - 60, 't-recent': nowSec - 300 },
      settings: DEFAULT_SMART_PLAYLIST_SETTINGS,
    },
    nowSec
  );

  assert.equal(results.length, 7);
  const byId = new Map(results.map((r) => [r.id, r]));

  assert.deepEqual(byId.get('smart-recently-added')?.trackIds, ['t-recent', 't-never']);
  assert.deepEqual(byId.get('smart-recently-played')?.trackIds, ['t-top', 't-freq', 't-recent']);
  assert.deepEqual(byId.get('smart-most-played')?.trackIds, ['t-top', 't-freq', 't-recent']);
  assert.deepEqual(byId.get('smart-never-played')?.trackIds, ['t-never']);
  assert.deepEqual(byId.get('smart-frequently-played')?.trackIds, ['t-top', 't-freq']);
  assert.deepEqual(byId.get('smart-short-tracks')?.trackIds, ['t-recent']);
  assert.deepEqual(byId.get('smart-long-tracks')?.trackIds, ['t-top']);
});

test('Smart Playlists evaluate 2,500-track library quickly (< 100ms)', () => {
  const nowSec = 1_750_100_000;
  const largeLibrary: Track[] = [];
  const recentIds: string[] = [];
  const playCounts: Record<string, number> = {};
  const lastPlayedAt: Record<string, number> = {};

  for (let i = 0; i < 2500; i++) {
    const id = `bulk-${i}`;
    largeLibrary.push(
      makeTrack({
        id,
        dateAdded: nowSec - (i % 60) * 86400,
        durationSec: 60 + (i % 450),
      })
    );
    if (i < 100) {
      recentIds.push(id);
      lastPlayedAt[id] = nowSec - i * 15;
    }
    if (i % 3 === 0) {
      playCounts[id] = (i % 8) + 1;
    }
  }

  const started = performance.now();
  const evaluated = evaluateAllSmartPlaylists(
    largeLibrary,
    {
      recentIds,
      playCounts,
      lastPlayedAt,
    },
    nowSec
  );
  const elapsedMs = performance.now() - started;

  assert.equal(evaluated.length, 7);
  assert.ok(elapsedMs < 100, `Expected <100ms for 2,500 tracks, got ${elapsedMs.toFixed(2)}ms`);

  const shortList = evaluateSmartPlaylist('smart-short-tracks', largeLibrary, {
    recentIds,
    playCounts,
    lastPlayedAt,
    settings: { shortTrackMaxSec: 120 },
  });
  assert.equal(new Set(shortList.trackIds).size, shortList.trackIds.length);
});

// ---------------------------------------------------------------------------
// 2. Multiple Independent Queues
// ---------------------------------------------------------------------------
test('Multiple Independent Queues preserve independent state across switches and guard deletion', () => {
  const init = createInitialQueues([]);
  assert.equal(init.queues.length, 1);
  assert.equal(init.queues[0].name, 'Default Queue');

  // Cannot delete last remaining queue
  const blockedDelete = deleteSavedQueue(init.queues, init.activeQueueId, init.activeQueueId);
  assert.equal(blockedDelete.queues.length, 1);

  // Validation rejects empty and duplicate names
  assert.equal(validateQueueName('   ', init.queues).valid, false);
  assert.equal(validateQueueName('default queue', init.queues).valid, false);

  const created = createNamedQueue({
    queues: init.queues,
    name: 'Gym Workout',
    initialTrackIds: ['g1', 'g2'],
    currentTrackId: 'g2',
    positionSec: 42,
    shuffle: true,
    repeatMode: 'all',
  });
  assert.equal(created.ok, true);
  assert.ok(created.created);

  // Switch from Default -> Gym, verify Default snapshot persisted cleanly
  const validSet = new Set(['d1', 'd2', 'g1', 'g2']);
  const switchedToGym = switchSavedQueue({
    queues: created.queues,
    currentQueueId: init.activeQueueId,
    targetQueueId: created.created!.id,
    currentSnapshot: {
      trackIds: ['d1', 'd2'],
      currentTrackId: 'd1',
      positionSec: 18,
      shuffle: false,
      repeatMode: 'one',
    },
    validTrackIds: validSet,
  });
  assert.equal(switchedToGym.activeQueueId, created.created!.id);
  assert.equal(switchedToGym.targetQueue.currentTrackId, 'g2');
  assert.equal(switchedToGym.targetQueue.positionSec, 42);
  assert.equal(switchedToGym.targetQueue.shuffle, true);

  // Rename queue
  const renamed = renameSavedQueue(switchedToGym.queues, created.created!.id, 'Cardio');
  assert.equal(renamed.ok, true);
  assert.equal(
    renamed.queues.find((q) => q.id === created.created!.id)?.name,
    'Cardio'
  );

  // Switch back to Default with missing track pruned
  const backToDefault = switchSavedQueue({
    queues: syncActiveQueueSnapshot(renamed.queues, created.created!.id, {
      trackIds: ['g1', 'g2'],
      currentTrackId: 'g2',
      positionSec: 99,
      shuffle: true,
      repeatMode: 'all',
    }),
    currentQueueId: created.created!.id,
    targetQueueId: init.activeQueueId,
    currentSnapshot: {
      trackIds: ['g1', 'g2'],
      currentTrackId: 'g2',
      positionSec: 99,
      shuffle: true,
      repeatMode: 'all',
    },
    validTrackIds: new Set(['d2', 'g1', 'g2']), // d1 removed from disk
  });
  assert.equal(backToDefault.prunedMissingCount, 1);
  assert.deepEqual(backToDefault.targetQueue.trackIds, ['d2']);
  assert.equal(backToDefault.targetQueue.currentTrackId, 'd2');

  const prunedAll = pruneMissingQueueTracks(backToDefault.queues, new Set(['g1', 'd2']));
  assert.deepEqual(prunedAll.find((q) => q.id === created.created!.id)?.trackIds, ['g1']);
});

// ---------------------------------------------------------------------------
// 3. Full Backup & Restore
// ---------------------------------------------------------------------------
test('Full Backup exports schemaVersion 1, validates errors, relinks moved IDs, and restores Replace/Merge', () => {
  const tracks: Track[] = [
    makeTrack({ id: 'orig-1', filePath: '/Music/TrackOne.mp3', title: 'Track One', artist: 'A', album: 'Alb' }),
    makeTrack({ id: 'orig-2', filePath: '/Music/TrackTwo.mp3', title: 'Track Two', artist: 'B', album: 'Alb' }),
  ];

  const playlists: Playlist[] = [
    {
      id: 'pl-1',
      name: 'Night Drive',
      description: 'Offline mix',
      trackIds: ['orig-1', 'orig-2'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const backup = buildBackupPayload({
    playlists,
    favoriteIds: ['orig-1'],
    recentIds: ['orig-2', 'orig-1'],
    playCounts: { 'orig-1': 5 },
    lastPlayedAt: { 'orig-1': 1750000500 },
    savedQueues: [
      {
        id: 'queue-gym',
        name: 'Gym',
        trackIds: ['orig-2'],
        currentTrackId: 'orig-2',
        positionSec: 33,
        shuffle: true,
        repeatMode: 'one',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    activeQueueId: 'queue-gym',
    pinnedFolders: ['Music/Studio/'],
    hiddenTrackIds: [],
    smartPlaylistSettings: { ...DEFAULT_SMART_PLAYLIST_SETTINGS, longTrackMinSec: 420 },
    settings: DEFAULT_TEST_SETTINGS,
    sortField: 'dateAdded',
    sortDirection: 'desc',
    tracks,
  });

  assert.equal(backup.schemaVersion, CADENCE_BACKUP_VERSION);
  assert.ok(backup.trackCatalogRefs?.['orig-1']?.filePath === '/Music/TrackOne.mp3');

  // Validation checks
  assert.equal(validateAndParseBackup('{invalid').valid, false);
  assert.equal(validateAndParseBackup(JSON.stringify({ schemaVersion: 99 })).valid, false);

  const parsed = validateAndParseBackup(JSON.stringify(backup));
  assert.equal(parsed.valid, true);
  assert.ok(parsed.backup);

  // Simulate library after re-scan where orig-1 received a new ID but same path, and orig-2 is missing
  const rescannedTracks: Track[] = [
    makeTrack({ id: 'rescan-99', filePath: '/Music/TrackOne.mp3', title: 'Track One', artist: 'A', album: 'Alb' }),
  ];

  const preview = buildBackupRestorePreview(parsed.backup!, rescannedTracks);
  assert.equal(preview.matchedTrackCount, 1);
  assert.equal(preview.missingTrackCount, 1);
  assert.equal(preview.warnings.length, 1);

  const emptyCurrent = {
    playlists: [
      {
        id: 'local-pl',
        name: 'Existing Mix',
        description: '',
        trackIds: ['rescan-99'],
        createdAt: '2026-02-01T00:00:00.000Z',
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
    ],
    favoriteIds: [],
    recentIds: [],
    playCounts: { 'rescan-99': 2 },
    lastPlayedAt: {},
    savedQueues: createInitialQueues([]).queues,
    activeQueueId: 'queue-default',
    pinnedFolders: ['Music/Keep/'],
    hiddenTrackIds: [],
    smartPlaylistSettings: DEFAULT_SMART_PLAYLIST_SETTINGS,
    settings: DEFAULT_TEST_SETTINGS,
    sortField: 'title' as const,
    sortDirection: 'asc' as const,
  };

  // Merge keeps existing playlist + pinned folder and relinks orig-1 -> rescan-99
  const merged = applyBackupRestore(parsed.backup!, emptyCurrent, rescannedTracks, 'merge');
  assert.equal(merged.nextState.playlists.length, 2);
  assert.deepEqual(
    merged.nextState.playlists.find((p) => p.id === 'pl-1')?.trackIds,
    ['rescan-99']
  );
  assert.equal(merged.nextState.playCounts['rescan-99'], 5);
  assert.deepEqual(merged.nextState.pinnedFolders, ['Music/Keep/', 'Music/Studio/']);

  // Replace overwrites playlists & pinned folders cleanly
  const replaced = applyBackupRestore(parsed.backup!, emptyCurrent, rescannedTracks, 'replace');
  assert.equal(replaced.nextState.playlists.length, 1);
  assert.deepEqual(replaced.nextState.pinnedFolders, ['Music/Studio/']);
  assert.equal(replaced.nextState.sortField, 'dateAdded');
});

// ---------------------------------------------------------------------------
// 4. Duplicate Songs Finder
// ---------------------------------------------------------------------------
test('Duplicate Finder separates Confirmed byte-identical matches vs Possible cross-format matches', async () => {
  const bytesA = new Uint8Array(64 * 1024).fill(0x5a);
  const hashA = await hashAudioSampleBytes(bytesA.length, sampleHeadMiddleTailBytes(bytesA));

  const dupMp3One = makeTrack({
    id: 'dup-1',
    filePath: '/Music/FolderA/Song.mp3',
    title: 'Horizon (Live)',
    artist: 'Solaris',
    durationSec: 240,
    formatLabel: 'MP3',
    bitrateKbps: 320,
    sizeBytes: bytesA.length,
  });
  const dupMp3Two = makeTrack({
    id: 'dup-2',
    filePath: '/Music/FolderB/Song copy.mp3',
    title: 'Horizon (Live)',
    artist: 'Solaris',
    durationSec: 240,
    formatLabel: 'MP3',
    bitrateKbps: 320,
    sizeBytes: bytesA.length,
  });
  const possibleFlac = makeTrack({
    id: 'poss-flac',
    filePath: '/Music/Lossless/Horizon.flac',
    title: 'Horizon',
    artist: 'Solaris',
    durationSec: 241,
    formatLabel: 'FLAC',
    bitrateKbps: 980,
    sizeBytes: 24_000_000,
  });
  const possibleMp3Low = makeTrack({
    id: 'poss-mp3',
    filePath: '/Music/Low/Horizon.mp3',
    title: 'Horizon [Remaster]',
    artist: 'Solaris',
    durationSec: 240,
    formatLabel: 'MP3',
    bitrateKbps: 128,
    sizeBytes: 3_800_000,
  });
  const uniqueTrack = makeTrack({
    id: 'uniq-1',
    filePath: '/Music/Other/Unique.mp3',
    title: 'Completely Different Song',
    artist: 'Other Artist',
    durationSec: 190,
    sizeBytes: 4_111_111,
  });

  const result = await findDuplicateTracks(
    [dupMp3One, dupMp3Two, possibleFlac, possibleMp3Low, uniqueTrack],
    {
      getFingerprints: async () => ({
        'dup-1': hashA,
        'dup-2': hashA,
      }),
    }
  );

  const confirmed = result.groups.filter((g) => g.confidence === 'confirmed');
  const possible = result.groups.filter((g) => g.confidence === 'possible');

  assert.equal(confirmed.length, 1);
  assert.deepEqual(
    confirmed[0].tracks.map((t) => t.id).sort(),
    ['dup-1', 'dup-2']
  );

  assert.equal(possible.length, 1);
  assert.equal(possible[0].recommendedKeepId, 'poss-flac');
  assert.equal(
    pickRecommendedKeepTrackId([possibleMp3Low, possibleFlac]),
    'poss-flac'
  );

  // Two confirmed MP3 copies + one FLAC of the exact same song should produce 1 Confirmed + 1 Possible
  const flacSameTitle = makeTrack({
    id: 'flac-same',
    filePath: '/Music/Lossless/Midnight Signal.flac',
    title: 'Midnight Signal',
    artist: 'Elena Vance',
    durationSec: 180,
    formatLabel: 'FLAC',
    bitrateKbps: 900,
    sizeBytes: 18_000_000,
  });
  const mp3CloneA = makeTrack({
    id: 'clone-a',
    filePath: '/Music/A/Midnight Signal.mp3',
    title: 'Midnight Signal',
    artist: 'Elena Vance',
    durationSec: 180,
    formatLabel: 'MP3',
    bitrateKbps: 128,
    sizeBytes: bytesA.length,
  });
  const mp3CloneB = makeTrack({
    id: 'clone-b',
    filePath: '/Music/B/Midnight Signal.mp3',
    title: 'Midnight Signal',
    artist: 'Elena Vance',
    durationSec: 180,
    formatLabel: 'MP3',
    bitrateKbps: 128,
    sizeBytes: bytesA.length,
  });
  const threeWayRes = await findDuplicateTracks(
    [mp3CloneA, mp3CloneB, flacSameTitle],
    {
      getFingerprints: async () => ({
        'clone-a': hashA,
        'clone-b': hashA,
      }),
    }
  );
  assert.equal(
    threeWayRes.groups.filter((g) => g.confidence === 'confirmed').length,
    1
  );
  const threeWayPossible = threeWayRes.groups.filter(
    (g) => g.confidence === 'possible'
  );
  assert.equal(threeWayPossible.length, 1);
  assert.equal(threeWayPossible[0].recommendedKeepId, 'flac-same');
});

// ---------------------------------------------------------------------------
// 5. Advanced Music Tag Editor (Validation + Lossless Write + Readback)
// ---------------------------------------------------------------------------
test('Tag Editor validates patches and losslessly rewrites MP3 & FLAC preserving audio bytes and lyrics', () => {
  const invalidYear = validateTagPatch({ year: 1850 });
  assert.equal(invalidYear.valid, false);
  const invalidTitle = validateTagPatch({ title: '   ' }, false);
  assert.equal(invalidTitle.valid, false);
  const validBatch = validateTagPatch({ genre: 'Synthwave', year: 2025 }, true);
  assert.equal(validBatch.valid, true);

  // MP3 lossless round-trip with preserved USLT synced lyrics & exact audio frame tail
  const fakeMp3Audio = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0x11, 0x22, 0x33, 0x44]);
  const initialMp3 = buildMinimalMp3(fakeMp3Audio, '[00:05.00] Hello Cadence');
  const fakeArt = makeFakePngBytes();

  const mp3Res = writeTagsToAudioBytes(
    initialMp3,
    {
      title: 'Updated Signal',
      artist: 'Aria',
      album: 'Glass Horizon',
      albumArtist: 'Aria Collective',
      genre: 'Electronic',
      year: 2026,
      trackNumber: 4,
      discNumber: 2,
      artworkMode: 'replace',
      artworkBytes: fakeArt,
      artworkMime: 'image/png',
    },
    'MP3'
  );

  assert.equal(mp3Res.success, true);
  assert.equal(mp3Res.verified, true);
  assert.ok(mp3Res.bytes);

  // Verify audio payload bytes at tail match verbatim
  const writtenAudioTail = mp3Res.bytes!.subarray(mp3Res.bytes!.length - fakeMp3Audio.length);
  assert.deepEqual(writtenAudioTail, fakeMp3Audio);

  // Verify tags and preserved USLT lyrics on readback
  const parsedMp3 = parseAudioBinaryTags(mp3Res.bytes!.buffer as ArrayBuffer);
  assert.equal(parsedMp3.title, 'Updated Signal');
  assert.equal(parsedMp3.artist, 'Aria');
  assert.equal(parsedMp3.album, 'Glass Horizon');
  assert.equal(parsedMp3.albumArtist, 'Aria Collective');
  assert.equal(parsedMp3.genre, 'Electronic');
  assert.equal(parsedMp3.year, 2026);
  assert.equal(parsedMp3.trackNumber, 4);
  assert.equal(parsedMp3.discNumber, 2);
  assert.equal(parsedMp3.lyrics, '[00:05.00] Hello Cadence');
  assert.equal(parsedMp3.artworkMime, 'image/png');

  // Remove embedded artwork cleanly
  const removedArtRes = writeTagsToAudioBytes(
    mp3Res.bytes!,
    { artworkMode: 'remove' },
    'MP3',
    true
  );
  assert.equal(removedArtRes.success, true);
  const parsedRemoved = parseAudioBinaryTags(removedArtRes.bytes!.buffer as ArrayBuffer);
  assert.equal(parsedRemoved.artworkBytes, undefined);
  assert.equal(parsedRemoved.title, 'Updated Signal');

  // FLAC VorbisComment round-trip preserving exact audio payload
  const fakeFlacAudio = new Uint8Array([0xff, 0xf8, 0xaa, 0xbb, 0xcc, 0xdd]);
  const initialFlac = buildMinimalFlac(fakeFlacAudio);
  const flacRes = writeTagsToAudioBytes(
    initialFlac,
    {
      title: 'FLAC Lossless Title',
      artist: 'Nordic Ensemble',
      album: 'Fjord',
      genre: 'Classical',
      year: 2023,
      trackNumber: 2,
      discNumber: 1,
      artworkMode: 'replace',
      artworkBytes: fakeArt,
      artworkMime: 'image/png',
    },
    'FLAC'
  );
  assert.equal(flacRes.success, true);
  assert.equal(flacRes.verified, true);
  const flacTail = flacRes.bytes!.subarray(flacRes.bytes!.length - fakeFlacAudio.length);
  assert.deepEqual(flacTail, fakeFlacAudio);
  const parsedFlac = parseAudioBinaryTags(flacRes.bytes!.buffer as ArrayBuffer);
  assert.equal(parsedFlac.title, 'FLAC Lossless Title');
  assert.equal(parsedFlac.genre, 'Classical');
  assert.equal(parsedFlac.year, 2023);
  assert.equal(parsedFlac.artworkMime, 'image/png');

  // Unsupported format returns crisp read-only error
  const oggRes = writeTagsToAudioBytes(
    new Uint8Array([0x4f, 0x67, 0x67, 0x53]),
    { title: 'Ogg' },
    'OGG'
  );
  assert.equal(oggRes.success, false);
});

// ---------------------------------------------------------------------------
// 6. Pinned Folders & Advanced Combinable Library Filters
// ---------------------------------------------------------------------------
test('Pinned Folders & Combinable Library Filters intersect cleanly and reset cleanly', () => {
  const nowSec = 1_750_100_000;
  const tracks: Track[] = [
    makeTrack({
      id: 'f1',
      artist: 'Maya',
      album: 'Echoes',
      genre: 'Synthwave',
      formatLabel: 'FLAC',
      durationSec: 200,
      dateAdded: nowSec - 86400 * 2,
      folderPath: 'Music/Synth/',
      folderName: 'Synth',
    }),
    makeTrack({
      id: 'f2',
      artist: 'Maya',
      album: 'Echoes',
      genre: 'Ambient',
      formatLabel: 'MP3',
      durationSec: 400,
      dateAdded: nowSec - 86400 * 40,
      folderPath: 'Music/Ambient/',
      folderName: 'Ambient',
    }),
    makeTrack({
      id: 'f3',
      artist: 'Leo',
      album: 'Waves',
      genre: 'Synthwave',
      formatLabel: 'FLAC',
      durationSec: 95,
      dateAdded: nowSec - 86400 * 120,
      folderPath: 'Music/Synth/',
      folderName: 'Synth',
    }),
  ];

  let pinned = togglePinnedFolder([], 'Music/Synth/');
  assert.deepEqual(pinned, ['Music/Synth/']);

  const facets = extractFilterFacets(tracks, pinned);
  assert.equal(facets.folders[0].path, 'Music/Synth/');
  assert.equal(facets.folders[0].pinned, true);
  assert.deepEqual(facets.genres, ['Ambient', 'Synthwave']);
  assert.deepEqual(facets.formats, ['FLAC', 'MP3']);

  const combined = {
    ...DEFAULT_LIBRARY_FILTERS,
    genres: ['Synthwave'],
    formats: ['FLAC'],
    durationPreset: 'medium' as const,
    dateAddedPreset: '7d' as const,
    folderPath: 'Music/Synth/',
  };
  assert.equal(countActiveFilters(combined), 5);
  const matched = applyLibraryFilters(tracks, combined, nowSec);
  assert.deepEqual(
    matched.map((t) => t.id),
    ['f1']
  );

  // Clear filters returns all tracks
  assert.equal(countActiveFilters(DEFAULT_LIBRARY_FILTERS), 0);
  assert.equal(applyLibraryFilters(tracks, DEFAULT_LIBRARY_FILTERS, nowSec).length, 3);

  pinned = togglePinnedFolder(pinned, 'Music/Synth/');
  assert.deepEqual(pinned, []);
});
