import { useSyncExternalStore } from 'react';
import { playbackBridge } from '../services/playbackBridge';
import type { PlaybackProgressSnapshot } from '../types/music';

/**
 * Subscribes timecode readouts and synced lyrics to coarse (~4Hz max)
 * playback position snapshots without running on every vsync frame.
 */
export function useCoarsePlaybackProgress(): PlaybackProgressSnapshot {
  return useSyncExternalStore(
    playbackBridge.subscribeCoarseProgress,
    playbackBridge.getCoarseProgressSnapshot,
    playbackBridge.getCoarseProgressSnapshot
  );
}
