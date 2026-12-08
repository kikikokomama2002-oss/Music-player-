import test from 'node:test';
import assert from 'node:assert/strict';
import type { Playlist, Track } from '../types/music';
import { parseAudioBinaryTags } from './audioMetadataParser';
import {
  applyBackupRestore,
  buildBackupPayload,
  buildBackupRestorePreview,
  validateAndParseBackup,
} from './backupRestore';
import {
  createPlaybackBookmark,
  mergeBookmarks,
  removePlaybackBookmark,
  resolveBookmarkTrack,
  sortBookmarks,
  updatePlaybackBookmark,
} from './bookmarks';
import {
  clampCrossfadeDurationSec,
  computeCrossfadeGains,
  resolveEffectiveCrossfadeSec,
  sanitizeCrossfadeSettings,
} from './crossfadeEngine';
import {
  DEFAULT_HEADSET_CONFIG,
  HeadsetTapSequenceTracker,
  resolveHeadsetAction,
  sanitizeHeadsetConfig,
} from './headsetControls';
import {
  EMPTY_LISTENING_STATS,
  ListeningSessionTracker,
  appendListeningEvent,
  buildListeningStatsSummary,
  computeQualifiedPlayThresholdSec,
} from './listeningStats';
import {
  DEFAULT_REPLAYGAIN_SETTINGS,
  computeReplayGainAdjustment,
  parseItunNormGainDb,
  parseR128GainDbValue,
  parseReplayGainDbValue,
  parseReplayGainPeakValue,
  sanitizeReplayGainSettings,
} from './replayGain';
import { DEFAULT_SMART_PLAYLIST_SETTINGS } from './smartPlaylists';

const SAMPLE_TRACKS: Track[] = [
  {
    id: 'ms-1',
    uri: 'content://media/external/audio/media/1',
    filePath: '/storage/emulated/0/Music/Ambient/01 - Dawn.flac',
    title: 'Dawn Study',
    artist: 'Henrik Solberg',
    album: 'Winter Tape',
    albumId: 'alb-1',
    genre: 'Ambient',
    durationSec: 215,
    durationMs: 215000,
    trackNumber: 1,
    mimeType: 'audio/flac',
    formatLabel: 'FLAC',
    sizeBytes: 24_000_000,
    dateAdded: 1700000000,
    folderPath: 'Music/Ambient/',
    folderName: 'Ambient',
    artworkPath: '',
    artworkUrl: '',
    replayGain: {
      trackGainDb: -6.5,
      trackPeak: 0.98,
      albumGainDb: -5.2,
      albumPeak: 0.99,
      source: 'tag',
    },
    source: 'android',
  },
  {
    id: 'ms-2',
    uri: 'content://media/external/audio/media/2',
    filePath: '/storage/emulated/0/Music/Jazz/02 - Midnight Brass.mp3',
    title: 'Midnight Brass',
    artist: 'Julian Mercer',
    album: 'Ampex 04',
    albumId: 'alb-2',
    genre: 'Jazz',
    durationSec: 180,
    durationMs: 180000,
    trackNumber: 2,
    mimeType: 'audio/mpeg',
    formatLabel: 'MP3',
    sizeBytes: 7_200_000,
    dateAdded: 1700000100,
    folderPath: 'Music/Jazz/',
    folderName: 'Jazz',
    artworkPath: '',
    artworkUrl: '',
    replayGain: {
      trackGainDb: 3.2,
      trackPeak: 0.92,
      source: 'tag',
    },
    source: 'android',
  },
  {
    id: 'ms-3',
    uri: 'content://media/external/audio/media/3',
    filePath: '/storage/emulated/0/Music/Acoustic/03 - Rain.mp3',
    title: 'Rain',
    artist: 'Nora Veld',
    album: 'Glass Room',
    albumId: 'alb-3',
    genre: 'Acoustic',
    durationSec: 140,
    durationMs: 140000,
    trackNumber: 3,
    mimeType: 'audio/mpeg',
    formatLabel: 'MP3',
    sizeBytes: 5_500_000,
    dateAdded: 1700000200,
    folderPath: 'Music/Acoustic/',
    folderName: 'Acoustic',
    artworkPath: '',
    artworkUrl: '',
    source: 'android',
  },
];

function buildId3v23WithTxxx(entries: Array<{ desc: string; value: string }>): ArrayBuffer {
  const enc = new TextEncoder();
  const frames: number[] = [];

  const pushFrame = (id: string, body: Uint8Array) => {
    const idBytes = enc.encode(id);
    frames.push(idBytes[0], idBytes[1], idBytes[2], idBytes[3]);
    const len = body.length;
    frames.push((len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff);
    frames.push(0, 0);
    for (const b of body) frames.push(b);
  };

  for (const entry of entries) {
    const d = enc.encode(entry.desc);
    const v = enc.encode(entry.value);
    const body = new Uint8Array(1 + d.length + 1 + v.length);
    body[0] = 3; // UTF-8
    body.set(d, 1);
    body[1 + d.length] = 0;
    body.set(v, 2 + d.length);
    pushFrame('TXXX', body);
  }

  const tagSize = frames.length;
  const out = new Uint8Array(10 + tagSize);
  out[0] = 0x49;
  out[1] = 0x44;
  out[2] = 0x33;
  out[3] = 3;
  out[4] = 0;
  out[5] = 0;
  out[6] = (tagSize >>> 21) & 0x7f;
  out[7] = (tagSize >>> 14) & 0x7f;
  out[8] = (tagSize >>> 7) & 0x7f;
  out[9] = tagSize & 0x7f;
  out.set(frames, 10);
  return out.buffer;
}

function buildFlacWithVorbisComments(comments: string[]): ArrayBuffer {
  const enc = new TextEncoder();
  const vendor = enc.encode('CadenceTest');
  const encodedComments = comments.map((c) => enc.encode(c));
  const payloadSize =
    4 +
    vendor.length +
    4 +
    encodedComments.reduce((sum, c) => sum + 4 + c.length, 0);
  const block = new Uint8Array(4 + 4 + payloadSize);
  block[0] = 0x66;
  block[1] = 0x4c;
  block[2] = 0x61;
  block[3] = 0x43;
  block[4] = 0x80 | 4; // last block, type 4 = VORBIS_COMMENT
  block[5] = (payloadSize >>> 16) & 0xff;
  block[6] = (payloadSize >>> 8) & 0xff;
  block[7] = payloadSize & 0xff;

  let p = 8;
  const dv = new DataView(block.buffer);
  dv.setUint32(p, vendor.length, true);
  p += 4;
  block.set(vendor, p);
  p += vendor.length;
  dv.setUint32(p, encodedComments.length, true);
  p += 4;
  for (const c of encodedComments) {
    dv.setUint32(p, c.length, true);
    p += 4;
    block.set(c, p);
    p += c.length;
  }
  return block.buffer;
}

test('Crossfade engine validates 1-12s bounds, equal-power gains, and gapless safety', () => {
  assert.equal(clampCrossfadeDurationSec(0), 1);
  assert.equal(clampCrossfadeDurationSec(18), 12);
  assert.equal(clampCrossfadeDurationSec(6.4), 6);

  const sanitized = sanitizeCrossfadeSettings({
    crossfadeSec: 7,
    crossfadeEnabled: true,
    crossfadeCurve: 'equal-power',
  });
  assert.equal(sanitized.enabled, true);
  assert.equal(sanitized.durationSec, 7);

  // Equal-power maintains constant total energy (cos^2 + sin^2 = 1)
  const mid = computeCrossfadeGains(0.5, 'equal-power');
  const power = mid.outgoingGain ** 2 + mid.incomingGain ** 2;
  assert.ok(Math.abs(power - 1) < 0.0001);

  // Same-track repeat bypasses crossfade cleanly
  assert.equal(
    resolveEffectiveCrossfadeSec({
      enabled: true,
      durationSec: 6,
      gaplessPlayback: true,
      outgoingDurationSec: 200,
      incomingDurationSec: 200,
      isSameTrackRepeat: true,
    }),
    0
  );

  // Disabled crossfade returns 0 for pure gapless transitions
  assert.equal(
    resolveEffectiveCrossfadeSec({
      enabled: false,
      durationSec: 6,
      gaplessPlayback: true,
      outgoingDurationSec: 200,
      incomingDurationSec: 200,
    }),
    0
  );

  // Very short track caps crossfade safely to <= 35% of shorter track
  const capped = resolveEffectiveCrossfadeSec({
    enabled: true,
    durationSec: 12,
    gaplessPlayback: false,
    outgoingDurationSec: 10,
    incomingDurationSec: 180,
  });
  assert.equal(capped, 3.5);
});

test('Listening stats ignores brief accidental skips and aggregates qualified plays by time range', () => {
  const tracker = new ListeningSessionTracker();
  const track1 = SAMPLE_TRACKS[0];
  const track2 = SAMPLE_TRACKS[1];

  // Threshold for 215s track is capped at 30s
  assert.equal(computeQualifiedPlayThresholdSec(track1.durationSec), 30);
  // Short 6s track requires ~4s
  assert.equal(computeQualifiedPlayThresholdSec(6), 4);

  // Play track1 for only 3 seconds -> skip immediately
  let t = 1_700_000_000_000;
  tracker.update(track1, true, t);
  t += 3000;
  const quickSkipTick = tracker.update(track1, true, t);
  assert.equal(quickSkipTick.newlyQualifiedTrack, null);

  // Switch to track2 immediately -> flushes track1 without qualifiedPlay
  const switchOutcome = tracker.update(track2, true, t + 100);
  assert.ok(switchOutcome.flushedEvent);
  assert.equal(switchOutcome.flushedEvent?.qualifiedPlay, false);

  // Pause & resume track2 across 32s total -> counts ONCE when reaching threshold
  let qualifiedCount = 0;
  for (let s = 1; s <= 15; s++) {
    t += 1000;
    const out = tracker.update(track2, true, t);
    if (out.newlyQualifiedTrack) qualifiedCount += 1;
  }
  // Pause for 60s (must not count paused time)
  tracker.update(track2, false, t + 500);
  t += 60_000;
  const pausedResume = tracker.update(track2, true, t);
  assert.equal(pausedResume.newlyQualifiedTrack, null);

  for (let s = 16; s <= 35; s++) {
    t += 1000;
    const out = tracker.update(track2, true, t);
    if (out.newlyQualifiedTrack) qualifiedCount += 1;
  }
  assert.equal(qualifiedCount, 1);

  const flushedTrack2 = tracker.flush(t + 500);
  assert.ok(flushedTrack2);
  assert.equal(flushedTrack2?.qualifiedPlay, true);
  assert.ok((flushedTrack2?.listenedSec ?? 0) >= 34);

  let state = EMPTY_LISTENING_STATS;
  if (switchOutcome.flushedEvent) state = appendListeningEvent(state, switchOutcome.flushedEvent);
  if (flushedTrack2) state = appendListeningEvent(state, flushedTrack2);

  // Add an older 45-day event to verify 7d vs 90d filtering
  state = appendListeningEvent(state, {
    id: 'ls-old',
    trackId: track1.id,
    trackTitle: track1.title,
    artist: track1.artist,
    album: track1.album,
    albumId: track1.albumId,
    startedAtMs: t - 45 * 86_400_000,
    endedAtMs: t - 45 * 86_400_000 + 200_000,
    listenedSec: 200,
    qualifiedPlay: true,
  });

  const summary7d = buildListeningStatsSummary(state, SAMPLE_TRACKS, '7d', t + 1000);
  assert.equal(summary7d.totalPlays, 1);
  assert.equal(summary7d.topTracks[0].trackId, track2.id);

  const summary90d = buildListeningStatsSummary(state, SAMPLE_TRACKS, '90d', t + 1000);
  assert.equal(summary90d.totalPlays, 2);
  assert.equal(summary90d.topArtists.length, 2);
});

test('Headphone & Bluetooth multi-tap detector and config sanitization behave deterministically', () => {
  const config = sanitizeHeadsetConfig(
    {
      singlePress: 'play_pause',
      doublePress: 'next',
      triplePress: 'previous',
      longPress: 'toggle_favorite',
      multiTapWindowMs: 400,
      pauseOnDisconnect: true,
      resumeOnReconnect: true,
    },
    true
  );
  assert.equal(resolveHeadsetAction(config, 'single'), 'play_pause');
  assert.equal(resolveHeadsetAction(config, 'double'), 'next');
  assert.equal(resolveHeadsetAction(config, 'triple'), 'previous');
  assert.equal(resolveHeadsetAction(config, 'long_press'), 'toggle_favorite');
  assert.equal(DEFAULT_HEADSET_CONFIG.resumeOnReconnect, false);

  const detector = new HeadsetTapSequenceTracker();
  // Single press resolves after window expires
  assert.equal(detector.registerTap(1000, 400).actionReady, null);
  assert.equal(detector.flush(1200), null);
  assert.equal(detector.flush(1450), 'single');

  // Double press resolves after second tap + window
  detector.registerTap(2000, 400);
  detector.registerTap(2200, 400);
  assert.equal(detector.flush(2650), 'double');

  // Triple press fires immediately on 3rd tap within window
  detector.registerTap(3000, 400);
  detector.registerTap(3150, 400);
  const third = detector.registerTap(3300, 400);
  assert.equal(third.actionReady, 'triple');
});

test('ReplayGain parser and normalization math extract tags, enforce clipping prevention, and label fallbacks', () => {
  assert.equal(parseReplayGainDbValue('-7.35 dB'), -7.35);
  assert.equal(parseReplayGainDbValue('+2.40dB'), 2.4);
  assert.equal(parseReplayGainPeakValue('0.985421'), 0.985421);
  // Opus R128: Q7.8 integer -1280 = -5.0 dB relative to -23 LUFS -> +0.0 dB ReplayGain (-18 LUFS)
  assert.equal(parseR128GainDbValue('-1280'), 0);
  assert.ok(parseItunNormGainDb('000007D0 000007D0')! < 0);

  // Binary ID3v2.3 TXXX parsing
  const id3Tags = parseAudioBinaryTags(
    buildId3v23WithTxxx([
      { desc: 'REPLAYGAIN_TRACK_GAIN', value: '-6.42 dB' },
      { desc: 'REPLAYGAIN_TRACK_PEAK', value: '0.9712' },
      { desc: 'REPLAYGAIN_ALBUM_GAIN', value: '-5.10 dB' },
    ])
  );
  assert.equal(id3Tags.replayGain?.trackGainDb, -6.42);
  assert.equal(id3Tags.replayGain?.trackPeak, 0.9712);
  assert.equal(id3Tags.replayGain?.albumGainDb, -5.1);
  assert.equal(id3Tags.replayGain?.source, 'tag');

  // FLAC Vorbis comment parsing
  const flacTags = parseAudioBinaryTags(
    buildFlacWithVorbisComments([
      'REPLAYGAIN_TRACK_GAIN=-4.80 dB',
      'REPLAYGAIN_TRACK_PEAK=0.95',
    ])
  );
  assert.equal(flacTags.replayGain?.trackGainDb, -4.8);
  assert.equal(flacTags.replayGain?.trackPeak, 0.95);

  // Off mode returns unity gain
  const offAdj = computeReplayGainAdjustment(SAMPLE_TRACKS[0], DEFAULT_REPLAYGAIN_SETTINGS);
  assert.equal(offAdj.active, false);
  assert.equal(offAdj.linearMultiplier, 1);

  // Album mode uses album gain when available
  const albumSettings = sanitizeReplayGainSettings({
    mode: 'album',
    preampDb: 0,
    preventClipping: true,
    fallbackEstimationEnabled: false,
  });
  const albumAdj = computeReplayGainAdjustment(SAMPLE_TRACKS[0], albumSettings);
  assert.equal(albumAdj.active, true);
  assert.equal(albumAdj.rawGainDb, -5.2);
  assert.equal(albumAdj.source, 'tag');
  assert.ok(albumAdj.linearMultiplier < 0.6);

  // Positive gain + high preamp gets clipped-limited when preventClipping is enabled
  const trackSettings = sanitizeReplayGainSettings({
    mode: 'track',
    preampDb: 6,
    preventClipping: true,
  });
  const limitedAdj = computeReplayGainAdjustment(SAMPLE_TRACKS[1], trackSettings);
  assert.equal(limitedAdj.clippingPrevented, true);
  assert.ok(limitedAdj.linearMultiplier * (SAMPLE_TRACKS[1].replayGain?.trackPeak ?? 1) <= 0.9901);

  // Fallback estimation is strictly flagged as 'fallback-estimated'
  const fallbackSettings = sanitizeReplayGainSettings({
    mode: 'track',
    fallbackEstimationEnabled: true,
  });
  const fallbackAdj = computeReplayGainAdjustment(SAMPLE_TRACKS[2], fallbackSettings);
  assert.equal(fallbackAdj.active, true);
  assert.equal(fallbackAdj.source, 'fallback-estimated');
});

test('Playback Bookmarks support multiple per track, rename, delete, missing-track detection, and backup round-trip', () => {
  const b1 = createPlaybackBookmark({
    track: SAMPLE_TRACKS[0],
    positionSec: 42.5,
    title: 'First Chorus',
    description: 'Strings enter cleanly',
    nowIso: '2026-11-28T10:00:00.000Z',
  });
  const b2 = createPlaybackBookmark({
    track: SAMPLE_TRACKS[0],
    positionSec: 128,
    title: 'Bridge Solo',
    nowIso: '2026-11-28T10:05:00.000Z',
  });
  const bMissing = createPlaybackBookmark({
    track: {
      id: 'ms-deleted',
      title: 'Deleted Tape',
      artist: 'Gone',
      album: 'Lost',
      filePath: '/storage/emulated/0/Music/Deleted.mp3',
      durationSec: 100,
    },
    positionSec: 15,
    title: 'Intro',
    nowIso: '2026-11-28T10:06:00.000Z',
  });

  // Multiple bookmarks on same track coexist without overwriting
  let list = [b1, b2, bMissing];
  list = updatePlaybackBookmark(list, b1.id, {
    title: 'Opening Drop',
    description: 'Updated note',
  });
  assert.equal(list.find((b) => b.id === b1.id)?.title, 'Opening Drop');
  assert.equal(list.filter((b) => b.trackId === SAMPLE_TRACKS[0].id).length, 2);

  // Sorting & missing track detection
  const sortedPos = sortBookmarks(list, 'position');
  assert.equal(sortedPos[0].id, bMissing.id);
  const resolvedMissing = resolveBookmarkTrack(bMissing, SAMPLE_TRACKS);
  assert.equal(resolvedMissing.missing, true);
  assert.equal(resolvedMissing.track, null);

  // Remove bookmark safely
  list = removePlaybackBookmark(list, bMissing.id);
  assert.equal(list.length, 2);

  // Backup round-trip preserves bookmarks & listening stats + backward compatibility
  const playlists: Playlist[] = [
    {
      id: 'pl-1',
      name: 'Desk Mix',
      description: '',
      trackIds: ['ms-1'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const stats = appendListeningEvent(EMPTY_LISTENING_STATS, {
    id: 'ls-100',
    trackId: 'ms-1',
    trackTitle: 'Dawn Study',
    artist: 'Henrik Solberg',
    album: 'Winter Tape',
    albumId: 'alb-1',
    startedAtMs: 1700000000000,
    endedAtMs: 1700000050000,
    listenedSec: 50,
    qualifiedPlay: true,
  });

  const payload = buildBackupPayload({
    playlists,
    favoriteIds: ['ms-1'],
    recentIds: ['ms-1'],
    playCounts: { 'ms-1': 1 },
    lastPlayedAt: { 'ms-1': 1700000050 },
    savedQueues: [],
    activeQueueId: 'queue-main',
    pinnedFolders: [],
    hiddenTrackIds: [],
    smartPlaylistSettings: DEFAULT_SMART_PLAYLIST_SETTINGS,
    settings: {
      themePreference: 'dark',
      gaplessPlayback: true,
      resumeOnStartup: true,
      audioFocusMode: 'pause',
      pauseOnHeadphoneDisconnect: true,
      defaultPlaybackSpeed: 1,
      crossfadeSec: 4,
      crossfadeEnabled: true,
      crossfadeCurve: 'equal-power',
      replayGain: sanitizeReplayGainSettings({ mode: 'track', preampDb: 1.5 }),
      headsetControls: DEFAULT_HEADSET_CONFIG,
      loadEmbeddedArtwork: true,
      excludedFolders: [],
      syncedLyricsEnabled: true,
      lyricsAutoScroll: true,
      lyricsTextSize: 'md',
    },
    sortField: 'title',
    sortDirection: 'asc',
    bookmarks: list,
    listeningStats: stats,
    tracks: SAMPLE_TRACKS,
  });

  const parsed = validateAndParseBackup(JSON.stringify(payload));
  assert.equal(parsed.valid, true);
  assert.equal(parsed.backup?.bookmarks?.length, 2);
  assert.equal(parsed.backup?.listeningStats?.totalQualifiedPlays, 1);

  const preview = buildBackupRestorePreview(parsed.backup!, SAMPLE_TRACKS);
  assert.equal(preview.bookmarkCount, 2);

  // Merge restore retains existing and adds non-duplicate bookmarks
  const existingExtra = createPlaybackBookmark({
    track: SAMPLE_TRACKS[1],
    positionSec: 12,
    title: 'Trumpet Riff',
  });
  const merged = applyBackupRestore(
    parsed.backup!,
    {
      playlists: [],
      favoriteIds: [],
      recentIds: [],
      playCounts: {},
      lastPlayedAt: {},
      savedQueues: [],
      activeQueueId: 'queue-main',
      pinnedFolders: [],
      hiddenTrackIds: [],
      smartPlaylistSettings: DEFAULT_SMART_PLAYLIST_SETTINGS,
      settings: payload.settings,
      sortField: 'title',
      sortDirection: 'asc',
      bookmarks: [existingExtra],
      listeningStats: EMPTY_LISTENING_STATS,
    },
    SAMPLE_TRACKS,
    'merge'
  );
  assert.equal(merged.nextState.bookmarks?.length, 3);
  assert.equal(merged.nextState.listeningStats?.totalQualifiedPlays, 1);

  const customMerged = mergeBookmarks([existingExtra], list, (id) => id);
  assert.equal(customMerged.length, 3);
});
