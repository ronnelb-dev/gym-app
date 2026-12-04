import test from 'node:test';
import assert from 'node:assert/strict';

import { syncAccountData } from '../lib/syncEngine.ts';

test('sync pulls owner rows before uploading queued local changes and saves progress', async () => {
  const ownerId = 'owner-1';
  const queue = [{ id: 1, entity_type: 'routines', entity_id: 'routine-1', owner_id: ownerId, operation: 'upsert', queued_at: '2026-01-02T00:00:00.000Z' }];
  const applied = [];
  const uploaded = [];
  const cursors = new Map();
  let savedAt = null;
  const local = {
    prepareOwner: async () => {},
    listPending: async (_owner, limit) => queue.slice(0, limit),
    readEntity: async () => ({ id: 'routine-1', owner_id: ownerId, updated_at: '2026-01-02T00:00:00.000Z', name: 'Push day' }),
    applyRemoteRows: async (entity, rows) => { applied.push([entity, ...rows]); return rows.length; },
    applyRemoteTombstones: async (rows) => rows.length,
    markQueueSynced: async (ids) => { for (const id of ids) queue.splice(queue.findIndex((entry) => entry.id === id), 1); },
    markQueueFailed: async () => assert.fail('unexpected upload failure'),
    getRetryAfter: async () => null,
    recordSyncFailure: async () => new Date().toISOString(),
    clearRetryState: async () => {},
    getCursor: async (entity) => cursors.get(entity) ?? null,
    saveCursor: async (entity, cursor) => cursors.set(entity, cursor),
    pendingCount: async () => queue.length,
    lastSuccessfulSync: async () => savedAt,
    setLastSuccessfulSync: async (value) => { savedAt = value; },
    resetCursors: async () => cursors.clear(),
  };
  const remote = {
    pullRows: async (entity) => entity === 'routines'
      ? { rows: [{ id: 'remote-routine', owner_id: ownerId, updated_at: '2026-01-01T00:00:00.000Z' }], nextCursor: { updatedAt: '2026-01-01T00:00:00.000Z', id: 'remote-routine' }, hasMore: false }
      : { rows: [], nextCursor: null, hasMore: false },
    pullTombstones: async () => ({ rows: [], nextCursor: null, hasMore: false }),
    upsertRows: async (entity, rows) => uploaded.push([entity, ...rows]),
    upsertTombstones: async () => {},
  };

  const result = await syncAccountData(ownerId, 'device-1', local, remote);
  const nonEmptyApplications = applied.filter((application) => application.length > 1);
  assert.equal(nonEmptyApplications.length, 1);
  assert.equal(nonEmptyApplications[0][0], 'routines');
  assert.equal(uploaded.length, 1);
  assert.equal(uploaded[0][0], 'routines');
  assert.equal(result.uploaded, 1);
  assert.equal(result.downloaded, 1);
  assert.equal(result.pendingCount, 0);
  assert.ok(savedAt);
  assert.equal(cursors.get('routines').id, 'remote-routine');
});

test('sync converts a queued hard delete to an owner tombstone', async () => {
  const ownerId = 'owner-1';
  const queue = [{ id: 2, entity_type: 'foods', entity_id: 'food-1', owner_id: ownerId, operation: 'delete', queued_at: '2026-01-02T00:00:00.000Z' }];
  let tombstones = [];
  const local = {
    prepareOwner: async () => {},
    listPending: async () => queue,
    readEntity: async () => null,
    applyRemoteRows: async () => 0,
    applyRemoteTombstones: async () => 0,
    markQueueSynced: async () => queue.splice(0),
    markQueueFailed: async () => assert.fail('unexpected upload failure'),
    getRetryAfter: async () => null,
    recordSyncFailure: async () => new Date().toISOString(),
    clearRetryState: async () => {},
    getCursor: async () => null,
    saveCursor: async () => {},
    pendingCount: async () => queue.length,
    lastSuccessfulSync: async () => null,
    setLastSuccessfulSync: async () => {},
    resetCursors: async () => {},
  };
  const remote = {
    pullRows: async () => ({ rows: [], nextCursor: null, hasMore: false }),
    pullTombstones: async () => ({ rows: [], nextCursor: null, hasMore: false }),
    upsertRows: async () => assert.fail('delete must not upload a row'),
    upsertTombstones: async (rows) => { tombstones = rows; },
  };
  await syncAccountData(ownerId, 'device-1', local, remote);
  assert.deepEqual(tombstones, [{ entity_type: 'foods', entity_id: 'food-1', owner_id: ownerId, deleted_at: '2026-01-02T00:00:00.000Z', updated_at: '2026-01-02T00:00:00.000Z' }]);
});

test('a failed pull records a retry window and the next sync defers network work', async () => {
  const ownerId = 'owner-1';
  let retryAfter = null;
  let consecutiveFailures = 0;
  let remoteCalls = 0;
  const local = {
    prepareOwner: async () => {},
    getRetryAfter: async () => retryAfter && Date.parse(retryAfter) > Date.now() ? retryAfter : null,
    recordSyncFailure: async () => {
      consecutiveFailures += 1;
      retryAfter = new Date(Date.now() + 5_000).toISOString();
      return retryAfter;
    },
    pendingCount: async () => 2,
    lastSuccessfulSync: async () => null,
    getCursor: async () => null,
    applyRemoteRows: async () => 0,
    applyRemoteTombstones: async () => 0,
  };
  const remote = {
    pullTombstones: async () => { remoteCalls += 1; return { rows: [], nextCursor: null, hasMore: false }; },
    pullRows: async () => { remoteCalls += 1; throw new Error('Offline'); },
  };

  await assert.rejects(syncAccountData(ownerId, 'device-1', local, remote), /Offline/);
  const callsAfterFailure = remoteCalls;
  const deferred = await syncAccountData(ownerId, 'device-1', local, remote);

  assert.equal(consecutiveFailures, 1);
  assert.equal(remoteCalls, callsAfterFailure);
  assert.equal(deferred.retryAfter, retryAfter);
  assert.equal(deferred.pendingCount, 2);
  assert.equal(deferred.lastSyncedAt, null);
});

test('a connectivity recovery can retry immediately during a persisted backoff window', async () => {
  const ownerId = 'owner-1';
  const retryAfter = new Date(Date.now() + 60_000).toISOString();
  let remoteCalls = 0;
  let savedAt = null;
  let clearedRetryState = false;
  const local = {
    prepareOwner: async () => {},
    getRetryAfter: async () => retryAfter,
    listPending: async () => [],
    applyRemoteRows: async () => 0,
    applyRemoteTombstones: async () => 0,
    getCursor: async () => null,
    saveCursor: async () => {},
    pendingCount: async () => 0,
    lastSuccessfulSync: async () => savedAt,
    setLastSuccessfulSync: async (value) => { savedAt = value; },
    clearRetryState: async () => { clearedRetryState = true; },
  };
  const remote = {
    pullTombstones: async () => { remoteCalls += 1; return { rows: [], nextCursor: null, hasMore: false }; },
    pullRows: async () => { remoteCalls += 1; return { rows: [], nextCursor: null, hasMore: false }; },
  };

  const result = await syncAccountData(ownerId, 'device-1', local, remote, true);

  assert.ok(remoteCalls > 0);
  assert.equal(result.retryAfter, null);
  assert.equal(result.pendingCount, 0);
  assert.ok(savedAt);
  assert.equal(clearedRetryState, true);
});
