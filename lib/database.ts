import * as SQLite from 'expo-sqlite';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) databasePromise = openAndPrepareDatabase();
  return databasePromise;
}

async function openAndPrepareDatabase() {
  const db = await SQLite.openDatabaseAsync('kinetrek.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS routines (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      rest_override_seconds INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS routine_exercises (
      id TEXT PRIMARY KEY NOT NULL,
      routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
      exercise_slug TEXT NOT NULL,
      exercise_name TEXT NOT NULL,
      position INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workout_sessions (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'discarded')),
      started_at TEXT NOT NULL,
      ended_at TEXT
    );
    CREATE TABLE IF NOT EXISTS workout_exercises (
      id TEXT PRIMARY KEY NOT NULL,
      session_id TEXT NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
      exercise_slug TEXT NOT NULL,
      exercise_name_snapshot TEXT NOT NULL,
      rest_override_seconds INTEGER,
      position INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS set_entries (
      id TEXT PRIMARY KEY NOT NULL,
      workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
      set_index INTEGER NOT NULL,
      set_type TEXT NOT NULL DEFAULT 'working' CHECK (set_type IN ('warmup', 'working')),
      reps INTEGER NOT NULL,
      load_kg REAL NOT NULL DEFAULT 0,
      rpe REAL,
      completed_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS active_rest_timer (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      session_id TEXT NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
      duration_seconds INTEGER NOT NULL,
      end_at_ms INTEGER NOT NULL,
      notification_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('running', 'finished', 'skipped')),
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS workout_sessions_started_at_idx ON workout_sessions(started_at DESC);
    CREATE INDEX IF NOT EXISTS workout_exercises_session_order_idx ON workout_exercises(session_id, position);
    CREATE INDEX IF NOT EXISTS set_entries_workout_exercise_idx ON set_entries(workout_exercise_id, set_index);
    CREATE INDEX IF NOT EXISTS routine_exercises_order_idx ON routine_exercises(routine_id, position);
  `);
  await db.runAsync('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', 'default_rest_seconds', '90');
  await db.runAsync('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', 'auto_start_rest', 'true');
  return db;
}

export function createLocalId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
