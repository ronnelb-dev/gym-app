import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { migrateWorkoutDatabase } from '../lib/workoutMigrations.ts';
import { createLocalId } from '../lib/ids.ts';
import { createLocalSyncPort } from '../lib/syncRepository.ts';

test('offline record IDs are valid UUID v4 values', () => {
  assert.match(createLocalId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

function legacyDatabase({ existingCatalogFavorite = false } = {}) {
  const native = new DatabaseSync(':memory:');
  native.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    CREATE TABLE routines (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, rest_override_seconds INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE routine_exercises (id TEXT PRIMARY KEY NOT NULL, routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE, exercise_slug TEXT NOT NULL, exercise_name TEXT NOT NULL, position INTEGER NOT NULL);
    CREATE TABLE workout_sessions (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL, status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'discarded')), started_at TEXT NOT NULL, ended_at TEXT);
    CREATE TABLE workout_exercises (id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE, exercise_slug TEXT NOT NULL, exercise_name_snapshot TEXT NOT NULL, rest_override_seconds INTEGER, position INTEGER NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE set_entries (id TEXT PRIMARY KEY NOT NULL, workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE, set_index INTEGER NOT NULL, set_type TEXT NOT NULL DEFAULT 'working' CHECK (set_type IN ('warmup', 'working')), reps INTEGER NOT NULL, load_kg REAL NOT NULL DEFAULT 0, rpe REAL, completed_at TEXT NOT NULL);
    INSERT INTO routines VALUES ('routine-1', 'Push day', 120, '2026-01-01', '2026-01-01');
    INSERT INTO routine_exercises VALUES ('routine-ex-1', 'routine-1', 'bench-press', 'Bench press', 0);
    INSERT INTO workout_sessions VALUES ('session-1', 'Push day', 'routine-1', 'completed', '2026-01-02T10:00:00Z', '2026-01-02T11:00:00Z');
    INSERT INTO workout_exercises VALUES ('workout-ex-1', 'session-1', 'bench-press', 'Bench press', 120, 0, '2026-01-02T10:00:00Z');
    INSERT INTO set_entries VALUES ('set-1', 'workout-ex-1', 1, 'working', 8, 40, 8, '2026-01-02T10:10:00Z');
  `);
  return {
    native,
    getFirstAsync: async (sql, ...values) => native.prepare(sql).get(...values),
    execAsync: async (sql) => {
      if (existingCatalogFavorite && sql.includes('PRAGMA user_version = 4')) {
        native.prepare(`INSERT INTO foods (id, source, source_food_id, name, is_custom, is_favorite, created_at, updated_at)
          VALUES ('legacy-favorite', 'usda', '123', 'Banana', 0, 1, '2026-01-01', '2026-01-01')`).run();
      }
      native.exec(sql);
    },
    runAsync: async (sql, ...values) => native.prepare(sql).run(...values),
    getAllAsync: async (sql, ...values) => native.prepare(sql).all(...values),
    withTransactionAsync: async (callback) => {
      native.exec('BEGIN');
      try { await callback(); native.exec('COMMIT'); }
      catch (error) { native.exec('ROLLBACK'); throw error; }
    },
  };
}

test('migration preserves workout history and adds nutrition storage', async () => {
  const db = legacyDatabase();
  try {
    await migrateWorkoutDatabase(db);
    const row = db.native.prepare(`
      SELECT r.name AS routine_name, re.target_sets, s.name AS session_name,
        we.exercise_name_snapshot, se.reps, se.load_kg, se.rpe, se.set_type,
        se.is_completed, se.notes
      FROM routines r
      JOIN routine_exercises re ON re.routine_id = r.id
      JOIN workout_sessions s ON s.routine_id = r.id
      JOIN workout_exercises we ON we.session_id = s.id
      JOIN set_entries se ON se.workout_exercise_id = we.id
      WHERE se.id = 'set-1'
    `).get();

    assert.equal(db.native.prepare('PRAGMA user_version').get().user_version, 8);
    assert.deepEqual({ ...row }, {
      routine_name: 'Push day', target_sets: null, session_name: 'Push day',
      exercise_name_snapshot: 'Bench press', reps: 8, load_kg: 40, rpe: 8,
      set_type: 'working', is_completed: 1, notes: null,
    });
    const nutritionTables = db.native.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((table) => table.name);
    for (const table of ['nutrition_profile', 'foods', 'food_nutrients', 'food_logs', 'food_log_nutrients', 'nutrition_goals', 'music_tracks', 'music_playlists', 'music_playlist_tracks', 'music_local_files']) {
      assert.ok(nutritionTables.includes(table), `${table} exists after migration`);
    }
    db.native.prepare(`INSERT INTO foods (id, source, name, is_custom, created_at, updated_at)
      VALUES ('custom-food-1', 'custom', 'Test oats', 1, '2026-01-01', '2026-01-01')`).run();
    db.native.prepare(`INSERT INTO food_nutrients (food_id, nutrient_key, amount_per_100g_scaled, unit)
      VALUES ('custom-food-1', 'energy_kcal', 389000000, 'kcal')`).run();
    db.native.prepare(`INSERT INTO food_logs (id, food_id, food_name_snapshot, consumed_grams, meal_type, consumed_at, local_date, source_kind, created_at, updated_at)
      VALUES ('food-log-1', 'custom-food-1', 'Test oats', 50, 'breakfast', '2026-01-02T07:00:00Z', '2026-01-02', 'manual', '2026-01-02', '2026-01-02')`).run();
    db.native.prepare(`INSERT INTO food_log_nutrients (food_log_id, nutrient_key, amount_scaled, unit)
      VALUES ('food-log-1', 'energy_kcal', 194500000, 'kcal')`).run();
    db.native.prepare(`UPDATE food_nutrients SET amount_per_100g_scaled = 400000000 WHERE food_id = 'custom-food-1'`).run();
    assert.equal(db.native.prepare('SELECT amount_scaled FROM food_log_nutrients WHERE food_log_id = ?').get('food-log-1').amount_scaled, 194500000);
    db.native.prepare(`INSERT INTO set_entries (id, workout_exercise_id, set_index, set_type, reps, load_kg, is_completed, completed_at)
      VALUES ('set-2', 'workout-ex-1', 2, 'drop', 6, 30, 1, '2026-01-02T10:15:00Z')`).run();
    db.native.prepare(`INSERT INTO exercises (id, name, primary_muscles_json, secondary_muscles_json, equipment_json, is_custom, created_at, updated_at)
      VALUES ('custom-1', 'Band pull apart', '["Shoulders"]', '[]', '["Band"]', 1, '2026-01-03', '2026-01-03')`).run();
    assert.equal(db.native.prepare('SELECT set_type FROM set_entries WHERE id = ?').get('set-2').set_type, 'drop');
    assert.equal(db.native.prepare('SELECT name FROM exercises WHERE id = ?').get('custom-1').name, 'Band pull apart');
  } finally {
    db.native.close();
  }
});

test('migration adds nullable target guidance to active workout exercises', async () => {
  const db = legacyDatabase();
  try {
    await migrateWorkoutDatabase(db);
    const row = db.native.prepare(`
      SELECT we.target_sets, we.target_reps_min, we.target_reps_max
      FROM workout_exercises we
      WHERE we.id = 'workout-ex-1'
    `).get();

    assert.deepEqual({ ...row }, {
      target_sets: null,
      target_reps_min: null,
      target_reps_max: null,
    });
  } finally {
    db.native.close();
  }
});

test('sync migration captures local edits, deletions, ownership, and suppresses remote echoes', async () => {
  const db = legacyDatabase();
  try {
    await migrateWorkoutDatabase(db);
    const ownerId = '11111111-1111-4111-8111-111111111111';
    db.native.prepare("UPDATE app_settings SET value = ? WHERE key = 'sync_current_owner_id'").run(ownerId);
    db.native.prepare("UPDATE routines SET owner_id = ? WHERE id = 'routine-1'").run(ownerId);
    db.native.prepare("UPDATE routine_exercises SET owner_id = ? WHERE routine_id = 'routine-1'").run(ownerId);
    db.native.prepare("UPDATE workout_sessions SET owner_id = ? WHERE id = 'session-1'").run(ownerId);
    db.native.prepare("UPDATE workout_exercises SET owner_id = ? WHERE session_id = 'session-1'").run(ownerId);
    db.native.prepare("UPDATE set_entries SET owner_id = ? WHERE workout_exercise_id = 'workout-ex-1'").run(ownerId);

    const routineOwner = db.native.prepare("SELECT owner_id FROM routines WHERE id = 'routine-1'").get().owner_id;
    assert.equal(routineOwner, ownerId);
    assert.equal(db.native.prepare("SELECT owner_id FROM set_entries WHERE id = 'set-1'").get().owner_id, ownerId);
    assert.equal(db.native.prepare("SELECT operation FROM sync_queue WHERE entity_type = 'routines' AND entity_id = 'routine-1'").get().operation, 'upsert');

    db.native.prepare("DELETE FROM routine_exercises WHERE id = 'routine-ex-1'").run();
    assert.equal(db.native.prepare("SELECT operation FROM sync_queue WHERE entity_type = 'routine_exercises' AND entity_id = 'routine-ex-1'").get().operation, 'delete');

    db.native.prepare(`INSERT INTO foods (id, source, name, is_custom, created_at, updated_at)
      VALUES ('custom-food-sync', 'custom', 'Oats', 1, '2026-01-01', '2026-01-01')`).run();
    db.native.prepare(`INSERT INTO food_nutrients (food_id, nutrient_key, amount_per_100g_scaled, unit)
      VALUES ('custom-food-sync', 'energy_kcal', 389000000, 'kcal')`).run();
    assert.equal(db.native.prepare("SELECT operation FROM sync_queue WHERE entity_type = 'foods' AND entity_id = 'custom-food-sync'").get().operation, 'upsert');
    db.native.prepare("DELETE FROM foods WHERE id = 'custom-food-sync'").run();
    assert.equal(db.native.prepare("SELECT operation FROM sync_queue WHERE entity_type = 'foods' AND entity_id = 'custom-food-sync'").get().operation, 'delete');

    db.native.prepare(`INSERT INTO foods (id, source, source_food_id, name, is_custom, is_favorite, created_at, updated_at)
      VALUES ('usda-favorite', 'usda', '2', 'Banana', 0, 0, '2026-01-01', '2026-01-01')`).run();
    db.native.prepare("UPDATE foods SET is_favorite = 1 WHERE id = 'usda-favorite'").run();
    assert.equal(db.native.prepare("SELECT operation FROM sync_queue WHERE entity_type = 'catalog_food_favorites' AND entity_id = 'usda-favorite'").get().operation, 'upsert');

    db.native.prepare("UPDATE app_settings SET value = 'true' WHERE key = 'sync_remote_apply'").run();
    const before = db.native.prepare('SELECT COUNT(*) AS count FROM sync_queue').get().count;
    db.native.prepare("UPDATE routines SET notes = 'remote change' WHERE id = 'routine-1'").run();
    assert.equal(db.native.prepare('SELECT COUNT(*) AS count FROM sync_queue').get().count, before);
    db.native.prepare("UPDATE app_settings SET value = 'false' WHERE key = 'sync_remote_apply'").run();

    db.native.prepare("UPDATE app_settings SET value = '' WHERE key = 'sync_current_owner_id'").run();
    db.native.prepare(`INSERT INTO music_tracks (id, title, artist, created_at, updated_at)
      VALUES ('sha256:${'b'.repeat(64)}', 'Guest track', 'Artist', '2026-01-01', '2026-01-01')`).run();
    assert.equal(db.native.prepare("SELECT COUNT(*) AS count FROM sync_queue WHERE entity_type = 'music_tracks'").get().count, 0);
    db.native.prepare("UPDATE app_settings SET value = ? WHERE key = 'sync_current_owner_id'").run(ownerId);

    db.native.prepare(`INSERT INTO music_tracks (id, title, artist, created_at, updated_at)
      VALUES ('sha256:${'a'.repeat(64)}', 'Track', 'Artist', '2026-01-01', '2026-01-01')`).run();
    db.native.prepare(`INSERT INTO music_playlists (id, name, created_at, updated_at)
      VALUES ('playlist-1', 'Gym', '2026-01-01', '2026-01-01')`).run();
    db.native.prepare(`INSERT INTO music_playlist_tracks (id, playlist_id, track_id, position, created_at, updated_at)
      VALUES ('playlist-1:sha256:${'a'.repeat(64)}', 'playlist-1', 'sha256:${'a'.repeat(64)}', 0, '2026-01-01', '2026-01-01')`).run();
    for (const entityType of ['music_tracks', 'music_playlists', 'music_playlist_tracks']) {
      assert.equal(db.native.prepare('SELECT operation FROM sync_queue WHERE entity_type = ?').get(entityType).operation, 'upsert');
    }
    assert.equal(db.native.prepare("SELECT owner_id FROM music_playlist_tracks WHERE id LIKE 'playlist-1:%'").get().owner_id, ownerId);
  } finally {
    db.native.close();
  }
});

test('sync migration queues a catalog favorite that existed before account sync', async () => {
  const db = legacyDatabase({ existingCatalogFavorite: true });
  try {
    await migrateWorkoutDatabase(db);
    const queued = db.native.prepare(`SELECT owner_id, operation FROM sync_queue
      WHERE entity_type = 'catalog_food_favorites' AND entity_id = 'legacy-favorite'`).get();
    assert.equal(queued.owner_id, null);
    assert.equal(queued.operation, 'upsert');

    const ownerId = '11111111-1111-4111-8111-111111111111';
    await createLocalSyncPort(async () => db).prepareOwner(ownerId);
    assert.equal(db.native.prepare(`SELECT owner_id FROM sync_queue
      WHERE entity_type = 'catalog_food_favorites' AND entity_id = 'legacy-favorite'`).get().owner_id, ownerId);
  } finally {
    db.native.close();
  }
});
