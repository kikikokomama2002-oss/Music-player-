import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import { ArrowUp } from 'lucide-react';
import { BookmarksView } from './components/BookmarksView';
import { CadenceWrappedModal } from './components/CadenceWrappedModal';
import { DuplicateFinderModal } from './components/DuplicateFinderModal';
import { HomeDashboardView } from './components/HomeDashboardView';
import {
  AlbumDetailView,
  AlbumsGridView,
  ArtistDetailView,
  ArtistsGridView,
  FoldersView,
} from './components/LibraryViews';
import { ListeningStatsView } from './components/ListeningStatsView';
import { NowPlayingModal } from './components/NowPlayingModal';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistsView } from './components/PlaylistsView';
import { QueuePanel } from './components/QueuePanel';
import { ScrollRiseProvider } from './components/ScrollRise';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StudioEqView } from './components/StudioEqView';
import { TagEditorModal } from './components/TagEditorModal';
import { TopBar } from './components/TopBar';
import { TrackDetailsModal } from './components/TrackDetailsModal';
import { TrackListView } from './components/TrackListView';
import { playbackBridge } from './services/playbackBridge';
import type {
  AlbumGroup,
  AppSettings,
  AudioEffectsState,
  BackupRestoreMode,
  BackupRestorePreview,
  CadenceBackupV1,
  DuplicateScanResult,
  LibraryFilterState,
  ListeningStatsState,
  PermissionStatus,
  PersistedPlaybackState,
  PlaybackBookmark,
  Playlist,
  RepeatMode,
  SavedQueue,
  SmartPlaylistId,
  SmartPlaylistSettings,
  SortDirection,
  SortField,
  ThemeMode,
  Track,
  TrackTagEditResult,
  TrackTagPatch,
  ViewTab,
} from './types/music';
import {
  applyBackupRestore,
  buildBackupPayload,
  buildBackupRestorePreview,
  validateAndParseBackup,
} from './utils/backupRestore';
import {
  createPlaybackBookmark,
  removePlaybackBookmark,
  resolveBookmarkTrack,
  sanitizeBookmarks,
  updatePlaybackBookmark,
} from './utils/bookmarks';
import { sanitizeCrossfadeSettings } from './utils/crossfadeEngine';
import { findDuplicateTracks } from './utils/duplicateFinder';
import {
  DEFAULT_HEADSET_CONFIG,
  sanitizeHeadsetConfig,
} from './utils/headsetControls';
import {
  DEFAULT_LIBRARY_FILTERS,
  applyLibraryFilters,
  countActiveFilters,
  extractFilterFacets,
  togglePinnedFolder,
} from './utils/libraryFilters';
import {
  appendListeningEvent,
  EMPTY_LISTENING_STATS,
  ListeningSessionTracker,
  sanitizeListeningStatsState,
} from './utils/listeningStats';
import {
  clampEqGainDb,
  deduplicateTracks,
  enqueueTrackUnique,
  filterExcludedFolders,
  filterTracks,
  groupTracksIntoAlbums,
  groupTracksIntoArtists,
  groupTracksIntoFolders,
  moveQueueItem,
  playNextInQueue,
  sortTracks,
} from './utils/musicLogic';
import {
  createInitialQueues,
  createNamedQueue,
  deleteSavedQueue,
  pruneMissingQueueTracks,
  renameSavedQueue,
  switchSavedQueue,
  syncActiveQueueSnapshot,
} from './utils/queueManager';
import {
  DEFAULT_REPLAYGAIN_SETTINGS,
  sanitizeReplayGainSettings,
} from './utils/replayGain';
import {
  runAutoStartupScan,
  runForegroundRescan,
} from './utils/scanController';
import {
  DEFAULT_SMART_PLAYLIST_SETTINGS,
  evaluateAllSmartPlaylists,
  sanitizeSmartPlaylistSettings,
} from './utils/smartPlaylists';
import {
  clearAllTrackCustomLyrics,
  getAllTrackCustomLyricsIds,
  getWebStorageStats,
  loadAllCustomArtworkUrls,
  saveCustomArtwork,
  saveTrackCustomLyrics,
} from './utils/webFileStore';
import {
  applyAccentThemeToDocument,
  DEFAULT_ACCENT_PRESET_ID,
  DEFAULT_CUSTOM_ACCENT_HEX,
  resolveAccentPalette,
  resolveWidgetAppearancePayload,
  sanitizeAccentSettings,
} from './utils/accentTheme';
import {
  INITIAL_NAV_STATE,
  areNavEntriesEqual,
  getNavEntryLabel,
  getPreviousNavEntry,
  popNavEntry,
  pushNavEntry,
  replaceCurrentNavEntry,
  type NavEntry,
  type NavState,
} from './utils/navigationStack';
import { buildTrackSearchSuggestions } from './utils/searchSuggestions';
import {
  HORIZONTAL_TRANSITION_DURATION_MS,
  HORIZONTAL_TRANSITION_EASING,
  getMainSectionIndexForView,
  getNavEntryScrollKey,
  resolveMainSwipeTargetView,
  resolveSectionTransitionDirection,
} from './utils/swipeNavigation';
import { useHorizontalSwipeNavigation } from './hooks/useHorizontalSwipeNavigation';
import { useSwipeDownDismiss } from './hooks/useSwipeDownDismiss';

const STORAGE_KEYS = {
  theme: 'cadence_theme_v1',
  settings: 'cadence_settings_v1',
  playbackState: 'cadence_playback_state_v1',
  favorites: 'cadence_favorites_v1',
  playlists: 'cadence_playlists_v1',
  recent: 'cadence_recent_v1',
  playCounts: 'cadence_play_counts_v1',
  lastPlayedAt: 'cadence_last_played_at_v1',
  savedQueues: 'cadence_queues_v1',
  activeQueueId: 'cadence_active_queue_id_v1',
  pinnedFolders: 'cadence_pinned_folders_v1',
  hiddenTracks: 'cadence_hidden_tracks_v1',
  smartPlaylistSettings: 'cadence_smart_playlists_v1',
  bookmarks: 'cadence_bookmarks_v1',
  listeningStats: 'cadence_listening_stats_v1',
  volume: 'cadence_volume_v1',
  sortField: 'cadence_sort_field_v1',
  sortDir: 'cadence_sort_dir_v1',
  permissionAutoPrompted: 'cadence_perm_autoprompted_v1',
};

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function getDefaultSettings(): AppSettings {
  const legacyTheme = readStorage<ThemeMode>(STORAGE_KEYS.theme, 'dark');
  return {
    themePreference: legacyTheme === 'light' ? 'light' : 'dark',
    accentPresetId: DEFAULT_ACCENT_PRESET_ID,
    customAccentHex: DEFAULT_CUSTOM_ACCENT_HEX,
    gaplessPlayback: true,
    resumeOnStartup: true,
    audioFocusMode: 'pause',
    pauseOnHeadphoneDisconnect: true,
    defaultPlaybackSpeed: 1.0,
    crossfadeSec: 0,
    crossfadeEnabled: false,
    crossfadeCurve: 'equal-power',
    replayGain: { ...DEFAULT_REPLAYGAIN_SETTINGS },
    headsetControls: { ...DEFAULT_HEADSET_CONFIG },
    loadEmbeddedArtwork: true,
    excludedFolders: [],
    syncedLyricsEnabled: true,
    lyricsAutoScroll: true,
    lyricsTextSize: 'md',
  };
}

function PaneScrollSync({
  scrollEl,
  interactive,
  resetKey,
  onSync,
}: {
  scrollEl: HTMLElement | null;
  interactive: boolean;
  resetKey: string;
  onSync: () => void;
}) {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  useLayoutEffect(() => {
    if (scrollEl) {
      onSyncRef.current();
    }
  }, [scrollEl, interactive, resetKey]);

  return null;
}

function MainScrollPane({
  entry,
  interactive,
  paused,
  activeView,
  selectedFolderPath,
  canGoBack,
  bindPrimaryRef,
  restoreScroll,
  onScrollPosition,
  style,
  className,
  testId,
  children,
}: {
  entry: NavEntry;
  interactive: boolean;
  paused: boolean;
  activeView: ViewTab;
  selectedFolderPath: string | null;
  canGoBack: boolean;
  bindPrimaryRef: (el: HTMLElement | null) => void;
  restoreScroll: (el: HTMLElement | null, entry: NavEntry) => void;
  onScrollPosition: (entry: NavEntry, scrollTop: number) => void;
  style: CSSProperties;
  className: string;
  testId?: string;
  children: ReactNode;
}) {
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null);
  const scrollElRef = useRef<HTMLElement | null>(null);
  const resetKey = getNavEntryScrollKey(entry);
  const latestRef = useRef({
    entry,
    interactive,
    bindPrimaryRef,
    restoreScroll,
  });
  latestRef.current = {
    entry,
    interactive,
    bindPrimaryRef,
    restoreScroll,
  };

  const syncScrollAndPrimaryRef = useCallback(() => {
    const el = scrollElRef.current;
    const {
      interactive: isInteractive,
      bindPrimaryRef: bind,
      restoreScroll: restore,
      entry: curEntry,
    } = latestRef.current;
    if (isInteractive) {
      bind(el);
    }
    if (el) {
      restore(el, curEntry);
    }
  }, []);

  const handleMainRef = useCallback((el: HTMLElement | null) => {
    scrollElRef.current = el;
    syncScrollAndPrimaryRef();
    setScrollEl((prev) => (prev === el ? prev : el));
  }, [syncScrollAndPrimaryRef]);

  return (
    <main
      ref={handleMainRef}
      data-testid={testId}
      data-current-view={interactive ? activeView : undefined}
      data-pane-view={entry.view}
      data-current-folder={
        interactive ? selectedFolderPath ?? undefined : undefined
      }
      data-can-go-back={interactive ? canGoBack : undefined}
      aria-hidden={interactive ? undefined : true}
      inert={!interactive ? true : undefined}
      onScroll={(e) => {
        if (interactive) {
          onScrollPosition(entry, e.currentTarget.scrollTop);
        }
      }}
      style={style}
      className={className}
    >
      <ScrollRiseProvider
        scrollContainer={interactive ? scrollEl : null}
        active={interactive}
        paused={paused}
        resetKey={resetKey}
      >
        <PaneScrollSync
          scrollEl={scrollEl}
          interactive={interactive}
          resetKey={resetKey}
          onSync={syncScrollAndPrimaryRef}
        />
        {children}
      </ScrollRiseProvider>
    </main>
  );
}

const DEFAULT_EFFECTS: AudioEffectsState = {
  enabled: true,
  equalizerSupported: true,
  minLevelMb: -1200,
  maxLevelMb: 1200,
  bands: [60, 230, 910, 3600, 14000].map((centerFreqHz, index) => ({
    index,
    centerFreqHz,
    levelMb: 0,
  })),
  bassBoostSupported: true,
  bassBoostStrength: 0,
  virtualizerSupported: false,
  virtualizerStrength: 0,
};

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const defaults = getDefaultSettings();
    const stored = readStorage<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
    const merged = { ...defaults, ...stored };
    const cf = sanitizeCrossfadeSettings(merged);
    const safeAccent = sanitizeAccentSettings(
      stored.accentPresetId,
      stored.customAccentHex
    );
    return {
      ...merged,
      accentPresetId: safeAccent.accentPresetId,
      customAccentHex: safeAccent.customAccentHex,
      crossfadeEnabled: cf.enabled,
      crossfadeSec: cf.enabled ? cf.durationSec : 0,
      crossfadeCurve: cf.curve,
      replayGain: sanitizeReplayGainSettings(stored.replayGain),
      headsetControls: sanitizeHeadsetConfig(
        stored.headsetControls,
        merged.pauseOnHeadphoneDisconnect
      ),
    };
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const theme: ThemeMode =
    settings.themePreference === 'system'
      ? systemPrefersDark
        ? 'dark'
        : 'light'
      : settings.themePreference;

  const [navState, setNavState] = useState<NavState>(INITIAL_NAV_STATE);
  const activeView = navState.current.view;
  const selectedFolderPath = navState.current.folderPath ?? null;
  const selectedPlaylistId = navState.current.playlistId ?? null;
  const [playlistCreateTrigger, setPlaylistCreateTrigger] = useState(0);
  const [highlightedTrackState, setHighlightedTrackState] = useState<{
    id: string;
    nonce: number;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [homeSearchQuery, setHomeSearchQuery] = useState('');
  const [searchDismissNonce, setSearchDismissNonce] = useState(0);
  const [sortField, setSortField] = useState<SortField>(() =>
    readStorage<SortField>(STORAGE_KEYS.sortField, 'title')
  );
  const [sortDirection, setSortDirection] = useState<SortDirection>(() =>
    readStorage<SortDirection>(STORAGE_KEYS.sortDir, 'asc')
  );

  const [rawTracks, setRawTracks] = useState<Track[]>([]);
  const [customArtworkUrls, setCustomArtworkUrls] = useState<
    Record<string, string>
  >({});
  const [customLyricsTrackIds, setCustomLyricsTrackIds] = useState<string[]>(
    []
  );

  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus>(
    playbackBridge.isNativeAndroid ? 'unknown' : 'granted'
  );
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.favorites, [])
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readStorage<Playlist[]>(STORAGE_KEYS.playlists, [])
  );
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.recent, [])
  );
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(() =>
    readStorage<Record<string, number>>(STORAGE_KEYS.playCounts, {})
  );
  const [lastPlayedAt, setLastPlayedAt] = useState<Record<string, number>>(() =>
    readStorage<Record<string, number>>(STORAGE_KEYS.lastPlayedAt, {})
  );
  const [bookmarks, setBookmarks] = useState<PlaybackBookmark[]>(() =>
    sanitizeBookmarks(readStorage<unknown>(STORAGE_KEYS.bookmarks, []))
  );
  const [listeningStats, setListeningStats] = useState<ListeningStatsState>(() =>
    sanitizeListeningStatsState(
      readStorage<unknown>(STORAGE_KEYS.listeningStats, EMPTY_LISTENING_STATS)
    )
  );

  const [initialQueuesState] = useState(() => {
    const setup = createInitialQueues(
      readStorage<SavedQueue[]>(STORAGE_KEYS.savedQueues, [])
    );
    const savedActive = readStorage<string>(
      STORAGE_KEYS.activeQueueId,
      setup.activeQueueId
    );
    const activeId = setup.queues.some((q) => q.id === savedActive)
      ? savedActive
      : setup.activeQueueId;
    return { queues: setup.queues, activeQueueId: activeId };
  });

  const [savedQueues, setSavedQueues] = useState<SavedQueue[]>(
    initialQueuesState.queues
  );
  const [activeQueueId, setActiveQueueId] = useState<string>(
    initialQueuesState.activeQueueId
  );

  const [pinnedFolders, setPinnedFolders] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.pinnedFolders, [])
  );
  const [hiddenTrackIds, setHiddenTrackIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.hiddenTracks, [])
  );
  const [smartPlaylistSettings, setSmartPlaylistSettings] =
    useState<SmartPlaylistSettings>(() =>
      sanitizeSmartPlaylistSettings(
        readStorage<Partial<SmartPlaylistSettings>>(
          STORAGE_KEYS.smartPlaylistSettings,
          DEFAULT_SMART_PLAYLIST_SETTINGS
        )
      )
    );
  const [filters, setFilters] = useState<LibraryFilterState>(
    DEFAULT_LIBRARY_FILTERS
  );

  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [playbackSpeed, setPlaybackSpeed] = useState(
    () => settings.defaultPlaybackSpeed || 1.0
  );
  const [sleepTimerEndAtMs, setSleepTimerEndAtMs] = useState(0);

  const [volume, setVolume] = useState<number>(() =>
    readStorage<number>(STORAGE_KEYS.volume, 0.8)
  );
  const [muted, setMuted] = useState(false);

  const [effects, setEffects] = useState<AudioEffectsState>(DEFAULT_EFFECTS);

  const [rawLyrics, setRawLyrics] = useState('');
  const [lyricsRefreshNonce, setLyricsRefreshNonce] = useState(0);

  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [detailsTrack, setDetailsTrack] = useState<Track | null>(null);
  const [tagEditorTracks, setTagEditorTracks] = useState<Track[]>([]);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [duplicateScanResult, setDuplicateScanResult] =
    useState<DuplicateScanResult | null>(null);
  const [isDuplicateScanning, setIsDuplicateScanning] = useState(false);
  const [duplicateProgress, setDuplicateProgress] = useState<{
    processed: number;
    total: number;
    stage: string;
  } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<{
    filename: string;
    backup: CadenceBackupV1;
    preview: BackupRestorePreview;
  } | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [storageStats, setStorageStats] = useState({
    trackCount: 0,
    audioBytes: 0,
    artworkCount: 0,
    artworkBytes: 0,
    customLyricsCount: 0,
  });

  const mainStageRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const transitionTimerRef = useRef<number | null>(null);
  const snapBackTimerRef = useRef<number | null>(null);
  const transitionCounterRef = useRef(0);
  const [horizontalTransition, setHorizontalTransition] = useState<{
    id: number;
    outgoingEntry: NavEntry;
    direction: 'left' | 'right';
    startOffsetX: number;
    phase: 'prepare' | 'animating';
    stageWidth: number;
  } | null>(null);
  const [horizontalSnapBack, setHorizontalSnapBack] = useState<{
    id: number;
    previewEntry: NavEntry | null;
    direction: 'left' | 'right';
    startOffsetX: number;
    phase: 'prepare' | 'animating';
    stageWidth: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const lyricsPickerRef = useRef<HTMLInputElement | null>(null);
  const coverPickerRef = useRef<HTMLInputElement | null>(null);
  const pendingLyricsTrackRef = useRef<Track | null>(null);
  const pendingCoverTargetRef = useRef<{ key: string; label: string } | null>(
    null
  );
  const sessionTrackerRef = useRef(new ListeningSessionTracker());
  const listeningStatsRef = useRef(listeningStats);
  listeningStatsRef.current = listeningStats;
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;
  const navStateRef = useRef(navState);
  navStateRef.current = navState;
  const [, setStatsViewPulse] = useState(0);
  const playbackRestoredRef = useRef(false);
  const bootSpeedSyncedRef = useRef(false);
  const queueSyncReadyRef = useRef(false);
  const isScanningRef = useRef(false);
  const lastAutoScanAtRef = useRef(0);
  const lastLibraryViewRef = useRef<ViewTab>('tracks');
  if (
    activeView === 'tracks' ||
    activeView === 'albums' ||
    activeView === 'artists' ||
    activeView === 'folders' ||
    activeView === 'favorites'
  ) {
    lastLibraryViewRef.current = activeView;
  }
  const startupSettingsRef = useRef({
    resumeOnStartup: settings.resumeOnStartup,
    defaultPlaybackSpeed: settings.defaultPlaybackSpeed,
  });
  const initialActiveQueueSnapshotRef = useRef(
    initialQueuesState.queues.find(
      (q) => q.id === initialQueuesState.activeQueueId
    ) ?? initialQueuesState.queues[0]
  );

  useEffect(() => {
    if (!highlightedTrackState) return;
    const t = window.setTimeout(() => setHighlightedTrackState(null), 4500);
    return () => window.clearTimeout(t);
  }, [highlightedTrackState]);

  // Listen to OS theme preference changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const activeAccentPresetId =
    settings.accentPresetId ?? DEFAULT_ACCENT_PRESET_ID;
  const activeAccentHex =
    settings.customAccentHex ?? DEFAULT_CUSTOM_ACCENT_HEX;
  const resolvedActivePalette = useMemo(
    () => resolveAccentPalette(activeAccentPresetId, activeAccentHex, theme),
    [activeAccentPresetId, activeAccentHex, theme]
  );

  // Apply Tailwind dark class + dynamic accent palette synchronously before paint
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    applyAccentThemeToDocument(theme, activeAccentPresetId, activeAccentHex);
    void playbackBridge.syncWidgetTheme(
      resolveWidgetAppearancePayload(
        settings.themePreference,
        theme,
        activeAccentPresetId,
        activeAccentHex
      )
    );
    writeStorage(STORAGE_KEYS.theme, theme);
  }, [theme, settings.themePreference, activeAccentPresetId, activeAccentHex]);

  // Persist user preferences & settings
  useEffect(() => writeStorage(STORAGE_KEYS.settings, settings), [settings]);
  useEffect(() => writeStorage(STORAGE_KEYS.favorites, favoriteIds), [favoriteIds]);
  useEffect(() => writeStorage(STORAGE_KEYS.playlists, playlists), [playlists]);
  useEffect(() => writeStorage(STORAGE_KEYS.recent, recentIds), [recentIds]);
  useEffect(() => writeStorage(STORAGE_KEYS.playCounts, playCounts), [playCounts]);
  useEffect(() => writeStorage(STORAGE_KEYS.lastPlayedAt, lastPlayedAt), [lastPlayedAt]);
  useEffect(() => writeStorage(STORAGE_KEYS.bookmarks, bookmarks), [bookmarks]);
  useEffect(() => writeStorage(STORAGE_KEYS.listeningStats, listeningStats), [listeningStats]);
  useEffect(() => writeStorage(STORAGE_KEYS.savedQueues, savedQueues), [savedQueues]);
  useEffect(() => writeStorage(STORAGE_KEYS.activeQueueId, activeQueueId), [activeQueueId]);
  useEffect(() => writeStorage(STORAGE_KEYS.pinnedFolders, pinnedFolders), [pinnedFolders]);
  useEffect(() => writeStorage(STORAGE_KEYS.hiddenTracks, hiddenTrackIds), [hiddenTrackIds]);
  useEffect(
    () => writeStorage(STORAGE_KEYS.smartPlaylistSettings, smartPlaylistSettings),
    [smartPlaylistSettings]
  );
  useEffect(() => writeStorage(STORAGE_KEYS.volume, volume), [volume]);
  useEffect(() => writeStorage(STORAGE_KEYS.sortField, sortField), [sortField]);
  useEffect(() => writeStorage(STORAGE_KEYS.sortDir, sortDirection), [sortDirection]);

  // Sync Web Audio volume
  useEffect(() => {
    void playbackBridge.setVolume(volume, muted);
  }, [volume, muted]);

  // Sync playback settings (audio focus, headphone disconnect, crossfade, gapless)
  useEffect(() => {
    const cf = sanitizeCrossfadeSettings(settings);
    void playbackBridge.setPlaybackSettings({
      pauseOnHeadphoneDisconnect: settings.pauseOnHeadphoneDisconnect,
      audioFocusMode: settings.audioFocusMode,
      crossfadeSec: cf.enabled ? cf.durationSec : 0,
      crossfadeEnabled: cf.enabled,
      crossfadeCurve: cf.curve,
      gaplessPlayback: settings.gaplessPlayback,
    });
  }, [
    settings.pauseOnHeadphoneDisconnect,
    settings.audioFocusMode,
    settings.crossfadeSec,
    settings.crossfadeEnabled,
    settings.crossfadeCurve,
    settings.gaplessPlayback,
  ]);

  // Sync ReplayGain settings to Native & Web Audio engines
  useEffect(() => {
    void playbackBridge.setReplayGainSettings(
      sanitizeReplayGainSettings(settings.replayGain)
    );
  }, [settings.replayGain]);

  // Sync Headphone/Bluetooth button mappings to Native MediaSession
  useEffect(() => {
    void playbackBridge.setHeadsetButtonConfig(
      sanitizeHeadsetConfig(
        settings.headsetControls,
        settings.pauseOnHeadphoneDisconnect
      )
    );
  }, [settings.headsetControls, settings.pauseOnHeadphoneDisconnect]);

  // Sync Favorites to Native Android Home Screen Widgets
  useEffect(() => {
    void playbackBridge.syncWidgetFavorites(favoriteIds);
  }, [favoriteIds]);

  // Listen for Favorite toggles originating from Android Home Screen Widgets
  useEffect(() => {
    return playbackBridge.subscribeWidgetFavorite(({ trackId, isFavorite }) => {
      if (!trackId) return;
      setFavoriteIds((prev) => {
        const exists = prev.includes(trackId);
        if (isFavorite && !exists) return [trackId, ...prev];
        if (!isFavorite && exists) return prev.filter((id) => id !== trackId);
        return prev;
      });
    });
  }, []);

  // Listen for Headset custom actions forwarded across native/web bridge
  useEffect(() => {
    return playbackBridge.subscribeHeadsetAction(({ action }) => {
      if (action === 'toggle_favorite' && currentTrackIdRef.current) {
        const tid = currentTrackIdRef.current;
        setFavoriteIds((prev) =>
          prev.includes(tid)
            ? prev.filter((id) => id !== tid)
            : [tid, ...prev]
        );
      }
    });
  }, []);

  // Auto-dismiss transient toast notice
  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  // Merge custom covers + sibling album art inheritance onto scanned tracks
  const tracksWithCustomArtwork = useMemo(() => {
    const albumFallbackArt = new Map<
      string,
      { artworkUrl: string; thumbnailUrl?: string }
    >();
    if (settings.loadEmbeddedArtwork) {
      for (const t of rawTracks) {
        const isNamedAlbum =
          Boolean(t.albumId) &&
          t.album !== 'Local Imports' &&
          t.album !== 'Unknown Album';
        if (isNamedAlbum && t.artworkUrl && !albumFallbackArt.has(t.albumId)) {
          albumFallbackArt.set(t.albumId, {
            artworkUrl: t.artworkUrl,
            thumbnailUrl: t.thumbnailUrl,
          });
        }
      }
    }
    return rawTracks.map((t) => {
      const trackCustom = customArtworkUrls[`custom-track-${t.id}`];
      const albumCustom = customArtworkUrls[`custom-album-${t.albumId}`];
      const customCover = trackCustom || albumCustom;
      if (customCover) {
        return { ...t, artworkUrl: customCover, thumbnailUrl: customCover };
      }
      if (!settings.loadEmbeddedArtwork) {
        if (!t.artworkUrl && !t.thumbnailUrl) return t;
        return { ...t, artworkUrl: '', thumbnailUrl: '' };
      }
      const isNamedAlbum =
        Boolean(t.albumId) &&
        t.album !== 'Local Imports' &&
        t.album !== 'Unknown Album';
      const inherited = isNamedAlbum
        ? albumFallbackArt.get(t.albumId)
        : undefined;
      if (!t.artworkUrl && inherited) {
        return {
          ...t,
          artworkUrl: inherited.artworkUrl,
          thumbnailUrl: inherited.thumbnailUrl || inherited.artworkUrl,
        };
      }
      return t;
    });
  }, [rawTracks, customArtworkUrls, settings.loadEmbeddedArtwork]);

  const tracks = useMemo(() => {
    const excludedFiltered = filterExcludedFolders(
      tracksWithCustomArtwork,
      settings.excludedFolders
    );
    if (hiddenTrackIds.length === 0) return excludedFiltered;
    const hiddenSet = new Set(hiddenTrackIds);
    return excludedFiltered.filter((t) => !hiddenSet.has(t.id));
  }, [tracksWithCustomArtwork, settings.excludedFolders, hiddenTrackIds]);

  const allDetectedFolders = useMemo(
    () => groupTracksIntoFolders(rawTracks),
    [rawTracks]
  );

  const refreshStorageStats = useCallback(async () => {
    if (playbackBridge.isNativeAndroid) {
      const customLyricsIds = await getAllTrackCustomLyricsIds();
      setStorageStats({
        trackCount: rawTracks.length,
        audioBytes: rawTracks.reduce((sum, t) => sum + (t.sizeBytes || 0), 0),
        artworkCount: Object.keys(customArtworkUrls).length,
        artworkBytes: 0,
        customLyricsCount: customLyricsIds.length,
      });
      return;
    }
    const stats = await getWebStorageStats();
    setStorageStats(stats);
  }, [rawTracks, customArtworkUrls]);

  useEffect(() => {
    if (activeView === 'settings') {
      void refreshStorageStats();
    }
  }, [activeView, refreshStorageStats]);

  const refreshEffectsState = useCallback(async () => {
    const state = await playbackBridge.getAudioEffectsState();
    setEffects(state);
  }, []);

  const performScan = useCallback(async (forceRefresh = false): Promise<Track[]> => {
    isScanningRef.current = true;
    setIsScanning(true);
    setScanError(null);
    try {
      const scanned = await playbackBridge.scanLibrary(forceRefresh);
      const deduped = deduplicateTracks(scanned);
      lastAutoScanAtRef.current = Date.now();
      setRawTracks(deduped);
      return deduped;
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to scan local audio files.'
      );
      return [];
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  }, []);

  // Initialize PlaybackBridge, custom covers/lyrics maps, auto-scan local device audio, and restore last session
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let active = true;

    const boot = async () => {
      const [artMap, lyricsIds] = await Promise.all([
        loadAllCustomArtworkUrls(),
        getAllTrackCustomLyricsIds(),
      ]);
      if (!active) return;
      setCustomArtworkUrls(artMap);
      setCustomLyricsTrackIds(lyricsIds);

      cleanup = await playbackBridge.init(
        (snap) => {
          if (!active) return;
          setIsPlaying(snap.isPlaying);
          setCurrentTrackId(snap.currentTrackId);
          setShuffle(snap.shuffle);
          setRepeatMode(snap.repeatMode);
          if (bootSpeedSyncedRef.current) {
            setPlaybackSpeed(snap.playbackSpeed);
          }
          setSleepTimerEndAtMs(snap.sleepTimerEndAtMs);
        },
        (msg) => {
          if (!active) return;
          setStatusNotice(msg);
        }
      );

      let loadedTracks: Track[] = [];
      const alreadyAutoPrompted = readStorage<boolean>(
        STORAGE_KEYS.permissionAutoPrompted,
        false
      );

      if (playbackBridge.isNativeAndroid) {
        isScanningRef.current = true;
        setIsScanning(true);
        setScanError(null);
      }

      try {
        const startupScan = await runAutoStartupScan({
          isNativeAndroid: playbackBridge.isNativeAndroid,
          alreadyAutoPrompted,
          checkPermissionStatus: () => playbackBridge.checkPermissionStatus(),
          requestPermissions: () => playbackBridge.requestPermissions(),
          scanLibrary: async (force = false) => {
            if (!isScanningRef.current) {
              isScanningRef.current = true;
              setIsScanning(true);
              setScanError(null);
            }
            return playbackBridge.scanLibrary(force);
          },
        });
        if (!active) return;
        if (startupScan.didAutoPrompt) {
          writeStorage(STORAGE_KEYS.permissionAutoPrompted, true);
        }
        setPermissionStatus(startupScan.permissionStatus);
        if (startupScan.scanned) {
          loadedTracks = startupScan.tracks;
          lastAutoScanAtRef.current = Date.now();
          setRawTracks(loadedTracks);
        }
      } catch (err) {
        if (!active) return;
        setScanError(
          err instanceof Error
            ? err.message
            : 'Failed to scan local audio files.'
        );
      } finally {
        isScanningRef.current = false;
        if (active) setIsScanning(false);
      }

      if (!active) return;

      // Restore previous offline queue, active track, and position on startup
      const trackLookup = new Map<string, Track>();
      for (const lt of loadedTracks) {
        trackLookup.set(lt.id, lt);
      }

      const { resumeOnStartup, defaultPlaybackSpeed } = startupSettingsRef.current;
      const savedActiveQueue = initialActiveQueueSnapshotRef.current;
      const fallbackPersisted = readStorage<PersistedPlaybackState | null>(
        STORAGE_KEYS.playbackState,
        null
      );

      // Prefer active named queue snapshot if populated, else legacy persisted playback state
      const candidateQueueIds =
        savedActiveQueue && savedActiveQueue.trackIds.length > 0
          ? savedActiveQueue.trackIds
          : fallbackPersisted?.queueIds ?? [];
      const candidateCurrentId =
        savedActiveQueue && savedActiveQueue.trackIds.length > 0
          ? savedActiveQueue.currentTrackId
          : fallbackPersisted?.currentTrackId ?? null;
      const candidatePosSec =
        savedActiveQueue && savedActiveQueue.trackIds.length > 0
          ? savedActiveQueue.positionSec
          : fallbackPersisted?.positionSec ?? 0;
      const candidateShuffle =
        savedActiveQueue && savedActiveQueue.trackIds.length > 0
          ? savedActiveQueue.shuffle
          : Boolean(fallbackPersisted?.shuffle);
      const candidateRepeat: RepeatMode =
        savedActiveQueue && savedActiveQueue.trackIds.length > 0
          ? savedActiveQueue.repeatMode
          : fallbackPersisted?.repeatMode || 'all';

      const targetBootSpeed = defaultPlaybackSpeed || 1.0;
      let restoredPlayback = false;

      if (
        resumeOnStartup &&
        !playbackRestoredRef.current &&
        trackLookup.size > 0
      ) {
        playbackRestoredRef.current = true;
        const validQueueIds = candidateQueueIds.filter((id) => trackLookup.has(id));
        const targetId =
          candidateCurrentId && trackLookup.has(candidateCurrentId)
            ? candidateCurrentId
            : validQueueIds[0] ?? null;

        if (targetId) {
          restoredPlayback = true;
          const finalQueueIds = validQueueIds.includes(targetId)
            ? validQueueIds
            : [targetId, ...validQueueIds];
          const resolvedQueue = finalQueueIds
            .map((id) => trackLookup.get(id))
            .filter((t): t is Track => Boolean(t));

          setQueueIds(finalQueueIds);
          setCurrentTrackId(targetId);
          setShuffle(candidateShuffle);
          setRepeatMode(candidateRepeat);
          setPlaybackSpeed(targetBootSpeed);

          await playbackBridge.restorePlaybackState(
            resolvedQueue,
            targetId,
            candidatePosSec || 0,
            {
              shuffle: candidateShuffle,
              repeatMode: candidateRepeat,
              speed: targetBootSpeed,
            }
          );
        }
      }

      if (!restoredPlayback) {
        setPlaybackSpeed(targetBootSpeed);
        await playbackBridge.setPlaybackSpeed(targetBootSpeed);
      }

      bootSpeedSyncedRef.current = true;
      queueSyncReadyRef.current = true;
      await refreshEffectsState();
    };

    void boot();

    return () => {
      active = false;
      cleanup?.();
    };
  }, [refreshEffectsState]);

  // Persist structural playback state & sync active SavedQueue without progress-tick re-renders
  useEffect(() => {
    if (queueSyncReadyRef.current) {
      const { positionSec } = playbackBridge.getProgressSnapshot();
      setSavedQueues((prev) =>
        syncActiveQueueSnapshot(prev, activeQueueId, {
          trackIds: queueIds,
          currentTrackId,
          positionSec,
          shuffle,
          repeatMode,
        })
      );
    }

    if (!currentTrackId) return;
    const persistSnapshot = () => {
      const { positionSec } = playbackBridge.getProgressSnapshot();
      const payload: PersistedPlaybackState = {
        currentTrackId,
        positionSec,
        queueIds,
        shuffle,
        repeatMode,
        playbackSpeed,
      };
      writeStorage(STORAGE_KEYS.playbackState, payload);
      setSavedQueues((prev) =>
        syncActiveQueueSnapshot(prev, activeQueueId, {
          trackIds: queueIds,
          currentTrackId,
          positionSec,
          shuffle,
          repeatMode,
        })
      );
    };

    persistSnapshot();

    const intervalId = isPlaying
      ? window.setInterval(persistSnapshot, 3000)
      : null;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistSnapshot();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', persistSnapshot);
    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', persistSnapshot);
    };
  }, [
    activeQueueId,
    currentTrackId,
    queueIds,
    shuffle,
    repeatMode,
    playbackSpeed,
    isPlaying,
  ]);

  // Re-check permissions & scan for newly added audio files when returning to foreground
  useEffect(() => {
    if (!playbackBridge.isNativeAndroid) return;
    const RESCAN_COOLDOWN_MS = 4000;

    const handleResumeCheck = async () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastAutoScanAtRef.current < RESCAN_COOLDOWN_MS) {
        const perm = await playbackBridge.checkPermissionStatus();
        setPermissionStatus(perm);
        return;
      }

      try {
        const res = await runForegroundRescan({
          isNativeAndroid: playbackBridge.isNativeAndroid,
          isScanning: isScanningRef.current,
          checkPermissionStatus: () => playbackBridge.checkPermissionStatus(),
          scanLibrary: async (force = false) => {
            isScanningRef.current = true;
            setIsScanning(true);
            setScanError(null);
            return playbackBridge.scanLibrary(force);
          },
        });
        setPermissionStatus(res.permissionStatus);
        if (res.scanned && res.tracks) {
          lastAutoScanAtRef.current = Date.now();
          setRawTracks(res.tracks);
        }
      } catch (err) {
        setScanError(
          err instanceof Error
            ? err.message
            : 'Failed to scan local audio files.'
        );
      } finally {
        isScanningRef.current = false;
        setIsScanning(false);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void handleResumeCheck();
      }
    };
    const onAppResumed = () => {
      void handleResumeCheck();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('cadenceAppResumed', onAppResumed);
    window.addEventListener('focus', onAppResumed);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('cadenceAppResumed', onAppResumed);
      window.removeEventListener('focus', onAppResumed);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (snapBackTimerRef.current !== null) {
        window.clearTimeout(snapBackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!horizontalTransition || horizontalTransition.phase !== 'prepare') return;
    const activeId = horizontalTransition.id;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setHorizontalTransition((prev) =>
          prev && prev.id === activeId ? { ...prev, phase: 'animating' } : prev
        );
      });
    });
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      transitionTimerRef.current = null;
      setHorizontalTransition((prev) =>
        prev && prev.id === activeId ? null : prev
      );
    }, HORIZONTAL_TRANSITION_DURATION_MS + 60);
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [horizontalTransition?.id, horizontalTransition?.phase]);

  useEffect(() => {
    if (!horizontalSnapBack || horizontalSnapBack.phase !== 'prepare') return;
    const activeId = horizontalSnapBack.id;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setHorizontalSnapBack((prev) =>
          prev && prev.id === activeId ? { ...prev, phase: 'animating' } : prev
        );
      });
    });
    if (snapBackTimerRef.current !== null) {
      window.clearTimeout(snapBackTimerRef.current);
    }
    snapBackTimerRef.current = window.setTimeout(() => {
      snapBackTimerRef.current = null;
      setHorizontalSnapBack((prev) =>
        prev && prev.id === activeId ? null : prev
      );
    }, HORIZONTAL_TRANSITION_DURATION_MS + 40);
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [horizontalSnapBack?.id, horizontalSnapBack?.phase]);

  const navigateToEntry = useCallback(
    (
      nextEntry: NavEntry,
      opts?: {
        replaceIfSameView?: boolean;
        horizontalDirection?: 'left' | 'right' | null;
        releaseOffsetX?: number;
        skipHorizontalAnimation?: boolean;
      }
    ) => {
      const prevState = navStateRef.current;
      const nextState = pushNavEntry(prevState, nextEntry, opts);
      if (areNavEntriesEqual(prevState.current, nextState.current)) {
        return;
      }

      if (mainScrollRef.current) {
        scrollPositionsRef.current[getNavEntryScrollKey(prevState.current)] =
          mainScrollRef.current.scrollTop;
      }

      if (
        nextState.current.view === 'album-detail' ||
        nextState.current.view === 'artist-detail' ||
        (nextState.current.view === 'folders' && nextState.current.folderPath)
      ) {
        scrollPositionsRef.current[getNavEntryScrollKey(nextState.current)] = 0;
      }

      if (prevState.current.view === 'home' && nextState.current.view !== 'home') {
        setSearchDismissNonce((n) => n + 1);
      }

      const dir = opts?.skipHorizontalAnimation
        ? null
        : opts?.horizontalDirection !== undefined
        ? opts.horizontalDirection
        : resolveSectionTransitionDirection(
            prevState.current.view,
            nextState.current.view
          );

      if (snapBackTimerRef.current !== null) {
        window.clearTimeout(snapBackTimerRef.current);
        snapBackTimerRef.current = null;
      }
      setHorizontalSnapBack(null);

      if (dir) {
        const stageWidth =
          mainStageRef.current?.clientWidth ||
          (typeof window !== 'undefined' ? window.innerWidth : 400);
        const nextId = ++transitionCounterRef.current;
        setHorizontalTransition({
          id: nextId,
          outgoingEntry: prevState.current,
          direction: dir,
          startOffsetX: opts?.releaseOffsetX ?? 0,
          phase: 'prepare',
          stageWidth,
        });
      } else {
        setHorizontalTransition(null);
      }

      navStateRef.current = nextState;
      setNavState(nextState);
    },
    []
  );

  const navigateToView = useCallback(
    (nextView: ViewTab) => {
      navigateToEntry({ view: nextView });
    },
    [navigateToEntry]
  );

  // Android hardware back, Escape key, and global swipe-down dismissal without stopping playback
  const handleDismissTopOverlay = useCallback(() => {
    if (wrappedOpen) {
      setWrappedOpen(false);
      return true;
    }
    if (tagEditorTracks.length > 0) {
      setTagEditorTracks([]);
      return true;
    }
    if (duplicateModalOpen) {
      setDuplicateModalOpen(false);
      return true;
    }
    if (pendingBackup) {
      setPendingBackup(null);
      return true;
    }
    if (detailsTrack) {
      setDetailsTrack(null);
      return true;
    }
    if (nowPlayingOpen) {
      setNowPlayingOpen(false);
      return true;
    }
    if (isQueueOpen) {
      setIsQueueOpen(false);
      return true;
    }
    const popped = popNavEntry(navStateRef.current);
    if (popped.dismissed) {
      navStateRef.current = popped.state;
      setNavState(popped.state);
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
      return true;
    }
    return false;
  }, [
    wrappedOpen,
    tagEditorTracks.length,
    duplicateModalOpen,
    pendingBackup,
    detailsTrack,
    nowPlayingOpen,
    isQueueOpen,
  ]);

  const hasModalOverlay = Boolean(
    wrappedOpen ||
      tagEditorTracks.length > 0 ||
      duplicateModalOpen ||
      pendingBackup ||
      detailsTrack ||
      nowPlayingOpen ||
      isQueueOpen
  );

  const previousNavEntry = useMemo(
    () => getPreviousNavEntry(navState),
    [navState]
  );

  const hasBackDestination = Boolean(hasModalOverlay || previousNavEntry);

  useEffect(() => {
    void playbackBridge.setBackInterceptor(hasBackDestination);
  }, [hasBackDestination]);

  const pageSwipe = useSwipeDownDismiss({
    enabled: Boolean(previousNavEntry) && !hasModalOverlay,
    scrollContainerRef: mainScrollRef,
    boundaryRef: mainStageRef,
    mode: 'dismiss',
    distanceThresholdPx: 88,
    velocityThreshold: 0.48,
    onDismiss: () => {
      void handleDismissTopOverlay();
    },
  });

  useEffect(() => {
    const onHardwareBack = () => {
      handleDismissTopOverlay();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismissTopOverlay();
      }
    };
    window.addEventListener('cadenceHardwareBack', onHardwareBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('cadenceHardwareBack', onHardwareBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleDismissTopOverlay]);

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of tracks) {
      map.set(t.id, t);
    }
    return map;
  }, [tracks]);

  const allLibraryTracks = tracks;

  const currentTrack = useMemo(
    () => (currentTrackId ? trackMap.get(currentTrackId) ?? null : null),
    [currentTrackId, trackMap]
  );

  // Track offline listening time and qualified plays (ignores brief skips/accidental taps)
  useEffect(() => {
    const commitOutcome = (
      outcome: ReturnType<ListeningSessionTracker['update']>
    ) => {
      if (outcome.flushedEvent) {
        setListeningStats((prev) =>
          appendListeningEvent(prev, outcome.flushedEvent!)
        );
      }
      if (outcome.newlyQualifiedTrack) {
        const qTrack = outcome.newlyQualifiedTrack;
        const nowSec = Math.floor(Date.now() / 1000);
        setRecentIds((prev) =>
          [qTrack.id, ...prev.filter((id) => id !== qTrack.id)].slice(0, 100)
        );
        setLastPlayedAt((prev) => ({
          ...prev,
          [qTrack.id]: nowSec,
        }));
        setPlayCounts((prev) => ({
          ...prev,
          [qTrack.id]: (prev[qTrack.id] ?? 0) + 1,
        }));
      }
    };

    commitOutcome(
      sessionTrackerRef.current.update(currentTrack, isPlaying, Date.now())
    );

    if (!isPlaying || !currentTrack) return;
    const intervalId = window.setInterval(() => {
      commitOutcome(
        sessionTrackerRef.current.update(currentTrack, true, Date.now())
      );
      if (activeViewRef.current === 'stats') {
        setStatsViewPulse((n) => (n + 1) % 1_000_000);
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    const flushSessionSync = () => {
      const ev = sessionTrackerRef.current.flush(Date.now());
      if (ev) {
        const nextStats = appendListeningEvent(listeningStatsRef.current, ev);
        listeningStatsRef.current = nextStats;
        writeStorage(STORAGE_KEYS.listeningStats, nextStats);
        setListeningStats(nextStats);
      }
    };
    window.addEventListener('pagehide', flushSessionSync);
    window.addEventListener('beforeunload', flushSessionSync);
    return () => {
      window.removeEventListener('pagehide', flushSessionSync);
      window.removeEventListener('beforeunload', flushSessionSync);
      flushSessionSync();
    };
  }, []);

  // Load lyrics whenever active track or imported/refreshed lyrics change
  useEffect(() => {
    let cancelled = false;
    if (!currentTrack) {
      setRawLyrics('');
      return;
    }
    void playbackBridge.getTrackLyrics(currentTrack).then((text) => {
      if (!cancelled) setRawLyrics(text);
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack, lyricsRefreshNonce]);

  // Refresh hardware AudioEffects when playback starts or EQ view opens
  useEffect(() => {
    if (activeView === 'eq' || isPlaying) {
      void refreshEffectsState();
    }
  }, [activeView, isPlaying, currentTrackId, refreshEffectsState]);

  const queueTracks = useMemo(
    () =>
      queueIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t)),
    [queueIds, trackMap]
  );

  const filterFacets = useMemo(
    () => extractFilterFacets(tracks, pinnedFolders),
    [tracks, pinnedFolders]
  );

  const activeFilterCount = useMemo(
    () => countActiveFilters(filters),
    [filters]
  );

  const evaluatedSmartPlaylists = useMemo(
    () =>
      evaluateAllSmartPlaylists(tracks, {
        recentIds,
        playCounts,
        lastPlayedAt,
        settings: smartPlaylistSettings,
        trackMap,
      }),
    [tracks, recentIds, playCounts, lastPlayedAt, smartPlaylistSettings, trackMap]
  );

  const filteredAndSortedTracks = useMemo(() => {
    const searched = filterTracks(tracks, searchQuery);
    const filtered = applyLibraryFilters(searched, filters);
    return sortTracks(filtered, sortField, sortDirection);
  }, [tracks, searchQuery, filters, sortField, sortDirection]);

  const albums = useMemo(() => groupTracksIntoAlbums(tracks), [tracks]);
  const artists = useMemo(() => groupTracksIntoArtists(tracks), [tracks]);
  const folders = useMemo(() => groupTracksIntoFolders(tracks), [tracks]);

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return albums;
    return albums.filter(
      (a) =>
        a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q)
    );
  }, [albums, searchQuery]);

  const filteredArtists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return artists;
    return artists.filter((a) => a.name.toLowerCase().includes(q));
  }, [artists, searchQuery]);

  const filteredFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter(
      (f) =>
        f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
    );
  }, [folders, searchQuery]);

  const favoriteTracks = useMemo(() => {
    const favs = favoriteIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    return sortTracks(filterTracks(favs, searchQuery), sortField, sortDirection);
  }, [favoriteIds, trackMap, searchQuery, sortField, sortDirection]);

  const recentlyPlayedTracks = useMemo(
    () =>
      recentIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t)),
    [recentIds, trackMap]
  );

  const mostPlayedTracks = useMemo(
    () =>
      Object.entries(playCounts)
        .map(([id, count]) => ({ track: trackMap.get(id), count }))
        .filter((entry): entry is { track: Track; count: number } =>
          Boolean(entry.track && entry.count > 0)
        )
        .sort((a, b) => b.count - a.count),
    [playCounts, trackMap]
  );



  // Handlers
  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    if (
      patch.loadEmbeddedArtwork === true &&
      !settings.loadEmbeddedArtwork &&
      rawTracks.some((t) => !t.artworkUrl)
    ) {
      void playbackBridge.refreshLibraryMetadata(true).then((refreshed) => {
        setRawTracks(deduplicateTracks(refreshed));
      });
    }
    if (patch.defaultPlaybackSpeed !== undefined) {
      setPlaybackSpeed(patch.defaultPlaybackSpeed);
      void playbackBridge.setPlaybackSpeed(patch.defaultPlaybackSpeed);
    }
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleRequestPermissions = async () => {
    const status = await playbackBridge.requestPermissions();
    setPermissionStatus(status);
    if (status === 'granted') {
      await performScan();
    }
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsScanning(true);
    setScanError(null);
    try {
      const res = await playbackBridge.importLocalFilesWeb(files, {
        loadEmbeddedArtwork: settings.loadEmbeddedArtwork,
      });
      setRawTracks(deduplicateTracks(res.tracks));
      setLyricsRefreshNonce((n) => n + 1);
      const importedCount = res.tracks.length;
      setStatusNotice(
        res.lyricsCount > 0
          ? `Library updated: ${importedCount} tracks and ${res.lyricsCount} LRC lyrics ready.`
          : `Library updated: ${importedCount} local audio tracks ready.`
      );
      await refreshStorageStats();
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to import audio files.'
      );
    } finally {
      setIsScanning(false);
      e.target.value = '';
    }
  };

  const handleAssociateLyricsFile = useCallback((track: Track) => {
    pendingLyricsTrackRef.current = track;
    lyricsPickerRef.current?.click();
  }, []);

  const handleLyricsFilePicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetTrack = pendingLyricsTrackRef.current;
    e.target.value = '';
    if (!file || !targetTrack) return;

    try {
      const text = await file.text();
      if (!text.trim()) {
        setStatusNotice('Selected lyrics file is empty.');
        return;
      }
      await saveTrackCustomLyrics(targetTrack.id, text);
      setCustomLyricsTrackIds((prev) =>
        prev.includes(targetTrack.id) ? prev : [...prev, targetTrack.id]
      );
      if (targetTrack.id === currentTrackId) {
        setRawLyrics(text);
      }
      setStatusNotice(`Lyrics linked to "${targetTrack.title}".`);
      await refreshStorageStats();
    } catch {
      setStatusNotice('Failed to read selected lyrics file.');
    }
  };

  const handleClearTrackCustomLyrics = useCallback(async (track: Track) => {
    await saveTrackCustomLyrics(track.id, '');
    setCustomLyricsTrackIds((prev) => prev.filter((id) => id !== track.id));
    if (track.id === currentTrackId) {
      const fallback = await playbackBridge.getTrackLyrics(track);
      setRawLyrics(fallback);
    }
    setStatusNotice(`Cleared custom lyrics for "${track.title}".`);
    await refreshStorageStats();
  }, [currentTrackId, refreshStorageStats]);

  const handleSelectCustomCoverForTrack = useCallback((track: Track) => {
    pendingCoverTargetRef.current = {
      key: `custom-track-${track.id}`,
      label: track.title,
    };
    coverPickerRef.current?.click();
  }, []);

  const handleSelectCustomCoverForAlbum = useCallback((album: AlbumGroup) => {
    pendingCoverTargetRef.current = {
      key: `custom-album-${album.id}`,
      label: album.title,
    };
    coverPickerRef.current?.click();
  }, []);

  const handleCustomCoverPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = pendingCoverTargetRef.current;
    e.target.value = '';
    if (!file || !target) return;

    try {
      const url = await saveCustomArtwork(target.key, file);
      setCustomArtworkUrls((prev) => ({ ...prev, [target.key]: url }));
      if (detailsTrack && target.key === `custom-track-${detailsTrack.id}`) {
        setDetailsTrack((prev) => (prev ? { ...prev, artworkUrl: url, thumbnailUrl: url } : null));
      }
      setStatusNotice(`Custom artwork saved for "${target.label}".`);
      await refreshStorageStats();
    } catch {
      setStatusNotice('Unable to process selected image file.');
    }
  };

  const handleRefreshMetadata = async () => {
    setIsScanning(true);
    setScanError(null);
    try {
      const refreshed = await playbackBridge.refreshLibraryMetadata(
        settings.loadEmbeddedArtwork
      );
      setRawTracks(deduplicateTracks(refreshed));
      setLyricsRefreshNonce((n) => n + 1);
      setStatusNotice('Library metadata and embedded artwork refreshed.');
      await refreshStorageStats();
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to refresh metadata.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleClearArtworkCache = async () => {
    await playbackBridge.clearArtworkCache();
    if (playbackBridge.isNativeAndroid) {
      await performScan(true);
    } else {
      const rebuilt = await playbackBridge.refreshLibraryMetadata(
        settings.loadEmbeddedArtwork
      );
      setRawTracks(deduplicateTracks(rebuilt));
    }
    await refreshStorageStats();
    setStatusNotice('Artwork cache cleared and rebuilt.');
  };

  const handleClearAllCustomLyrics = async () => {
    await clearAllTrackCustomLyrics();
    setCustomLyricsTrackIds([]);
    if (currentTrack) {
      const text = await playbackBridge.getTrackLyrics(currentTrack);
      setRawLyrics(text);
    }
    await refreshStorageStats();
    setStatusNotice('All custom lyrics associations cleared.');
  };

  const handleClearWebLibrary = async () => {
    await playbackBridge.clearWebLibrary();
    setRawTracks([]);
    setQueueIds([]);
    setCurrentTrackId(null);
    setRawLyrics('');
    await refreshStorageStats();
    setStatusNotice('Browser library cleared.');
  };

  const handlePlayTrack = useCallback(async (
    trackId: string,
    queueSourceIds?: string[],
    enableShuffle?: boolean,
    startPositionSec?: number
  ) => {
    const targetIds =
      queueSourceIds && queueSourceIds.length > 0
        ? queueSourceIds
        : queueIds.includes(trackId)
        ? queueIds
        : [trackId, ...queueIds];

    const resolvedTracks = targetIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));

    if (resolvedTracks.length === 0) return;

    const startIndex = Math.max(
      0,
      resolvedTracks.findIndex((t) => t.id === trackId)
    );

    setQueueIds(resolvedTracks.map((t) => t.id));

    if (enableShuffle !== undefined) {
      await playbackBridge.setShuffle(enableShuffle);
    }
    await playbackBridge.setQueueAndPlay(
      resolvedTracks,
      startIndex,
      true,
      startPositionSec ?? 0
    );
  }, [queueIds, trackMap]);

  const handleTogglePlayPause = useCallback(async () => {
    if (!currentTrack) {
      if (queueTracks.length > 0) {
        await handlePlayTrack(queueTracks[0].id, queueIds);
      } else if (tracks.length > 0) {
        await handlePlayTrack(
          tracks[0].id,
          tracks.map((t) => t.id)
        );
      }
      return;
    }
    if (isPlaying) {
      await playbackBridge.pause();
    } else {
      await playbackBridge.play();
    }
  }, [currentTrack, queueTracks, queueIds, tracks, isPlaying, handlePlayTrack]);

  const handleShuffleAll = async () => {
    if (tracks.length === 0) return;
    const idx = Math.floor(Math.random() * tracks.length);
    await handlePlayTrack(
      tracks[idx].id,
      tracks.map((t) => t.id),
      true
    );
  };

  const handleCycleRepeat = useCallback(async () => {
    const next: RepeatMode =
      repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    await playbackBridge.setRepeatMode(next);
  }, [repeatMode]);

  const handlePlayNextInQueue = useCallback(async (trackId: string) => {
    if (!trackMap.has(trackId)) return;
    const nextIds = playNextInQueue(queueIds, currentTrackId, trackId);
    setQueueIds(nextIds);
    const resolved = nextIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const currentIdx = Math.max(
      0,
      resolved.findIndex((t) => t.id === currentTrackId)
    );
    await playbackBridge.updateQueue(resolved, currentIdx);
    setStatusNotice('Queued to play next.');
  }, [trackMap, queueIds, currentTrackId]);

  const handleAddToQueue = useCallback(async (trackId: string) => {
    if (!trackMap.has(trackId)) return;
    const nextIds = enqueueTrackUnique(queueIds, trackId);
    setQueueIds(nextIds);
    const resolved = nextIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const currentIdx = Math.max(
      0,
      resolved.findIndex((t) => t.id === currentTrackId)
    );
    await playbackBridge.updateQueue(resolved, currentIdx);
    setStatusNotice('Added to playback queue.');
  }, [trackMap, queueIds, currentTrackId]);

  const handleAddMultipleToQueue = useCallback(async (ids: string[]) => {
    const allowedIds = ids.filter((id) => trackMap.has(id));
    if (allowedIds.length === 0) return;

    let nextIds = [...queueIds];
    for (const id of allowedIds) {
      nextIds = enqueueTrackUnique(nextIds, id);
    }
    setQueueIds(nextIds);
    const resolved = nextIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const currentIdx = Math.max(
      0,
      resolved.findIndex((t) => t.id === currentTrackId)
    );
    await playbackBridge.updateQueue(resolved, currentIdx);
    setStatusNotice(`Added ${allowedIds.length} tracks to queue.`);
  }, [trackMap, queueIds, currentTrackId]);

  const handleMoveQueueItem = useCallback(async (fromIndex: number, toIndex: number) => {
    const nextIds = moveQueueItem(queueIds, fromIndex, toIndex);
    setQueueIds(nextIds);
    const resolved = nextIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const currentIdx = Math.max(
      0,
      resolved.findIndex((t) => t.id === currentTrackId)
    );
    await playbackBridge.updateQueue(resolved, currentIdx);
  }, [queueIds, trackMap, currentTrackId]);

  const handleRemoveQueueItem = useCallback(async (trackId: string) => {
    const nextIds = queueIds.filter((id) => id !== trackId);
    setQueueIds(nextIds);
    const resolved = nextIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const currentIdx = Math.max(
      0,
      resolved.findIndex((t) => t.id === currentTrackId)
    );
    await playbackBridge.updateQueue(resolved, currentIdx);
  }, [queueIds, trackMap, currentTrackId]);

  const handleClearQueue = useCallback(async () => {
    setQueueIds([]);
    await playbackBridge.pause();
    await playbackBridge.updateQueue([], 0);
    setStatusNotice('Queue cleared.');
  }, []);

  const handleToggleFavorite = useCallback((trackId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(trackId)
        ? prev.filter((id) => id !== trackId)
        : [trackId, ...prev]
    );
  }, []);

  const handleCreatePlaylist = (name: string, description: string) => {
    const now = new Date().toISOString();
    const pl: Playlist = {
      id: `pl-${Date.now()}`,
      name,
      description,
      trackIds: [],
      createdAt: now,
      updatedAt: now,
    };
    setPlaylists((prev) => [pl, ...prev]);
    navigateToEntry(
      { view: 'playlists', playlistId: pl.id },
      { replaceIfSameView: true }
    );
  };

  const handleRenamePlaylist = (playlistId: string, newName: string) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId
          ? { ...pl, name: newName, updatedAt: new Date().toISOString() }
          : pl
      )
    );
  };

  const handleDeletePlaylist = (playlistId: string) => {
    setPlaylists((prev) => {
      const next = prev.filter((p) => p.id !== playlistId);
      if (selectedPlaylistId === playlistId) {
        setNavState((nav) =>
          replaceCurrentNavEntry(nav, { playlistId: next[0]?.id ?? null })
        );
      }
      return next;
    });
  };

  const handleAddTrackToPlaylist = useCallback((playlistId: string, trackId: string) => {
    if (!trackMap.has(trackId)) return;
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId && !pl.trackIds.includes(trackId)
          ? {
              ...pl,
              trackIds: [...pl.trackIds, trackId],
              updatedAt: new Date().toISOString(),
            }
          : pl
      )
    );
    setStatusNotice('Added track to playlist.');
  }, [trackMap]);

  const handleAddMultipleToPlaylist = useCallback((playlistId: string, ids: string[]) => {
    const allowedIds = ids.filter((id) => trackMap.has(id));
    if (allowedIds.length === 0) return;
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const merged = [...pl.trackIds];
        for (const id of allowedIds) {
          if (!merged.includes(id)) merged.push(id);
        }
        return { ...pl, trackIds: merged, updatedAt: new Date().toISOString() };
      })
    );
    setStatusNotice(`Added ${allowedIds.length} tracks to playlist.`);
  }, [trackMap]);

  const handleRemoveTrackFromPlaylist = (
    playlistId: string,
    trackId: string
  ) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId
          ? {
              ...pl,
              trackIds: pl.trackIds.filter((id) => id !== trackId),
              updatedAt: new Date().toISOString(),
            }
          : pl
      )
    );
  };

  const handleMovePlaylistTrack = (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId
          ? {
              ...pl,
              trackIds: moveQueueItem(pl.trackIds, fromIndex, toIndex),
              updatedAt: new Date().toISOString(),
            }
          : pl
      )
    );
  };

  const handleChangeSort = useCallback((field: SortField) => {
    setSortField((prevField) => {
      if (prevField === field) {
        setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prevField;
      }
      setSortDirection(field === 'dateAdded' ? 'desc' : 'asc');
      return field;
    });
  }, []);

  const handleShareTrack = useCallback(async (track: Track) => {
    try {
      await playbackBridge.shareTrack(track);
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'Unable to share this track.'
      );
    }
  }, []);

  // Multi-Queue Management Handlers
  const applyTargetQueueToPlayer = useCallback(
    async (target: SavedQueue) => {
      const resolved = target.trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
      setQueueIds(resolved.map((t) => t.id));
      setShuffle(target.shuffle);
      setRepeatMode(target.repeatMode);

      if (resolved.length > 0) {
        const nextCurrentId =
          target.currentTrackId &&
          resolved.some((t) => t.id === target.currentTrackId)
            ? target.currentTrackId
            : resolved[0].id;
        setCurrentTrackId(nextCurrentId);
        await playbackBridge.pause();
        await playbackBridge.restorePlaybackState(
          resolved,
          nextCurrentId,
          target.positionSec,
          {
            shuffle: target.shuffle,
            repeatMode: target.repeatMode,
            speed: playbackSpeed,
          }
        );
      } else {
        setCurrentTrackId(null);
        await playbackBridge.pause();
        await playbackBridge.updateQueue([], 0);
      }
    },
    [trackMap, playbackSpeed]
  );

  const handleSwitchQueue = useCallback(
    (targetQueueId: string) => {
      if (targetQueueId === activeQueueId) return;
      const { positionSec } = playbackBridge.getProgressSnapshot();
      const validIds = new Set(tracks.map((t) => t.id));
      const res = switchSavedQueue({
        queues: savedQueues,
        currentQueueId: activeQueueId,
        targetQueueId,
        currentSnapshot: {
          trackIds: queueIds,
          currentTrackId,
          positionSec,
          shuffle,
          repeatMode,
        },
        validTrackIds: validIds,
      });
      setSavedQueues(res.queues);
      setActiveQueueId(res.activeQueueId);
      void applyTargetQueueToPlayer(res.targetQueue);
      setStatusNotice(
        res.prunedMissingCount > 0
          ? `Switched to "${res.targetQueue.name}" (${res.prunedMissingCount} unavailable tracks skipped).`
          : `Switched to queue "${res.targetQueue.name}".`
      );
    },
    [
      activeQueueId,
      tracks,
      savedQueues,
      queueIds,
      currentTrackId,
      shuffle,
      repeatMode,
      applyTargetQueueToPlayer,
    ]
  );

  const handleCreateQueue = useCallback(
    (name: string): { ok: boolean; error?: string } => {
      const { positionSec } = playbackBridge.getProgressSnapshot();
      const synced = syncActiveQueueSnapshot(savedQueues, activeQueueId, {
        trackIds: queueIds,
        currentTrackId,
        positionSec,
        shuffle,
        repeatMode,
      });
      const res = createNamedQueue({
        queues: synced,
        name,
        shuffle: false,
        repeatMode: 'off',
      });
      if (!res.ok || !res.created) {
        return { ok: false, error: res.error };
      }
      setSavedQueues(res.queues);
      setActiveQueueId(res.created.id);
      void applyTargetQueueToPlayer(res.created);
      setStatusNotice(`Created and switched to queue "${res.created.name}".`);
      return { ok: true };
    },
    [
      savedQueues,
      activeQueueId,
      queueIds,
      currentTrackId,
      shuffle,
      repeatMode,
      applyTargetQueueToPlayer,
    ]
  );

  const handleRenameQueue = useCallback(
    (queueId: string, newName: string): { ok: boolean; error?: string } => {
      const res = renameSavedQueue(savedQueues, queueId, newName);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      setSavedQueues(res.queues);
      setStatusNotice(`Queue renamed to "${newName.trim()}".`);
      return { ok: true };
    },
    [savedQueues]
  );

  const handleDeleteQueue = useCallback(
    (queueId: string) => {
      const res = deleteSavedQueue(savedQueues, activeQueueId, queueId);
      setSavedQueues(res.queues);
      if (res.activeQueueId !== activeQueueId) {
        setActiveQueueId(res.activeQueueId);
      }
      if (res.switchedToQueue) {
        void applyTargetQueueToPlayer(res.switchedToQueue);
      }
      setStatusNotice('Saved queue removed.');
    },
    [savedQueues, activeQueueId, applyTargetQueueToPlayer]
  );

  // Pinned Folders & Advanced Filters Handlers
  const handleTogglePinFolder = useCallback((folderPath: string) => {
    setPinnedFolders((prev) => togglePinnedFolder(prev, folderPath));
  }, []);

  const handleOpenFolderInTracks = useCallback(
    (folderPath: string) => {
      setFilters({ ...DEFAULT_LIBRARY_FILTERS, folderPath });
      navigateToView('tracks');
    },
    [navigateToView]
  );

  // Playback Bookmarks & Listening Stats Handlers
  const handleCreateBookmark = useCallback(
    (input: {
      track: Track;
      positionSec: number;
      title?: string;
      description?: string;
    }) => {
      const bm = createPlaybackBookmark(input);
      setBookmarks((prev) => [bm, ...prev]);
      setStatusNotice(`Saved bookmark "${bm.title}".`);
    },
    []
  );

  const handleUpdateBookmark = useCallback(
    (bookmarkId: string, patch: { title: string; description?: string }) => {
      setBookmarks((prev) => updatePlaybackBookmark(prev, bookmarkId, patch));
      setStatusNotice('Bookmark updated.');
    },
    []
  );

  const handleDeleteBookmark = useCallback((bookmarkId: string) => {
    setBookmarks((prev) => removePlaybackBookmark(prev, bookmarkId));
    setStatusNotice('Bookmark removed.');
  }, []);

  const handlePlayBookmark = useCallback(
    (bookmark: PlaybackBookmark) => {
      const resolved = resolveBookmarkTrack(bookmark, tracks);
      if (resolved.missing || !resolved.track) {
        setStatusNotice(
          `Cannot jump to bookmark: "${bookmark.trackTitle}" is currently unavailable.`
        );
        return;
      }
      if (resolved.track.id === currentTrackId) {
        void playbackBridge.seekTo(bookmark.positionSec);
        if (!isPlaying) {
          void playbackBridge.play();
        }
        return;
      }
      const nextQueue = queueIds.includes(resolved.track.id)
        ? queueIds
        : tracks.map((t) => t.id);
      void handlePlayTrack(
        resolved.track.id,
        nextQueue,
        undefined,
        bookmark.positionSec
      );
    },
    [tracks, currentTrackId, isPlaying, queueIds, handlePlayTrack]
  );

  const handleResetListeningStats = useCallback(() => {
    sessionTrackerRef.current.flush(Date.now());
    setListeningStats({ ...EMPTY_LISTENING_STATS, events: [] });
    setStatusNotice('Listening statistics reset.');
  }, []);

  // Music Tag Editor Handler
  const handleSaveTrackTags = useCallback(
    async (
      targetTrackIds: string[],
      patch: TrackTagPatch,
      isBatch: boolean
    ): Promise<TrackTagEditResult> => {
      const targets = rawTracks.filter((t) => targetTrackIds.includes(t.id));
      const result = await playbackBridge.writeTrackTags(targets, patch, isBatch);

      if (result.succeededCount > 0) {
        const updatedMap = new Map<string, Partial<Track>>();
        for (const r of result.results) {
          if (r.success && r.updatedTrack) {
            updatedMap.set(r.trackId, r.updatedTrack);
          }
        }

        if (updatedMap.size > 0) {
          setRawTracks((prev) =>
            prev.map((t) => {
              const updated = updatedMap.get(t.id);
              return updated ? { ...t, ...updated } : t;
            })
          );

          if (patch.artworkMode === 'replace' || patch.artworkMode === 'remove') {
            setCustomArtworkUrls((prev) => {
              const next = { ...prev };
              for (const tid of updatedMap.keys()) {
                delete next[`custom-track-${tid}`];
              }
              return next;
            });
          }

          if (detailsTrack && updatedMap.has(detailsTrack.id)) {
            const updated = updatedMap.get(detailsTrack.id);
            setDetailsTrack((prev) =>
              prev && updated ? { ...prev, ...updated } : prev
            );
          }
        }

        if (playbackBridge.isNativeAndroid) {
          void performScan(true);
        }
        await refreshStorageStats();
        setStatusNotice(
          `Saved verified metadata to ${result.succeededCount} ${
            result.succeededCount === 1 ? 'track' : 'tracks'
          }.`
        );
      } else {
        setStatusNotice('No tags were saved. Review the validation details.');
      }

      return result;
    },
    [rawTracks, detailsTrack, performScan, refreshStorageStats]
  );

  // On-Demand Duplicate Finder Handlers
  const handleOpenDuplicateFinder = useCallback(() => {
    setDuplicateModalOpen(true);
  }, []);

  const handleRunDuplicateScan = useCallback(async () => {
    setIsDuplicateScanning(true);
    setDuplicateProgress({
      processed: 0,
      total: tracks.length,
      stage: 'Indexing file sizes and metadata...',
    });
    try {
      const trackById = new Map(tracks.map((t) => [t.id, t]));
      const res = await findDuplicateTracks(tracks, {
        getFingerprints: async (ids) => {
          const subset = ids
            .map((id) => trackById.get(id))
            .filter((t): t is Track => Boolean(t));
          return playbackBridge.computeTrackFingerprints(subset);
        },
        onProgress: (processed, total, stage) => {
          setDuplicateProgress({ processed, total, stage });
        },
      });
      setDuplicateScanResult(res);
    } finally {
      setIsDuplicateScanning(false);
    }
  }, [tracks]);

  const handleHideDuplicateTracks = useCallback(
    (hideIds: string[]) => {
      if (hideIds.length === 0) return;
      const hideSet = new Set(hideIds);
      setHiddenTrackIds((prev) => Array.from(new Set([...prev, ...hideIds])));
      setQueueIds((prev) => prev.filter((id) => !hideSet.has(id)));
      setSavedQueues((prev) =>
        pruneMissingQueueTracks(
          prev,
          new Set(tracks.filter((t) => !hideSet.has(t.id)).map((t) => t.id))
        )
      );
      if (currentTrackId && hideSet.has(currentTrackId)) {
        void playbackBridge.pause();
        setCurrentTrackId(null);
      }
      setDuplicateScanResult((prev) => {
        if (!prev) return prev;
        const remainingGroups = prev.groups
          .map((g) => ({
            ...g,
            tracks: g.tracks.filter((t) => !hideSet.has(t.id)),
          }))
          .filter((g) => g.tracks.length >= 2);
        return { ...prev, groups: remainingGroups };
      });
      setStatusNotice(
        `Removed ${hideIds.length} duplicate ${
          hideIds.length === 1 ? 'track' : 'tracks'
        } from library view (files kept on disk).`
      );
    },
    [tracks, currentTrackId]
  );

  const handleDeleteDuplicateTracksPermanently = useCallback(
    async (
      deleteIds: string[]
    ): Promise<{ deletedCount: number; failedCount: number; cancelled?: boolean }> => {
      const targets = rawTracks.filter((t) => deleteIds.includes(t.id));
      const res = await playbackBridge.deleteLocalTracks(targets);
      if (res.deletedIds.length > 0) {
        const deletedSet = new Set(res.deletedIds);
        const remainingValid = new Set(
          rawTracks.filter((t) => !deletedSet.has(t.id)).map((t) => t.id)
        );
        setRawTracks((prev) => prev.filter((t) => !deletedSet.has(t.id)));
        setFavoriteIds((prev) => prev.filter((id) => !deletedSet.has(id)));
        setRecentIds((prev) => prev.filter((id) => !deletedSet.has(id)));
        setHiddenTrackIds((prev) => prev.filter((id) => !deletedSet.has(id)));
        setPlaylists((prev) =>
          prev.map((pl) => ({
            ...pl,
            trackIds: pl.trackIds.filter((id) => !deletedSet.has(id)),
          }))
        );
        setQueueIds((prev) => prev.filter((id) => !deletedSet.has(id)));
        setSavedQueues((prev) => pruneMissingQueueTracks(prev, remainingValid));
        if (currentTrackId && deletedSet.has(currentTrackId)) {
          setCurrentTrackId(null);
        }
        setDuplicateScanResult((prev) => {
          if (!prev) return prev;
          const remainingGroups = prev.groups
            .map((g) => ({
              ...g,
              tracks: g.tracks.filter((t) => !deletedSet.has(t.id)),
            }))
            .filter((g) => g.tracks.length >= 2);
          return { ...prev, groups: remainingGroups };
        });
        await refreshStorageStats();
      }
      return {
        deletedCount: res.deletedIds.length,
        failedCount: res.failedIds.length,
        cancelled: res.cancelled,
      };
    },
    [rawTracks, currentTrackId, refreshStorageStats]
  );

  const handleRestoreHiddenTracks = useCallback(() => {
    setHiddenTrackIds([]);
    setStatusNotice('All hidden duplicate tracks restored to library.');
  }, []);

  // Full Backup & Restore Handlers
  const handleExportBackup = useCallback(async () => {
    const { positionSec } = playbackBridge.getProgressSnapshot();
    const syncedQueues = syncActiveQueueSnapshot(savedQueues, activeQueueId, {
      trackIds: queueIds,
      currentTrackId,
      positionSec,
      shuffle,
      repeatMode,
    });
    const payload = buildBackupPayload({
      playlists,
      favoriteIds,
      recentIds,
      playCounts,
      lastPlayedAt,
      savedQueues: syncedQueues,
      activeQueueId,
      pinnedFolders,
      hiddenTrackIds,
      smartPlaylistSettings,
      settings,
      sortField,
      sortDirection,
      bookmarks,
      listeningStats,
      tracks: rawTracks,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `cadence-studio-backup-${stamp}.json`;
    const res = await playbackBridge.exportJsonFile(
      filename,
      JSON.stringify(payload, null, 2)
    );
    if (res.saved) {
      setBackupError(null);
      setStatusNotice(`Exported backup to ${filename}.`);
    } else if (!res.cancelled) {
      setStatusNotice('Unable to export backup file.');
    }
  }, [
    savedQueues,
    activeQueueId,
    queueIds,
    currentTrackId,
    shuffle,
    repeatMode,
    playlists,
    favoriteIds,
    recentIds,
    playCounts,
    lastPlayedAt,
    pinnedFolders,
    hiddenTrackIds,
    smartPlaylistSettings,
    settings,
    sortField,
    sortDirection,
    bookmarks,
    listeningStats,
    rawTracks,
  ]);

  const handleImportBackupFile = useCallback(
    async (file: File) => {
      setBackupError(null);
      try {
        const text = await file.text();
        const validation = validateAndParseBackup(text);
        if (!validation.valid || !validation.backup) {
          setPendingBackup(null);
          setBackupError(validation.error || 'Invalid backup file.');
          return;
        }
        const preview = buildBackupRestorePreview(validation.backup, rawTracks);
        setPendingBackup({
          filename: file.name,
          backup: validation.backup,
          preview,
        });
      } catch {
        setPendingBackup(null);
        setBackupError('Failed to read selected backup JSON file.');
      }
    },
    [rawTracks]
  );

  const handleConfirmRestoreBackup = useCallback(
    (mode: BackupRestoreMode) => {
      if (!pendingBackup) return;
      const { nextState, matchedCount, skippedMissingCount } = applyBackupRestore(
        pendingBackup.backup,
        {
          playlists,
          favoriteIds,
          recentIds,
          playCounts,
          lastPlayedAt,
          savedQueues,
          activeQueueId,
          pinnedFolders,
          hiddenTrackIds,
          smartPlaylistSettings,
          settings,
          sortField,
          sortDirection,
          bookmarks,
          listeningStats,
        },
        rawTracks,
        mode
      );

      setPlaylists(nextState.playlists);
      setFavoriteIds(nextState.favoriteIds);
      setRecentIds(nextState.recentIds);
      setPlayCounts(nextState.playCounts);
      setLastPlayedAt(nextState.lastPlayedAt);
      setSavedQueues(nextState.savedQueues);
      setActiveQueueId(nextState.activeQueueId);
      setPinnedFolders(nextState.pinnedFolders);
      setHiddenTrackIds(nextState.hiddenTrackIds);
      setSmartPlaylistSettings(nextState.smartPlaylistSettings);
      setSettings(nextState.settings);
      setSortField(nextState.sortField);
      setSortDirection(nextState.sortDirection);
      if (nextState.bookmarks) setBookmarks(nextState.bookmarks);
      if (nextState.listeningStats) setListeningStats(nextState.listeningStats);

      const restoredSpeed = nextState.settings.defaultPlaybackSpeed || 1;
      setPlaybackSpeed(restoredSpeed);

      const targetQueue =
        nextState.savedQueues.find((q) => q.id === nextState.activeQueueId) ??
        nextState.savedQueues[0];
      if (targetQueue) {
        const lookup = new Map(rawTracks.map((t) => [t.id, t]));
        const resolved = targetQueue.trackIds
          .map((id) => lookup.get(id))
          .filter((t): t is Track => Boolean(t));
        setQueueIds(resolved.map((t) => t.id));
        setShuffle(targetQueue.shuffle);
        setRepeatMode(targetQueue.repeatMode);
        if (resolved.length > 0) {
          const nextCur =
            targetQueue.currentTrackId &&
            resolved.some((t) => t.id === targetQueue.currentTrackId)
              ? targetQueue.currentTrackId
              : resolved[0].id;
          setCurrentTrackId(nextCur);
          void playbackBridge.restorePlaybackState(
            resolved,
            nextCur,
            targetQueue.positionSec,
            {
              shuffle: targetQueue.shuffle,
              repeatMode: targetQueue.repeatMode,
              speed: restoredSpeed,
            }
          );
        } else {
          setCurrentTrackId(null);
          void playbackBridge.pause();
          void playbackBridge.updateQueue([], 0);
          void playbackBridge.setPlaybackSpeed(restoredSpeed);
        }
      } else {
        void playbackBridge.setPlaybackSpeed(restoredSpeed);
      }

      setPendingBackup(null);
      setBackupError(null);
      setStatusNotice(
        skippedMissingCount > 0
          ? `Backup restored (${mode}): ${matchedCount} tracks linked, ${skippedMissingCount} unavailable tracks skipped.`
          : `Backup restored (${mode}): ${matchedCount} referenced tracks linked.`
      );
    },
    [
      pendingBackup,
      playlists,
      favoriteIds,
      recentIds,
      playCounts,
      lastPlayedAt,
      savedQueues,
      activeQueueId,
      pinnedFolders,
      hiddenTrackIds,
      smartPlaylistSettings,
      settings,
      sortField,
      sortDirection,
      bookmarks,
      listeningStats,
      rawTracks,
    ]
  );

  const handleToggleEqEnabled = async (enabled: boolean) => {
    await playbackBridge.setEqEnabled(enabled);
    setEffects((prev) => ({ ...prev, enabled }));
  };

  const handleChangeEqBand = async (bandIndex: number, levelMb: number) => {
    await playbackBridge.setEqBandLevel(bandIndex, levelMb);
    setEffects((prev) => ({
      ...prev,
      bands: prev.bands.map((b) =>
        b.index === bandIndex ? { ...b, levelMb } : b
      ),
    }));
  };

  const handleApplyEqPreset = async (bandGainsDb: number[]) => {
    const updatedBands = effects.bands.map((band, i) => {
      const targetDb = clampEqGainDb(bandGainsDb[i] ?? 0);
      const levelMb = Math.max(
        effects.minLevelMb,
        Math.min(effects.maxLevelMb, Math.round(targetDb * 100))
      );
      return { ...band, levelMb };
    });
    for (const band of updatedBands) {
      await playbackBridge.setEqBandLevel(band.index, band.levelMb);
    }
    setEffects((prev) => ({ ...prev, bands: updatedBands }));
  };

  const handleChangeBassBoost = async (strength: number) => {
    await playbackBridge.setBassBoost(strength);
    setEffects((prev) => ({ ...prev, bassBoostStrength: strength }));
  };

  const handleChangeVirtualizer = async (strength: number) => {
    await playbackBridge.setVirtualizer(strength);
    setEffects((prev) => ({ ...prev, virtualizerStrength: strength }));
  };

  const resolvedDetailsTrack = detailsTrack
    ? trackMap.get(detailsTrack.id) ?? detailsTrack
    : null;

  const currentTrackIdRef = useRef<string | null>(null);
  currentTrackIdRef.current = currentTrackId;
  const shuffleRef = useRef(false);
  shuffleRef.current = shuffle;

  const handleOpenAlbum = useCallback(
    (albumId: string) => {
      navigateToEntry({ view: 'album-detail', albumId });
    },
    [navigateToEntry]
  );

  const handleOpenArtist = useCallback(
    (artistName: string) => {
      navigateToEntry({ view: 'artist-detail', artistName });
    },
    [navigateToEntry]
  );

  const handleOpenFolder = useCallback(
    (folderPath: string | null) => {
      navigateToEntry({ view: 'folders', folderPath });
    },
    [navigateToEntry]
  );

  const handleSelectPlaylistInView = useCallback((plId: string | null) => {
    setNavState((prev) =>
      replaceCurrentNavEntry(prev, { playlistId: plId })
    );
  }, []);

  const handleSelectView = useCallback(
    (v: ViewTab) => {
      navigateToEntry({ view: v });
    },
    [navigateToEntry]
  );

  const handleOpenNowPlaying = useCallback(() => setNowPlayingOpen(true), []);
  const handleCloseNowPlaying = useCallback(() => setNowPlayingOpen(false), []);
  const handleCloseQueue = useCallback(() => setIsQueueOpen(false), []);
  const handleToggleQueue = useCallback(() => setIsQueueOpen((o) => !o), []);
  const handleOpenEq = useCallback(() => {
    setNowPlayingOpen(false);
    navigateToView('eq');
  }, [navigateToView]);
  const handleToggleMute = useCallback(() => setMuted((m) => !m), []);

  const libraryCounts = useMemo(
    () => ({
      tracks: tracks.length,
      albums: albums.length,
      artists: artists.length,
      folders: folders.length,
      favorites: favoriteIds.length,
    }),
    [tracks.length, albums.length, artists.length, folders.length, favoriteIds.length]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      const searchEl = document.getElementById('catalog-search') as HTMLInputElement | null;
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const handleSeek = useCallback((sec: number) => void playbackBridge.seekTo(sec), []);
  const handlePrev = useCallback(() => void playbackBridge.skipToPrevious(), []);
  const handleNext = useCallback(() => void playbackBridge.skipToNext(), []);
  const handleToggleShuffle = useCallback(
    () => void playbackBridge.setShuffle(!shuffleRef.current),
    []
  );
  const handleVolumeChange = useCallback((v: number) => {
    setVolume(v);
    if (v > 0) setMuted(false);
  }, []);
  const handleToggleCurrentFavorite = useCallback(() => {
    if (currentTrackIdRef.current) handleToggleFavorite(currentTrackIdRef.current);
  }, [handleToggleFavorite]);
  const handleChangeSpeed = useCallback((sp: number) => {
    setPlaybackSpeed(sp);
    setSettings((prev) =>
      prev.defaultPlaybackSpeed === sp
        ? prev
        : { ...prev, defaultPlaybackSpeed: sp }
    );
    void playbackBridge.setPlaybackSpeed(sp);
  }, []);
  const handleSetSleepTimer = useCallback((mins: number) => {
    void playbackBridge.setSleepTimer(mins).then(setSleepTimerEndAtMs);
  }, []);
  const handlePlayTrackVoid = useCallback(
    (id: string, qIds?: string[]) => void handlePlayTrack(id, qIds),
    [handlePlayTrack]
  );
  const handleTogglePlayPauseVoid = useCallback(
    () => void handleTogglePlayPause(),
    [handleTogglePlayPause]
  );
  const handlePlayNextVoid = useCallback(
    (id: string) => void handlePlayNextInQueue(id),
    [handlePlayNextInQueue]
  );
  const handleAddToQueueVoid = useCallback(
    (id: string) => void handleAddToQueue(id),
    [handleAddToQueue]
  );
  const handleAddMultipleToQueueVoid = useCallback(
    (ids: string[]) => void handleAddMultipleToQueue(ids),
    [handleAddMultipleToQueue]
  );
  const handleMoveQueueItemVoid = useCallback(
    (from: number, to: number) => void handleMoveQueueItem(from, to),
    [handleMoveQueueItem]
  );
  const handleRemoveQueueItemVoid = useCallback(
    (id: string) => void handleRemoveQueueItem(id),
    [handleRemoveQueueItem]
  );
  const handleClearQueueVoid = useCallback(
    () => void handleClearQueue(),
    [handleClearQueue]
  );
  const handleCycleRepeatVoid = useCallback(
    () => void handleCycleRepeat(),
    [handleCycleRepeat]
  );
  const handleShareTrackVoid = useCallback(
    (t: Track) => void handleShareTrack(t),
    [handleShareTrack]
  );
  const handleClearTrackCustomLyricsVoid = useCallback(
    (t: Track) => void handleClearTrackCustomLyrics(t),
    [handleClearTrackCustomLyrics]
  );

  const showSearchSuggestions =
    activeView === 'home' ||
    activeView === 'tracks' ||
    activeView === 'albums' ||
    activeView === 'artists' ||
    activeView === 'folders' ||
    activeView === 'favorites';

  const activeTopBarSearchQuery =
    activeView === 'home' ? homeSearchQuery : searchQuery;

  const searchSuggestions = useMemo(
    () =>
      showSearchSuggestions && activeTopBarSearchQuery.trim().length > 0
        ? buildTrackSearchSuggestions(tracks, activeTopBarSearchQuery, 8)
        : [],
    [showSearchSuggestions, tracks, activeTopBarSearchQuery]
  );

  const handleSelectSearchSuggestion = useCallback(
    (track: Track) => {
      setHomeSearchQuery('');
      setSearchQuery('');
      setFilters(DEFAULT_LIBRARY_FILTERS);
      setSearchDismissNonce((n) => n + 1);
      navigateToEntry(
        { view: 'tracks' },
        { replaceIfSameView: activeViewRef.current === 'tracks' }
      );
      setHighlightedTrackState({ id: track.id, nonce: Date.now() });
    },
    [navigateToEntry]
  );

  const swipeLeftTarget = resolveMainSwipeTargetView(
    activeView,
    'left',
    lastLibraryViewRef.current
  );
  const swipeRightTarget = resolveMainSwipeTargetView(
    activeView,
    'right',
    lastLibraryViewRef.current
  );

  const horizontalPageSwipe = useHorizontalSwipeNavigation({
    enabled: !hasModalOverlay && getMainSectionIndexForView(activeView) >= 0,
    canSwipeLeft: Boolean(swipeLeftTarget),
    canSwipeRight: Boolean(swipeRightTarget),
    boundaryRef: mainStageRef,
    ignoreHorizontalScrollers: true,
    fullWidthDrag: true,
    onSwipeLeft: (releaseOffsetX) => {
      if (swipeLeftTarget) {
        navigateToEntry(
          { view: swipeLeftTarget },
          { horizontalDirection: 'left', releaseOffsetX }
        );
      }
    },
    onSwipeRight: (releaseOffsetX) => {
      if (swipeRightTarget) {
        navigateToEntry(
          { view: swipeRightTarget },
          { horizontalDirection: 'right', releaseOffsetX }
        );
      }
    },
    onSwipeCancel: (releaseOffsetX) => {
      if (releaseOffsetX === 0) return;
      const dir: 'left' | 'right' = releaseOffsetX < 0 ? 'left' : 'right';
      const targetView = dir === 'left' ? swipeLeftTarget : swipeRightTarget;
      const stageWidth =
        mainStageRef.current?.clientWidth ||
        (typeof window !== 'undefined' ? window.innerWidth : 400);
      const nextId = ++transitionCounterRef.current;
      setHorizontalSnapBack({
        id: nextId,
        previewEntry: targetView ? { view: targetView } : null,
        direction: dir,
        startOffsetX: releaseOffsetX,
        phase: 'prepare',
        stageWidth,
      });
    },
  });

  return (
    <div className="h-screen w-full flex flex-col bg-[#ECECF1] text-[#111114] dark:bg-[#08080A] dark:text-[#F4F4F7] overflow-hidden">
      {/* Hidden File Pickers */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus,.lrc"
        multiple
        className="hidden"
        onChange={handleFilesSelected}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFilesSelected}
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
      />
      <input
        ref={lyricsPickerRef}
        type="file"
        accept={playbackBridge.isNativeAndroid ? '*/*' : '.lrc,.txt,text/plain'}
        className="hidden"
        onChange={handleLyricsFilePicked}
      />
      <input
        ref={coverPickerRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCustomCoverPicked}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <Sidebar
          activeView={activeView}
          selectedPlaylistId={selectedPlaylistId}
          playlists={playlists}
          allTracks={allLibraryTracks}
          trackCount={tracks.length}
          favoriteCount={favoriteIds.length}
          bookmarkCount={bookmarks.length}
          theme={theme}
          onToggleTheme={() =>
            handleUpdateSettings({
              themePreference: theme === 'dark' ? 'light' : 'dark',
            })
          }
          onSelectView={(v) => {
            navigateToEntry({ view: v });
          }}
          onSelectPlaylist={(plId) => {
            navigateToEntry(
              { view: 'playlists', playlistId: plId },
              { replaceIfSameView: true }
            );
          }}
          onOpenCreatePlaylist={() => {
            setPlaylistCreateTrigger((n) => n + 1);
            navigateToEntry(
              { view: 'playlists', playlistId: null },
              { replaceIfSameView: true }
            );
          }}
        />

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-white dark:bg-[#111115] lg:my-2 lg:mr-2 lg:rounded-2xl lg:border lg:border-black/[0.06] lg:dark:border-white/[0.06] lg:shadow-xs">
          <TopBar
            searchQuery={activeTopBarSearchQuery}
            searchPlaceholder="Filter local tracks, artists, albums, folders..."
            searchSuggestions={searchSuggestions}
            showSearchSuggestions={showSearchSuggestions}
            dismissNonce={searchDismissNonce}
            queueCount={queueTracks.length}
            isQueueOpen={isQueueOpen}
            isScanning={isScanning}
            isNativeAndroid={playbackBridge.isNativeAndroid}
            theme={theme}
            onSearchChange={(q) => {
              if (activeViewRef.current === 'home') {
                setHomeSearchQuery(q);
                return;
              }
              setSearchQuery(q);
              if (
                q.trim() &&
                ['album-detail', 'artist-detail', 'stats', 'eq', 'settings'].includes(
                  activeView
                )
              ) {
                navigateToView('tracks');
              }
            }}
            onSearchSubmit={(q) => {
              if (activeViewRef.current === 'home') {
                setHomeSearchQuery('');
                setSearchDismissNonce((n) => n + 1);
                setSearchQuery(q);
                if (q.trim()) {
                  navigateToView('tracks');
                }
                return;
              }
              setSearchQuery(q);
            }}
            onSelectSuggestion={handleSelectSearchSuggestion}
            onToggleQueue={() => setIsQueueOpen((o) => !o)}
            onRescan={() => void performScan(true)}
            onImportFiles={() => fileInputRef.current?.click()}
            onToggleTheme={() =>
              handleUpdateSettings({
                themePreference: theme === 'dark' ? 'light' : 'dark',
              })
            }
            onNavigateHome={() => navigateToView('home')}
          />

          {statusNotice && (
            <div
              role="status"
              aria-live="polite"
              className="mx-4 sm:mx-8 mt-3 px-4 py-2.5 rounded-xl bg-[#111114] dark:bg-[#1E1E24] border border-white/[0.08] text-white text-xs flex items-center justify-between gap-2.5 shrink-0 shadow-lg"
            >
              <span className="flex-1 min-w-0">{statusNotice}</span>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                className="text-zinc-400 hover:text-white font-medium shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {(() => {
            const renderNavEntry = (entry: NavEntry, interactive: boolean) => {
              const entryView = entry.view;
              const entryAlbum =
                entryView === 'album-detail'
                  ? albums.find((a) => a.id === entry.albumId) ?? null
                  : null;
              const entryAlbumTracks = entryAlbum
                ? tracks.filter((t) => t.albumId === entryAlbum.id)
                : [];
              const entryArtistName =
                entryView === 'artist-detail' ? entry.artistName ?? null : null;
              const entryArtistAlbums = entryArtistName
                ? albums.filter((a) =>
                    tracks.some(
                      (t) => t.artist === entryArtistName && t.albumId === a.id
                    )
                  )
                : [];
              const entryArtistTracks = entryArtistName
                ? tracks.filter((t) => t.artist === entryArtistName)
                : [];
              const entryFolderPath =
                entryView === 'folders' ? entry.folderPath ?? null : null;
              const entryPlaylistId =
                entryView === 'playlists' ? entry.playlistId ?? null : null;

              return (
                <>
                  {entryView === 'home' && (
                    <HomeDashboardView
                      tracks={tracks}
                      allTracks={allLibraryTracks}
                      albums={albums}
                      artists={artists}
                      folders={folders}
                      pinnedFolders={pinnedFolders}
                      playlists={playlists}
                      smartPlaylists={evaluatedSmartPlaylists}
                      recentlyPlayed={recentlyPlayedTracks}
                      mostPlayed={mostPlayedTracks}
                      bookmarkCount={bookmarks.length}
                      totalPlaysCount={listeningStats.totalQualifiedPlays}
                      currentTrack={currentTrack}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      isScanning={isScanning}
                      scanError={scanError}
                      permissionStatus={permissionStatus}
                      isNativeAndroid={playbackBridge.isNativeAndroid}
                      onRequestPermissions={() => void handleRequestPermissions()}
                      onOpenSettings={() => void playbackBridge.openSettings()}
                      onRescan={() => void performScan(true)}
                      onImportFiles={() => fileInputRef.current?.click()}
                      onImportFolder={() => folderInputRef.current?.click()}
                      onPlayTrack={(id, qIds) => void handlePlayTrack(id, qIds)}
                      onTogglePlayPause={() => void handleTogglePlayPause()}
                      onShuffleAll={() => void handleShuffleAll()}
                      onOpenAlbum={handleOpenAlbum}
                      onPlayAlbum={(albumId) => {
                        const album = albums.find((a) => a.id === albumId);
                        if (album && album.trackIds.length > 0) {
                          void handlePlayTrack(album.trackIds[0], album.trackIds);
                        }
                      }}
                      onOpenNowPlaying={handleOpenNowPlaying}
                      onNavigateView={navigateToView}
                      onSelectPlaylist={(plId) => {
                        navigateToEntry(
                          { view: 'playlists', playlistId: plId },
                          { replaceIfSameView: true }
                        );
                      }}
                      onSelectSmartPlaylist={(spId: SmartPlaylistId) => {
                        navigateToEntry(
                          { view: 'playlists', playlistId: spId },
                          { replaceIfSameView: true }
                        );
                      }}
                      onOpenFolderInTracks={handleOpenFolderInTracks}
                      onOpenWrapped={() => setWrappedOpen(true)}
                    />
                  )}

                  {entryView === 'tracks' && (
                    <TrackListView
                      title="Tracks"
                      activeView={entryView}
                      libraryCounts={libraryCounts}
                      onSelectView={handleSelectView}
                      tracks={filteredAndSortedTracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      favoriteIds={favoriteIds}
                      playlists={playlists}
                      sortField={sortField}
                      sortDirection={sortDirection}
                      scrollContainerRef={interactive ? mainScrollRef : undefined}
                      onChangeSort={handleChangeSort}
                      onPlayTrack={handlePlayTrackVoid}
                      onTogglePlayPause={handleTogglePlayPauseVoid}
                      onToggleFavorite={handleToggleFavorite}
                      onPlayNext={handlePlayNextVoid}
                      onAddToQueue={handleAddToQueueVoid}
                      onAddMultipleToQueue={handleAddMultipleToQueueVoid}
                      onAddTrackToPlaylist={handleAddTrackToPlaylist}
                      onAddMultipleToPlaylist={handleAddMultipleToPlaylist}
                      onOpenAlbum={handleOpenAlbum}
                      onOpenArtist={handleOpenArtist}
                      onShowTrackDetails={setDetailsTrack}
                      onShareTrack={handleShareTrackVoid}
                      onSelectCustomCover={handleSelectCustomCoverForTrack}
                      onAssociateLyricsFile={handleAssociateLyricsFile}
                      onEditTrackTags={(track) => setTagEditorTracks([track])}
                      onBatchEditTags={(selected) => setTagEditorTracks(selected)}
                      onOpenDuplicateFinder={handleOpenDuplicateFinder}
                      filterState={filters}
                      filterFacets={filterFacets}
                      activeFilterCount={activeFilterCount}
                      totalUnfilteredCount={tracks.length}
                      onChangeFilters={setFilters}
                      onClearFilters={() => setFilters(DEFAULT_LIBRARY_FILTERS)}
                      highlightedTrackId={
                        interactive ? highlightedTrackState?.id ?? null : null
                      }
                      highlightNonce={
                        interactive ? highlightedTrackState?.nonce ?? 0 : 0
                      }
                      emptyMessage={
                        tracks.length === 0
                          ? 'Your local library is empty. Import audio files or scan your device storage.'
                          : activeFilterCount > 0
                          ? 'No tracks match your active filters.'
                          : 'No tracks match your search query.'
                      }
                    />
                  )}

                  {entryView === 'albums' && (
                    <AlbumsGridView
                      albums={filteredAlbums}
                      activeView={entryView}
                      libraryCounts={libraryCounts}
                      onSelectView={handleSelectView}
                      onOpenAlbum={handleOpenAlbum}
                      onPlayAlbum={(albumId) => {
                        const album = albums.find((a) => a.id === albumId);
                        if (album && album.trackIds.length > 0) {
                          void handlePlayTrack(album.trackIds[0], album.trackIds);
                        }
                      }}
                    />
                  )}

                  {entryView === 'album-detail' && entryAlbum && (
                    <AlbumDetailView
                      album={entryAlbum}
                      tracks={entryAlbumTracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      favoriteIds={favoriteIds}
                      onBack={() => void handleDismissTopOverlay()}
                      onPlayTracks={(startId, qIds, shuf) =>
                        void handlePlayTrack(startId, qIds, shuf)
                      }
                      onTogglePlayPause={() => void handleTogglePlayPause()}
                      onToggleFavorite={handleToggleFavorite}
                      onAddToQueue={(id) => void handleAddToQueue(id)}
                      onOpenArtist={handleOpenArtist}
                      onSelectCustomAlbumCover={handleSelectCustomCoverForAlbum}
                    />
                  )}

                  {entryView === 'artists' && (
                    <ArtistsGridView
                      artists={filteredArtists}
                      activeView={entryView}
                      libraryCounts={libraryCounts}
                      onSelectView={handleSelectView}
                      onOpenArtist={handleOpenArtist}
                    />
                  )}

                  {entryView === 'artist-detail' && entryArtistName && (
                    <ArtistDetailView
                      artistName={entryArtistName}
                      albums={entryArtistAlbums}
                      tracks={entryArtistTracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      onBack={() => void handleDismissTopOverlay()}
                      onOpenAlbum={handleOpenAlbum}
                      onPlayTrack={(id, qIds) => void handlePlayTrack(id, qIds)}
                      onTogglePlayPause={() => void handleTogglePlayPause()}
                    />
                  )}

                  {entryView === 'folders' && (
                    <FoldersView
                      folders={filteredFolders}
                      tracks={tracks}
                      pinnedFolders={pinnedFolders}
                      selectedFolderPath={entryFolderPath}
                      activeView={entryView}
                      libraryCounts={libraryCounts}
                      onSelectView={handleSelectView}
                      onSelectFolder={handleOpenFolder}
                      onBackToAllFolders={() => void handleDismissTopOverlay()}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      onPlayTrack={(id, qIds) => void handlePlayTrack(id, qIds)}
                      onTogglePlayPause={() => void handleTogglePlayPause()}
                      onTogglePinFolder={handleTogglePinFolder}
                      onFilterByFolder={handleOpenFolderInTracks}
                    />
                  )}

                  {entryView === 'playlists' && (
                    <PlaylistsView
                      playlists={playlists}
                      smartPlaylists={evaluatedSmartPlaylists}
                      selectedPlaylistId={entryPlaylistId}
                      allTracks={allLibraryTracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      createTrigger={interactive ? playlistCreateTrigger : 0}
                      onSelectPlaylist={handleSelectPlaylistInView}
                      onCreatePlaylist={handleCreatePlaylist}
                      onRenamePlaylist={handleRenamePlaylist}
                      onDeletePlaylist={handleDeletePlaylist}
                      onAddTrackToPlaylist={handleAddTrackToPlaylist}
                      onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                      onMovePlaylistTrack={handleMovePlaylistTrack}
                      onPlayPlaylist={(ids, shuf) => {
                        if (ids.length > 0) {
                          void handlePlayTrack(ids[0], ids, shuf);
                        }
                      }}
                      onPlayTrack={(id, qIds) => void handlePlayTrack(id, qIds)}
                    />
                  )}

                  {entryView === 'favorites' && (
                    <TrackListView
                      title="Favorites"
                      subtitle="Saved offline tracks"
                      activeView={entryView}
                      libraryCounts={libraryCounts}
                      onSelectView={handleSelectView}
                      tracks={favoriteTracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      favoriteIds={favoriteIds}
                      playlists={playlists}
                      sortField={sortField}
                      sortDirection={sortDirection}
                      scrollContainerRef={interactive ? mainScrollRef : undefined}
                      onChangeSort={handleChangeSort}
                      onPlayTrack={handlePlayTrackVoid}
                      onTogglePlayPause={handleTogglePlayPauseVoid}
                      onToggleFavorite={handleToggleFavorite}
                      onPlayNext={handlePlayNextVoid}
                      onAddToQueue={handleAddToQueueVoid}
                      onAddMultipleToQueue={handleAddMultipleToQueueVoid}
                      onAddTrackToPlaylist={handleAddTrackToPlaylist}
                      onAddMultipleToPlaylist={handleAddMultipleToPlaylist}
                      onOpenAlbum={handleOpenAlbum}
                      onOpenArtist={handleOpenArtist}
                      onShowTrackDetails={setDetailsTrack}
                      onShareTrack={handleShareTrackVoid}
                      onSelectCustomCover={handleSelectCustomCoverForTrack}
                      onAssociateLyricsFile={handleAssociateLyricsFile}
                      onEditTrackTags={(track) => setTagEditorTracks([track])}
                      onBatchEditTags={(selected) => setTagEditorTracks(selected)}
                      emptyMessage="No favorite tracks yet. Tap the heart icon on any track to save it here."
                    />
                  )}

                  {entryView === 'bookmarks' && (
                    <BookmarksView
                      bookmarks={bookmarks}
                      tracks={tracks}
                      searchQuery={searchQuery}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      onPlayBookmark={handlePlayBookmark}
                      onUpdateBookmark={handleUpdateBookmark}
                      onDeleteBookmark={handleDeleteBookmark}
                      onNavigateTracks={() => navigateToView('tracks')}
                    />
                  )}

                  {entryView === 'stats' && (
                    <ListeningStatsView
                      stats={listeningStats}
                      activeSession={sessionTrackerRef.current.getActiveSession()}
                      tracks={tracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      onPlayTrack={(id, qIds) => void handlePlayTrack(id, qIds)}
                      onOpenAlbum={handleOpenAlbum}
                      onOpenArtist={handleOpenArtist}
                      onResetStats={handleResetListeningStats}
                      onNavigateTracks={() => navigateToView('tracks')}
                      onOpenWrapped={() => setWrappedOpen(true)}
                    />
                  )}

                  {entryView === 'eq' && (
                    <StudioEqView
                      effects={effects}
                      isPlaying={isPlaying}
                      currentTrack={currentTrack}
                      onToggleEnabled={(en) => void handleToggleEqEnabled(en)}
                      onChangeBand={(idx, mb) => void handleChangeEqBand(idx, mb)}
                      onApplyPreset={(gains) => void handleApplyEqPreset(gains)}
                      onChangeBassBoost={(s) => void handleChangeBassBoost(s)}
                      onChangeVirtualizer={(s) => void handleChangeVirtualizer(s)}
                    />
                  )}

                  {entryView === 'settings' && (
                    <SettingsView
                      settings={settings}
                      sortField={sortField}
                      sortDirection={sortDirection}
                      effects={effects}
                      detectedFolders={allDetectedFolders}
                      pinnedFoldersCount={pinnedFolders.length}
                      hiddenTrackCount={hiddenTrackIds.length}
                      isNativeAndroid={playbackBridge.isNativeAndroid}
                      isScanning={isScanning}
                      storageStats={storageStats}
                      backupError={backupError}
                      pendingBackupPreview={
                        pendingBackup
                          ? {
                              filename: pendingBackup.filename,
                              preview: pendingBackup.preview,
                            }
                          : null
                      }
                      onUpdateSettings={handleUpdateSettings}
                      onChangeDefaultSort={(field, dir) => {
                        setSortField(field);
                        setSortDirection(dir);
                      }}
                      onRescanLibrary={() => void performScan(true)}
                      onRefreshMetadata={() => void handleRefreshMetadata()}
                      onOpenDuplicateFinder={handleOpenDuplicateFinder}
                      onRestoreHiddenTracks={handleRestoreHiddenTracks}
                      onExportBackup={handleExportBackup}
                      onImportBackupFile={handleImportBackupFile}
                      onConfirmRestoreBackup={handleConfirmRestoreBackup}
                      onCancelRestoreBackup={() => setPendingBackup(null)}
                      onClearArtworkCache={() => void handleClearArtworkCache()}
                      onClearCustomLyrics={() => void handleClearAllCustomLyrics()}
                      onClearWebLibrary={() => void handleClearWebLibrary()}
                      onOpenEffects={() => navigateToView('eq')}
                    />
                  )}
                </>
              );
            };

            const isRevealingPrevious = Boolean(
              previousNavEntry &&
                (pageSwipe.dragOffsetPx > 0 || pageSwipe.isClosing)
            );
            const revealScale =
              0.965 + 0.035 * Math.min(1, pageSwipe.dragOffsetPx / 260);
            const revealOpacity =
              0.62 + 0.38 * Math.min(1, pageSwipe.dragOffsetPx / 180);

            const stageW =
              horizontalTransition?.stageWidth ||
              horizontalSnapBack?.stageWidth ||
              mainStageRef.current?.clientWidth ||
              (typeof window !== 'undefined' ? window.innerWidth : 400);

            const horizontalDragX = !isRevealingPrevious
              ? horizontalPageSwipe.dragOffsetX
              : 0;
            const dragPreviewView =
              horizontalPageSwipe.isDragging && horizontalDragX !== 0
                ? horizontalDragX < 0
                  ? swipeLeftTarget
                  : swipeRightTarget
                : null;
            const dragPreviewEntry: NavEntry | null = dragPreviewView
              ? { view: dragPreviewView }
              : null;

            const currentSlotKey = `stage-pane-${navState.current.view}`;
            const outgoingSlotKey = horizontalTransition
              ? `stage-pane-${horizontalTransition.outgoingEntry.view}`
              : null;
            const previewEntry = horizontalSnapBack
              ? horizontalSnapBack.previewEntry
              : dragPreviewEntry;
            const previewSlotKey = previewEntry
              ? `stage-pane-${previewEntry.view}`
              : null;

            const horizontalEasing = `${HORIZONTAL_TRANSITION_DURATION_MS}ms ${HORIZONTAL_TRANSITION_EASING}`;

            let currentTransform = 'translate3d(0, 0, 0)';
            let currentTransition = 'none';
            let currentOpacity = 1;
            let currentShadow = false;

            if (isRevealingPrevious) {
              currentTransform = `translate3d(0, ${pageSwipe.dragOffsetPx}px, 0)`;
              currentTransition =
                pageSwipe.isDragging || pageSwipe.suppressTransition
                  ? 'none'
                  : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
            } else if (horizontalPageSwipe.isDragging && horizontalDragX !== 0) {
              currentTransform = `translate3d(${horizontalDragX}px, 0, 0)`;
              currentTransition = 'none';
            } else if (horizontalSnapBack) {
              if (horizontalSnapBack.phase === 'prepare') {
                currentTransform = `translate3d(${horizontalSnapBack.startOffsetX}px, 0, 0)`;
                currentTransition = 'none';
              } else {
                currentTransform = 'translate3d(0, 0, 0)';
                currentTransition = `transform ${horizontalEasing}`;
              }
            } else if (horizontalTransition) {
              const offsetIn =
                horizontalTransition.direction === 'left'
                  ? horizontalTransition.startOffsetX + horizontalTransition.stageWidth
                  : horizontalTransition.startOffsetX - horizontalTransition.stageWidth;
              if (horizontalTransition.phase === 'prepare') {
                currentTransform = `translate3d(${offsetIn}px, 0, 0)`;
                currentTransition = 'none';
                currentShadow = true;
              } else {
                currentTransform = 'translate3d(0, 0, 0)';
                currentTransition = `transform ${horizontalEasing}`;
                currentShadow = true;
              }
            }

            let outgoingTransform = 'translate3d(0, 0, 0)';
            let outgoingTransition = 'none';
            let outgoingOpacity = 1;
            if (horizontalTransition) {
              const targetOut =
                horizontalTransition.direction === 'left' ? -stageW : stageW;
              if (horizontalTransition.phase === 'prepare') {
                outgoingTransform = `translate3d(${horizontalTransition.startOffsetX}px, 0, 0)`;
                outgoingTransition = 'none';
                outgoingOpacity = 1;
              } else {
                outgoingTransform = `translate3d(${targetOut}px, 0, 0)`;
                outgoingTransition = `transform ${horizontalEasing}, opacity ${horizontalEasing}`;
                outgoingOpacity = 0.88;
              }
            }

            let previewTransform = `translate3d(${stageW}px, 0, 0)`;
            let previewTransition = 'none';
            let previewOpacity = 1;
            if (horizontalSnapBack && previewEntry) {
              const hiddenPos =
                horizontalSnapBack.direction === 'left' ? stageW : -stageW;
              const startPos =
                horizontalSnapBack.direction === 'left'
                  ? horizontalSnapBack.startOffsetX + stageW
                  : horizontalSnapBack.startOffsetX - stageW;
              if (horizontalSnapBack.phase === 'prepare') {
                previewTransform = `translate3d(${startPos}px, 0, 0)`;
                previewTransition = 'none';
              } else {
                previewTransform = `translate3d(${hiddenPos}px, 0, 0)`;
                previewTransition = `transform ${horizontalEasing}, opacity ${horizontalEasing}`;
                previewOpacity = 0.9;
              }
            } else if (previewEntry && horizontalPageSwipe.isDragging) {
              const pos =
                horizontalDragX < 0
                  ? horizontalDragX + stageW
                  : horizontalDragX - stageW;
              previewTransform = `translate3d(${pos}px, 0, 0)`;
              previewTransition = 'none';
            }

            const isHorizontalBusy = Boolean(
              horizontalPageSwipe.isDragging ||
                horizontalTransition ||
                horizontalSnapBack
            );

            const bindPrimaryScrollRef = (el: HTMLElement | null) => {
              mainScrollRef.current = el;
            };

            const restorePaneScroll = (
              el: HTMLElement | null,
              entry: NavEntry
            ) => {
              if (!el) return;
              const scrollKey = getNavEntryScrollKey(entry);
              if (el.dataset.restoredScrollKey !== scrollKey) {
                el.dataset.restoredScrollKey = scrollKey;
                const saved = scrollPositionsRef.current[scrollKey] ?? 0;
                if (el.scrollTop !== saved) {
                  el.scrollTop = saved;
                }
              }
            };

            const handlePaneScrollPosition = (
              entry: NavEntry,
              scrollTop: number
            ) => {
              scrollPositionsRef.current[getNavEntryScrollKey(entry)] = scrollTop;
            };

            const renderPaneLayer = (opts: {
              slotKey: string;
              entry: NavEntry;
              interactive: boolean;
              zClass: string;
              transform: string;
              transition: string;
              opacity?: number;
              shadow?: boolean;
              testId?: string;
            }) => (
              <MainScrollPane
                key={opts.slotKey}
                entry={opts.entry}
                interactive={opts.interactive}
                paused={Boolean(
                  pageSwipe.isDragging ||
                    pageSwipe.isClosing ||
                    isHorizontalBusy
                )}
                activeView={activeView}
                selectedFolderPath={selectedFolderPath}
                canGoBack={Boolean(previousNavEntry)}
                bindPrimaryRef={bindPrimaryScrollRef}
                restoreScroll={restorePaneScroll}
                onScrollPosition={handlePaneScrollPosition}
                testId={opts.testId}
                style={{
                  transform: opts.transform,
                  transition: opts.transition,
                  opacity: opts.opacity,
                  willChange:
                    pageSwipe.isDragging ||
                    pageSwipe.isClosing ||
                    isHorizontalBusy
                      ? 'transform, opacity'
                      : 'auto',
                }}
                className={`absolute inset-0 ${opts.zClass} h-full overflow-y-auto overscroll-contain touch-pan-y pb-40 lg:pb-8 bg-white dark:bg-[#111115] ${
                  !opts.interactive ? 'pointer-events-none select-none' : ''
                } ${
                  pageSwipe.isDragging || horizontalPageSwipe.isDragging
                    ? 'select-none'
                    : ''
                } ${
                  opts.shadow
                    ? 'shadow-[0_0_32px_rgba(0,0,0,0.16)] dark:shadow-[0_0_36px_rgba(0,0,0,0.55)]'
                    : ''
                } ${
                  opts.interactive && isRevealingPrevious
                    ? 'rounded-t-2xl shadow-[0_-12px_36px_rgba(0,0,0,0.22)] ring-1 ring-black/[0.06] dark:ring-white/[0.08]'
                    : ''
                }`}
              >
                {opts.interactive &&
                  pageSwipe.dragOffsetPx > 12 &&
                  previousNavEntry && (
                    <div
                      data-testid="swipe-back-indicator"
                      aria-hidden="true"
                      className="pointer-events-none sticky top-2 z-30 flex justify-end pr-4 sm:justify-center sm:pr-0 -mb-9"
                    >
                      <span
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-md backdrop-blur-md transition-colors ${
                          pageSwipe.isReady
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                            : 'bg-black/75 text-white border border-white/10'
                        }`}
                      >
                        <ArrowUp className="w-3 h-3 rotate-180" />
                        <span>
                          {pageSwipe.isReady
                            ? `Release for ${getNavEntryLabel(previousNavEntry)}`
                            : `Pull to return to ${getNavEntryLabel(previousNavEntry)}`}
                        </span>
                      </span>
                    </div>
                  )}
                {renderNavEntry(opts.entry, opts.interactive)}
              </MainScrollPane>
            );

            // Render layers in stable DOM order by key when outgoing/preview shares a view slot with drag -> commit
            const currentNode = renderPaneLayer({
              slotKey: currentSlotKey,
              entry: navState.current,
              interactive: true,
              zClass: horizontalTransition ? 'z-20' : 'z-10',
              transform: currentTransform,
              transition: currentTransition,
              opacity: currentOpacity,
              shadow: currentShadow,
            });

            const outgoingNode =
              horizontalTransition &&
              outgoingSlotKey &&
              outgoingSlotKey !== currentSlotKey
                ? renderPaneLayer({
                    slotKey: outgoingSlotKey,
                    entry: horizontalTransition.outgoingEntry,
                    interactive: false,
                    zClass: 'z-10',
                    transform: outgoingTransform,
                    transition: outgoingTransition,
                    opacity: outgoingOpacity,
                    testId: 'swipe-outgoing-screen',
                  })
                : null;

            const previewNode =
              !horizontalTransition &&
              previewEntry &&
              previewSlotKey &&
              previewSlotKey !== currentSlotKey
                ? renderPaneLayer({
                    slotKey: previewSlotKey,
                    entry: previewEntry,
                    interactive: false,
                    zClass: 'z-20',
                    transform: previewTransform,
                    transition: previewTransition,
                    opacity: previewOpacity,
                    shadow: true,
                    testId: 'swipe-preview-screen',
                  })
                : null;

            return (
              <div
                ref={mainStageRef}
                data-horizontal-transitioning={
                  horizontalTransition || horizontalSnapBack ? 'true' : 'false'
                }
                onPointerDown={(e) => {
                  pageSwipe.bindSwipeHandlers.onPointerDown(e);
                  horizontalPageSwipe.bindHorizontalSwipeHandlers.onPointerDown(e);
                }}
                onPointerMove={(e) => {
                  pageSwipe.bindSwipeHandlers.onPointerMove(e);
                  horizontalPageSwipe.bindHorizontalSwipeHandlers.onPointerMove(e);
                }}
                onPointerUp={(e) => {
                  pageSwipe.bindSwipeHandlers.onPointerUp(e);
                  horizontalPageSwipe.bindHorizontalSwipeHandlers.onPointerUp(e);
                }}
                onPointerCancel={(e) => {
                  pageSwipe.bindSwipeHandlers.onPointerCancel(e);
                  horizontalPageSwipe.bindHorizontalSwipeHandlers.onPointerCancel(e);
                }}
                className="relative flex-1 min-h-0 overflow-hidden"
              >
                {isRevealingPrevious && previousNavEntry && (
                  <div
                    data-testid="swipe-previous-screen"
                    aria-hidden="true"
                    inert
                    className="absolute inset-0 z-0 pointer-events-none select-none overflow-hidden bg-white dark:bg-[#111115]"
                    style={{
                      transform: `scale(${revealScale})`,
                      opacity: revealOpacity,
                      transition: pageSwipe.isDragging
                        ? 'none'
                        : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
                    }}
                  >
                    <div className="pb-40 lg:pb-8">
                      {renderNavEntry(previousNavEntry, false)}
                    </div>
                  </div>
                )}

                {outgoingNode}
                {currentNode}
                {previewNode}
              </div>
            );
          })()}
        </div>

        <QueuePanel
          queueTracks={queueTracks}
          savedQueues={savedQueues}
          activeQueueId={activeQueueId}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          isOpenMobile={isQueueOpen}
          onCloseMobile={handleCloseQueue}
          onSwitchQueue={handleSwitchQueue}
          onCreateQueue={handleCreateQueue}
          onRenameQueue={handleRenameQueue}
          onDeleteQueue={handleDeleteQueue}
          onPlayTrack={handlePlayTrackVoid}
          onTogglePlayPause={handleTogglePlayPauseVoid}
          onMoveItem={handleMoveQueueItemVoid}
          onRemoveItem={handleRemoveQueueItemVoid}
          onClearQueue={handleClearQueueVoid}
        />
      </div>

      <PlayerBar
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeatMode={repeatMode}
        isFavorite={currentTrack ? favoriteIds.includes(currentTrack.id) : false}
        isQueueOpen={isQueueOpen}
        activeView={activeView}
        isNativeAndroid={playbackBridge.isNativeAndroid}
        onOpenNowPlaying={handleOpenNowPlaying}
        onTogglePlayPause={handleTogglePlayPauseVoid}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={handleCycleRepeatVoid}
        onToggleFavorite={handleToggleCurrentFavorite}
        onToggleQueue={handleToggleQueue}
        onSelectView={handleSelectView}
      />

      <NowPlayingModal
        isOpen={nowPlayingOpen}
        track={currentTrack}
        rawLyrics={rawLyrics}
        hasCustomLyrics={
          currentTrack ? customLyricsTrackIds.includes(currentTrack.id) : false
        }
        syncedLyricsEnabled={settings.syncedLyricsEnabled}
        lyricsAutoScroll={settings.lyricsAutoScroll}
        lyricsTextSize={settings.lyricsTextSize}
        isPlaying={isPlaying}
        shuffle={shuffle}
        repeatMode={repeatMode}
        playbackSpeed={playbackSpeed}
        sleepTimerEndAtMs={sleepTimerEndAtMs}
        isFavorite={currentTrack ? favoriteIds.includes(currentTrack.id) : false}
        queueTracks={queueTracks}
        bookmarksForTrack={
          currentTrack
            ? bookmarks.filter((b) => b.trackId === currentTrack.id)
            : []
        }
        replayGainSettings={settings.replayGain}
        onClose={handleCloseNowPlaying}
        onTogglePlayPause={handleTogglePlayPauseVoid}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={handleCycleRepeatVoid}
        onToggleFavorite={handleToggleCurrentFavorite}
        onChangeSpeed={handleChangeSpeed}
        onSetSleepTimer={handleSetSleepTimer}
        onPlayQueueTrack={handlePlayTrackVoid}
        onOpenEq={handleOpenEq}
        onShowDetails={setDetailsTrack}
        onShareTrack={handleShareTrackVoid}
        onAssociateLyricsFile={handleAssociateLyricsFile}
        onClearCustomLyrics={handleClearTrackCustomLyricsVoid}
        onSelectCustomCover={handleSelectCustomCoverForTrack}
        onCreateBookmark={handleCreateBookmark}
        onJumpToBookmark={handlePlayBookmark}
        onDeleteBookmark={handleDeleteBookmark}
        onOpenAllBookmarks={() => {
          setNowPlayingOpen(false);
          navigateToView('bookmarks');
        }}
      />

      <TrackDetailsModal
        track={resolvedDetailsTrack}
        playCount={
          resolvedDetailsTrack ? playCounts[resolvedDetailsTrack.id] ?? 0 : 0
        }
        onClose={() => setDetailsTrack(null)}
        onShare={handleShareTrackVoid}
        onSelectCustomCover={handleSelectCustomCoverForTrack}
        onAssociateLyricsFile={handleAssociateLyricsFile}
        onEditTags={(track) => {
          setDetailsTrack(null);
          setTagEditorTracks([track]);
        }}
      />

      <CadenceWrappedModal
        isOpen={wrappedOpen}
        onClose={() => setWrappedOpen(false)}
        stats={listeningStats}
        tracks={tracks}
        accentHex={resolvedActivePalette.accentHex}
        onPlayTrack={(trackId, qIds) => void handlePlayTrack(trackId, qIds)}
      />

      <TagEditorModal
        tracks={tagEditorTracks}
        onClose={() => setTagEditorTracks([])}
        onSave={handleSaveTrackTags}
      />

      <DuplicateFinderModal
        isOpen={duplicateModalOpen}
        tracks={tracks}
        scanResult={duplicateScanResult}
        isScanning={isDuplicateScanning}
        progress={duplicateProgress}
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        onStartScan={() => void handleRunDuplicateScan()}
        onAuditionTrack={(trackId) => {
          if (trackId === currentTrackId) {
            void handleTogglePlayPause();
          } else {
            void handlePlayTrack(trackId, [trackId]);
          }
        }}
        onHideTracks={handleHideDuplicateTracks}
        onDeleteTracksPermanently={handleDeleteDuplicateTracksPermanently}
        onClose={() => setDuplicateModalOpen(false)}
      />
    </div>
  );
}
