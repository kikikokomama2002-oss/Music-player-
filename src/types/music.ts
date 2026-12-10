export type RepeatMode = 'off' | 'all' | 'one';

export type ThemeMode = 'dark' | 'light';

export type ThemePreference = 'dark' | 'light' | 'system';

export type SortField = 'title' | 'artist' | 'album' | 'duration' | 'dateAdded';

export type SortDirection = 'asc' | 'desc';

export type AudioFocusMode = 'pause' | 'duck';

export type LyricsTextSize = 'sm' | 'md' | 'lg';

export type AccentPresetId =
  | 'amber-orange'
  | 'electric-teal'
  | 'ocean-blue'
  | 'emerald-green'
  | 'purple'
  | 'rose-pink'
  | 'crimson-red'
  | 'monochrome'
  | 'custom';

export type ViewTab =
  | 'home'
  | 'tracks'
  | 'albums'
  | 'artists'
  | 'folders'
  | 'playlists'
  | 'favorites'
  | 'bookmarks'
  | 'stats'
  | 'eq'
  | 'settings'
  | 'album-detail'
  | 'artist-detail';

export type PermissionStatus = 'granted' | 'denied' | 'prompt' | 'unknown';

export type TrackSource = 'android' | 'web-file';

export type CrossfadeCurve = 'equal-power' | 'linear';

export interface CrossfadeSettings {
  enabled: boolean;
  durationSec: number;
  curve: CrossfadeCurve;
}

export type StatsTimeRange = '7d' | '30d' | '90d' | 'all';

export interface ListeningEventRecord {
  id: string;
  trackId: string;
  trackTitle: string;
  artist: string;
  album: string;
  albumId: string;
  startedAtMs: number;
  endedAtMs: number;
  listenedSec: number;
  qualifiedPlay: boolean;
}

export interface ListeningStatsState {
  events: ListeningEventRecord[];
  totalListenedSec: number;
  totalQualifiedPlays: number;
}

export type HeadsetButtonAction =
  | 'play_pause'
  | 'next'
  | 'previous'
  | 'rewind_10s'
  | 'forward_10s'
  | 'toggle_favorite'
  | 'none';

export interface HeadsetButtonConfig {
  singlePress: HeadsetButtonAction;
  doublePress: HeadsetButtonAction;
  triplePress: HeadsetButtonAction;
  longPress: HeadsetButtonAction;
  multiTapWindowMs: number;
  pauseOnDisconnect: boolean;
  resumeOnReconnect: boolean;
}

export type ReplayGainMode = 'off' | 'track' | 'album';

export interface ReplayGainMetadata {
  trackGainDb?: number;
  trackPeak?: number;
  albumGainDb?: number;
  albumPeak?: number;
  source: 'tag' | 'fallback-estimated';
}

export interface ReplayGainSettings {
  mode: ReplayGainMode;
  preampDb: number;
  preventClipping: boolean;
  fallbackEstimationEnabled: boolean;
  fallbackTargetLufs: number;
}

export interface PlaybackBookmark {
  id: string;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  album: string;
  filePath: string;
  durationSec: number;
  positionSec: number;
  title: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Track {
  id: string;
  mediaStoreId?: number;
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
  artworkUrl: string;
  thumbnailPath?: string;
  thumbnailUrl?: string;
  embeddedLyrics?: string;
  replayGain?: ReplayGainMetadata;
  source: TrackSource;
  missing?: boolean;
}

export interface AlbumGroup {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string;
  thumbnailUrl?: string;
  trackIds: string[];
  totalDurationSec: number;
}

export interface ArtistGroup {
  name: string;
  artworkUrl: string;
  thumbnailUrl?: string;
  albumIds: string[];
  trackIds: string[];
  totalDurationSec: number;
}

export interface FolderGroup {
  path: string;
  name: string;
  trackIds: string[];
  totalDurationSec: number;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type SmartPlaylistId =
  | 'smart-recently-added'
  | 'smart-recently-played'
  | 'smart-most-played'
  | 'smart-never-played'
  | 'smart-frequently-played'
  | 'smart-short-tracks'
  | 'smart-long-tracks';

export interface SmartPlaylistSettings {
  recentlyAddedDays: number;
  recentlyPlayedLimit: number;
  mostPlayedMinPlays: number;
  frequentlyPlayedMinPlays: number;
  shortTrackMaxSec: number;
  longTrackMinSec: number;
}

export interface SmartPlaylistDefinition {
  id: SmartPlaylistId;
  name: string;
  subtitle: string;
  ruleSummary: string;
}

export interface EvaluatedSmartPlaylist extends SmartPlaylistDefinition {
  trackIds: string[];
  tracks: Track[];
}

export interface SavedQueue {
  id: string;
  name: string;
  trackIds: string[];
  currentTrackId: string | null;
  positionSec: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryFilterState {
  genres: string[];
  formats: string[];
  durationPreset: 'all' | 'short' | 'medium' | 'long';
  dateAddedPreset: 'all' | '7d' | '30d' | '90d' | 'older';
  artist: string;
  album: string;
  folderPath: string;
}

export type DuplicateConfidence = 'confirmed' | 'possible';

export interface DuplicateGroup {
  id: string;
  confidence: DuplicateConfidence;
  reason: string;
  fingerprint?: string;
  recommendedKeepId: string;
  tracks: Track[];
}

export interface DuplicateScanResult {
  groups: DuplicateGroup[];
  scannedTracks: number;
  hashedTracks: number;
  durationMs: number;
}

export interface TrackTagPatch {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: number | null;
  trackNumber?: number | null;
  discNumber?: number | null;
  artworkMode?: 'keep' | 'replace' | 'remove';
  artworkBytes?: Uint8Array;
  artworkMime?: string;
}

export interface TrackTagEditItemResult {
  trackId: string;
  success: boolean;
  verified: boolean;
  error?: string;
  updatedTrack?: Partial<Track>;
}

export interface TrackTagEditResult {
  results: TrackTagEditItemResult[];
  succeededCount: number;
  failedCount: number;
  requiresPermission?: boolean;
}

export interface BackupTrackRef {
  id: string;
  filePath?: string;
  title?: string;
  artist?: string;
  album?: string;
  durationSec?: number;
}

export type BackupRestoreMode = 'replace' | 'merge';

export interface CadenceBackupV1 {
  schemaVersion: 1;
  appName: 'Cadence Studio';
  exportedAt: string;
  playlists: Playlist[];
  favoriteIds: string[];
  recentIds: string[];
  playCounts: Record<string, number>;
  lastPlayedAt: Record<string, number>;
  savedQueues: SavedQueue[];
  activeQueueId: string;
  pinnedFolders: string[];
  hiddenTrackIds: string[];
  smartPlaylistSettings: SmartPlaylistSettings;
  settings: AppSettings;
  sortField: SortField;
  sortDirection: SortDirection;
  bookmarks?: PlaybackBookmark[];
  listeningStats?: ListeningStatsState;
  trackCatalogRefs?: Record<string, BackupTrackRef>;
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  backup?: CadenceBackupV1;
  warnings: string[];
}

export interface BackupRestorePreview {
  exportedAt: string;
  playlistCount: number;
  favoriteCount: number;
  queueCount: number;
  pinnedFolderCount: number;
  bookmarkCount: number;
  historyCount: number;
  referencedTrackCount: number;
  matchedTrackCount: number;
  missingTrackCount: number;
  warnings: string[];
}

export interface LyricsLine {
  timeSec: number | null;
  text: string;
}

export interface ParsedLyrics {
  synced: boolean;
  lines: LyricsLine[];
}

export interface EqBandInfo {
  index: number;
  centerFreqHz: number;
  levelMb: number;
}

export interface AudioEffectsState {
  enabled: boolean;
  equalizerSupported: boolean;
  minLevelMb: number;
  maxLevelMb: number;
  bands: EqBandInfo[];
  bassBoostSupported: boolean;
  bassBoostStrength: number;
  virtualizerSupported: boolean;
  virtualizerStrength: number;
}

export interface EqPreset {
  id: string;
  name: string;
  description: string;
  bandGainsDb: number[];
}

export interface PlaybackSnapshot {
  isPlaying: boolean;
  currentTrackId: string | null;
  positionSec: number;
  durationSec: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackSpeed: number;
  sleepTimerEndAtMs: number;
}

export interface PlaybackProgressSnapshot {
  isPlaying: boolean;
  currentTrackId: string | null;
  positionSec: number;
  durationSec: number;
}

export interface AppSettings {
  themePreference: ThemePreference;
  accentPresetId?: AccentPresetId;
  customAccentHex?: string;
  gaplessPlayback: boolean;
  resumeOnStartup: boolean;
  audioFocusMode: AudioFocusMode;
  pauseOnHeadphoneDisconnect: boolean;
  defaultPlaybackSpeed: number;
  crossfadeSec: number;
  crossfadeEnabled?: boolean;
  crossfadeCurve?: CrossfadeCurve;
  replayGain?: ReplayGainSettings;
  headsetControls?: HeadsetButtonConfig;
  loadEmbeddedArtwork: boolean;
  excludedFolders: string[];
  syncedLyricsEnabled: boolean;
  lyricsAutoScroll: boolean;
  lyricsTextSize: LyricsTextSize;
}

export interface PersistedPlaybackState {
  currentTrackId: string | null;
  positionSec: number;
  queueIds: string[];
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackSpeed: number;
  activeQueueId?: string;
}

export interface DisplayModeInfo {
  modeId: number;
  width: number;
  height: number;
  refreshRateHz: number;
}

export interface FrameMetricsSnapshot {
  totalFrames?: number;
  framesOver8_33ms?: number;
  framesOver11_11ms?: number;
  framesOver16_67ms?: number;
  avgFrameDurationMs?: number;
  maxFrameDurationMs?: number;
  windowSampleCount?: number;
  medianFrameDurationMs?: number;
  p95FrameDurationMs?: number;
  medianUiDrawMs?: number;
  medianRasterMs?: number;
  droppedOver1_5xMedian?: number;
  measuredFps?: number;
}

export interface DisplayPerformanceInfo {
  platform: 'android' | 'web';
  error?: string;
  activeRefreshRateHz?: number | null;
  activeModeId?: number | null;
  physicalWidth?: number | null;
  physicalHeight?: number | null;
  supportedModes?: DisplayModeInfo[];
  preferredModeId?: number | null;
  preferredRefreshRateHz?: number | null;
  devicePixelRatio: number;
  logicalWidth?: number | null;
  logicalHeight?: number | null;
  viewportPhysicalWidth?: number | null;
  viewportPhysicalHeight?: number | null;
  powerSaveMode?: boolean | null;
  wideColorGamut?: boolean | null;
  frameMetrics?: FrameMetricsSnapshot | null;
}
