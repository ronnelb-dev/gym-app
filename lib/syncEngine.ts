import {
  SYNC_ENTITY_ORDER,
  type LocalSyncPort,
  type RemoteSyncPort,
  type SyncQueueEntry,
  type SyncResult,
  type SyncRow,
  type SyncTombstone,
} from './syncTypes.ts';

const PAGE_SIZE = 200;
const PUSH_BATCH_SIZE = 100;

export async function syncAccountData(
  ownerId: string,
  deviceId: string,
  local: LocalSyncPort,
  remote: RemoteSyncPort,
  forceRetry = false,
): Promise<SyncResult> {
  await local.prepareOwner(ownerId);
  const retryAfter = await local.getRetryAfter();
  if (retryAfter && !forceRetry) {
    return {
      uploaded: 0,
      downloaded: 0,
      pendingCount: await local.pendingCount(),
      lastSyncedAt: await local.lastSuccessfulSync(),
      retryAfter,
    };
  }

  try {
    let downloaded = 0;
    downloaded += await pullTombstones(ownerId, deviceId, local, remote);
    for (const entityType of SYNC_ENTITY_ORDER) {
      downloaded += await pullEntity(ownerId, deviceId, entityType, local, remote);
    }

    let uploaded = 0;
    for (const entityType of SYNC_ENTITY_ORDER) {
      const pending = await listEntityQueue(local, ownerId, entityType);
      for (let start = 0; start < pending.length; start += PUSH_BATCH_SIZE) {
        const batch = pending.slice(start, start + PUSH_BATCH_SIZE);
        const rows: SyncRow[] = [];
        const tombstones: SyncTombstone[] = [];
        for (const entry of batch) {
          const row = entry.operation === 'upsert' ? await local.readEntity(entry, ownerId) : null;
          if (row) rows.push(row);
          else tombstones.push(toTombstone(entry, ownerId));
        }
        try {
          if (rows.length) await remote.upsertRows(entityType, rows);
          if (tombstones.length) await remote.upsertTombstones(tombstones);
          await local.markQueueSynced(batch.map(({ id }) => id));
          uploaded += batch.length;
        } catch (error) {
          await local.markQueueFailed(batch.map(({ id }) => id), errorCode(error));
          throw error;
        }
      }
    }

    const timestamp = new Date().toISOString();
    await local.setLastSuccessfulSync(timestamp);
    await local.clearRetryState();
    return { uploaded, downloaded, pendingCount: await local.pendingCount(), lastSyncedAt: timestamp, retryAfter: null };
  } catch (error) {
    try { await local.recordSyncFailure(); } catch { /* Keep the original sync error visible if retry state cannot be saved. */ }
    throw error;
  }
}

async function listEntityQueue(local: LocalSyncPort, ownerId: string, entityType: SyncQueueEntry['entity_type']) {
  const entries = await local.listPending(ownerId, Number.MAX_SAFE_INTEGER);
  return entries.filter((entry) => entry.entity_type === entityType);
}

async function pullTombstones(ownerId: string, deviceId: string, local: LocalSyncPort, remote: RemoteSyncPort) {
  let cursor = await local.getCursor('tombstones');
  let count = 0;
  while (true) {
    const page = await remote.pullTombstones(cursor, PAGE_SIZE);
    count += await local.applyRemoteTombstones(page.rows.filter((row) => row.owner_id === ownerId), ownerId);
    cursor = page.nextCursor;
    if (cursor) await local.saveCursor('tombstones', cursor, deviceId);
    if (!page.hasMore) break;
  }
  return count;
}

async function pullEntity(
  ownerId: string,
  deviceId: string,
  entityType: (typeof SYNC_ENTITY_ORDER)[number],
  local: LocalSyncPort,
  remote: RemoteSyncPort,
) {
  let cursor = await local.getCursor(entityType);
  let count = 0;
  while (true) {
    const page = await remote.pullRows(entityType, cursor, PAGE_SIZE);
    count += await local.applyRemoteRows(entityType, page.rows.filter((row) => row.owner_id === ownerId), ownerId);
    cursor = page.nextCursor;
    if (cursor) await local.saveCursor(entityType, cursor, deviceId);
    if (!page.hasMore) break;
  }
  return count;
}

function toTombstone(entry: SyncQueueEntry, ownerId: string): SyncTombstone {
  return {
    entity_type: entry.entity_type,
    entity_id: entry.entity_id,
    owner_id: ownerId,
    deleted_at: entry.queued_at,
    updated_at: entry.queued_at,
  };
}

function errorCode(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code;
  return error instanceof Error ? error.name : 'sync_failed';
}
