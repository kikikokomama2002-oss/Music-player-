import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCadenceWrappedRecap,
  getAvailableWrappedPeriods,
  formatWrappedShareText,
} from './wrappedRecap';
import type { ListeningStatsState, Track } from '../types/music';

const mockTracks: Track[] = [
  {
    id: 't1',
    uri: 'file:///t1.mp3',
    filePath: '/audio/t1.mp3',
    title: 'Midnight Groove',
    artist: 'Synthesize',
    album: 'Neon Nights',
    albumId: 'alb-1',
    genre: 'Synthwave',
    durationSec: 200,
    durationMs: 200000,
    trackNumber: 1,
    mimeType: 'audio/mpeg',
    formatLabel: 'MP3',
    sizeBytes: 5000000,
    dateAdded: 1700000000,
    folderPath: '/audio',
    folderName: 'audio',
    artworkPath: '',
    artworkUrl: '',
    source: 'web-file',
  },
  {
    id: 't2',
    uri: 'file:///t2.mp3',
    filePath: '/audio/t2.mp3',
    title: 'Solar Drift',
    artist: 'Astra',
    album: 'Stellar',
    albumId: 'alb-2',
    genre: 'Ambient',
    durationSec: 300,
    durationMs: 300000,
    trackNumber: 2,
    mimeType: 'audio/mpeg',
    formatLabel: 'MP3',
    sizeBytes: 7000000,
    dateAdded: 1700000500,
    folderPath: '/audio',
    folderName: 'audio',
    artworkPath: '',
    artworkUrl: '',
    source: 'web-file',
  },
];

test('wrappedRecap: empty stats produces honest zero-state with zeroReason', () => {
  const stats: ListeningStatsState = {
    events: [],
    totalListenedSec: 0,
    totalQualifiedPlays: 0,
  };
  const recap = buildCadenceWrappedRecap(stats, mockTracks, { mode: 'year', year: 2026 });
  assert.equal(recap.hasData, false);
  assert.equal(recap.zeroReason, 'no-history');
  assert.equal(recap.totalListenedSec, 0);
  assert.equal(recap.topArtists.length, 0);
});

test('wrappedRecap: builds period recap with real metrics and personality', () => {
  const now = Date.now();
  const stats: ListeningStatsState = {
    events: [
      {
        id: 'ev-1',
        trackId: 't1',
        trackTitle: 'Midnight Groove',
        artist: 'Synthesize',
        album: 'Neon Nights',
        albumId: 'alb-1',
        startedAtMs: now - 3600000,
        endedAtMs: now - 3400000,
        listenedSec: 200,
        qualifiedPlay: true,
      },
      {
        id: 'ev-2',
        trackId: 't1',
        trackTitle: 'Midnight Groove',
        artist: 'Synthesize',
        album: 'Neon Nights',
        albumId: 'alb-1',
        startedAtMs: now - 2000000,
        endedAtMs: now - 1800000,
        listenedSec: 200,
        qualifiedPlay: true,
      },
    ],
    totalListenedSec: 400,
    totalQualifiedPlays: 2,
  };

  const recap = buildCadenceWrappedRecap(stats, mockTracks, { mode: 'all' }, now);
  assert.equal(recap.hasData, true);
  assert.equal(recap.totalListenedSec, 400);
  assert.equal(recap.qualifiedPlays, 2);
  assert.equal(recap.uniqueTracks, 1);
  assert.equal(recap.uniqueArtists, 1);
  assert.ok(recap.topArtists.length > 0);
  assert.equal(recap.topArtists[0].title, 'Synthesize');
  assert.equal(recap.topArtists[0].plays, 2);
  assert.ok(recap.personality !== null);
  assert.ok(recap.topGenres.length > 0);
  assert.equal(recap.topGenres[0].genre, 'Synthwave');

  const shareText = formatWrappedShareText(recap);
  assert.ok(shareText.includes('Cadence Wrapped'));
  assert.ok(shareText.includes('Synthesize'));
});

test('wrappedRecap: getAvailableWrappedPeriods returns sorted real periods', () => {
  const stats: ListeningStatsState = {
    events: [
      {
        id: 'e1',
        trackId: 't1',
        trackTitle: 'A',
        artist: 'X',
        album: 'Y',
        albumId: 'a1',
        startedAtMs: Date.UTC(2026, 4, 15, 12, 0, 0),
        endedAtMs: Date.UTC(2026, 4, 15, 12, 5, 0),
        listenedSec: 300,
        qualifiedPlay: true,
      },
      {
        id: 'e2',
        trackId: 't2',
        trackTitle: 'B',
        artist: 'Z',
        album: 'W',
        albumId: 'a2',
        startedAtMs: Date.UTC(2025, 10, 10, 12, 0, 0),
        endedAtMs: Date.UTC(2025, 10, 10, 12, 5, 0),
        listenedSec: 300,
        qualifiedPlay: true,
      },
    ],
    totalListenedSec: 600,
    totalQualifiedPlays: 2,
  };

  const periods = getAvailableWrappedPeriods(stats);
  assert.equal(periods.hasAllTime, true);
  assert.deepEqual(periods.years, [2026, 2025]);
  assert.equal(periods.months.length, 2);
  assert.equal(periods.months[0].year, 2026);
  assert.equal(periods.months[0].monthIndex, 4); // May
});
