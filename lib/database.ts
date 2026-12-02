import * as SQLite from 'expo-sqlite';

import { migrateWorkoutDatabase } from '@/lib/workoutMigrations';
import { createLocalId } from '@/lib/ids';

export { createLocalId } from '@/lib/ids';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) databasePromise = openAndPrepareDatabase();
  return databasePromise;
}

async function openAndPrepareDatabase() {
  const db = await SQLite.openDatabaseAsync('kinetrek.db');
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrateWorkoutDatabase(db);
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE app_settings SET value = 'true' WHERE key = 'sync_remote_apply'");
    await db.runAsync('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', 'default_rest_seconds', '90');
    await db.runAsync('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', 'auto_start_rest', 'true');
    await db.runAsync("UPDATE app_settings SET value = 'false' WHERE key = 'sync_remote_apply'");
  });
  return db;
}
