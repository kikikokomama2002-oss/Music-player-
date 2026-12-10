import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type {
  AudioEffectsState,
  AudioFocusMode,
  CrossfadeCurve,
  DisplayPerformanceInfo,
  HeadsetButtonAction,
  HeadsetButtonConfig,
  PermissionStatus,
  PlaybackProgressSnapshot,
  PlaybackSnapshot,
  RepeatMode,
  ReplayGainMetadata,
  ReplayGainSettings,
  Track,
  TrackTagEditResult,
  TrackTagPatch,
} from '../types/music';
import {
  clampCrossfadeDurationSec,
  computeCrossfadeGains,
  resolveEffectiveCrossfadeSec,
} from '../utils/crossfadeEngine';
import { getNextTrackId, getPreviousTrackId } from '../utils/musicLogic';
import {
  COARSE_PROGRESS_INTERVAL_MS,
  computeInterpolatedPositionSec,
  reconcileProgressAnchor,
  shouldEmitCoarseProgress,
  shouldRunProgressRaf,
  type ProgressAnchor,
} from '../utils/progressInterpolator';
import {
  computeReplayGainAdjustment,
  DEFAULT_REPLAYGAIN_SETTINGS,
  sanitizeReplayGainSettings,
} from '../utils/replayGain';
import {
  mapNativeScannedTracks,
  normalizeNativePermissionResponse,
} from '../utils/scanController';
import {
  clearStoredWebTracks,
  clearWebArtworkCache,
  deleteWebTracks,
  getWebTrackFingerprints,
  importWebAudioFiles,
  loadStoredWebTracks,
  loadTrackCustomLyrics,
  lookupWebLyrics,
  refreshWebLibraryMetadata,
  updateWebTrackTags,
} from '../utils/webFileStore';

interface NativePermissionResponse {
  media: string;
  notifications: string;
  granted: boolean;
}

interface NativeScanResponse {
  tracks: Array<{
    id: string;
    mediaStoreId: number;
    uri: string;
    filePath: string;
    title: string;
    artist: string;
    album: string;
    albumId: string;
    albumArtist?: string;
    genre?: string;
    year?: number;
    discNumber?: number;
    durationSec: number;
    durationMs: number;
    trackNumber: number;
    bitrateKbps?: number;
    mimeType: string;
    formatLabel: string;
    sizeBytes: number;
    dateAdded: number;
    folderPath: string;
    folderName: string;
    artworkPath: string;
    thumbnailPath?: string;
    replayGain?: ReplayGainMetadata;
  }>;
  scannedAt: number;
}

interface NativeQueueItem {
  id: string;
  uri: string;
  title: string;
  artist: string;
  album: string;
  artworkPath: string;
  artworkUrl?: string;
  formatLabel?: string;
  replayGain?: ReplayGainMetadata;
}

interface CadenceAudioNativePlugin {
  getAudioPermissionStatus(): Promise<NativePermissionResponse>;
  requestAudioPermissions(): Promise<NativePermissionResponse>;
  openAppSettings(): Promise<void>;
  scanLibrary(opts?: { forceRefresh?: boolean }): Promise<NativeScanResponse>;
  getTrackLyrics(opts: {
    filePath: string;
    uri?: string;
    title?: string;
    artist?: string;
  }): Promise<{ lyrics: string; source: string }>;
  clearArtworkCache(): Promise<{ clearedBytes: number }>;
  setBackInterceptorActive(opts: { active: boolean }): Promise<void>;
  setPlaybackPreferences(opts: {
    pauseOnNoisy: boolean;
    audioFocusMode: AudioFocusMode;
  }): Promise<void>;
  setCrossfadeSettings(opts: {
    enabled: boolean;
    durationSec: number;
    gaplessPlayback: boolean;
  }): Promise<void>;
  setReplayGainSettings(opts: ReplayGainSettings): Promise<void>;
  setHeadsetButtonConfig(opts: HeadsetButtonConfig): Promise<void>;
  syncWidgetFavorites(opts: { favoriteIds: string[] }): Promise<void>;
  syncWidgetTheme(opts: {
    themePreference: 'system' | 'dark' | 'light';
    accentHex: string;
    accentInkHex: string;
    accentContrastHex: string;
  }): Promise<void>;
  setQueueAndPlay(opts: {
    tracks: NativeQueueItem[];
    startIndex: number;
    startPositionMs: number;
    autoPlay: boolean;
  }): Promise<void>;
  updateQueue(opts: {
    tracks: NativeQueueItem[];
    currentIndex: number;
  }): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(opts: { positionMs: number }): Promise<void>;
  skipToNext(): Promise<void>;
  skipToPrevious(): Promise<void>;
  setShuffleMode(opts: { enabled: boolean }): Promise<void>;
  setRepeatMode(opts: { mode: RepeatMode }): Promise<void>;
  setPlaybackSpeed(opts: { speed: number }): Promise<void>;
  getPlaybackState(): Promise<{
    isPlaying: boolean;
    currentTrackId: string;
    positionMs: number;
    durationMs: number;
    shuffle: boolean;
    repeatMode: RepeatMode;
    playbackSpeed: number;
    sleepTimerEndAtMs?: number;
  }>;
  getAudioEffectsState(): Promise<AudioEffectsState>;
  setEqEnabled(opts: { enabled: boolean }): Promise<void>;
  setEqBandLevel(opts: { bandIndex: number; levelMb: number }): Promise<void>;
  setBassBoost(opts: { strength: number }): Promise<void>;
  setVirtualizer(opts: { strength: number }): Promise<void>;
  setSleepTimer(opts: { minutes: number }): Promise<{ endAtMs: number }>;
  shareTrack(opts: {
    filePath: string;
    uri: string;
    title: string;
  }): Promise<void>;
  computeAudioFingerprints(opts: {
    tracks: Array<{
      id: string;
      uri: string;
      filePath: string;
      sizeBytes: number;
    }>;
  }): Promise<{ fingerprints: Record<string, string> }>;
  writeTrackTags(opts: {
    tracks: Array<{
      id: string;
      uri: string;
      filePath: string;
      formatLabel: string;
    }>;
    patch: Record<string, unknown>;
    isBatch: boolean;
  }): Promise<TrackTagEditResult>;
  deleteLocalTracks(opts: {
    tracks: Array<{
      id: string;
      uri: string;
      filePath: string;
    }>;
  }): Promise<{
    deletedIds: string[];
    failedIds: string[];
    cancelled?: boolean;
  }>;
  exportBackupFile(opts: {
    filename: string;
    json: string;
  }): Promise<{ saved: boolean; cancelled?: boolean; uri?: string }>;
  getDisplayPerformanceInfo(): Promise<Omit<DisplayPerformanceInfo, 'platform'>>;
  addListener(
    eventName: 'playbackStateChanged',
    listenerFunc: (state: {
      isPlaying: boolean;
      currentTrackId: string;
      positionMs: number;
      durationMs: number;
      shuffle: boolean;
      repeatMode: RepeatMode;
      playbackSpeed: number;
      sleepTimerEndAtMs?: number;
    }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'playbackError',
    listenerFunc: (err: { message: string; trackId?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'widgetFavoriteToggled',
    listenerFunc: (payload: { trackId: string; isFavorite: boolean }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'headsetActionTriggered',
    listenerFunc: (payload: { action: HeadsetButtonAction }) => void
  ): Promise<PluginListenerHandle>;
}

const CadenceAudio = registerPlugin<CadenceAudioNativePlugin>('CadenceAudio');

const WEB_EQ_FREQS = [60, 230, 910, 3600, 14000];

type DeckId = 'A' | 'B';

interface WebDeck {
  id: DeckId;
  audio: HTMLAudioElement;
  sourceNode: MediaElementAudioSourceNode | null;
  deckGainNode: GainNode | null;
  rgLinear: number;
  fadeScalar: number;
}

class PlaybackBridge {
  public readonly isNativeAndroid =
    Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  private stateListeners = new Set<(snapshot: PlaybackSnapshot) => void>();
  private progressListeners = new Set<() => void>();
  private coarseProgressListeners = new Set<() => void>();
  private errorListeners = new Set<(message: string) => void>();
  private widgetFavoriteListeners = new Set<
    (payload: { trackId: string; isFavorite: boolean }) => void
  >();
  private headsetActionListeners = new Set<
    (payload: { action: HeadsetButtonAction }) => void
  >();
  private nativeListenersBound = false;

  private lastStructuralKey = '';
  private progressSnapshot: PlaybackProgressSnapshot = {
    isPlaying: false,
    currentTrackId: null,
    positionSec: 0,
    durationSec: 0,
  };
  private coarseProgressSnapshot: PlaybackProgressSnapshot = {
    isPlaying: false,
    currentTrackId: null,
    positionSec: 0,
    durationSec: 0,
  };
  private lastCoarseEmitAtMs = -1;
  private progressAnchor: ProgressAnchor | null = null;
  private progressRafId: number | null = null;
  private visibilityListenerBound = false;
  private nowPlayingVisible = false;

  // Dual-deck HTMLAudio + shared Web Audio EQ/Gain/Analyser Graph
  private webAudioCtx: AudioContext | null = null;
  private webDecks: Record<DeckId, WebDeck | null> = { A: null, B: null };
  private activeDeckId: DeckId = 'A';
  private webEqNodes: BiquadFilterNode[] = [];
  private webBassNode: BiquadFilterNode | null = null;
  private webMasterGainNode: GainNode | null = null;
  private webAnalyser: AnalyserNode | null = null;

  private webTracks: Track[] = [];
  private webQueueIds: string[] = [];
  private webCurrentTrackId: string | null = null;
  private webShuffle = false;
  private webRepeat: RepeatMode = 'all';
  private webSpeed = 1.0;
  private webTargetVolume = 0.8;
  private webMuted = false;

  // Phase 2 settings state
  private webCrossfadeEnabled = false;
  private webCrossfadeDurationSec = 4;
  private webCrossfadeCurve: CrossfadeCurve = 'equal-power';
  private webGaplessPlayback = true;
  private replayGainSettings: ReplayGainSettings = { ...DEFAULT_REPLAYGAIN_SETTINGS };
  private webCrossfadeAnim: {
    rafId: number | null;
    outgoingDeckId: DeckId;
    incomingDeckId: DeckId;
    startedAtMs: number;
    durationMs: number;
  } | null = null;

  private webEqEnabled = true;
  private webBandLevelsMb: number[] = [0, 0, 0, 0, 0];
  private webBassBoostStrength = 0;

  private webSleepTimerId: number | null = null;
  private webSleepEndAtMs = 0;

  constructor() {
    this.loadWebEqFromStorage();
  }

  private loadWebEqFromStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem('cadence_web_audio_effects_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        enabled?: unknown;
        bands?: unknown;
        bassBoostStrength?: unknown;
      };
      if (typeof parsed.enabled === 'boolean') {
        this.webEqEnabled = parsed.enabled;
      }
      if (Array.isArray(parsed.bands)) {
        const sanitized = parsed.bands.map((v) =>
          typeof v === 'number' && Number.isFinite(v)
            ? Math.max(-1200, Math.min(1200, Math.round(v)))
            : 0
        );
        if (sanitized.length === 5) {
          this.webBandLevelsMb = sanitized;
        } else if (sanitized.length === 10) {
          this.webBandLevelsMb = [
            sanitized[1],
            sanitized[3],
            sanitized[5],
            sanitized[7],
            sanitized[8],
          ];
        }
      }
      if (
        typeof parsed.bassBoostStrength === 'number' &&
        Number.isFinite(parsed.bassBoostStrength)
      ) {
        this.webBassBoostStrength = Math.max(
          0,
          Math.min(1000, Math.round(parsed.bassBoostStrength))
        );
      }
    } catch {
      // Ignore storage errors
    }
  }

  private saveWebEqToStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        'cadence_web_audio_effects_v1',
        JSON.stringify({
          enabled: this.webEqEnabled,
          bands: this.webBandLevelsMb,
          bassBoostStrength: this.webBassBoostStrength,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  public subscribeProgress = (listener: () => void): (() => void) => {
    this.progressListeners.add(listener);
    this.bindVisibilityListener();
    this.syncProgressLoop();
    return () => {
      this.progressListeners.delete(listener);
      if (this.progressListeners.size === 0) {
        this.stopProgressLoop();
      }
    };
  };

  /**
   * Subscribes timecode readouts and synced lyrics to coarse (~4Hz max)
   * progress snapshots without requesting per-frame rAF wakeups.
   */
  public subscribeCoarseProgress = (listener: () => void): (() => void) => {
    this.coarseProgressListeners.add(listener);
    this.bindVisibilityListener();
    return () => {
      this.coarseProgressListeners.delete(listener);
    };
  };

  public setNowPlayingVisible(visible: boolean): void {
    const next = Boolean(visible);
    if (this.nowPlayingVisible === next) return;
    this.nowPlayingVisible = next;

    if (next && this.progressAnchor?.isPlaying) {
      const nowMs = this.nowHighResMs();
      const catchupPos = computeInterpolatedPositionSec(
        this.progressAnchor,
        nowMs
      );
      this.progressAnchor = {
        ...this.progressAnchor,
        positionSec: catchupPos,
        anchoredAtMs: nowMs,
      };
      if (this.progressSnapshot.positionSec !== catchupPos) {
        this.progressSnapshot = {
          ...this.progressSnapshot,
          positionSec: catchupPos,
        };
        this.progressListeners.forEach((cb) => cb());
      }
      this.emitCoarseProgressIfNeeded(nowMs, false, true);
    } else if (!next) {
      // Flush coarse text/lyrics one final time when Now Playing closes so readouts aren't stale.
      this.emitCoarseProgressIfNeeded(this.nowHighResMs(), false, true);
    }

    this.syncProgressLoop();
  }

  public subscribeWidgetFavorite = (
    listener: (payload: { trackId: string; isFavorite: boolean }) => void
  ): (() => void) => {
    this.widgetFavoriteListeners.add(listener);
    return () => {
      this.widgetFavoriteListeners.delete(listener);
    };
  };

  public subscribeHeadsetAction = (
    listener: (payload: { action: HeadsetButtonAction }) => void
  ): (() => void) => {
    this.headsetActionListeners.add(listener);
    return () => {
      this.headsetActionListeners.delete(listener);
    };
  };

  public getProgressSnapshot = (): PlaybackProgressSnapshot => {
    return this.progressSnapshot;
  };

  public getCoarseProgressSnapshot = (): PlaybackProgressSnapshot => {
    return this.coarseProgressSnapshot;
  };

  private emitCoarseProgressIfNeeded(
    nowMs: number,
    structuralChanged: boolean,
    seeked: boolean
  ): void {
    const prev = this.coarseProgressSnapshot;
    const next = this.progressSnapshot;
    const valueChanged =
      prev.isPlaying !== next.isPlaying ||
      prev.currentTrackId !== next.currentTrackId ||
      prev.positionSec !== next.positionSec ||
      prev.durationSec !== next.durationSec;

    if (!valueChanged) return;

    if (
      shouldEmitCoarseProgress({
        nowMs,
        lastEmitMs: this.lastCoarseEmitAtMs,
        minIntervalMs: COARSE_PROGRESS_INTERVAL_MS,
        structuralChanged,
        seeked,
      })
    ) {
      this.coarseProgressSnapshot = { ...next };
      this.lastCoarseEmitAtMs = nowMs;
      this.coarseProgressListeners.forEach((cb) => cb());
    }
  }

  private nowHighResMs(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  private bindVisibilityListener(): void {
    if (this.visibilityListenerBound || typeof document === 'undefined') return;
    this.visibilityListenerBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopProgressLoop();
      } else {
        const nowMs = this.nowHighResMs();
        if (this.progressAnchor?.isPlaying) {
          const catchupPos = computeInterpolatedPositionSec(
            this.progressAnchor,
            nowMs
          );
          this.progressAnchor = {
            ...this.progressAnchor,
            positionSec: catchupPos,
            anchoredAtMs: nowMs,
          };
          if (this.progressSnapshot.positionSec !== catchupPos) {
            this.progressSnapshot = {
              ...this.progressSnapshot,
              positionSec: catchupPos,
            };
            this.progressListeners.forEach((cb) => cb());
          }
          this.emitCoarseProgressIfNeeded(nowMs, false, true);
        }
        this.syncProgressLoop();
      }
    });
  }

  private stopProgressLoop(): void {
    if (
      this.progressRafId !== null &&
      typeof window !== 'undefined' &&
      typeof window.cancelAnimationFrame === 'function'
    ) {
      window.cancelAnimationFrame(this.progressRafId);
    }
    this.progressRafId = null;
  }

  private canRunProgressRaf(): boolean {
    return shouldRunProgressRaf({
      isPlaying: Boolean(this.progressAnchor?.isPlaying),
      hasListeners: this.progressListeners.size > 0,
      isDocumentHidden: typeof document !== 'undefined' && document.hidden,
      isNowPlayingVisible: this.nowPlayingVisible,
    });
  }

  private syncProgressLoop(): void {
    if (
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      return;
    }

    if (!this.canRunProgressRaf()) {
      this.stopProgressLoop();
      return;
    }

    if (this.progressRafId !== null) return;

    const tick = () => {
      this.progressRafId = null;
      const anchor = this.progressAnchor;
      if (!anchor || !this.canRunProgressRaf()) {
        return;
      }

      const nowMs = this.nowHighResMs();
      let nextPos = computeInterpolatedPositionSec(anchor, nowMs);

      if (!this.isNativeAndroid) {
        const audio = this.getActiveWebDeck()?.audio;
        if (audio && !audio.paused && Number.isFinite(audio.currentTime)) {
          const cap = anchor.durationSec > 0 ? anchor.durationSec : Number.POSITIVE_INFINITY;
          nextPos = Math.round(Math.max(0, Math.min(cap, audio.currentTime)) * 1000) / 1000;
        }
      }

      if (nextPos !== this.progressSnapshot.positionSec) {
        this.progressSnapshot = {
          ...this.progressSnapshot,
          positionSec: nextPos,
        };
        this.progressListeners.forEach((cb) => cb());
        this.emitCoarseProgressIfNeeded(nowMs, false, false);
      }

      this.progressRafId = window.requestAnimationFrame(tick);
    };

    this.progressRafId = window.requestAnimationFrame(tick);
  }

  private publishSnapshot(snap: PlaybackSnapshot, forceStructural = false): void {
    const nowMs = this.nowHighResMs();
    const prev = this.progressSnapshot;
    const anchorWasClearedBySeek = this.progressAnchor === null;

    const nextAnchor = reconcileProgressAnchor({
      prevAnchor: this.progressAnchor,
      displayedPositionSec: prev.positionSec,
      reportedPositionSec: snap.positionSec,
      durationSec: snap.durationSec,
      speed: snap.playbackSpeed,
      trackId: snap.currentTrackId,
      isPlaying: snap.isPlaying,
      nowMs,
    });
    this.progressAnchor = nextAnchor;

    const structuralProgressChanged =
      prev.isPlaying !== snap.isPlaying ||
      prev.currentTrackId !== snap.currentTrackId ||
      prev.durationSec !== snap.durationSec;

    const seeked =
      anchorWasClearedBySeek ||
      (!structuralProgressChanged &&
        Math.abs(nextAnchor.positionSec - prev.positionSec) > 0.6);

    const progressChanged =
      structuralProgressChanged || prev.positionSec !== nextAnchor.positionSec;

    if (progressChanged) {
      this.progressSnapshot = {
        isPlaying: snap.isPlaying,
        currentTrackId: snap.currentTrackId,
        positionSec: nextAnchor.positionSec,
        durationSec: snap.durationSec,
      };
      this.progressListeners.forEach((cb) => cb());
      this.emitCoarseProgressIfNeeded(nowMs, structuralProgressChanged, seeked);
    }

    this.syncProgressLoop();

    const structuralKey = `${snap.isPlaying ? 1 : 0}|${snap.currentTrackId ?? ''}|${snap.durationSec}|${snap.shuffle ? 1 : 0}|${snap.repeatMode}|${snap.playbackSpeed}|${snap.sleepTimerEndAtMs}`;
    if (forceStructural || structuralKey !== this.lastStructuralKey) {
      this.lastStructuralKey = structuralKey;
      this.stateListeners.forEach((cb) => cb(snap));
    }
  }

  public async init(
    onState: (snapshot: PlaybackSnapshot) => void,
    onError: (msg: string) => void
  ): Promise<() => void> {
    this.stateListeners.add(onState);
    this.errorListeners.add(onError);

    if (this.isNativeAndroid) {
      if (!this.nativeListenersBound) {
        this.nativeListenersBound = true;
        await CadenceAudio.addListener('playbackStateChanged', (raw) => {
          const snap: PlaybackSnapshot = {
            isPlaying: Boolean(raw.isPlaying),
            currentTrackId: raw.currentTrackId || null,
            positionSec: Math.round((raw.positionMs || 0) / 100) / 10,
            durationSec: Math.floor((raw.durationMs || 0) / 1000),
            shuffle: Boolean(raw.shuffle),
            repeatMode: raw.repeatMode || 'off',
            playbackSpeed: raw.playbackSpeed || 1.0,
            sleepTimerEndAtMs: raw.sleepTimerEndAtMs || 0,
          };
          this.publishSnapshot(snap);
        });
        await CadenceAudio.addListener('playbackError', (err) => {
          this.errorListeners.forEach((cb) =>
            cb(err.message || 'Unable to play local audio file.')
          );
        });
        await CadenceAudio.addListener('widgetFavoriteToggled', (payload) => {
          this.widgetFavoriteListeners.forEach((cb) => cb(payload));
        });
        await CadenceAudio.addListener('headsetActionTriggered', (payload) => {
          this.headsetActionListeners.forEach((cb) => cb(payload));
        });
      }
      try {
        const raw = await CadenceAudio.getPlaybackState();
        const initialSnap: PlaybackSnapshot = {
          isPlaying: Boolean(raw.isPlaying),
          currentTrackId: raw.currentTrackId || null,
          positionSec: Math.round((raw.positionMs || 0) / 100) / 10,
          durationSec: Math.floor((raw.durationMs || 0) / 1000),
          shuffle: Boolean(raw.shuffle),
          repeatMode: raw.repeatMode || 'off',
          playbackSpeed: raw.playbackSpeed || 1.0,
          sleepTimerEndAtMs: raw.sleepTimerEndAtMs || 0,
        };
        this.publishSnapshot(initialSnap, true);
      } catch {
        // Ignore initial state query error if service hasn't started yet
      }
    } else {
      this.ensureWebDeck(this.activeDeckId);
    }

    return () => {
      this.stateListeners.delete(onState);
      this.errorListeners.delete(onError);
    };
  }

  public async checkPermissionStatus(): Promise<PermissionStatus> {
    if (!this.isNativeAndroid) return 'granted';
    try {
      const res = await CadenceAudio.getAudioPermissionStatus();
      return normalizeNativePermissionResponse(res);
    } catch {
      return 'unknown';
    }
  }

  public async requestPermissions(): Promise<PermissionStatus> {
    if (!this.isNativeAndroid) return 'granted';
    try {
      const res = await CadenceAudio.requestAudioPermissions();
      return normalizeNativePermissionResponse(res);
    } catch {
      return 'denied';
    }
  }

  public async openSettings(): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.openAppSettings();
    }
  }

  public async scanLibrary(forceRefresh = false): Promise<Track[]> {
    if (this.isNativeAndroid) {
      const res = await CadenceAudio.scanLibrary({ forceRefresh });
      return mapNativeScannedTracks(res.tracks, (p) =>
        Capacitor.convertFileSrc(p)
      );
    }

    const stored = await loadStoredWebTracks();
    this.webTracks = stored;
    return stored;
  }

  public async refreshLibraryMetadata(
    loadEmbeddedArtwork = true
  ): Promise<Track[]> {
    if (this.isNativeAndroid) {
      return this.scanLibrary(true);
    }
    const refreshed = await refreshWebLibraryMetadata(loadEmbeddedArtwork);
    this.webTracks = refreshed;
    return refreshed;
  }

  public async importLocalFilesWeb(
    files: FileList | File[],
    options: { loadEmbeddedArtwork?: boolean } = {}
  ): Promise<{ tracks: Track[]; lyricsCount: number }> {
    const res = await importWebAudioFiles(files, options);
    const allStored = await loadStoredWebTracks();
    this.webTracks = allStored;
    return { tracks: allStored, lyricsCount: res.importedLyricsCount };
  }

  public async clearWebLibrary(): Promise<void> {
    this.cancelWebCrossfade();
    await clearStoredWebTracks();
    this.webTracks = [];
    this.webQueueIds = [];
    this.webCurrentTrackId = null;
    for (const id of ['A', 'B'] as DeckId[]) {
      const deck = this.webDecks[id];
      if (deck) {
        deck.audio.pause();
        deck.audio.src = '';
      }
    }
    this.emitWebState();
  }

  public async clearArtworkCache(): Promise<{ clearedBytes: number }> {
    if (this.isNativeAndroid) {
      try {
        return await CadenceAudio.clearArtworkCache();
      } catch {
        return { clearedBytes: 0 };
      }
    }
    return clearWebArtworkCache();
  }

  public async setPlaybackSettings(opts: {
    pauseOnHeadphoneDisconnect: boolean;
    audioFocusMode: AudioFocusMode;
    crossfadeSec: number;
    crossfadeEnabled?: boolean;
    crossfadeCurve?: CrossfadeCurve;
    gaplessPlayback?: boolean;
  }): Promise<void> {
    const enabled =
      typeof opts.crossfadeEnabled === 'boolean'
        ? opts.crossfadeEnabled
        : opts.crossfadeSec > 0;
    const durationSec = clampCrossfadeDurationSec(
      opts.crossfadeSec > 0 ? opts.crossfadeSec : this.webCrossfadeDurationSec
    );
    const gapless =
      typeof opts.gaplessPlayback === 'boolean'
        ? opts.gaplessPlayback
        : this.webGaplessPlayback;

    this.webCrossfadeEnabled = enabled;
    this.webCrossfadeDurationSec = durationSec;
    this.webCrossfadeCurve = opts.crossfadeCurve === 'linear' ? 'linear' : 'equal-power';
    this.webGaplessPlayback = gapless;
    if (!enabled) {
      this.cancelWebCrossfade();
    }

    if (this.isNativeAndroid) {
      try {
        await CadenceAudio.setPlaybackPreferences({
          pauseOnNoisy: opts.pauseOnHeadphoneDisconnect,
          audioFocusMode: opts.audioFocusMode,
        });
        await CadenceAudio.setCrossfadeSettings({
          enabled,
          durationSec,
          gaplessPlayback: gapless,
        });
      } catch {
        // Ignore if service unavailable
      }
    }
  }

  public async setReplayGainSettings(raw: ReplayGainSettings): Promise<void> {
    const safe = sanitizeReplayGainSettings(raw);
    this.replayGainSettings = safe;
    this.recomputeActiveWebReplayGain();
    if (this.isNativeAndroid) {
      try {
        await CadenceAudio.setReplayGainSettings(safe);
      } catch {
        // Ignore
      }
    }
  }

  public async setHeadsetButtonConfig(config: HeadsetButtonConfig): Promise<void> {
    if (this.isNativeAndroid) {
      try {
        await CadenceAudio.setHeadsetButtonConfig(config);
      } catch {
        // Ignore
      }
    }
  }

  public async syncWidgetFavorites(favoriteIds: string[]): Promise<void> {
    if (this.isNativeAndroid) {
      try {
        await CadenceAudio.syncWidgetFavorites({ favoriteIds });
      } catch {
        // Ignore
      }
    }
  }

  public async syncWidgetTheme(opts: {
    themePreference: 'system' | 'dark' | 'light';
    accentHex: string;
    accentInkHex: string;
    accentContrastHex: string;
  }): Promise<void> {
    if (this.isNativeAndroid) {
      try {
        await CadenceAudio.syncWidgetTheme(opts);
      } catch {
        // Ignore
      }
    }
  }

  public async setBackInterceptor(active: boolean): Promise<void> {
    if (!this.isNativeAndroid) return;
    try {
      await CadenceAudio.setBackInterceptorActive({ active });
    } catch {
      // Ignore
    }
  }

  public async getTrackLyrics(track: Track): Promise<string> {
    const custom = await loadTrackCustomLyrics(track.id);
    if (custom.trim()) return custom;

    if (this.isNativeAndroid) {
      try {
        const res = await CadenceAudio.getTrackLyrics({
          filePath: track.filePath,
          uri: track.uri,
          title: track.title,
          artist: track.artist,
        });
        if (res.lyrics && res.lyrics.trim()) return res.lyrics;
      } catch {
        // Fall through
      }
      return track.embeddedLyrics || '';
    }
    return lookupWebLyrics(track);
  }

  public async restorePlaybackState(
    queueTracks: Track[],
    trackId: string,
    positionSec: number,
    prefs: { shuffle: boolean; repeatMode: RepeatMode; speed: number }
  ): Promise<void> {
    this.cancelWebCrossfade();
    const validQueue = queueTracks.filter((t) => Boolean(t.uri));
    if (validQueue.length === 0) return;
    const startIndex = validQueue.findIndex((t) => t.id === trackId);
    if (startIndex === -1) return;

    if (this.isNativeAndroid) {
      await CadenceAudio.setShuffleMode({ enabled: prefs.shuffle });
      await CadenceAudio.setRepeatMode({ mode: prefs.repeatMode });
      await CadenceAudio.setPlaybackSpeed({ speed: prefs.speed });
      await CadenceAudio.setQueueAndPlay({
        tracks: validQueue.map((t) => this.toNativeQueueItem(t)),
        startIndex,
        startPositionMs: Math.max(0, Math.floor(positionSec * 1000)),
        autoPlay: false,
      });
      return;
    }

    this.webTracks = this.mergeTrackCatalog(this.webTracks, validQueue);
    this.webQueueIds = validQueue.map((t) => t.id);
    this.webShuffle = prefs.shuffle;
    this.webRepeat = prefs.repeatMode;
    this.webSpeed = prefs.speed;

    const target = validQueue[startIndex];
    const deck = this.ensureWebDeck(this.activeDeckId);
    this.webCurrentTrackId = target.id;
    deck.rgLinear = this.resolveTrackReplayGainLinear(target);
    deck.fadeScalar = 1;
    deck.audio.src = target.uri;
    deck.audio.playbackRate = prefs.speed;
    this.applyDeckOutputGain(deck);

    const seekTarget = Math.max(0, positionSec);
    if (seekTarget > 0) {
      const onLoaded = () => {
        if (Number.isFinite(deck.audio.duration) && seekTarget < deck.audio.duration) {
          deck.audio.currentTime = seekTarget;
        }
        deck.audio.removeEventListener('loadedmetadata', onLoaded);
        this.emitWebState();
      };
      deck.audio.addEventListener('loadedmetadata', onLoaded);
    }
    this.updateWebMediaSession(target);
    this.emitWebState();
  }

  public async setQueueAndPlay(
    queueTracks: Track[],
    startIndex: number,
    autoPlay = true,
    startPositionSec = 0
  ): Promise<void> {
    this.cancelWebCrossfade();
    const validQueue = queueTracks.filter((t) => Boolean(t.uri));
    if (validQueue.length === 0) return;
    const safeIdx = Math.max(0, Math.min(startIndex, validQueue.length - 1));
    const target = validQueue[safeIdx];

    if (this.isNativeAndroid) {
      await CadenceAudio.setQueueAndPlay({
        tracks: validQueue.map((t) => this.toNativeQueueItem(t)),
        startIndex: safeIdx,
        startPositionMs: Math.max(0, Math.floor(startPositionSec * 1000)),
        autoPlay,
      });
      return;
    }

    this.webTracks = this.mergeTrackCatalog(this.webTracks, validQueue);
    this.webQueueIds = validQueue.map((t) => t.id);
    await this.playWebTrack(target, autoPlay, startPositionSec);
  }

  public async updateQueue(
    queueTracks: Track[],
    currentIndex: number
  ): Promise<void> {
    const validQueue = queueTracks.filter((t) => Boolean(t.uri));
    if (this.isNativeAndroid) {
      await CadenceAudio.updateQueue({
        tracks: validQueue.map((t) => this.toNativeQueueItem(t)),
        currentIndex: Math.min(currentIndex, Math.max(0, validQueue.length - 1)),
      });
      return;
    }
    this.webTracks = this.mergeTrackCatalog(this.webTracks, validQueue);
    this.webQueueIds = validQueue.map((t) => t.id);
  }

  public async play(): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.play();
      return;
    }
    const deck = this.ensureWebDeck(this.activeDeckId);
    this.ensureWebAudioGraph();
    if (this.webAudioCtx?.state === 'suspended') {
      await this.webAudioCtx.resume().catch(() => {});
    }
    if (!deck.audio.src && this.webCurrentTrackId) {
      const track = this.webTracks.find((t) => t.id === this.webCurrentTrackId);
      if (track) await this.playWebTrack(track, true);
      return;
    }
    deck.fadeScalar = 1;
    this.applyDeckOutputGain(deck);
    await deck.audio.play().catch((err) => {
      this.errorListeners.forEach((cb) =>
        cb(err instanceof Error ? err.message : 'Playback blocked by browser.')
      );
    });
    this.emitWebState();
  }

  public async pause(): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.pause().catch(() => {});
      return;
    }
    this.cancelWebCrossfade();
    this.getActiveWebDeck()?.audio.pause();
    this.emitWebState();
  }

  public async seekTo(positionSec: number): Promise<void> {
    this.progressAnchor = null;
    if (this.isNativeAndroid) {
      await CadenceAudio.seekTo({ positionMs: Math.max(0, positionSec * 1000) });
      return;
    }
    this.cancelWebCrossfade();
    const deck = this.getActiveWebDeck();
    if (deck) {
      deck.audio.currentTime = Math.max(0, positionSec);
      this.emitWebState();
    }
  }

  public async skipToNext(): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.skipToNext();
      return;
    }
    this.cancelWebCrossfade();
    const nextTrack = this.resolveNextWebTrack(this.webCurrentTrackId);
    if (!nextTrack) {
      this.getActiveWebDeck()?.audio.pause();
      this.emitWebState();
      return;
    }
    await this.playWebTrack(nextTrack, true);
  }

  public async skipToPrevious(): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.skipToPrevious();
      return;
    }
    this.cancelWebCrossfade();
    const deck = this.getActiveWebDeck();
    const currentPos = deck?.audio.currentTime ?? 0;
    const prev = getPreviousTrackId({
      queueIds: this.webQueueIds,
      currentTrackId: this.webCurrentTrackId,
      currentTimeSec: currentPos,
      repeatMode: this.webRepeat,
    });
    if (prev.restartCurrent && deck) {
      deck.audio.currentTime = 0;
      await this.play();
      return;
    }
    if (prev.trackId) {
      const prevTrack = this.webTracks.find((t) => t.id === prev.trackId);
      if (prevTrack) await this.playWebTrack(prevTrack, true);
    }
  }

  public async setShuffle(enabled: boolean): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.setShuffleMode({ enabled });
      return;
    }
    this.webShuffle = enabled;
    this.emitWebState();
  }

  public async setRepeatMode(mode: RepeatMode): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.setRepeatMode({ mode });
      return;
    }
    this.webRepeat = mode;
    this.emitWebState();
  }

  public async setPlaybackSpeed(speed: number): Promise<void> {
    const clamped = Math.max(0.5, Math.min(2.0, speed));
    if (this.isNativeAndroid) {
      await CadenceAudio.setPlaybackSpeed({ speed: clamped });
      return;
    }
    this.webSpeed = clamped;
    for (const id of ['A', 'B'] as DeckId[]) {
      const deck = this.webDecks[id];
      if (deck) {
        deck.audio.playbackRate = clamped;
      }
    }
    this.emitWebState();
  }

  public async setVolume(vol: number, muted: boolean): Promise<void> {
    const clamped = Math.max(0, Math.min(1, vol));
    this.webTargetVolume = clamped;
    this.webMuted = muted;
    if (this.webMasterGainNode && this.webAudioCtx) {
      this.webMasterGainNode.gain.setTargetAtTime(
        muted ? 0 : clamped,
        this.webAudioCtx.currentTime,
        0.02
      );
    } else {
      for (const id of ['A', 'B'] as DeckId[]) {
        const deck = this.webDecks[id];
        if (deck) {
          this.applyDeckOutputGain(deck);
        }
      }
    }
  }

  public async setSleepTimer(minutes: number): Promise<number> {
    if (this.isNativeAndroid) {
      const res = await CadenceAudio.setSleepTimer({ minutes });
      return res.endAtMs || 0;
    }

    if (this.webSleepTimerId !== null) {
      window.clearTimeout(this.webSleepTimerId);
      this.webSleepTimerId = null;
    }
    if (minutes <= 0) {
      this.webSleepEndAtMs = 0;
      this.emitWebState();
      return 0;
    }

    const totalMs = minutes * 60_000;
    this.webSleepEndAtMs = Date.now() + totalMs;
    this.webSleepTimerId = window.setTimeout(() => {
      this.webSleepEndAtMs = 0;
      this.cancelWebCrossfade();
      this.getActiveWebDeck()?.audio.pause();
      this.emitWebState();
    }, totalMs);

    this.emitWebState();
    return this.webSleepEndAtMs;
  }

  public async getAudioEffectsState(): Promise<AudioEffectsState> {
    if (this.isNativeAndroid) {
      try {
        return await CadenceAudio.getAudioEffectsState();
      } catch {
        // Fallback if service not started yet
      }
    }
    return {
      enabled: this.webEqEnabled,
      equalizerSupported: true,
      minLevelMb: -1200,
      maxLevelMb: 1200,
      bands: WEB_EQ_FREQS.map((freq, idx) => ({
        index: idx,
        centerFreqHz: freq,
        levelMb: this.webBandLevelsMb[idx] ?? 0,
      })),
      bassBoostSupported: true,
      bassBoostStrength: this.webBassBoostStrength,
      virtualizerSupported: false,
      virtualizerStrength: 0,
    };
  }

  public async setEqEnabled(enabled: boolean): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.setEqEnabled({ enabled });
      return;
    }
    this.webEqEnabled = enabled;
    this.saveWebEqToStorage();
    this.applyWebEq();
  }

  public async setEqBandLevel(bandIndex: number, levelMb: number): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.setEqBandLevel({ bandIndex, levelMb });
      return;
    }
    if (bandIndex >= 0 && bandIndex < this.webBandLevelsMb.length) {
      this.webBandLevelsMb[bandIndex] = levelMb;
      this.saveWebEqToStorage();
      this.applyWebEq();
    }
  }

  public async setBassBoost(strength: number): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.setBassBoost({ strength });
      return;
    }
    this.webBassBoostStrength = Math.max(0, Math.min(1000, strength));
    this.saveWebEqToStorage();
    this.applyWebEq();
  }

  public async setVirtualizer(strength: number): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.setVirtualizer({ strength });
    }
  }

  public async shareTrack(track: Track): Promise<void> {
    if (this.isNativeAndroid) {
      await CadenceAudio.shareTrack({
        filePath: track.filePath,
        uri: track.uri,
        title: `${track.title} — ${track.artist}`,
      });
      return;
    }
    if (navigator.share) {
      await navigator.share({
        title: track.title,
        text: `${track.title} by ${track.artist}`,
      });
      return;
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${track.title} — ${track.artist}`);
      this.errorListeners.forEach((cb) =>
        cb(`Track info copied to clipboard: ${track.title}`)
      );
    }
  }

  public async getDisplayPerformanceInfo(): Promise<DisplayPerformanceInfo> {
    const dpr =
      typeof window !== 'undefined' && window.devicePixelRatio > 0
        ? window.devicePixelRatio
        : 1;
    const cssWideGamut =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(color-gamut: p3)').matches
        : null;

    if (this.isNativeAndroid) {
      try {
        const nativeInfo = await CadenceAudio.getDisplayPerformanceInfo();
        return {
          platform: 'android',
          ...nativeInfo,
          devicePixelRatio:
            typeof nativeInfo.devicePixelRatio === 'number' &&
            nativeInfo.devicePixelRatio > 0
              ? nativeInfo.devicePixelRatio
              : dpr,
          wideColorGamut:
            typeof nativeInfo.wideColorGamut === 'boolean'
              ? nativeInfo.wideColorGamut || Boolean(cssWideGamut)
              : cssWideGamut,
        };
      } catch {
        return {
          platform: 'android',
          error: 'unavailable',
          devicePixelRatio: dpr,
          wideColorGamut: cssWideGamut,
        };
      }
    }

    const logicalWidth =
      typeof window !== 'undefined' ? window.innerWidth : null;
    const logicalHeight =
      typeof window !== 'undefined' ? window.innerHeight : null;
    const screenWidth =
      typeof window !== 'undefined' && window.screen?.width > 0
        ? Math.round(window.screen.width * dpr)
        : null;
    const screenHeight =
      typeof window !== 'undefined' && window.screen?.height > 0
        ? Math.round(window.screen.height * dpr)
        : null;

    return {
      platform: 'web',
      devicePixelRatio: dpr,
      logicalWidth,
      logicalHeight,
      viewportPhysicalWidth:
        logicalWidth !== null ? Math.round(logicalWidth * dpr) : null,
      viewportPhysicalHeight:
        logicalHeight !== null ? Math.round(logicalHeight * dpr) : null,
      physicalWidth: screenWidth,
      physicalHeight: screenHeight,
      wideColorGamut: cssWideGamut,
      activeRefreshRateHz: null,
      preferredRefreshRateHz: null,
      powerSaveMode: null,
      supportedModes: [],
      frameMetrics: null,
    };
  }

  public async computeTrackFingerprints(
    tracks: Track[]
  ): Promise<Record<string, string>> {
    if (tracks.length === 0) return {};
    if (this.isNativeAndroid) {
      try {
        const res = await CadenceAudio.computeAudioFingerprints({
          tracks: tracks.map((t) => ({
            id: t.id,
            uri: t.uri,
            filePath: t.filePath,
            sizeBytes: t.sizeBytes,
          })),
        });
        return res.fingerprints ?? {};
      } catch {
        return {};
      }
    }
    return getWebTrackFingerprints(tracks.map((t) => t.id));
  }

  public async writeTrackTags(
    tracks: Track[],
    patch: TrackTagPatch,
    isBatch = false
  ): Promise<TrackTagEditResult> {
    if (tracks.length === 0) {
      return { results: [], succeededCount: 0, failedCount: 0 };
    }
    if (this.isNativeAndroid) {
      const nativePatch: Record<string, unknown> = {
        artworkMode: patch.artworkMode ?? 'keep',
      };
      if (patch.title !== undefined) nativePatch.title = patch.title;
      if (patch.artist !== undefined) nativePatch.artist = patch.artist;
      if (patch.album !== undefined) nativePatch.album = patch.album;
      if (patch.albumArtist !== undefined) nativePatch.albumArtist = patch.albumArtist;
      if (patch.genre !== undefined) nativePatch.genre = patch.genre;
      if (patch.year !== undefined) nativePatch.year = patch.year;
      if (patch.trackNumber !== undefined) nativePatch.trackNumber = patch.trackNumber;
      if (patch.discNumber !== undefined) nativePatch.discNumber = patch.discNumber;
      if (patch.artworkMode === 'replace' && patch.artworkBytes) {
        let bin = '';
        for (let i = 0; i < patch.artworkBytes.length; i++) {
          bin += String.fromCharCode(patch.artworkBytes[i]);
        }
        nativePatch.artworkBase64 = btoa(bin);
        nativePatch.artworkMime = patch.artworkMime || 'image/jpeg';
      }
      return CadenceAudio.writeTrackTags({
        tracks: tracks.map((t) => ({
          id: t.id,
          uri: t.uri,
          filePath: t.filePath,
          formatLabel: t.formatLabel,
        })),
        patch: nativePatch,
        isBatch,
      });
    }

    const res = await updateWebTrackTags(
      tracks.map((t) => t.id),
      patch,
      isBatch
    );
    const reloaded = await loadStoredWebTracks();
    this.webTracks = reloaded;
    return res;
  }

  public async deleteLocalTracks(
    tracks: Track[]
  ): Promise<{ deletedIds: string[]; failedIds: string[]; cancelled?: boolean }> {
    if (tracks.length === 0) return { deletedIds: [], failedIds: [] };
    if (this.isNativeAndroid) {
      return CadenceAudio.deleteLocalTracks({
        tracks: tracks.map((t) => ({
          id: t.id,
          uri: t.uri,
          filePath: t.filePath,
        })),
      });
    }
    const res = await deleteWebTracks(tracks.map((t) => t.id));
    this.webTracks = await loadStoredWebTracks();
    const deletedSet = new Set(res.deletedIds);
    this.webQueueIds = this.webQueueIds.filter((id) => !deletedSet.has(id));
    if (this.webCurrentTrackId && deletedSet.has(this.webCurrentTrackId)) {
      this.cancelWebCrossfade();
      const activeAudio = this.getActiveWebDeck()?.audio;
      if (activeAudio) {
        activeAudio.pause();
        activeAudio.src = '';
      }
      this.webCurrentTrackId = null;
      this.emitWebState();
    }
    return res;
  }

  public async exportJsonFile(
    filename: string,
    jsonString: string
  ): Promise<{ saved: boolean; cancelled?: boolean }> {
    if (this.isNativeAndroid) {
      const res = await CadenceAudio.exportBackupFile({
        filename,
        json: jsonString,
      });
      return { saved: Boolean(res.saved), cancelled: Boolean(res.cancelled) };
    }
    if (typeof document !== 'undefined') {
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return { saved: true };
    }
    return { saved: false };
  }

  public getWebFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    const activeAudio = this.getActiveWebDeck()?.audio;
    if (!this.webAnalyser || !activeAudio || activeAudio.paused) {
      return false;
    }
    try {
      this.webAnalyser.getByteFrequencyData(target);
      return true;
    } catch {
      return false;
    }
  }

  private toNativeQueueItem(t: Track): NativeQueueItem {
    return {
      id: t.id,
      uri: t.uri,
      title: t.title,
      artist: t.artist,
      album: t.album,
      artworkPath: t.artworkPath || '',
      artworkUrl: t.artworkUrl || '',
      formatLabel: t.formatLabel || '',
      ...(t.replayGain ? { replayGain: t.replayGain } : {}),
    };
  }

  private mergeTrackCatalog(existing: Track[], incoming: Track[]): Track[] {
    const map = new Map<string, Track>();
    for (const t of existing) map.set(t.id, t);
    for (const t of incoming) map.set(t.id, t);
    return Array.from(map.values());
  }

  private getActiveWebDeck(): WebDeck | null {
    return this.webDecks[this.activeDeckId];
  }

  private getOtherDeckId(id: DeckId): DeckId {
    return id === 'A' ? 'B' : 'A';
  }

  private resolveTrackReplayGainLinear(track: Track | null | undefined): number {
    return computeReplayGainAdjustment(track, this.replayGainSettings).linearMultiplier;
  }

  private recomputeActiveWebReplayGain(): void {
    const activeDeck = this.getActiveWebDeck();
    if (!activeDeck) return;
    const curTrack = this.webTracks.find((t) => t.id === this.webCurrentTrackId);
    activeDeck.rgLinear = this.resolveTrackReplayGainLinear(curTrack);
    this.applyDeckOutputGain(activeDeck);
  }

  private applyDeckOutputGain(deck: WebDeck): void {
    const linear = Math.max(
      0,
      Math.min(2.5, deck.rgLinear * deck.fadeScalar)
    );
    if (deck.deckGainNode && this.webAudioCtx) {
      deck.audio.volume = 1;
      deck.deckGainNode.gain.setTargetAtTime(
        linear,
        this.webAudioCtx.currentTime,
        0.015
      );
    } else {
      const vol = this.webMuted ? 0 : this.webTargetVolume;
      deck.audio.volume = Math.max(0, Math.min(1, vol * Math.min(1, linear)));
    }
  }

  private ensureWebDeck(deckId: DeckId): WebDeck {
    const existing = this.webDecks[deckId];
    if (existing) return existing;

    const audio = new Audio();
    audio.preload = 'metadata';

    const deck: WebDeck = {
      id: deckId,
      audio,
      sourceNode: null,
      deckGainNode: null,
      rgLinear: 1,
      fadeScalar: 1,
    };

    audio.addEventListener('timeupdate', () => {
      if (this.activeDeckId !== deckId) return;
      this.maybeTriggerWebCrossfade(deck);
      this.emitWebState();
    });
    audio.addEventListener('loadedmetadata', () => {
      if (this.activeDeckId !== deckId) return;
      this.emitWebState();
    });
    audio.addEventListener('play', () => {
      if (this.activeDeckId !== deckId) return;
      this.emitWebState();
    });
    audio.addEventListener('pause', () => {
      if (this.activeDeckId !== deckId) return;
      this.emitWebState();
    });
    audio.addEventListener('ended', () => {
      if (this.activeDeckId !== deckId) return;
      if (this.webRepeat === 'one') {
        audio.currentTime = 0;
        void audio.play().catch(() => {});
        return;
      }
      void this.skipToNext();
    });
    audio.addEventListener('error', () => {
      if (this.activeDeckId !== deckId) return;
      this.emitWebState();
      if (audio.src) {
        this.errorListeners.forEach((cb) =>
          cb('Unable to play local audio file in browser.')
        );
      }
    });

    this.webDecks[deckId] = deck;
    if (this.webAudioCtx) {
      this.attachDeckToAudioGraph(deck);
    }
    return deck;
  }

  private ensureWebAudioGraph(): void {
    if (typeof window === 'undefined') return;
    if (!this.webAudioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        const eqNodes = WEB_EQ_FREQS.map((freq, idx) => {
          const filter = ctx.createBiquadFilter();
          filter.type =
            idx === 0
              ? 'lowshelf'
              : idx === WEB_EQ_FREQS.length - 1
              ? 'highshelf'
              : 'peaking';
          filter.frequency.value = freq;
          filter.Q.value =
            idx === 0 || idx === WEB_EQ_FREQS.length - 1 ? 0.707 : 1.414;
          return filter;
        });

        const bassNode = ctx.createBiquadFilter();
        bassNode.type = 'lowshelf';
        bassNode.frequency.value = 90;

        const masterGain = ctx.createGain();
        masterGain.gain.value = this.webMuted ? 0 : this.webTargetVolume;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;

        let prev: AudioNode = eqNodes[0];
        for (let i = 1; i < eqNodes.length; i++) {
          prev.connect(eqNodes[i]);
          prev = eqNodes[i];
        }
        prev.connect(bassNode);
        bassNode.connect(masterGain);
        masterGain.connect(analyser);
        analyser.connect(ctx.destination);

        this.webAudioCtx = ctx;
        this.webEqNodes = eqNodes;
        this.webBassNode = bassNode;
        this.webMasterGainNode = masterGain;
        this.webAnalyser = analyser;
        this.applyWebEq();
      } catch {
        return;
      }
    }

    for (const id of ['A', 'B'] as DeckId[]) {
      const d = this.webDecks[id];
      if (d) {
        this.attachDeckToAudioGraph(d);
      }
    }
  }

  private attachDeckToAudioGraph(deck: WebDeck): void {
    if (!this.webAudioCtx || this.webEqNodes.length === 0 || deck.sourceNode) {
      return;
    }
    try {
      const src = this.webAudioCtx.createMediaElementSource(deck.audio);
      const gain = this.webAudioCtx.createGain();
      gain.gain.value = Math.max(0, Math.min(2.5, deck.rgLinear * deck.fadeScalar));
      src.connect(gain);
      gain.connect(this.webEqNodes[0]);
      deck.sourceNode = src;
      deck.deckGainNode = gain;
      deck.audio.volume = 1;
    } catch {
      // Fallback: leave HTMLAudioElement playing directly
    }
  }

  private applyWebEq(): void {
    if (!this.webAudioCtx) return;
    this.webEqNodes.forEach((node, idx) => {
      const db = this.webEqEnabled ? (this.webBandLevelsMb[idx] ?? 0) / 100 : 0;
      node.gain.setTargetAtTime(db, this.webAudioCtx!.currentTime, 0.03);
    });
    if (this.webBassNode) {
      const bassDb = this.webEqEnabled ? (this.webBassBoostStrength / 1000) * 8 : 0;
      this.webBassNode.gain.setTargetAtTime(
        bassDb,
        this.webAudioCtx.currentTime,
        0.03
      );
    }
  }

  private resolveNextWebTrack(currentId: string | null): Track | null {
    const maxHops = Math.max(1, this.webQueueIds.length);
    let probeCurrentId = currentId;
    for (let hop = 0; hop < maxHops; hop++) {
      const nextId = getNextTrackId({
        queueIds: this.webQueueIds,
        currentTrackId: probeCurrentId,
        repeatMode: this.webRepeat,
        shuffle: this.webShuffle,
      });
      if (!nextId) return null;
      const nextTrack = this.webTracks.find((t) => t.id === nextId);
      if (nextTrack) return nextTrack;
      probeCurrentId = nextId;
    }
    return null;
  }

  private maybeTriggerWebCrossfade(activeDeck: WebDeck): void {
    if (!this.webCrossfadeEnabled || this.webCrossfadeAnim) return;
    if (activeDeck.audio.paused) return;
    if (!Number.isFinite(activeDeck.audio.duration) || activeDeck.audio.duration <= 4) {
      return;
    }
    const nextTrack = this.resolveNextWebTrack(this.webCurrentTrackId);
    if (!nextTrack || !nextTrack.uri) return;

    const isSameTrackRepeat =
      this.webRepeat === 'one' ||
      (nextTrack.id === this.webCurrentTrackId && this.webQueueIds.length <= 1);
    const effectiveCrossfadeSec = resolveEffectiveCrossfadeSec({
      enabled: this.webCrossfadeEnabled,
      durationSec: this.webCrossfadeDurationSec,
      gaplessPlayback: this.webGaplessPlayback,
      outgoingDurationSec: activeDeck.audio.duration,
      incomingDurationSec: nextTrack.durationSec,
      isSameTrackRepeat,
    });
    if (effectiveCrossfadeSec <= 0) return;

    const remainingSec = activeDeck.audio.duration - activeDeck.audio.currentTime;
    if (remainingSec <= effectiveCrossfadeSec && remainingSec > 0.08) {
      this.startWebCrossfade(activeDeck, nextTrack, remainingSec);
    }
  }

  private startWebCrossfade(
    outgoingDeck: WebDeck,
    incomingTrack: Track,
    remainingSec: number
  ): void {
    this.ensureWebDeck('A');
    this.ensureWebDeck('B');
    this.ensureWebAudioGraph();

    const incomingDeckId = this.getOtherDeckId(outgoingDeck.id);
    const incomingDeck = this.ensureWebDeck(incomingDeckId);

    this.activeDeckId = incomingDeckId;
    this.webCurrentTrackId = incomingTrack.id;

    incomingDeck.rgLinear = this.resolveTrackReplayGainLinear(incomingTrack);
    incomingDeck.fadeScalar = 0;
    incomingDeck.audio.src = incomingTrack.uri;
    incomingDeck.audio.currentTime = 0;
    incomingDeck.audio.playbackRate = this.webSpeed;
    this.applyDeckOutputGain(incomingDeck);
    this.applyDeckOutputGain(outgoingDeck);
    this.updateWebMediaSession(incomingTrack);

    void incomingDeck.audio.play().catch(() => {});

    const durationMs = Math.max(300, Math.round(remainingSec * 1000));
    const startedAtMs = performance.now();

    const step = () => {
      if (!this.webCrossfadeAnim) return;
      const elapsed = performance.now() - startedAtMs;
      const progress01 = Math.max(0, Math.min(1, elapsed / durationMs));
      const { outgoingGain, incomingGain } = computeCrossfadeGains(
        progress01,
        this.webCrossfadeCurve
      );
      outgoingDeck.fadeScalar = outgoingGain;
      incomingDeck.fadeScalar = incomingGain;
      this.applyDeckOutputGain(outgoingDeck);
      this.applyDeckOutputGain(incomingDeck);

      if (progress01 >= 1) {
        outgoingDeck.audio.pause();
        outgoingDeck.audio.src = '';
        outgoingDeck.fadeScalar = 1;
        incomingDeck.fadeScalar = 1;
        this.applyDeckOutputGain(incomingDeck);
        this.webCrossfadeAnim = null;
        this.emitWebState();
        return;
      }

      if (this.webCrossfadeAnim) {
        this.webCrossfadeAnim.rafId = window.requestAnimationFrame(step);
      }
    };

    this.webCrossfadeAnim = {
      rafId: window.requestAnimationFrame(step),
      outgoingDeckId: outgoingDeck.id,
      incomingDeckId,
      startedAtMs,
      durationMs,
    };
    this.emitWebState();
  }

  private cancelWebCrossfade(): void {
    const anim = this.webCrossfadeAnim;
    if (!anim) return;
    if (anim.rafId !== null) {
      window.cancelAnimationFrame(anim.rafId);
    }
    this.webCrossfadeAnim = null;

    const outgoing = this.webDecks[anim.outgoingDeckId];
    if (outgoing) {
      outgoing.audio.pause();
      outgoing.audio.src = '';
      outgoing.fadeScalar = 1;
      this.applyDeckOutputGain(outgoing);
    }

    const active = this.getActiveWebDeck();
    if (active) {
      active.fadeScalar = 1;
      this.applyDeckOutputGain(active);
    }
  }

  private async playWebTrack(
    track: Track,
    autoPlay: boolean,
    startPositionSec = 0
  ): Promise<void> {
    if (!track.uri) {
      this.errorListeners.forEach((cb) =>
        cb(`No audio source available for "${track.title}".`)
      );
      return;
    }

    this.cancelWebCrossfade();
    const deck = this.ensureWebDeck(this.activeDeckId);
    this.ensureWebAudioGraph();
    this.webCurrentTrackId = track.id;

    deck.rgLinear = this.resolveTrackReplayGainLinear(track);
    deck.fadeScalar = 1;
    deck.audio.src = track.uri;
    deck.audio.playbackRate = this.webSpeed;
    this.applyDeckOutputGain(deck);
    this.updateWebMediaSession(track);

    const safeStart = Math.max(0, startPositionSec);
    if (safeStart > 0) {
      const applySeek = () => {
        if (Number.isFinite(deck.audio.duration) && safeStart < deck.audio.duration) {
          deck.audio.currentTime = safeStart;
        }
        deck.audio.removeEventListener('loadedmetadata', applySeek);
        this.emitWebState();
      };
      if (deck.audio.readyState >= 1) {
        applySeek();
      } else {
        deck.audio.addEventListener('loadedmetadata', applySeek);
      }
    }

    if (autoPlay) {
      if (this.webAudioCtx?.state === 'suspended') {
        await this.webAudioCtx.resume().catch(() => {});
      }
      await deck.audio.play().catch((err) => {
        this.errorListeners.forEach((cb) =>
          cb(err instanceof Error ? err.message : 'Unable to start playback.')
        );
      });
    }
    this.emitWebState();
  }

  private updateWebMediaSession(track: Track): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      const artwork = track.artworkUrl
        ? [{ src: track.artworkUrl, sizes: '512x512', type: 'image/jpeg' }]
        : undefined;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork,
      });
      navigator.mediaSession.setActionHandler('play', () => void this.play());
      navigator.mediaSession.setActionHandler('pause', () => void this.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () =>
        void this.skipToPrevious()
      );
      navigator.mediaSession.setActionHandler('nexttrack', () =>
        void this.skipToNext()
      );
    } catch {
      // Ignore MediaSession errors
    }
  }

  private emitWebState(): void {
    const audio = this.getActiveWebDeck()?.audio ?? null;
    const track = this.webTracks.find((t) => t.id === this.webCurrentTrackId);
    const snap: PlaybackSnapshot = {
      isPlaying: Boolean(audio && !audio.paused && !audio.ended),
      currentTrackId: this.webCurrentTrackId,
      positionSec:
        audio && Number.isFinite(audio.currentTime)
          ? Math.round(audio.currentTime * 10) / 10
          : 0,
      durationSec:
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.floor(audio.duration)
          : track?.durationSec || 0,
      shuffle: this.webShuffle,
      repeatMode: this.webRepeat,
      playbackSpeed: this.webSpeed,
      sleepTimerEndAtMs: this.webSleepEndAtMs,
    };
    this.publishSnapshot(snap);
  }
}

export const playbackBridge = new PlaybackBridge();
