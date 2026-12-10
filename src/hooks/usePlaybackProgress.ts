import { useSyncExternalStore } from 'react';
import { playbackBridge } from '../services/playbackBridge';
import type { PlaybackProgressSnapshot } from '../types/music';

/**
 * Subscribes scrub bars exclusively to frame-rate playback position updates
 * when Now Playing is visible (and native/audio ticks otherwise) without
 * triggering re-renders on text readouts, lyrics, or App.
 */
export function usePlaybackProgress(): PlaybackProgressSnapshot {
  return useSyncExternalStore(
    playbackBridge.subscribeProgress,
    playbackBridge.getProgressSnapshot,
    playbackBridge.getProgressSnapshot
  );
}
