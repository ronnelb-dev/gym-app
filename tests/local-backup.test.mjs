import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { createLocalBackup, parseLocalBackup, restoreLocalBackup } from '../lib/localBackup.ts';
import { migrateWorkoutDatabase } from '../lib/workoutMigrations.ts';

function database() {
  const native = new DatabaseSync(':memory:');
  native.exec('PRAGMA foreign_keys = ON;');
  return {
    native,
    getFirstAsync: async (sql, ...values) => native.prepare(sql).get(...values) ?? null,
    getAllAsync: async (sql, ...values) => native.prepare(sql).all(...values),
    runAsync: async (sql, ...values) => native.prepare(sql).run(...values),
    execAsync: async (sql) => native.exec(sql),
    withTransactionAsync: async (callback) => {
      native.exec('BEGIN');
      try { await callback(); native.exec('COMMIT'); }
      catch (error) { native.exec('ROLLBACK'); throw error; }
    },
  };
}

async function migratedDatabase() {
  const db = database();
  await migrateWorkoutDatabase(db);
  return db;
}

function seedCatalogRows(db) {
  db.native.prepare(`INSERT INTO app_settings (key, value) VALUES ('usda_food_catalog_version', 'seed-version')`).run();
  db.native.prepare(`INSERT INTO exercises (id, name, is_custom, created_at, updated_at)
    VALUES ('builtin-exercise', 'Squat', 0, '2026-01-01', '2026-01-01')`).run();
  db.native.prepare(`INSERT INTO foods (id, source, source_food_id, name, is_custom, is_favorite, created_at, updated_at)
    VALUES ('usda-1', 'usda', '1', 'Apple', 0, 1, '2026-01-01', '2026-01-01')`).run();
  db.native.prepare(`INSERT INTO food_nutrients (food_id, nutrient_key, amount_per_100g_scaled, unit)
    VALUES ('usda-1', 'energy_kcal', 52000000, 'kcal')`).run();
}

function seedUserRows(db) {
  db.native.prepare(`INSERT INTO exercises (id, name, is_custom, primary_muscles_json, secondary_muscles_json, equipment_json, created_at, updated_at)
    VALUES ('custom-exercise', 'Band row', 1, '["Back"]', '[]', '["Band"]', '2026-01-01', '2026-01-01')`).run();
  db.native.prepare(`INSERT INTO routines (id, name, rest_override_seconds, created_at, updated_at, notes, archived_at, deleted_at)
    VALUES ('routine-1', 'Upper body', 90, '2026-01-01', '2026-01-01', NULL, NULL, NULL)`).run();
  db.native.prepare(`INSERT INTO routine_exercises (id, routine_id, exercise_slug, exercise_name, position, exercise_id, created_at, updated_at)
    VALUES ('routine-exercise-1', 'routine-1', 'custom-exercise', 'Band row', 0, 'custom-exercise', '2026-01-01', '2026-01-01')`).run();
  db.native.prepare(`INSERT INTO workout_sessions (id, name, routine_id, status, started_at, ended_at, updated_at)
    VALUES ('session-1', 'Upper body', 'routine-1', 'completed', '2026-01-02T10:00:00Z', '2026-01-02T11:00:00Z', '2026-01-02T11:00:00Z')`).run();
  db.native.prepare(`INSERT INTO workout_exercises (id, session_id, exercise_slug, exercise_name_snapshot, position, created_at, exercise_id, started_at, updated_at)
    VALUES ('workout-exercise-1', 'session-1', 'custom-exercise', 'Band row', 0, '2026-01-02T10:00:00Z', 'custom-exercise', '2026-01-02T10:00:00Z', '2026-01-02T10:00:00Z')`).run();
  db.native.prepare(`INSERT INTO set_entries (id, workout_exercise_id, set_index, set_type, reps, load_kg, is_completed, completed_at, created_at, updated_at)
    VALUES ('set-1', 'workout-exercise-1', 1, 'working', 12, 20, 1, '2026-01-02T10:10:00Z', '2026-01-02T10:10:00Z', '2026-01-02T10:10:00Z')`).run();
  db.native.prepare(`INSERT INTO nutrition_profile (id, age_years, formula_factor, height_cm, weight_kg, activity_level, created_at, updated_at)
    VALUES ('profile-1', 30, 'female', 165, 60, 'moderate', '2026-01-01', '2026-01-01')`).run();
  db.native.prepare(`INSERT INTO foods (id, source, name, brand, is_custom, is_favorite, created_at, updated_at)
    VALUES ('custom-food-1', 'custom', 'Oats', 'Test brand', 1, 1, '2026-01-01', '2026-01-01')`).run();
  db.native.prepare(`INSERT INTO food_nutrients (food_id, nutrient_key, amount_per_100g_scaled, unit, source_label)
    VALUES ('custom-food-1', 'energy_kcal', 389000000, 'kcal', 'User entered')`).run();
  db.native.prepare(`INSERT INTO food_logs (id, food_id, food_name_snapshot, consumed_grams, meal_type, consumed_at, local_date, source_kind, created_at, updated_at)
    VALUES ('food-log-1', 'custom-food-1', 'Oats', 50, 'breakfast', '2026-01-02T07:00:00Z', '2026-01-02', 'manual', '2026-01-02', '2026-01-02')`).run();
  db.native.prepare(`INSERT INTO food_log_nutrients (food_log_id, nutrient_key, amount_scaled, unit)
    VALUES ('food-log-1', 'energy_kcal', 194500000, 'kcal')`).run();
  db.native.prepare(`INSERT INTO nutrition_goals (id, goal_type, daily_energy_target_kcal, macro_mode, protein_target_g, carbohydrate_target_g, fat_target_g, protein_percent, carbohydrate_percent, fat_percent, starts_on, source, created_at, updated_at)
    VALUES ('goal-1', 'deficit', 1800, 'percentage_split', 135, 202.5, 50, 30, 45, 25, '2026-01-02', 'manual', '2026-01-02', '2026-01-02')`).run();
  db.native.prepare(`INSERT INTO app_settings (key, value) VALUES ('default_rest_seconds', '120'), ('auto_start_rest', 'false')`).run();
}

test('local backup excludes bundled catalog and restores user data without duplicating it', async () => {
  const source = await migratedDatabase();
  const destination = await migratedDatabase();
  try {
    seedCatalogRows(source);
    seedUserRows(source);
    seedCatalogRows(destination);
    const payload = await createLocalBackup(source);
    const parsed = parseLocalBackup(payload);

    assert.equal(parsed.data.exercises.length, 1);
    assert.equal(parsed.data.foods.length, 1);
    assert.equal(parsed.data.food_nutrients.length, 1);
    assert.deepEqual(parsed.catalogFoodFavoriteIds, ['usda-1']);
    assert.deepEqual(parsed.data.app_settings.map(({ key }) => key).sort(), ['auto_start_rest', 'default_rest_seconds', 'weight_display_unit']);
    assert.equal(JSON.stringify(parsed).includes('builtin-exercise'), false);
    assert.equal(JSON.stringify(parsed.data).includes('usda-1'), false);
    assert.equal(JSON.stringify(parsed).includes('seed-version'), false);

    await restoreLocalBackup(destination, parsed);
    await restoreLocalBackup(destination, parsed);

    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM routines').get().count, 1);
    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM set_entries').get().count, 1);
    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM food_logs').get().count, 1);
    assert.equal(destination.native.prepare('SELECT amount_scaled FROM food_log_nutrients WHERE food_log_id = ?').get('food-log-1').amount_scaled, 194500000);
    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM nutrition_goals').get().count, 1);
    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM exercises WHERE is_custom = 1').get().count, 1);
    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM exercises WHERE id = ?').get('builtin-exercise').count, 1);
    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM foods WHERE is_custom = 1').get().count, 1);
    assert.equal(destination.native.prepare('SELECT COUNT(*) AS count FROM foods WHERE id = ?').get('usda-1').count, 1);
    assert.equal(destination.native.prepare('SELECT is_favorite FROM foods WHERE id = ?').get('usda-1').is_favorite, 1);
    assert.equal(destination.native.prepare('SELECT value FROM app_settings WHERE key = ?').get('usda_food_catalog_version').value, 'seed-version');
  } finally {
    source.native.close();
    destination.native.close();
  }
});

test('version 1 backup imports with an empty body-weight section', async () => {
  const db = await migratedDatabase();
  try {
    const current = await createLocalBackup(db);
    const version1 = structuredClone(current);
    version1.version = 1;
    delete version1.data.body_weight_entries;
    const parsed = parseLocalBackup(version1);
    assert.equal(parsed.version, 2);
    assert.deepEqual(parsed.data.body_weight_entries, []);
  } finally {
    db.native.close();
  }
});

test('invalid or constraint-breaking backup data leaves the existing database intact', async () => {
  const db = await migratedDatabase();
  try {
    seedUserRows(db);
    assert.throws(() => parseLocalBackup('{"format":"wrong","version":1}'), /not a supported Kinetrek backup/);

    const parsed = parseLocalBackup(await createLocalBackup(db));
    const withOwnershipField = structuredClone(parsed);
    withOwnershipField.data.routines[0].owner_id = 'account-id';
    assert.throws(() => parseLocalBackup(withOwnershipField), /unsupported fields/);
    const withBundledFood = structuredClone(parsed);
    withBundledFood.data.foods.push({ ...withBundledFood.data.foods[0], id: 'usda-injected', source: 'usda', is_custom: 0 });
    assert.throws(() => parseLocalBackup(withBundledFood), /bundled foods/);

    parsed.data.set_entries[0].workout_exercise_id = 'missing-parent';
    await assert.rejects(() => restoreLocalBackup(db, parsed));

    assert.equal(db.native.prepare('SELECT COUNT(*) AS count FROM routines WHERE id = ?').get('routine-1').count, 1);
    assert.equal(db.native.prepare('SELECT COUNT(*) AS count FROM food_logs WHERE id = ?').get('food-log-1').count, 1);
  } finally {
    db.native.close();
  }
});
