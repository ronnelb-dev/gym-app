import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { LocalSyncPort, RemoteSyncPort, SyncCursor, SyncEntityType, SyncPage, SyncQueueEntry, SyncRow, SyncTombstone, TombstonePage } from '@/lib/syncTypes';

type TableConfig = { table: string; columns: string[]; remoteTable?: string; relation?: string };
type DatabaseProvider = () => Promise<SQLiteDatabase>;
type SupabaseProvider = () => Promise<SupabaseClient>;
const SYNC_RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 300_000, 900_000, 3_600_000];

async function defaultDatabaseProvider(): Promise<SQLiteDatabase> {
  const { getDatabase } = await import('./database');
  return getDatabase();
}

async function defaultSupabaseProvider(): Promise<SupabaseClient> {
  const { requireSupabase } = await import('./supabase');
  return requireSupabase();
}

const configs: Record<SyncEntityType, TableConfig> = {
  routines: { table: 'routines', columns: ['id', 'owner_id', 'name', 'rest_override_seconds', 'created_at', 'updated_at', 'notes', 'archived_at', 'deleted_at'] },
  exercises: { table: 'exercises', columns: ['id', 'owner_id', 'source_key', 'name', 'description', 'primary_muscles_json', 'secondary_muscles_json', 'equipment_json', 'movement_category', 'rest_seconds_override', 'attribution', 'license_id', 'is_custom', 'created_at', 'updated_at', 'deleted_at'] },
  nutrition_profile: { table: 'nutrition_profile', columns: ['id', 'owner_id', 'age_years', 'formula_factor', 'height_cm', 'weight_kg', 'activity_level', 'weight_unit', 'height_unit', 'created_at', 'updated_at'] },
  body_weight_entries: { table: 'body_weight_entries', columns: ['id', 'owner_id', 'weight_kg', 'measured_at', 'notes', 'created_at', 'updated_at', 'deleted_at'] },
  music_tracks: { table: 'music_tracks', columns: ['id', 'owner_id', 'title', 'artist', 'album', 'duration_ms', 'is_favorite', 'created_at', 'updated_at', 'deleted_at'] },
  music_playlists: { table: 'music_playlists', columns: ['id', 'owner_id', 'name', 'created_at', 'updated_at', 'deleted_at'] },
  music_playlist_tracks: { table: 'music_playlist_tracks', columns: ['id', 'owner_id', 'playlist_id', 'track_id', 'position', 'created_at', 'updated_at', 'deleted_at'] },
  foods: { table: 'foods', columns: ['id', 'owner_id', 'source', 'source_food_id', 'name', 'brand', 'serving_description', 'is_custom', 'is_favorite', 'created_at', 'updated_at', 'deleted_at'], relation: 'food_nutrients(*)' },
  workout_sessions: { table: 'workout_sessions', columns: ['id', 'owner_id', 'name', 'routine_id', 'status', 'started_at', 'ended_at', 'notes', 'updated_at', 'deleted_at'] },
  routine_exercises: { table: 'routine_exercises', columns: ['id', 'owner_id', 'routine_id', 'exercise_slug', 'exercise_name', 'position', 'exercise_id', 'target_sets', 'target_reps_min', 'target_reps_max', 'rest_override_seconds', 'notes', 'created_at', 'updated_at', 'deleted_at'] },
  food_logs: { table: 'food_logs', columns: ['id', 'owner_id', 'food_id', 'food_name_snapshot', 'brand_snapshot', 'consumed_grams', 'meal_type', 'consumed_at', 'local_date', 'notes', 'source_kind', 'created_at', 'updated_at', 'deleted_at'], relation: 'food_log_nutrients(*)' },
  nutrition_goals: { table: 'nutrition_goals', columns: ['id', 'owner_id', 'goal_type', 'daily_energy_target_kcal', 'macro_mode', 'protein_target_g', 'carbohydrate_target_g', 'fat_target_g', 'protein_percent', 'carbohydrate_percent', 'fat_percent', 'starts_on', 'ends_on', 'source', 'calculation_inputs_json', 'formula_version', 'activity_factor_version', 'estimated_at', 'created_at', 'updated_at', 'deleted_at'] },
  workout_exercises: { table: 'workout_exercises', columns: ['id', 'owner_id', 'session_id', 'exercise_slug', 'exercise_name_snapshot', 'rest_override_seconds', 'position', 'created_at', 'exercise_id', 'routine_rest_override_seconds', 'notes', 'started_at', 'completed_at', 'updated_at', 'deleted_at'] },
  set_entries: { table: 'set_entries', columns: ['id', 'owner_id', 'workout_exercise_id', 'set_index', 'set_type', 'reps', 'load_kg', 'rpe', 'duration_seconds', 'distance_meters', 'is_completed', 'completed_at', 'notes', 'created_at', 'updated_at', 'deleted_at'] },
  user_settings: { table: 'app_settings', columns: ['key', 'value'], remoteTable: 'user_settings' },
  catalog_food_favorites: { table: 'foods', columns: ['id', 'owner_id', 'is_favorite'], remoteTable: 'catalog_food_favorites' },
};

const nutrientTables = {
  foods: { table: 'food_nutrients', parent: 'food_id', columns: ['food_id', 'owner_id', 'nutrient_key', 'amount_per_100g_scaled', 'unit', 'source_label'] },
  food_logs: { table: 'food_log_nutrients', parent: 'food_log_id', columns: ['food_log_id', 'owner_id', 'nutrient_key', 'amount_scaled', 'unit'] },
} as const;

export function createLocalSyncPort(databaseProvider: DatabaseProvider = defaultDatabaseProvider): LocalSyncPort {
  return {
    async listPending(ownerId, limit) {
      const db = await databaseProvider();
      return db.getAllAsync<SyncQueueEntry>(`SELECT id, entity_type, entity_id, owner_id, operation, queued_at FROM sync_queue WHERE owner_id = ? ORDER BY queued_at, id LIMIT ?`, ownerId, limit);
    },
    async readEntity(entry, ownerId) {
      const db = await databaseProvider();
      if (entry.entity_type === 'user_settings') {
        const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', entry.entity_id);
        return row ? { id: entry.entity_id, owner_id: ownerId, key: entry.entity_id, value: row.value, updated_at: entry.queued_at } : null;
      }
      if (entry.entity_type === 'catalog_food_favorites') {
        const row = await db.getFirstAsync<{ is_favorite: number }>('SELECT is_favorite FROM foods WHERE id = ?', entry.entity_id);
        return row?.is_favorite ? { id: entry.entity_id, food_id: entry.entity_id, owner_id: ownerId, updated_at: entry.queued_at } : null;
      }
      const config = configs[entry.entity_type];
      const row = await db.getFirstAsync<Record<string, unknown>>(`SELECT ${config.columns.join(', ')} FROM ${config.table} WHERE id = ?`, entry.entity_id);
      if (!row) return null;
      if (row.owner_id !== ownerId) return null;
      if (entry.entity_type === 'foods' || entry.entity_type === 'food_logs') {
        const nutrient = nutrientTables[entry.entity_type];
        const childRows = await db.getAllAsync<Record<string, unknown>>(`SELECT ${nutrient.columns.join(', ')} FROM ${nutrient.table} WHERE ${nutrient.parent} = ?`, entry.entity_id);
        return { ...normalizeLocalRow(entry.entity_type, { ...row, updated_at: entry.queued_at }), _nutrients: childRows } as unknown as SyncRow;
      }
      return normalizeLocalRow(entry.entity_type, { ...row, updated_at: entry.queued_at }) as SyncRow;
    },
    async applyRemoteRows(entityType, rows, ownerId) {
      const db = await databaseProvider();
      let applied = 0;
      await withRemoteApply(db, async () => {
        for (const source of rows) {
          if (source.owner_id !== ownerId) continue;
          if (await hasNewerLocalWrite(db, entityType, source.id, source.updated_at)) continue;
          await upsertLocalRow(db, entityType, source, ownerId);
          await db.runAsync('DELETE FROM sync_queue WHERE entity_type = ? AND entity_id = ? AND owner_id = ?', entityType, source.id, ownerId);
          applied += 1;
        }
      });
      return applied;
    },
    async applyRemoteTombstones(rows, ownerId) {
      const db = await databaseProvider();
      let applied = 0;
      await withRemoteApply(db, async () => {
        for (const tombstone of rows) {
          if (tombstone.owner_id !== ownerId) continue;
          const queued = await db.getFirstAsync<{ queued_at: string }>('SELECT queued_at FROM sync_queue WHERE entity_type = ? AND entity_id = ? AND owner_id = ?', tombstone.entity_type, tombstone.entity_id, ownerId);
          if (queued && queued.queued_at > tombstone.deleted_at) continue;
          const config = configs[tombstone.entity_type];
          if (tombstone.entity_type === 'user_settings') await db.runAsync('DELETE FROM app_settings WHERE key = ?', tombstone.entity_id);
          else if (tombstone.entity_type === 'catalog_food_favorites') {
            await db.runAsync('UPDATE foods SET is_favorite = 0 WHERE id = ?', tombstone.entity_id);
            await db.runAsync('DELETE FROM app_settings WHERE key = ?', pendingFavoriteKey(ownerId, tombstone.entity_id));
          }
          else await db.runAsync(`DELETE FROM ${config.table} WHERE id = ? AND owner_id = ?`, tombstone.entity_id, ownerId);
          await db.runAsync('DELETE FROM sync_queue WHERE entity_type = ? AND entity_id = ? AND owner_id = ?', tombstone.entity_type, tombstone.entity_id, ownerId);
          applied += 1;
        }
      });
      return applied;
    },
    async markQueueSynced(queueIds) {
      if (!queueIds.length) return;
      const db = await databaseProvider();
      await db.runAsync(`DELETE FROM sync_queue WHERE id IN (${queueIds.map(() => '?').join(',')})`, ...queueIds);
    },
    async markQueueFailed(queueIds, errorCode) {
      if (!queueIds.length) return;
      const db = await databaseProvider();
      await db.runAsync(`UPDATE sync_queue SET attempt_count = attempt_count + 1, last_error_code = ? WHERE id IN (${queueIds.map(() => '?').join(',')})`, errorCode, ...queueIds);
    },
    async getRetryAfter() {
      const db = await databaseProvider();
      const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'sync_retry_after'");
      return row && Date.parse(row.value) > Date.now() ? row.value : null;
    },
    async recordSyncFailure() {
      const db = await databaseProvider();
      const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'sync_consecutive_failures'");
      const failures = Math.max(0, Number.parseInt(row?.value ?? '0', 10) || 0) + 1;
      const delay = SYNC_RETRY_DELAYS_MS[Math.min(failures - 1, SYNC_RETRY_DELAYS_MS.length - 1)];
      const retryAfter = new Date(Date.now() + delay).toISOString();
      await db.withTransactionAsync(async () => {
        await db.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', 'sync_consecutive_failures', String(failures));
        await db.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', 'sync_retry_after', retryAfter);
      });
      return retryAfter;
    },
    async clearRetryState() {
      const db = await databaseProvider();
      await db.runAsync("DELETE FROM app_settings WHERE key IN ('sync_consecutive_failures', 'sync_retry_after')");
    },
    async getCursor(entityType) {
      const db = await databaseProvider();
      const row = await db.getFirstAsync<{ cursor_updated_at: string | null; cursor_id: string | null }>('SELECT cursor_updated_at, cursor_id FROM sync_state WHERE entity_type = ?', entityType);
      return row?.cursor_updated_at && row.cursor_id ? { updatedAt: row.cursor_updated_at, id: row.cursor_id } : null;
    },
    async saveCursor(entityType, cursor, deviceId) {
      if (!cursor) return;
      const db = await databaseProvider();
      await db.runAsync(`INSERT INTO sync_state (entity_type, cursor_updated_at, cursor_id, device_id) VALUES (?, ?, ?, ?) ON CONFLICT(entity_type) DO UPDATE SET cursor_updated_at = excluded.cursor_updated_at, cursor_id = excluded.cursor_id, device_id = excluded.device_id`, entityType, cursor.updatedAt, cursor.id, deviceId);
    },
    async pendingCount() {
      const db = await databaseProvider();
      return (await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM sync_queue'))?.count ?? 0;
    },
    async lastSuccessfulSync() {
      const db = await databaseProvider();
      return (await db.getFirstAsync<{ last_successful_sync_at: string }>('SELECT MAX(last_successful_sync_at) AS last_successful_sync_at FROM sync_state'))?.last_successful_sync_at ?? null;
    },
    async setLastSuccessfulSync(timestamp) {
      const db = await databaseProvider();
      await db.runAsync(`INSERT INTO sync_state (entity_type, cursor_updated_at, cursor_id, last_successful_sync_at, device_id) VALUES ('_sync', NULL, NULL, ?, '') ON CONFLICT(entity_type) DO UPDATE SET last_successful_sync_at = excluded.last_successful_sync_at`, timestamp);
    },
    async prepareOwner(ownerId) {
      const db = await databaseProvider();
      const current = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'");
      await db.withTransactionAsync(async () => {
        await db.runAsync("UPDATE app_settings SET value = 'true' WHERE key = 'sync_remote_apply'");
        if (current?.value && current.value !== ownerId) {
          await db.runAsync('UPDATE routines SET owner_id = NULL');
          await db.runAsync('UPDATE routine_exercises SET owner_id = NULL');
          await db.runAsync('UPDATE workout_sessions SET owner_id = NULL');
          await db.runAsync('UPDATE workout_exercises SET owner_id = NULL');
          await db.runAsync('UPDATE set_entries SET owner_id = NULL');
          await db.runAsync('UPDATE exercises SET owner_id = NULL');
          await db.runAsync('UPDATE nutrition_profile SET owner_id = NULL');
          await db.runAsync('UPDATE body_weight_entries SET owner_id = NULL');
          await db.runAsync('UPDATE music_tracks SET owner_id = NULL');
          await db.runAsync('UPDATE music_playlists SET owner_id = NULL');
          await db.runAsync('UPDATE music_playlist_tracks SET owner_id = NULL');
          await db.runAsync("UPDATE foods SET owner_id = NULL WHERE is_custom = 1 AND source = 'custom'");
          await db.runAsync('UPDATE food_logs SET owner_id = NULL');
          await db.runAsync('UPDATE nutrition_goals SET owner_id = NULL');
          await db.runAsync('UPDATE food_nutrients SET owner_id = NULL');
          await db.runAsync('UPDATE food_log_nutrients SET owner_id = NULL');
          await db.runAsync('DELETE FROM sync_queue');
          await db.runAsync('DELETE FROM sync_state');
          await db.runAsync("DELETE FROM app_settings WHERE key IN ('sync_consecutive_failures', 'sync_retry_after')");
        }
        await db.runAsync("UPDATE app_settings SET value = ? WHERE key = 'sync_current_owner_id'", ownerId);
        await db.runAsync("UPDATE app_settings SET value = 'false' WHERE key = 'sync_remote_apply'");
        for (const table of ['routines', 'routine_exercises', 'workout_sessions', 'workout_exercises', 'set_entries', 'exercises', 'nutrition_profile', 'body_weight_entries', 'music_tracks', 'music_playlists', 'music_playlist_tracks', 'food_logs', 'nutrition_goals']) {
          await db.runAsync(`UPDATE ${table} SET owner_id = ? WHERE owner_id IS NULL`, ownerId);
        }
        await db.runAsync("UPDATE foods SET owner_id = ? WHERE is_custom = 1 AND source = 'custom' AND owner_id IS NULL", ownerId);
        await db.runAsync('UPDATE food_nutrients SET owner_id = ? WHERE owner_id IS NULL AND food_id IN (SELECT id FROM foods WHERE is_custom = 1 AND source = \'custom\')', ownerId);
        await db.runAsync('UPDATE food_log_nutrients SET owner_id = ? WHERE owner_id IS NULL AND food_log_id IN (SELECT id FROM food_logs WHERE owner_id = ?)', ownerId, ownerId);
        await db.runAsync("UPDATE sync_queue SET owner_id = ? WHERE owner_id IS NULL", ownerId);
      });
    },
    async resetCursors() {
      const db = await databaseProvider();
      await db.runAsync('DELETE FROM sync_state');
    },
  };
}

export function createRemoteSyncPort(supabaseProvider: SupabaseProvider = defaultSupabaseProvider): RemoteSyncPort {
  return {
    async pullRows(entityType, cursor, limit) {
      const pk = entityType === 'user_settings' ? 'key' : entityType === 'catalog_food_favorites' ? 'food_id' : 'id';
      let query = (await supabaseProvider()).from(configs[entityType].remoteTable ?? entityType).select(selectColumns(entityType)).order('updated_at').order(pk).limit(limit);
      if (cursor) query = query.or(`updated_at.gt.${cursor.updatedAt},and(updated_at.eq.${cursor.updatedAt},${pk}.gt.${cursor.id})`);
      const { data, error } = await query;
      if (error) throw error;
      const pageRows = ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => normalizeRemoteRow(entityType, row));
      const last = pageRows.at(-1);
      return { rows: pageRows, nextCursor: last ? { updatedAt: last.updated_at, id: String(last[pk] ?? last.id) } : cursor, hasMore: pageRows.length === limit };
    },
    async pullTombstones(cursor, limit) {
      let query = (await supabaseProvider()).from('sync_tombstones').select('*').order('updated_at').order('entity_type').order('entity_id').limit(limit);
      if (cursor) {
        const [entityType, ...entityId] = cursor.id.split(':');
        query = query.or(`updated_at.gt.${cursor.updatedAt},and(updated_at.eq.${cursor.updatedAt},entity_type.gt.${entityType}),and(updated_at.eq.${cursor.updatedAt},entity_type.eq.${entityType},entity_id.gt.${entityId.join(':')})`);
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = (data ?? []) as unknown as SyncTombstone[];
      const last = rows.at(-1);
      return { rows, nextCursor: last ? { updatedAt: last.updated_at, id: `${last.entity_type}:${last.entity_id}` } : cursor, hasMore: (data?.length ?? 0) >= limit };
    },
    async upsertRows(entityType, rows) {
      if (!rows.length) return;
      const client = await supabaseProvider();
      const table = configs[entityType].remoteTable ?? entityType;
      const primaryConflict = entityType === 'user_settings' ? 'owner_id,key' : entityType === 'catalog_food_favorites' ? 'owner_id,food_id' : ['music_tracks', 'music_playlists', 'music_playlist_tracks'].includes(entityType) ? 'owner_id,id' : 'id';
      const { error } = await client.from(table).upsert(rows.map((row) => toRemoteRow(entityType, row)), { onConflict: primaryConflict });
      if (error) throw error;

      const entityIds = rows.map((source) => entityType === 'user_settings' ? String(source.key ?? source.id) : entityType === 'catalog_food_favorites' ? String(source.food_id ?? source.id) : source.id);
      const ownerId = rows[0].owner_id;
      const { error: clearTombstoneError } = await client.from('sync_tombstones').delete().eq('owner_id', ownerId).eq('entity_type', entityType).in('entity_id', entityIds);
      if (clearTombstoneError) throw clearTombstoneError;

      const nutrientTable = entityType === 'foods' ? 'food_nutrients' : entityType === 'food_logs' ? 'food_log_nutrients' : null;
      if (nutrientTable) {
        const parentKey = entityType === 'foods' ? 'food_id' : 'food_log_id';
        const conflict = entityType === 'foods' ? 'food_id,nutrient_key' : 'food_log_id,nutrient_key';
        const { error: clearError } = await client.from(nutrientTable).delete().eq('owner_id', ownerId).in(parentKey, entityIds);
        if (clearError) throw clearError;
        const childRows = rows.flatMap((source) => ((source._nutrients as Record<string, unknown>[] | undefined) ?? []).map((child) => ({ ...child, owner_id: source.owner_id })));
        if (childRows.length) {
          const { error: childError } = await client.from(nutrientTable).upsert(childRows, { onConflict: conflict });
          if (childError) throw childError;
        }
      }
    },
    async upsertTombstones(rows) {
      if (!rows.length) return;
      const client = await supabaseProvider();
      const { error } = await client.from('sync_tombstones').upsert(rows, { onConflict: 'owner_id,entity_type,entity_id' });
      if (error) throw error;
      const groups = new Map<SyncEntityType, string[]>();
      for (const row of rows) groups.set(row.entity_type, [...(groups.get(row.entity_type) ?? []), row.entity_id]);
      for (const [entityType, entityIds] of groups) {
        const config = configs[entityType];
        const table = config.remoteTable ?? entityType;
        const key = entityType === 'user_settings' ? 'key' : entityType === 'catalog_food_favorites' ? 'food_id' : 'id';
        const { error: deleteError } = await client.from(table).delete().eq('owner_id', rows[0].owner_id).in(key, entityIds);
        if (deleteError) throw deleteError;
      }
    },
  };
}

async function withRemoteApply(db: SQLiteDatabase, work: () => Promise<void>) {
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE app_settings SET value = 'true' WHERE key = 'sync_remote_apply'");
    try { await work(); }
    finally { await db.runAsync("UPDATE app_settings SET value = 'false' WHERE key = 'sync_remote_apply'"); }
  });
}

async function hasNewerLocalWrite(db: SQLiteDatabase, entityType: SyncEntityType, entityId: string, remoteUpdatedAt: string) {
  const queued = await db.getFirstAsync<{ queued_at: string }>('SELECT queued_at FROM sync_queue WHERE entity_type = ? AND entity_id = ?', entityType, entityId);
  return Boolean(queued && queued.queued_at > remoteUpdatedAt);
}

async function upsertLocalRow(db: SQLiteDatabase, entityType: SyncEntityType, source: SyncRow, ownerId: string) {
  if (entityType === 'user_settings') {
    const key = String(source.key);
    const value = String(source.value);
    if (key === 'default_rest_seconds' && (!/^\d+$/.test(value) || Number(value) < 15 || Number(value) > 900)) return;
    if (key === 'auto_start_rest' && value !== 'true' && value !== 'false') return;
    if (key === 'weight_display_unit' && value !== 'kg' && value !== 'lb') return;
    await db.runAsync('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
    return;
  }
  if (entityType === 'catalog_food_favorites') {
    const result = await db.runAsync('UPDATE foods SET is_favorite = 1 WHERE id = ?', source.id) as { changes?: number };
    if (!result.changes) await db.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', pendingFavoriteKey(ownerId, source.id), 'true');
    return;
  }
  const config = configs[entityType];
  const row = normalizeLocalRow(entityType, { ...source, owner_id: ownerId });
  // Food logs retain a name/nutrient snapshot, so they remain useful even when
  // the referenced catalog food is not present on this device (for example,
  // an offline USDA catalog entry that is not part of the synced account data).
  // Preserve the log and its nutrients while allowing the optional FK to be null.
  if (entityType === 'food_logs' && row.food_id) {
    const food = await db.getFirstAsync<{ id: string }>('SELECT id FROM foods WHERE id = ?', String(row.food_id));
    if (!food) row.food_id = null;
  }
  const columns = config.columns.filter((column) => row[column] !== undefined);
  const values = columns.map((column) => row[column] as string | number | null);
  const updates = columns.filter((column) => column !== 'id').map((column) => `${column} = excluded.${column}`).join(', ');
  await db.runAsync(`INSERT INTO ${config.table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ON CONFLICT(id) DO UPDATE SET ${updates}`, ...values);
  const childRows = source._nutrients as Record<string, unknown>[] | undefined;
  if (childRows && (entityType === 'foods' || entityType === 'food_logs')) {
    const child = nutrientTables[entityType];
    await db.runAsync(`DELETE FROM ${child.table} WHERE ${child.parent} = ?`, source.id);
    for (const nutrient of childRows) {
      const childValues = child.columns.map((column) => (column === 'owner_id' ? ownerId : nutrient[column]) as string | number | null);
      await db.runAsync(`INSERT INTO ${child.table} (${child.columns.join(', ')}) VALUES (${child.columns.map(() => '?').join(', ')})`, ...childValues);
    }
  }
}

function normalizeLocalRow(type: SyncEntityType, row: Record<string, unknown>) {
  const normalized = { ...row };
  if (['exercises', 'foods', 'music_tracks'].includes(type)) {
    normalized.is_custom = normalized.is_custom === true ? 1 : normalized.is_custom === false ? 0 : normalized.is_custom;
    normalized.is_favorite = normalized.is_favorite === true ? 1 : normalized.is_favorite === false ? 0 : normalized.is_favorite;
  }
  if (type === 'set_entries') normalized.is_completed = normalized.is_completed === true ? 1 : normalized.is_completed === false ? 0 : normalized.is_completed;
  delete normalized._nutrients;
  return normalized;
}

function normalizeRemoteRow(type: SyncEntityType, input: Record<string, unknown>): SyncRow {
  const row = { ...input };
  if (type === 'user_settings') return { ...row, id: String(row.key), owner_id: String(row.owner_id), updated_at: String(row.updated_at) } as SyncRow;
  if (type === 'catalog_food_favorites') return { ...row, id: String(row.food_id), updated_at: String(row.updated_at) } as SyncRow;
  return normalizeLocalRow(type, row) as SyncRow;
}

function toRemoteRow(type: SyncEntityType, source: SyncRow) {
  if (type === 'user_settings') return { owner_id: source.owner_id, key: source.key ?? source.id, value: source.value, updated_at: source.updated_at };
  if (type === 'catalog_food_favorites') return { owner_id: source.owner_id, food_id: source.food_id ?? source.id, updated_at: source.updated_at };
  const row = { ...source } as Record<string, unknown>;
  delete row.id;
  row.id = source.id;
  if (type === 'exercises' || type === 'foods') row.is_custom = Boolean(row.is_custom);
  if (type === 'foods' || type === 'music_tracks') row.is_favorite = Boolean(row.is_favorite);
  if (type === 'set_entries') row.is_completed = Boolean(row.is_completed);
  delete row._nutrients;
  return row;
}

function selectColumns(type: SyncEntityType) {
  const config = configs[type];
  return config.relation ? `*, ${config.relation}` : '*';
}

function pendingFavoriteKey(ownerId: string, foodId: string) { return `sync_catalog_food_favorite:${ownerId}:${foodId}`; }
