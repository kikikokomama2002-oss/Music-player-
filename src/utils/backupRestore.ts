import type {
  AppSettings,
  BackupRestoreMode,
  BackupRestorePreview,
  BackupTrackRef,
  BackupValidationResult,
  CadenceBackupV1,
  ListeningStatsState,
  PlaybackBookmark,
  Playlist,
  SavedQueue,
  SmartPlaylistSettings,
  SortDirection,
  SortField,
  Track,
} from '../types/music';
import {
  DEFAULT_SMART_PLAYLIST_SETTINGS,
  sanitizeSmartPlaylistSettings,
} from './smartPlaylists';
import { createDefaultQueue, createInitialQueues } from './queueManager';
import { mergeBookmarks, sanitizeBookmarks } from './bookmarks';
import { sanitizeHeadsetConfig } from './headsetControls';
import {
  EMPTY_LISTENING_STATS,
  mergeListeningStatsStates,
  sanitizeListeningStatsState,
} from './listeningStats';
import { sanitizeReplayGainSettings } from './replayGain';
import { sanitizeAccentSettings } from './accentTheme';

export const CADENCE_BACKUP_VERSION = 1;

export interface BackupAppStateInput {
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
  tracks: Track[];
}

export interface BackupRestoreTargetState {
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
}

function buildTrackCatalogRefs(state: BackupAppStateInput): Record<string, BackupTrackRef> {
  const referencedIds = new Set<string>([
    ...state.favoriteIds,
    ...state.recentIds,
    ...state.hiddenTrackIds,
    ...Object.keys(state.playCounts),
    ...Object.keys(state.lastPlayedAt),
    ...state.playlists.flatMap((p) => p.trackIds),
    ...(state.bookmarks ?? []).map((b) => b.trackId),
    ...(state.listeningStats?.events ?? []).map((e) => e.trackId),
    ...state.savedQueues.flatMap((q) => {
      const ids = [...q.trackIds];
      if (q.currentTrackId) ids.push(q.currentTrackId);
      return ids;
    }),
  ]);

  const trackMap = new Map(state.tracks.map((t) => [t.id, t]));
  const refs: Record<string, BackupTrackRef> = {};
  for (const id of referencedIds) {
    const t = trackMap.get(id);
    if (t) {
      refs[id] = {
        id: t.id,
        filePath: t.filePath,
        title: t.title,
        artist: t.artist,
        album: t.album,
        durationSec: t.durationSec,
      };
    }
  }
  return refs;
}

export function buildBackupPayload(state: BackupAppStateInput): CadenceBackupV1 {
  return {
    schemaVersion: CADENCE_BACKUP_VERSION,
    appName: 'Cadence Studio',
    exportedAt: new Date().toISOString(),
    playlists: state.playlists.map((p) => ({
      ...p,
      trackIds: [...p.trackIds],
    })),
    favoriteIds: [...state.favoriteIds],
    recentIds: [...state.recentIds],
    playCounts: { ...state.playCounts },
    lastPlayedAt: { ...state.lastPlayedAt },
    savedQueues: state.savedQueues.map((q) => ({
      ...q,
      trackIds: [...q.trackIds],
    })),
    activeQueueId: state.activeQueueId,
    pinnedFolders: [...state.pinnedFolders],
    hiddenTrackIds: [...state.hiddenTrackIds],
    smartPlaylistSettings: sanitizeSmartPlaylistSettings(state.smartPlaylistSettings),
    settings: {
      ...state.settings,
      excludedFolders: [...(state.settings.excludedFolders ?? [])],
    },
    sortField: state.sortField,
    sortDirection: state.sortDirection,
    bookmarks: (state.bookmarks ?? []).map((b) => ({ ...b })),
    listeningStats: state.listeningStats
      ? {
          ...state.listeningStats,
          events: state.listeningStats.events.map((e) => ({ ...e })),
        }
      : { ...EMPTY_LISTENING_STATS, events: [] },
    trackCatalogRefs: buildTrackCatalogRefs(state),
  };
}

export function validateAndParseBackup(rawJson: string): BackupValidationResult {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      error: 'Selected file is not valid JSON.',
      warnings,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      error: 'Backup payload must be a JSON object.',
      warnings,
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== CADENCE_BACKUP_VERSION) {
    return {
      valid: false,
      error: `Unsupported backup schema version: ${String(obj.schemaVersion ?? 'missing')}. Expected version ${CADENCE_BACKUP_VERSION}.`,
      warnings,
    };
  }

  if (obj.appName !== undefined && obj.appName !== 'Cadence Studio') {
    return {
      valid: false,
      error: 'This JSON file does not belong to Cadence Studio.',
      warnings,
    };
  }

  if (!Array.isArray(obj.playlists)) {
    return {
      valid: false,
      error: 'Backup file is missing a valid playlists array.',
      warnings,
    };
  }

  const validSortFields = new Set<SortField>([
    'title',
    'artist',
    'album',
    'duration',
    'dateAdded',
  ]);
  const validSortDirs = new Set<SortDirection>(['asc', 'desc']);

  const playlists: Playlist[] = [];
  for (const item of obj.playlists) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || typeof p.name !== 'string') continue;
    playlists.push({
      id: p.id,
      name: p.name.trim() || 'Untitled Playlist',
      description: typeof p.description === 'string' ? p.description : '',
      trackIds: Array.isArray(p.trackIds)
        ? p.trackIds.filter((tid): tid is string => typeof tid === 'string')
        : [],
      createdAt:
        typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      updatedAt:
        typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
    });
  }

  const favoriteIds = Array.isArray(obj.favoriteIds)
    ? obj.favoriteIds.filter((id): id is string => typeof id === 'string')
    : [];
  const recentIds = Array.isArray(obj.recentIds)
    ? obj.recentIds.filter((id): id is string => typeof id === 'string')
    : [];
  const pinnedFolders = Array.isArray(obj.pinnedFolders)
    ? obj.pinnedFolders.filter((p): p is string => typeof p === 'string')
    : [];
  const hiddenTrackIds = Array.isArray(obj.hiddenTrackIds)
    ? obj.hiddenTrackIds.filter((id): id is string => typeof id === 'string')
    : [];

  const sanitizeNumRecord = (raw: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = v;
      }
    }
    return out;
  };

  const playCounts = sanitizeNumRecord(obj.playCounts);
  const lastPlayedAt = sanitizeNumRecord(obj.lastPlayedAt);

  const rawQueues = Array.isArray(obj.savedQueues)
    ? obj.savedQueues
        .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
        .map((q, idx) =>
          createDefaultQueue({
            id: typeof q.id === 'string' ? q.id : `queue-restored-${idx + 1}`,
            name: typeof q.name === 'string' ? q.name : `Queue ${idx + 1}`,
            trackIds: Array.isArray(q.trackIds)
              ? q.trackIds.filter((id): id is string => typeof id === 'string')
              : [],
            currentTrackId:
              typeof q.currentTrackId === 'string' ? q.currentTrackId : null,
            positionSec: typeof q.positionSec === 'number' ? q.positionSec : 0,
            shuffle: Boolean(q.shuffle),
            repeatMode:
              q.repeatMode === 'all' || q.repeatMode === 'one' ? q.repeatMode : 'off',
            createdAt: typeof q.createdAt === 'string' ? q.createdAt : undefined,
            updatedAt: typeof q.updatedAt === 'string' ? q.updatedAt : undefined,
          })
        )
    : [];

  const { queues: savedQueues, activeQueueId: defaultActiveId } = createInitialQueues(rawQueues);
  const activeQueueId =
    typeof obj.activeQueueId === 'string' &&
    savedQueues.some((q) => q.id === obj.activeQueueId)
      ? obj.activeQueueId
      : defaultActiveId;

  if (!Array.isArray(obj.savedQueues)) {
    warnings.push('Saved queues were absent in backup; a default queue was initialized.');
  }

  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Partial<AppSettings>)
      : {};

  const safeAccent = sanitizeAccentSettings(
    rawSettings.accentPresetId,
    rawSettings.customAccentHex
  );

  const safeSettings: AppSettings = {
    themePreference:
      rawSettings.themePreference === 'light' ||
      rawSettings.themePreference === 'system' ||
      rawSettings.themePreference === 'dark'
        ? rawSettings.themePreference
        : 'dark',
    accentPresetId: safeAccent.accentPresetId,
    customAccentHex: safeAccent.customAccentHex,
    gaplessPlayback:
      typeof rawSettings.gaplessPlayback === 'boolean' ? rawSettings.gaplessPlayback : true,
    resumeOnStartup:
      typeof rawSettings.resumeOnStartup === 'boolean' ? rawSettings.resumeOnStartup : true,
    audioFocusMode: rawSettings.audioFocusMode === 'duck' ? 'duck' : 'pause',
    pauseOnHeadphoneDisconnect:
      typeof rawSettings.pauseOnHeadphoneDisconnect === 'boolean'
        ? rawSettings.pauseOnHeadphoneDisconnect
        : true,
    defaultPlaybackSpeed:
      typeof rawSettings.defaultPlaybackSpeed === 'number' &&
      rawSettings.defaultPlaybackSpeed >= 0.5 &&
      rawSettings.defaultPlaybackSpeed <= 2
        ? rawSettings.defaultPlaybackSpeed
        : 1,
    crossfadeSec:
      typeof rawSettings.crossfadeSec === 'number' &&
      rawSettings.crossfadeSec >= 0 &&
      rawSettings.crossfadeSec <= 12
        ? rawSettings.crossfadeSec
        : 0,
    crossfadeEnabled:
      typeof rawSettings.crossfadeEnabled === 'boolean'
        ? rawSettings.crossfadeEnabled
        : typeof rawSettings.crossfadeSec === 'number' && rawSettings.crossfadeSec > 0,
    crossfadeCurve:
      rawSettings.crossfadeCurve === 'linear' ? 'linear' : 'equal-power',
    replayGain: sanitizeReplayGainSettings(rawSettings.replayGain),
    headsetControls: sanitizeHeadsetConfig(
      rawSettings.headsetControls,
      typeof rawSettings.pauseOnHeadphoneDisconnect === 'boolean'
        ? rawSettings.pauseOnHeadphoneDisconnect
        : true
    ),
    loadEmbeddedArtwork:
      typeof rawSettings.loadEmbeddedArtwork === 'boolean'
        ? rawSettings.loadEmbeddedArtwork
        : true,
    excludedFolders: Array.isArray(rawSettings.excludedFolders)
      ? rawSettings.excludedFolders.filter((f): f is string => typeof f === 'string')
      : [],
    syncedLyricsEnabled:
      typeof rawSettings.syncedLyricsEnabled === 'boolean'
        ? rawSettings.syncedLyricsEnabled
        : true,
    lyricsAutoScroll:
      typeof rawSettings.lyricsAutoScroll === 'boolean'
        ? rawSettings.lyricsAutoScroll
        : true,
    lyricsTextSize:
      rawSettings.lyricsTextSize === 'sm' || rawSettings.lyricsTextSize === 'lg'
        ? rawSettings.lyricsTextSize
        : 'md',
  };

  const trackCatalogRefs: Record<string, BackupTrackRef> = {};
  if (obj.trackCatalogRefs && typeof obj.trackCatalogRefs === 'object') {
    for (const [k, v] of Object.entries(obj.trackCatalogRefs as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        const ref = v as Record<string, unknown>;
        trackCatalogRefs[k] = {
          id: typeof ref.id === 'string' ? ref.id : k,
          filePath: typeof ref.filePath === 'string' ? ref.filePath : undefined,
          title: typeof ref.title === 'string' ? ref.title : undefined,
          artist: typeof ref.artist === 'string' ? ref.artist : undefined,
          album: typeof ref.album === 'string' ? ref.album : undefined,
          durationSec: typeof ref.durationSec === 'number' ? ref.durationSec : undefined,
        };
      }
    }
  }

  const bookmarks = sanitizeBookmarks(obj.bookmarks);
  const listeningStats = sanitizeListeningStatsState(obj.listeningStats);

  const backup: CadenceBackupV1 = {
    schemaVersion: 1,
    appName: 'Cadence Studio',
    exportedAt:
      typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    playlists,
    favoriteIds,
    recentIds,
    playCounts,
    lastPlayedAt,
    savedQueues,
    activeQueueId,
    pinnedFolders,
    hiddenTrackIds,
    smartPlaylistSettings: sanitizeSmartPlaylistSettings(
      (obj.smartPlaylistSettings as Partial<SmartPlaylistSettings>) ??
        DEFAULT_SMART_PLAYLIST_SETTINGS
    ),
    settings: safeSettings,
    sortField: validSortFields.has(obj.sortField as SortField)
      ? (obj.sortField as SortField)
      : 'title',
    sortDirection: validSortDirs.has(obj.sortDirection as SortDirection)
      ? (obj.sortDirection as SortDirection)
      : 'asc',
    bookmarks,
    listeningStats,
    trackCatalogRefs,
  };

  return {
    valid: true,
    backup,
    warnings,
  };
}

function buildTrackRelinker(
  backup: CadenceBackupV1,
  currentTracks: Track[]
): (oldId: string) => string | null {
  const idSet = new Set(currentTracks.map((t) => t.id));
  const pathMap = new Map<string, string>();
  const metaMap = new Map<string, string>();

  for (const t of currentTracks) {
    if (t.filePath) {
      pathMap.set(t.filePath.trim().toLowerCase(), t.id);
    }
    const metaKey = `${t.title.trim().toLowerCase()}|${t.artist.trim().toLowerCase()}|${t.album
      .trim()
      .toLowerCase()}`;
    if (!metaMap.has(metaKey)) {
      metaMap.set(metaKey, t.id);
    }
  }

  return (oldId: string): string | null => {
    if (idSet.has(oldId)) return oldId;
    const ref = backup.trackCatalogRefs?.[oldId];
    if (!ref) return null;
    if (ref.filePath) {
      const byPath = pathMap.get(ref.filePath.trim().toLowerCase());
      if (byPath) return byPath;
    }
    if (ref.title && ref.artist) {
      const key = `${ref.title.trim().toLowerCase()}|${ref.artist.trim().toLowerCase()}|${(
        ref.album || ''
      )
        .trim()
        .toLowerCase()}`;
      const byMeta = metaMap.get(key);
      if (byMeta) return byMeta;
    }
    return null;
  };
}

function collectReferencedTrackIds(backup: CadenceBackupV1): string[] {
  const all = new Set<string>([
    ...backup.favoriteIds,
    ...backup.recentIds,
    ...backup.hiddenTrackIds,
    ...Object.keys(backup.playCounts),
    ...Object.keys(backup.lastPlayedAt),
    ...backup.playlists.flatMap((p) => p.trackIds),
    ...(backup.bookmarks ?? []).map((b) => b.trackId),
    ...backup.savedQueues.flatMap((q) => {
      const ids = [...q.trackIds];
      if (q.currentTrackId) ids.push(q.currentTrackId);
      return ids;
    }),
  ]);
  return Array.from(all);
}

export function buildBackupRestorePreview(
  backup: CadenceBackupV1,
  currentTracks: Track[]
): BackupRestorePreview {
  const relink = buildTrackRelinker(backup, currentTracks);
  const refs = collectReferencedTrackIds(backup);
  let matchedTrackCount = 0;
  let missingTrackCount = 0;
  for (const id of refs) {
    if (relink(id)) matchedTrackCount++;
    else missingTrackCount++;
  }

  const warnings: string[] = [];
  if (missingTrackCount > 0) {
    warnings.push(
      `${missingTrackCount} referenced track${
        missingTrackCount === 1 ? '' : 's'
      } could not be matched to the current library and will be skipped safely.`
    );
  }

  return {
    exportedAt: backup.exportedAt,
    playlistCount: backup.playlists.length,
    favoriteCount: backup.favoriteIds.length,
    queueCount: backup.savedQueues.length,
    pinnedFolderCount: backup.pinnedFolders.length,
    bookmarkCount: backup.bookmarks?.length ?? 0,
    historyCount: backup.recentIds.length,
    referencedTrackCount: refs.length,
    matchedTrackCount,
    missingTrackCount,
    warnings,
  };
}

function relinkUniqueList(ids: string[], relink: (id: string) => string | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    const mapped = relink(id);
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

export function applyBackupRestore(
  backup: CadenceBackupV1,
  currentState: BackupRestoreTargetState,
  currentTracks: Track[],
  mode: BackupRestoreMode
): {
  nextState: BackupRestoreTargetState;
  matchedCount: number;
  skippedMissingCount: number;
} {
  const relink = buildTrackRelinker(backup, currentTracks);
  const preview = buildBackupRestorePreview(backup, currentTracks);

  const restoredPlaylists: Playlist[] = backup.playlists.map((p) => ({
    ...p,
    trackIds: relinkUniqueList(p.trackIds, relink),
  }));
  const restoredFavorites = relinkUniqueList(backup.favoriteIds, relink);
  const restoredRecents = relinkUniqueList(backup.recentIds, relink).slice(0, 100);
  const restoredHidden = relinkUniqueList(backup.hiddenTrackIds, relink);

  const restoredPlayCounts: Record<string, number> = {};
  for (const [oldId, count] of Object.entries(backup.playCounts)) {
    const mapped = relink(oldId);
    if (mapped && count > 0) {
      restoredPlayCounts[mapped] = (restoredPlayCounts[mapped] ?? 0) + count;
    }
  }

  const restoredLastPlayedAt: Record<string, number> = {};
  for (const [oldId, ts] of Object.entries(backup.lastPlayedAt)) {
    const mapped = relink(oldId);
    if (mapped && ts > 0) {
      restoredLastPlayedAt[mapped] = Math.max(restoredLastPlayedAt[mapped] ?? 0, ts);
    }
  }

  const restoredQueues: SavedQueue[] = backup.savedQueues.map((q) => {
    const trackIds = relinkUniqueList(q.trackIds, relink);
    const mappedCurrent = q.currentTrackId ? relink(q.currentTrackId) : null;
    const currentTrackId =
      mappedCurrent && trackIds.includes(mappedCurrent)
        ? mappedCurrent
        : trackIds[0] ?? null;
    const positionSec = currentTrackId === mappedCurrent ? q.positionSec : 0;
    return {
      ...q,
      trackIds,
      currentTrackId,
      positionSec,
    };
  });

  const restoredBookmarks: PlaybackBookmark[] = (backup.bookmarks ?? []).map((b) => ({
    ...b,
    trackId: relink(b.trackId) ?? b.trackId,
  }));
  const restoredStats: ListeningStatsState = backup.listeningStats
    ? {
        ...backup.listeningStats,
        events: backup.listeningStats.events.map((e) => ({
          ...e,
          trackId: relink(e.trackId) ?? e.trackId,
        })),
      }
    : { ...EMPTY_LISTENING_STATS, events: [] };

  if (mode === 'replace') {
    const { queues, activeQueueId: fallbackId } = createInitialQueues(restoredQueues);
    const activeQueueId = queues.some((q) => q.id === backup.activeQueueId)
      ? backup.activeQueueId
      : fallbackId;
    return {
      nextState: {
        playlists: restoredPlaylists,
        favoriteIds: restoredFavorites,
        recentIds: restoredRecents,
        playCounts: restoredPlayCounts,
        lastPlayedAt: restoredLastPlayedAt,
        savedQueues: queues,
        activeQueueId,
        pinnedFolders: Array.from(new Set(backup.pinnedFolders)),
        hiddenTrackIds: restoredHidden,
        smartPlaylistSettings: sanitizeSmartPlaylistSettings(backup.smartPlaylistSettings),
        settings: backup.settings,
        sortField: backup.sortField,
        sortDirection: backup.sortDirection,
        bookmarks: restoredBookmarks,
        listeningStats: restoredStats,
      },
      matchedCount: preview.matchedTrackCount,
      skippedMissingCount: preview.missingTrackCount,
    };
  }

  // Merge mode: combine without duplicates and preserve existing where appropriate
  const mergedPlaylists = [...currentState.playlists];
  for (const incoming of restoredPlaylists) {
    const existingByIdIdx = mergedPlaylists.findIndex((p) => p.id === incoming.id);
    const existingByNameIdx = mergedPlaylists.findIndex(
      (p) => p.name.trim().toLowerCase() === incoming.name.trim().toLowerCase()
    );
    const matchIdx = existingByIdIdx >= 0 ? existingByIdIdx : existingByNameIdx;
    if (matchIdx >= 0) {
      const target = mergedPlaylists[matchIdx];
      mergedPlaylists[matchIdx] = {
        ...target,
        trackIds: Array.from(new Set([...target.trackIds, ...incoming.trackIds])),
        updatedAt: new Date().toISOString(),
      };
    } else {
      mergedPlaylists.push(incoming);
    }
  }

  const mergedFavorites = Array.from(
    new Set([...currentState.favoriteIds, ...restoredFavorites])
  );
  const mergedRecents = Array.from(
    new Set([...currentState.recentIds, ...restoredRecents])
  ).slice(0, 100);
  const mergedHidden = Array.from(
    new Set([...currentState.hiddenTrackIds, ...restoredHidden])
  );

  const mergedPlayCounts = { ...currentState.playCounts };
  for (const [id, count] of Object.entries(restoredPlayCounts)) {
    mergedPlayCounts[id] = Math.max(mergedPlayCounts[id] ?? 0, count);
  }

  const mergedLastPlayedAt = { ...currentState.lastPlayedAt };
  for (const [id, ts] of Object.entries(restoredLastPlayedAt)) {
    mergedLastPlayedAt[id] = Math.max(mergedLastPlayedAt[id] ?? 0, ts);
  }

  const mergedQueues = [...currentState.savedQueues];
  for (const incoming of restoredQueues) {
    const byId = mergedQueues.findIndex((q) => q.id === incoming.id);
    const byName = mergedQueues.findIndex(
      (q) => q.name.trim().toLowerCase() === incoming.name.trim().toLowerCase()
    );
    if (byId >= 0) {
      mergedQueues[byId] = {
        ...mergedQueues[byId],
        trackIds: Array.from(
          new Set([...mergedQueues[byId].trackIds, ...incoming.trackIds])
        ),
      };
    } else if (byName >= 0) {
      mergedQueues[byName] = {
        ...mergedQueues[byName],
        trackIds: Array.from(
          new Set([...mergedQueues[byName].trackIds, ...incoming.trackIds])
        ),
      };
    } else {
      mergedQueues.push(incoming);
    }
  }

  const mergedPinned = Array.from(
    new Set([...currentState.pinnedFolders, ...backup.pinnedFolders])
  );
  const mergedExcluded = Array.from(
    new Set([
      ...(currentState.settings.excludedFolders ?? []),
      ...(backup.settings.excludedFolders ?? []),
    ])
  );

  const mergedBookmarks = mergeBookmarks(
    currentState.bookmarks ?? [],
    backup.bookmarks ?? [],
    relink
  );
  const mergedStats = mergeListeningStatsStates(
    currentState.listeningStats ?? EMPTY_LISTENING_STATS,
    backup.listeningStats ?? EMPTY_LISTENING_STATS,
    relink
  );

  return {
    nextState: {
      playlists: mergedPlaylists,
      favoriteIds: mergedFavorites,
      recentIds: mergedRecents,
      playCounts: mergedPlayCounts,
      lastPlayedAt: mergedLastPlayedAt,
      savedQueues: mergedQueues,
      activeQueueId: currentState.activeQueueId,
      pinnedFolders: mergedPinned,
      hiddenTrackIds: mergedHidden,
      smartPlaylistSettings: currentState.smartPlaylistSettings,
      settings: {
        ...currentState.settings,
        excludedFolders: mergedExcluded,
      },
      sortField: currentState.sortField,
      sortDirection: currentState.sortDirection,
      bookmarks: mergedBookmarks,
      listeningStats: mergedStats,
    },
    matchedCount: preview.matchedTrackCount,
    skippedMissingCount: preview.missingTrackCount,
  };
}
