import { useSyncExternalStore } from 'react';
import { playbackBridge } from '../services/playbackBridge';
import type { PlaybackProgressSnapshot } from '../types/music';

/**
 * Subscribes only leaf scrubbers, timecode readouts, and synced lyrics
 * to high-frequency playback position updates without re-rendering App.
 */
export function usePlaybackProgress(): PlaybackProgressSnapshot {
  return useSyncExternalStore(
    playbackBridge.subscribeProgress,
    playbackBridge.getProgressSnapshot,
    playbackBridge.getProgressSnapshot
  );
}
