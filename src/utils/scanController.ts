import type { PermissionStatus, ReplayGainMetadata, Track } from '../types/music';
import { deduplicateTracks } from './musicLogic';

export interface NativePermissionPayload {
  media?: string;
  notifications?: string;
  granted?: boolean;
}

export interface NativeScannedTrackPayload {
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
  artworkPath?: string;
  thumbnailPath?: string;
  replayGain?: ReplayGainMetadata;
}

export function normalizeNativePermissionResponse(
  res: NativePermissionPayload | null | undefined
): PermissionStatus {
  if (!res) return 'unknown';
  if (res.granted) return 'granted';
  const normalized = (res.media ?? '').toLowerCase();
  if (normalized.includes('denied')) return 'denied';
  if (normalized.includes('granted')) return 'granted';
  return 'prompt';
}

export function mapNativeScannedTracks(
  rawTracks: NativeScannedTrackPayload[] | null | undefined,
  convertFileSrc: (path: string) => string
): Track[] {
  return (rawTracks ?? []).map((t) => {
    const artworkPath = t.artworkPath || '';
    const thumbnailPath = t.thumbnailPath || '';
    const artworkUrl = artworkPath ? convertFileSrc(artworkPath) : '';
    const thumbnailUrl = thumbnailPath
      ? convertFileSrc(thumbnailPath)
      : artworkUrl;
    return {
      ...t,
      artworkPath,
      thumbnailPath,
      artworkUrl,
      thumbnailUrl,
      replayGain: t.replayGain,
      source: 'android' as const,
    };
  });
}

export interface AutoStartupScanDeps {
  isNativeAndroid: boolean;
  alreadyAutoPrompted: boolean;
  checkPermissionStatus: () => Promise<PermissionStatus>;
  requestPermissions: () => Promise<PermissionStatus>;
  scanLibrary: (forceRefresh?: boolean) => Promise<Track[]>;
}

export interface AutoStartupScanResult {
  permissionStatus: PermissionStatus;
  tracks: Track[];
  scanned: boolean;
  didAutoPrompt: boolean;
}

export async function runAutoStartupScan(
  deps: AutoStartupScanDeps
): Promise<AutoStartupScanResult> {
  if (!deps.isNativeAndroid) {
    const webTracks = deduplicateTracks(await deps.scanLibrary(false));
    return {
      permissionStatus: 'granted',
      tracks: webTracks,
      scanned: true,
      didAutoPrompt: false,
    };
  }

  let perm = await deps.checkPermissionStatus();
  let didAutoPrompt = false;

  if (perm === 'prompt' && !deps.alreadyAutoPrompted) {
    didAutoPrompt = true;
    perm = await deps.requestPermissions();
  }

  if (perm !== 'granted') {
    return {
      permissionStatus: perm,
      tracks: [],
      scanned: false,
      didAutoPrompt,
    };
  }

  const tracks = deduplicateTracks(await deps.scanLibrary(false));
  return {
    permissionStatus: 'granted',
    tracks,
    scanned: true,
    didAutoPrompt,
  };
}

export interface ForegroundRescanDeps {
  isNativeAndroid: boolean;
  isScanning: boolean;
  checkPermissionStatus: () => Promise<PermissionStatus>;
  scanLibrary: (forceRefresh?: boolean) => Promise<Track[]>;
}

export interface ForegroundRescanResult {
  permissionStatus: PermissionStatus;
  tracks: Track[] | null;
  scanned: boolean;
}

export async function runForegroundRescan(
  deps: ForegroundRescanDeps
): Promise<ForegroundRescanResult> {
  if (!deps.isNativeAndroid) {
    return {
      permissionStatus: 'granted',
      tracks: null,
      scanned: false,
    };
  }

  const perm = await deps.checkPermissionStatus();
  if (perm !== 'granted' || deps.isScanning) {
    return {
      permissionStatus: perm,
      tracks: null,
      scanned: false,
    };
  }

  const tracks = deduplicateTracks(await deps.scanLibrary(false));
  return {
    permissionStatus: 'granted',
    tracks,
    scanned: true,
  };
}
