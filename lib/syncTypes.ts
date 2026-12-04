export const SYNC_ENTITY_ORDER = [
  'routines',
  'exercises',
  'nutrition_profile',
  'body_weight_entries',
  'music_tracks',
  'music_playlists',
  'music_playlist_tracks',
  'foods',
  'workout_sessions',
  'routine_exercises',
  'food_logs',
  'nutrition_goals',
  'workout_exercises',
  'set_entries',
  'user_settings',
  'catalog_food_favorites',
] as const;

export type SyncEntityType = (typeof SYNC_ENTITY_ORDER)[number];
export type SyncOperation = 'upsert' | 'delete';
export type SyncRow = Record<string, unknown> & { id: string; owner_id: string; updated_at: string };
export type SyncCursor = { updatedAt: string; id: string } | null;
export type SyncTombstone = { entity_type: SyncEntityType; entity_id: string; owner_id: string; deleted_at: string; updated_at: string };
export type SyncQueueEntry = {
  id: number;
  entity_type: SyncEntityType;
  entity_id: string;
  owner_id: string | null;
  operation: SyncOperation;
  queued_at: string;
};

export type SyncStatus =
  | { kind: 'unconfigured'; pendingCount: 0 }
  | { kind: 'guest'; pendingCount: number }
  | { kind: 'idle'; pendingCount: number; lastSyncedAt: string | null }
  | { kind: 'syncing'; pendingCount: number; lastSyncedAt: string | null }
  | { kind: 'error'; pendingCount: number; lastSyncedAt: string | null; message: string };

export type SyncResult = { uploaded: number; downloaded: number; pendingCount: number; lastSyncedAt: string | null; retryAfter: string | null };

export type SyncPage = { rows: SyncRow[]; nextCursor: SyncCursor; hasMore: boolean };
export type TombstonePage = { rows: SyncTombstone[]; nextCursor: SyncCursor; hasMore: boolean };

export interface LocalSyncPort {
  listPending(ownerId: string, limit: number): Promise<SyncQueueEntry[]>;
  readEntity(entry: SyncQueueEntry, ownerId: string): Promise<SyncRow | null>;
  applyRemoteRows(entityType: SyncEntityType, rows: SyncRow[], ownerId: string): Promise<number>;
  applyRemoteTombstones(rows: SyncTombstone[], ownerId: string): Promise<number>;
  markQueueSynced(queueIds: number[]): Promise<void>;
  markQueueFailed(queueIds: number[], errorCode: string): Promise<void>;
  getRetryAfter(): Promise<string | null>;
  recordSyncFailure(): Promise<string>;
  clearRetryState(): Promise<void>;
  getCursor(entityType: SyncEntityType | 'tombstones'): Promise<SyncCursor>;
  saveCursor(entityType: SyncEntityType | 'tombstones', cursor: SyncCursor, deviceId: string): Promise<void>;
  pendingCount(): Promise<number>;
  lastSuccessfulSync(): Promise<string | null>;
  setLastSuccessfulSync(timestamp: string): Promise<void>;
  prepareOwner(ownerId: string): Promise<void>;
  resetCursors(): Promise<void>;
}

export interface RemoteSyncPort {
  pullRows(entityType: SyncEntityType, cursor: SyncCursor, limit: number): Promise<SyncPage>;
  pullTombstones(cursor: SyncCursor, limit: number): Promise<TombstonePage>;
  upsertRows(entityType: SyncEntityType, rows: SyncRow[]): Promise<void>;
  upsertTombstones(rows: SyncTombstone[]): Promise<void>;
}
