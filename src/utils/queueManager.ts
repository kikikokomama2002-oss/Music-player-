import type { RepeatMode, SavedQueue } from '../types/music';

export const DEFAULT_QUEUE_ID = 'queue-default';

export function createDefaultQueue(seed?: Partial<SavedQueue>): SavedQueue {
  const now = new Date().toISOString();
  return {
    id: seed?.id || DEFAULT_QUEUE_ID,
    name: seed?.name?.trim() || 'Default Queue',
    trackIds: Array.isArray(seed?.trackIds) ? Array.from(new Set(seed.trackIds)) : [],
    currentTrackId: seed?.currentTrackId ?? null,
    positionSec:
      typeof seed?.positionSec === 'number' && Number.isFinite(seed.positionSec)
        ? Math.max(0, seed.positionSec)
        : 0,
    shuffle: Boolean(seed?.shuffle),
    repeatMode: seed?.repeatMode ?? 'off',
    createdAt: seed?.createdAt || now,
    updatedAt: seed?.updatedAt || now,
  };
}

export function createInitialQueues(existing?: SavedQueue[] | null): {
  queues: SavedQueue[];
  activeQueueId: string;
} {
  if (!Array.isArray(existing) || existing.length === 0) {
    const def = createDefaultQueue();
    return { queues: [def], activeQueueId: def.id };
  }
  const normalized = existing.map((q, idx) =>
    createDefaultQueue({
      ...q,
      id: q.id || (idx === 0 ? DEFAULT_QUEUE_ID : `queue-${idx + 1}`),
      name: q.name || (idx === 0 ? 'Default Queue' : `Queue ${idx + 1}`),
    })
  );
  return { queues: normalized, activeQueueId: normalized[0].id };
}

export function validateQueueName(
  name: string,
  queues: SavedQueue[],
  ignoreQueueId?: string
): { valid: boolean; error?: string; trimmedName: string } {
  const trimmedName = name.trim();
  if (!trimmedName) {
    return { valid: false, error: 'Enter a queue name.', trimmedName };
  }
  if (trimmedName.length < 2) {
    return {
      valid: false,
      error: 'Queue name must be at least 2 characters.',
      trimmedName,
    };
  }
  if (trimmedName.length > 48) {
    return {
      valid: false,
      error: 'Queue name must be 48 characters or fewer.',
      trimmedName,
    };
  }
  const duplicate = queues.some(
    (q) =>
      q.id !== ignoreQueueId && q.name.trim().toLowerCase() === trimmedName.toLowerCase()
  );
  if (duplicate) {
    return {
      valid: false,
      error: `A queue named "${trimmedName}" already exists.`,
      trimmedName,
    };
  }
  return { valid: true, trimmedName };
}

export function createNamedQueue(params: {
  queues: SavedQueue[];
  name: string;
  initialTrackIds?: string[];
  currentTrackId?: string | null;
  positionSec?: number;
  shuffle?: boolean;
  repeatMode?: RepeatMode;
}): { ok: boolean; error?: string; queues: SavedQueue[]; created?: SavedQueue } {
  const check = validateQueueName(params.name, params.queues);
  if (!check.valid) {
    return { ok: false, error: check.error, queues: params.queues };
  }
  const now = new Date().toISOString();
  const trackIds = Array.from(new Set(params.initialTrackIds ?? []));
  const currentTrackId =
    params.currentTrackId && trackIds.includes(params.currentTrackId)
      ? params.currentTrackId
      : trackIds[0] ?? null;

  const created: SavedQueue = {
    id: `queue-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: check.trimmedName,
    trackIds,
    currentTrackId,
    positionSec: Math.max(0, params.positionSec ?? 0),
    shuffle: Boolean(params.shuffle),
    repeatMode: params.repeatMode ?? 'off',
    createdAt: now,
    updatedAt: now,
  };
  return {
    ok: true,
    queues: [...params.queues, created],
    created,
  };
}

export function renameSavedQueue(
  queues: SavedQueue[],
  queueId: string,
  newName: string
): { ok: boolean; error?: string; queues: SavedQueue[] } {
  const check = validateQueueName(newName, queues, queueId);
  if (!check.valid) {
    return { ok: false, error: check.error, queues };
  }
  const now = new Date().toISOString();
  return {
    ok: true,
    queues: queues.map((q) =>
      q.id === queueId ? { ...q, name: check.trimmedName, updatedAt: now } : q
    ),
  };
}

export function syncActiveQueueSnapshot(
  queues: SavedQueue[],
  activeQueueId: string,
  snapshot: {
    trackIds: string[];
    currentTrackId: string | null;
    positionSec: number;
    shuffle: boolean;
    repeatMode: RepeatMode;
  }
): SavedQueue[] {
  const now = new Date().toISOString();
  const exists = queues.some((q) => q.id === activeQueueId);
  const safeIds = Array.from(new Set(snapshot.trackIds));
  const safeCurrentId =
    snapshot.currentTrackId && safeIds.includes(snapshot.currentTrackId)
      ? snapshot.currentTrackId
      : snapshot.currentTrackId;

  if (!exists) {
    return [
      ...queues,
      createDefaultQueue({
        id: activeQueueId,
        trackIds: safeIds,
        currentTrackId: safeCurrentId,
        positionSec: snapshot.positionSec,
        shuffle: snapshot.shuffle,
        repeatMode: snapshot.repeatMode,
      }),
    ];
  }

  return queues.map((q) =>
    q.id === activeQueueId
      ? {
          ...q,
          trackIds: safeIds,
          currentTrackId: safeCurrentId,
          positionSec: Math.max(0, snapshot.positionSec),
          shuffle: snapshot.shuffle,
          repeatMode: snapshot.repeatMode,
          updatedAt: now,
        }
      : q
  );
}

export function switchSavedQueue(params: {
  queues: SavedQueue[];
  currentQueueId: string;
  targetQueueId: string;
  currentSnapshot: {
    trackIds: string[];
    currentTrackId: string | null;
    positionSec: number;
    shuffle: boolean;
    repeatMode: RepeatMode;
  };
  validTrackIds?: Set<string>;
}): {
  queues: SavedQueue[];
  activeQueueId: string;
  targetQueue: SavedQueue;
  prunedMissingCount: number;
} {
  const synced = syncActiveQueueSnapshot(
    params.queues,
    params.currentQueueId,
    params.currentSnapshot
  );

  const rawTarget =
    synced.find((q) => q.id === params.targetQueueId) ??
    synced.find((q) => q.id === params.currentQueueId) ??
    synced[0] ??
    createDefaultQueue();

  let prunedMissingCount = 0;
  let validIds = rawTarget.trackIds;
  if (params.validTrackIds) {
    validIds = rawTarget.trackIds.filter((id) => {
      const ok = params.validTrackIds!.has(id);
      if (!ok) prunedMissingCount++;
      return ok;
    });
  }

  let safeCurrentId = rawTarget.currentTrackId;
  let safePos = rawTarget.positionSec;
  if (safeCurrentId && params.validTrackIds && !params.validTrackIds.has(safeCurrentId)) {
    safeCurrentId = validIds[0] ?? null;
    safePos = 0;
  } else if (safeCurrentId && validIds.length > 0 && !validIds.includes(safeCurrentId)) {
    safeCurrentId = validIds[0];
    safePos = 0;
  } else if (!safeCurrentId && validIds.length > 0) {
    safeCurrentId = validIds[0];
    safePos = 0;
  }

  const resolvedTarget: SavedQueue = {
    ...rawTarget,
    trackIds: validIds,
    currentTrackId: safeCurrentId,
    positionSec: Math.max(0, safePos),
  };

  return {
    queues: synced.map((q) => (q.id === resolvedTarget.id ? resolvedTarget : q)),
    activeQueueId: resolvedTarget.id,
    targetQueue: resolvedTarget,
    prunedMissingCount,
  };
}

export function deleteSavedQueue(
  queues: SavedQueue[],
  activeQueueId: string,
  targetQueueId: string
): {
  queues: SavedQueue[];
  activeQueueId: string;
  switchedToQueue: SavedQueue | null;
} {
  if (queues.length <= 1) {
    return { queues, activeQueueId, switchedToQueue: null };
  }
  const remaining = queues.filter((q) => q.id !== targetQueueId);
  if (remaining.length === 0) {
    const fallback = createDefaultQueue();
    return {
      queues: [fallback],
      activeQueueId: fallback.id,
      switchedToQueue: fallback,
    };
  }
  if (activeQueueId === targetQueueId) {
    const nextActive = remaining[0];
    return {
      queues: remaining,
      activeQueueId: nextActive.id,
      switchedToQueue: nextActive,
    };
  }
  return {
    queues: remaining,
    activeQueueId,
    switchedToQueue: null,
  };
}

export function pruneMissingQueueTracks(
  queues: SavedQueue[],
  validTrackIds: Set<string>
): SavedQueue[] {
  return queues.map((q) => {
    const trackIds = q.trackIds.filter((id) => validTrackIds.has(id));
    const currentTrackId =
      q.currentTrackId && validTrackIds.has(q.currentTrackId)
        ? q.currentTrackId
        : trackIds[0] ?? null;
    const positionSec = currentTrackId === q.currentTrackId ? q.positionSec : 0;
    return {
      ...q,
      trackIds,
      currentTrackId,
      positionSec,
    };
  });
}
