import * as SQLite from 'expo-sqlite';

import { migrateWorkoutDatabase } from '@/lib/workoutMigrations';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) databasePromise = openAndPrepareDatabase();
  return databasePromise;
}

async function openAndPrepareDatabase() {
  const db = await SQLite.openDatabaseAsync('kinetrek.db');
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrateWorkoutDatabase(db);
  await db.runAsync('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', 'default_rest_seconds', '90');
  await db.runAsync('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', 'auto_start_rest', 'true');
  return db;
}

export function createLocalId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
