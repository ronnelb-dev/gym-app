import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { createLocalSyncPort } from '../lib/syncRepository.ts';

function createDatabase() {
  const native = new DatabaseSync(':memory:');
  native.exec(`
    CREATE TABLE app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    INSERT INTO app_settings (key, value) VALUES ('sync_remote_apply', 'false');
    CREATE TABLE sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      owner_id TEXT,
      operation TEXT NOT NULL,
      queued_at TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_error_code TEXT,
      UNIQUE (entity_type, entity_id)
    );
    CREATE TABLE routines (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      name TEXT NOT NULL,
      rest_override_seconds INTEGER,
      created_at TEXT,
      updated_at TEXT NOT NULL,
      notes TEXT,
      archived_at TEXT,
      deleted_at TEXT
    );
  `);
  return {
    native,
    getFirstAsync: async (sql, ...values) => native.prepare(sql).get(...values),
    getAllAsync: async (sql, ...values) => native.prepare(sql).all(...values),
    runAsync: async (sql, ...values) => native.prepare(sql).run(...values),
    withTransactionAsync: async (callback) => {
      native.exec('BEGIN');
      try { await callback(); native.exec('COMMIT'); }
      catch (error) { native.exec('ROLLBACK'); throw error; }
    },
  };
}

test('a newer remote routine replaces the stale local row and clears its pending upload', async () => {
  const ownerId = 'owner-1';
  const database = createDatabase();
  const port = createLocalSyncPort(async () => database);
  database.native.prepare('INSERT INTO routines (id, owner_id, name, updated_at) VALUES (?, ?, ?, ?)')
    .run('routine-1', ownerId, 'Older local name', '2026-01-01T10:00:00.000Z');
  database.native.prepare('INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at) VALUES (?, ?, ?, ?, ?)')
    .run('routines', 'routine-1', ownerId, 'upsert', '2026-01-01T10:00:00.000Z');

  await port.applyRemoteRows('routines', [{
    id: 'routine-1', owner_id: ownerId, name: 'Newer remote name', updated_at: '2026-01-01T11:00:00.000Z',
  }], ownerId);

  assert.equal(database.native.prepare('SELECT name FROM routines WHERE id = ?').get('routine-1').name, 'Newer remote name');
  assert.equal(database.native.prepare('SELECT COUNT(*) AS count FROM sync_queue').get().count, 0);
  database.native.close();
});

test('a newer local routine stays queued when an older remote version arrives', async () => {
  const ownerId = 'owner-1';
  const database = createDatabase();
  const port = createLocalSyncPort(async () => database);
  database.native.prepare('INSERT INTO routines (id, owner_id, name, updated_at) VALUES (?, ?, ?, ?)')
    .run('routine-1', ownerId, 'Newer local name', '2026-01-01T11:00:00.000Z');
  database.native.prepare('INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at) VALUES (?, ?, ?, ?, ?)')
    .run('routines', 'routine-1', ownerId, 'upsert', '2026-01-01T11:00:00.000Z');

  await port.applyRemoteRows('routines', [{
    id: 'routine-1', owner_id: ownerId, name: 'Older remote name', updated_at: '2026-01-01T10:00:00.000Z',
  }], ownerId);

  assert.equal(database.native.prepare('SELECT name FROM routines WHERE id = ?').get('routine-1').name, 'Newer local name');
  assert.equal(database.native.prepare('SELECT COUNT(*) AS count FROM sync_queue').get().count, 1);
  database.native.close();
});

test('sync failure backoff persists with increasing delays and clears after success', async () => {
  const database = createDatabase();
  const port = createLocalSyncPort(async () => database);
  const originalNow = Date.now;
  const now = Date.UTC(2026, 0, 1, 12);
  const delays = [5_000, 15_000, 60_000, 300_000, 900_000, 3_600_000, 3_600_000];
  Date.now = () => now;

  try {
    for (const delay of delays) {
      const retryAfter = await port.recordSyncFailure();
      assert.equal(retryAfter, new Date(now + delay).toISOString());
      assert.equal(await port.getRetryAfter(), retryAfter);
    }

    await port.clearRetryState();
    assert.equal(await port.getRetryAfter(), null);
    assert.equal(database.native.prepare("SELECT COUNT(*) AS count FROM app_settings WHERE key LIKE 'sync_%'").get().count, 1);
  } finally {
    Date.now = originalNow;
    database.native.close();
  }
});
