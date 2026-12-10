import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COARSE_PROGRESS_INTERVAL_MS,
  computeInterpolatedPositionSec,
  reconcileProgressAnchor,
  shouldEmitCoarseProgress,
  shouldRunProgressRaf,
  type ProgressAnchor,
} from './progressInterpolator';

test('computeInterpolatedPositionSec advances by elapsed time * speed and clamps to duration', () => {
  const anchor: ProgressAnchor = {
    positionSec: 10,
    anchoredAtMs: 1000,
    speed: 1.5,
    durationSec: 20,
    trackId: 't1',
    isPlaying: true,
  };

  assert.equal(computeInterpolatedPositionSec(anchor, 3000), 13);
  assert.equal(computeInterpolatedPositionSec(anchor, 20000), 20);
  assert.equal(computeInterpolatedPositionSec(anchor, 500), 10);
});

test('computeInterpolatedPositionSec holds steady when paused', () => {
  const anchor: ProgressAnchor = {
    positionSec: 14.25,
    anchoredAtMs: 1000,
    speed: 1,
    durationSec: 120,
    trackId: 't1',
    isPlaying: false,
  };

  assert.equal(computeInterpolatedPositionSec(anchor, 9000), 14.25);
});

test('reconcileProgressAnchor prevents micro-backtrack during steady playback but honors real seeks', () => {
  const prevAnchor: ProgressAnchor = {
    positionSec: 12.0,
    anchoredAtMs: 1000,
    speed: 1,
    durationSec: 180,
    trackId: 't1',
    isPlaying: true,
  };

  // Native poll slightly lags displayed interpolation by 120ms -> keep smooth monotonic value
  const smoothed = reconcileProgressAnchor({
    prevAnchor,
    displayedPositionSec: 12.22,
    reportedPositionSec: 12.1,
    durationSec: 180,
    speed: 1,
    trackId: 't1',
    isPlaying: true,
    nowMs: 1220,
  });
  assert.equal(smoothed.positionSec, 12.22);

  // User seeks backward by 5s -> snap immediately
  const seeked = reconcileProgressAnchor({
    prevAnchor: smoothed,
    displayedPositionSec: 12.4,
    reportedPositionSec: 7.4,
    durationSec: 180,
    speed: 1,
    trackId: 't1',
    isPlaying: true,
    nowMs: 1400,
  });
  assert.equal(seeked.positionSec, 7.4);

  // Track switch -> reset cleanly
  const switched = reconcileProgressAnchor({
    prevAnchor: seeked,
    displayedPositionSec: 7.4,
    reportedPositionSec: 0,
    durationSec: 210,
    speed: 1,
    trackId: 't2',
    isPlaying: true,
    nowMs: 1500,
  });
  assert.equal(switched.positionSec, 0);
  assert.equal(switched.trackId, 't2');
});

test('shouldRunProgressRaf stops when paused, backgrounded, or Now Playing is hidden', () => {
  assert.equal(
    shouldRunProgressRaf({
      isPlaying: true,
      hasListeners: true,
      isDocumentHidden: false,
      isNowPlayingVisible: true,
    }),
    true
  );

  // Paused
  assert.equal(
    shouldRunProgressRaf({
      isPlaying: false,
      hasListeners: true,
      isDocumentHidden: false,
      isNowPlayingVisible: true,
    }),
    false
  );

  // Backgrounded
  assert.equal(
    shouldRunProgressRaf({
      isPlaying: true,
      hasListeners: true,
      isDocumentHidden: true,
      isNowPlayingVisible: true,
    }),
    false
  );

  // Now Playing not visible
  assert.equal(
    shouldRunProgressRaf({
      isPlaying: true,
      hasListeners: true,
      isDocumentHidden: false,
      isNowPlayingVisible: false,
    }),
    false
  );

  // No subscribed scrubbers
  assert.equal(
    shouldRunProgressRaf({
      isPlaying: true,
      hasListeners: false,
      isDocumentHidden: false,
      isNowPlayingVisible: true,
    }),
    false
  );
});

test('shouldEmitCoarseProgress throttles steady playback to <= 4Hz while bypassing on seeks and state changes', () => {
  // First emission always allowed
  assert.equal(
    shouldEmitCoarseProgress({
      nowMs: 1000,
      lastEmitMs: -1,
      structuralChanged: false,
      seeked: false,
    }),
    true
  );

  // 16ms later (60Hz frame) -> blocked
  assert.equal(
    shouldEmitCoarseProgress({
      nowMs: 1016,
      lastEmitMs: 1000,
      structuralChanged: false,
      seeked: false,
    }),
    false
  );

  // 249ms later -> blocked
  assert.equal(
    shouldEmitCoarseProgress({
      nowMs: 1000 + COARSE_PROGRESS_INTERVAL_MS - 1,
      lastEmitMs: 1000,
      structuralChanged: false,
      seeked: false,
    }),
    false
  );

  // 250ms later (~4Hz) -> allowed
  assert.equal(
    shouldEmitCoarseProgress({
      nowMs: 1000 + COARSE_PROGRESS_INTERVAL_MS,
      lastEmitMs: 1000,
      structuralChanged: false,
      seeked: false,
    }),
    true
  );

  // Immediate bypass on seek or pause/track change
  assert.equal(
    shouldEmitCoarseProgress({
      nowMs: 1016,
      lastEmitMs: 1000,
      structuralChanged: false,
      seeked: true,
    }),
    true
  );
  assert.equal(
    shouldEmitCoarseProgress({
      nowMs: 1016,
      lastEmitMs: 1000,
      structuralChanged: true,
      seeked: false,
    }),
    true
  );
});
