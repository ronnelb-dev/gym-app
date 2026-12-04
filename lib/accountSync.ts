import { getDatabase } from '@/lib/database';
import { createLocalId } from '@/lib/ids';
import { syncAccountData } from '@/lib/syncEngine';
import { createLocalSyncPort, createRemoteSyncPort } from '@/lib/syncRepository';

let activeSync: { ownerId: string; promise: ReturnType<typeof runSync> } | null = null;
let scheduledRetry: ReturnType<typeof setTimeout> | null = null;

function clearScheduledRetry() {
  if (scheduledRetry) clearTimeout(scheduledRetry);
  scheduledRetry = null;
}

function scheduleSyncRetry(ownerId: string, retryAfter: string) {
  clearScheduledRetry();
  const delay = Math.max(0, Date.parse(retryAfter) - Date.now());
  scheduledRetry = setTimeout(() => {
    scheduledRetry = null;
    void syncCurrentDevice(ownerId).catch(() => {});
  }, delay);
}

export async function syncCurrentDevice(ownerId: string, linkLocalData = false, forceRetry = false) {
  const db = await getDatabase();
  const linked = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'sync_linked_owner_id'");
  if (linked?.value !== ownerId) {
    if (!linkLocalData) return null;
    await db.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', 'sync_linked_owner_id', ownerId);
  }
  if (activeSync?.ownerId === ownerId) {
    if (!forceRetry) return activeSync.promise;
    try { await activeSync.promise; } catch { /* A recovered connection gets a new attempt after the in-flight one settles. */ }
    return syncCurrentDevice(ownerId, linkLocalData, true);
  }
  if (activeSync) {
    try { await activeSync.promise; } catch { /* A failed prior account sync does not block a later sign-in. */ }
    return syncCurrentDevice(ownerId, linkLocalData, forceRetry);
  }
  if (forceRetry) clearScheduledRetry();
  const promise = runSync(ownerId, forceRetry).then(async (result) => {
    if (result.retryAfter) scheduleSyncRetry(ownerId, result.retryAfter);
    else clearScheduledRetry();
    return result;
  }, async (error) => {
    const retryAfter = await createLocalSyncPort().getRetryAfter().catch(() => null);
    if (retryAfter) scheduleSyncRetry(ownerId, retryAfter);
    throw error;
  });
  activeSync = { ownerId, promise };
  try { return await promise; }
  finally { if (activeSync?.promise === promise) activeSync = null; }
}

async function runSync(ownerId: string, forceRetry: boolean) {
  const db = await getDatabase();
  let row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'sync_device_id'");
  if (!row?.value) {
    const id = createLocalId();
    await db.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', 'sync_device_id', id);
    row = { value: id };
  }
  return syncAccountData(ownerId, row.value, createLocalSyncPort(), createRemoteSyncPort(), forceRetry);
}

export async function getLocalSyncStatus() {
  const local = createLocalSyncPort();
  return {
    pendingCount: await local.pendingCount(),
    lastSyncedAt: await local.lastSuccessfulSync(),
    retryAfter: await local.getRetryAfter(),
  };
}

export async function syncLinkedAccountData() {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'sync_linked_owner_id'");
  if (!row?.value) return null;
  return syncCurrentDevice(row.value);
}

export async function detachCurrentAccount() {
  if (activeSync) {
    try { await activeSync.promise; } catch { /* A failed sync should not prevent signing out. */ }
  }
  clearScheduledRetry();
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE app_settings SET value = 'true' WHERE key = 'sync_remote_apply'");
    for (const table of ['routines', 'routine_exercises', 'workout_sessions', 'workout_exercises', 'set_entries', 'exercises', 'nutrition_profile', 'body_weight_entries', 'music_tracks', 'music_playlists', 'music_playlist_tracks', 'food_logs', 'nutrition_goals', 'food_nutrients', 'food_log_nutrients']) {
      await db.runAsync(`UPDATE ${table} SET owner_id = NULL`);
    }
    await db.runAsync("UPDATE foods SET owner_id = NULL WHERE is_custom = 1 AND source = 'custom'");
    await db.runAsync("UPDATE app_settings SET value = '' WHERE key = 'sync_current_owner_id'");
    await db.runAsync("UPDATE app_settings SET value = '' WHERE key = 'sync_linked_owner_id'");
    await db.runAsync("UPDATE app_settings SET value = 'false' WHERE key = 'sync_remote_apply'");
    await db.runAsync('DELETE FROM sync_queue');
    await db.runAsync('DELETE FROM sync_state');
    await db.runAsync("DELETE FROM app_settings WHERE key IN ('sync_consecutive_failures', 'sync_retry_after')");
  });
}
