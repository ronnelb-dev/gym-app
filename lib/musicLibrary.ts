import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from '@noble/hashes/sha2.js';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { parseFromTokenizer, type IAudioMetadata } from 'music-metadata';
import { AbstractTokenizer, type IRandomAccessTokenizer, type IReadChunkOptions } from 'strtok3';

import { getDatabase } from '@/lib/database';
import { syncLinkedAccountData } from '@/lib/accountSync';

const STORAGE_KEY = 'kinetrek_music_library_v1';
const PLAYBACK_KEY = 'kinetrek_music_playback_v1';
const musicDirectory = new Directory(Paths.document, 'music');
const HASH_CHUNK_BYTES = 1024 * 1024;

export type MusicTrack = { id: string; title: string; artist: string; album?: string | null; durationMs?: number | null; uri: string; favorite: boolean };
export type MusicPlaylist = { id: string; name: string; trackIds: string[] };
export type MusicLibrary = { tracks: MusicTrack[]; playlists: MusicPlaylist[] };

type LegacyLibrary = { tracks?: Array<Partial<MusicTrack>>; playlists?: Array<Partial<MusicPlaylist>> };
type MusicDbRow = { id: string; title: string; artist: string; album: string | null; duration_ms: number | null; is_favorite: number };
const emptyLibrary: MusicLibrary = { tracks: [], playlists: [] };

class ExpoFileTokenizer extends AbstractTokenizer implements IRandomAccessTokenizer {
  readonly fileInfo: { size: number; path: string };

  constructor(private readonly handle: ReturnType<File['open']>, path: string, size: number) {
    super({ onClose: async () => handle.close() });
    this.fileInfo = { size, path };
  }

  supportsRandomAccess() { return true; }
  setPosition(position: number) {
    if (!Number.isSafeInteger(position) || position < 0) throw new RangeError('File position must be a non-negative safe integer.');
    this.position = position;
  }

  async readBuffer(buffer: Uint8Array, options: IReadChunkOptions = {}) {
    const position = options.position ?? this.position;
    const length = options.length ?? buffer.byteLength;
    validateRead(buffer, length, position);
    this.handle.offset = position;
    const bytes = await this.handle.readBytes(length);
    buffer.set(bytes);
    this.position = position + bytes.byteLength;
    if (!options.mayBeLess && bytes.byteLength !== length) throw new Error('Unexpected end of audio file.');
    return bytes.byteLength;
  }

  async peekBuffer(buffer: Uint8Array, options: IReadChunkOptions = {}) {
    const position = options.position ?? this.position;
    const length = options.length ?? buffer.byteLength;
    validateRead(buffer, length, position);
    this.handle.offset = position;
    const bytes = await this.handle.readBytes(length);
    buffer.set(bytes);
    if (!options.mayBeLess && bytes.byteLength !== length) throw new Error('Unexpected end of audio file.');
    return bytes.byteLength;
  }
}

function validateRead(buffer: Uint8Array, length: number, position: number) {
  if (!Number.isSafeInteger(length) || length < 0 || length > buffer.byteLength) throw new RangeError('Invalid file read length.');
  if (!Number.isSafeInteger(position) || position < 0) throw new RangeError('Invalid file read position.');
}

async function hashFile(file: File) {
  const handle = file.open(FileMode.ReadOnly);
  try {
    const hasher = sha256.create();
    while (true) {
      const bytes = await handle.readBytes(HASH_CHUNK_BYTES);
      if (!bytes.byteLength) break;
      hasher.update(bytes);
    }
    return `sha256:${toHex(hasher.digest())}`;
  } finally {
    handle.close();
  }
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readTags(file: File): Promise<IAudioMetadata | null> {
  const size = file.size;
  if (typeof size !== 'number' || size <= 0) return null;
  const handle = file.open(FileMode.ReadOnly);
  const tokenizer = new ExpoFileTokenizer(handle, file.uri, size);
  try {
    return await parseFromTokenizer(tokenizer, { skipCovers: true });
  } catch {
    return null;
  } finally {
    await tokenizer.close();
  }
}

export async function readMusicLibrary(): Promise<MusicLibrary> {
  await migrateLegacyLibrary();
  const db = await getDatabase();
  const [tracks, localFiles, playlists, playlistRows] = await Promise.all([
    db.getAllAsync<MusicDbRow>('SELECT id, title, artist, album, duration_ms, is_favorite FROM music_tracks WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE'),
    db.getAllAsync<{ track_id: string; local_file_uri: string }>('SELECT track_id, local_file_uri FROM music_local_files'),
    db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM music_playlists WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE'),
    db.getAllAsync<{ playlist_id: string; track_id: string; position: number }>('SELECT playlist_id, track_id, position FROM music_playlist_tracks WHERE deleted_at IS NULL ORDER BY position'),
  ]);
  const localUriById = new Map(localFiles.map(({ track_id, local_file_uri }) => [track_id, local_file_uri]));
  return {
    tracks: tracks.map((track) => ({ ...rowToTrack(track), uri: localUriById.get(track.id) ?? '', favorite: Boolean(track.is_favorite) })),
    playlists: playlists.map((playlist) => ({ id: playlist.id, name: playlist.name, trackIds: playlistRows.filter((row) => row.playlist_id === playlist.id).map((row) => row.track_id) })),
  };
}

function rowToTrack(row: MusicDbRow) {
  return { id: row.id, title: row.title, artist: row.artist, album: row.album, durationMs: row.duration_ms };
}

export async function saveMusicLibrary(library: MusicLibrary) {
  const db = await getDatabase();
  const existing = await db.getAllAsync<MusicDbRow>('SELECT id, title, artist, album, duration_ms, is_favorite FROM music_tracks');
  const existingPlaylists = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM music_playlists');
  const existingMemberships = await db.getAllAsync<{ id: string; playlist_id: string; track_id: string; position: number }>('SELECT id, playlist_id, track_id, position FROM music_playlist_tracks');
  const trackById = new Map(existing.map((track) => [track.id, track]));
  const playlistById = new Map(existingPlaylists.map((playlist) => [playlist.id, playlist]));
  const membershipById = new Map(existingMemberships.map((membership) => [membership.id, membership]));
  const trackIds = new Set(library.tracks.map(({ id }) => id));
  const playlistIds = new Set(library.playlists.map(({ id }) => id));
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const track of library.tracks) {
      const current = trackById.get(track.id);
      const favorite = track.favorite ? 1 : 0;
      if (!current) {
        await db.runAsync('INSERT INTO music_tracks (id, title, artist, album, duration_ms, is_favorite, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', track.id, track.title, track.artist, track.album ?? null, track.durationMs ?? null, favorite, now, now);
      } else if (current.title !== track.title || current.artist !== track.artist || current.album !== (track.album ?? null) || current.duration_ms !== (track.durationMs ?? null) || current.is_favorite !== favorite) {
        await db.runAsync('UPDATE music_tracks SET title = ?, artist = ?, album = ?, duration_ms = ?, is_favorite = ?, updated_at = ?, deleted_at = NULL WHERE id = ?', track.title, track.artist, track.album ?? null, track.durationMs ?? null, favorite, now, track.id);
      }
      if (track.uri) await db.runAsync('INSERT INTO music_local_files (track_id, local_file_uri, updated_at) VALUES (?, ?, ?) ON CONFLICT(track_id) DO UPDATE SET local_file_uri = excluded.local_file_uri, updated_at = excluded.updated_at', track.id, track.uri, now);
    }
    for (const playlist of library.playlists) {
      const currentPlaylist = playlistById.get(playlist.id);
      if (!currentPlaylist) await db.runAsync('INSERT INTO music_playlists (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', playlist.id, playlist.name, now, now);
      else if (currentPlaylist.name !== playlist.name) await db.runAsync('UPDATE music_playlists SET name = ?, updated_at = ?, deleted_at = NULL WHERE id = ?', playlist.name, now, playlist.id);
      const oldRows = existingMemberships.filter((row) => row.playlist_id === playlist.id);
      const kept = new Set(playlist.trackIds);
      for (const row of oldRows) if (!kept.has(row.track_id)) await db.runAsync('DELETE FROM music_playlist_tracks WHERE id = ?', row.id);
      for (const [position, trackId] of playlist.trackIds.entries()) {
        if (!trackIds.has(trackId)) continue;
        const id = playlistTrackId(playlist.id, trackId);
        const currentMembership = membershipById.get(id);
        if (!currentMembership) await db.runAsync('INSERT INTO music_playlist_tracks (id, playlist_id, track_id, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', id, playlist.id, trackId, position, now, now);
        else if (currentMembership.position !== position) await db.runAsync('UPDATE music_playlist_tracks SET position = ?, updated_at = ?, deleted_at = NULL WHERE id = ?', position, now, id);
      }
    }
    for (const { id } of existing) if (!trackIds.has(id)) {
      await db.runAsync('DELETE FROM music_tracks WHERE id = ?', id);
      await db.runAsync('DELETE FROM music_local_files WHERE track_id = ?', id);
    }
    for (const { id } of existingPlaylists) if (!playlistIds.has(id)) await db.runAsync('DELETE FROM music_playlists WHERE id = ?', id);
  });
  void syncLinkedAccountData().catch(() => {});
}

function playlistTrackId(playlistId: string, trackId: string) { return `${playlistId}:${trackId}`; }

async function migrateLegacyLibrary() {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  let value: LegacyLibrary;
  try { value = JSON.parse(raw) as LegacyLibrary; } catch { return; }
  const db = await getDatabase();
  const marker = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'music_library_v1_migrated'");
  if (marker?.value === 'true') {
    await AsyncStorage.removeItem(STORAGE_KEY);
    return;
  }
  const currentTracks = await db.getAllAsync<MusicDbRow>('SELECT id, title, artist, album, duration_ms, is_favorite FROM music_tracks WHERE deleted_at IS NULL');
  const currentFiles = await db.getAllAsync<{ track_id: string; local_file_uri: string }>('SELECT track_id, local_file_uri FROM music_local_files');
  const currentPlaylists = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM music_playlists WHERE deleted_at IS NULL');
  const currentPlaylistRows = await db.getAllAsync<{ playlist_id: string; track_id: string; position: number }>('SELECT playlist_id, track_id, position FROM music_playlist_tracks WHERE deleted_at IS NULL ORDER BY position');
  const uriById = new Map(currentFiles.map(({ track_id, local_file_uri }) => [track_id, local_file_uri]));
  const tracks: MusicTrack[] = currentTracks.map((track) => ({ ...rowToTrack(track), uri: uriById.get(track.id) ?? '', favorite: Boolean(track.is_favorite) }));
  const idByLegacyId = new Map<string, string>();
  const tracksById = new Map(tracks.map((track) => [track.id, track]));
  for (const legacy of value.tracks ?? []) {
    if (typeof legacy.id !== 'string' || typeof legacy.uri !== 'string') continue;
    const file = new File(legacy.uri);
    if (!file.exists) continue;
    const id = await hashFile(file).catch(() => `legacy:${legacy.id}`);
    idByLegacyId.set(legacy.id, id);
    const tags = id.startsWith('sha256:') ? await readTags(file) : null;
    const migratedTrack: MusicTrack = {
      id,
      uri: file.uri,
      title: legacy.title?.trim() || tags?.common.title || legacyName(legacy.uri),
      artist: legacy.artist?.trim() || tags?.common.artist || 'Unknown artist',
      album: legacy.album ?? tags?.common.album ?? null,
      durationMs: legacy.durationMs ?? (tags?.format.duration ? Math.round(tags.format.duration * 1000) : null),
      favorite: Boolean(legacy.favorite),
    };
    const currentTrack = tracksById.get(id);
    tracksById.set(id, currentTrack ? { ...currentTrack, uri: migratedTrack.uri, favorite: currentTrack.favorite || migratedTrack.favorite } : migratedTrack);
  }
  const playlistsById = new Map<string, MusicPlaylist>(currentPlaylists.map((playlist) => [playlist.id, {
    ...playlist,
    trackIds: currentPlaylistRows.filter((row) => row.playlist_id === playlist.id).map((row) => row.track_id),
  }]));
  for (const legacy of value.playlists ?? []) {
    if (typeof legacy?.id !== 'string' || typeof legacy.name !== 'string' || !Array.isArray(legacy.trackIds)) continue;
    const trackIds = legacy.trackIds.map((id) => typeof id === 'string' ? idByLegacyId.get(id) : undefined).filter((id): id is string => Boolean(id));
    const existingPlaylist = playlistsById.get(legacy.id);
    playlistsById.set(legacy.id, existingPlaylist ? { ...existingPlaylist, trackIds: [...new Set([...existingPlaylist.trackIds, ...trackIds])] } : { id: legacy.id, name: legacy.name, trackIds });
  }
  await saveMusicLibrary({ tracks: [...tracksById.values()], playlists: [...playlistsById.values()] });
  const playbackRaw = await AsyncStorage.getItem(PLAYBACK_KEY);
  if (playbackRaw) {
    try {
      const playback = JSON.parse(playbackRaw) as { currentId?: string; queue?: string[] };
      if (playback.currentId && idByLegacyId.has(playback.currentId)) playback.currentId = idByLegacyId.get(playback.currentId);
      if (playback.queue) playback.queue = playback.queue.map((id) => idByLegacyId.get(id)).filter((id): id is string => Boolean(id));
      await AsyncStorage.setItem(PLAYBACK_KEY, JSON.stringify(playback));
    } catch { /* The library migration can complete even if an old playback snapshot is malformed. */ }
  }
  await db.runAsync("INSERT INTO app_settings (key, value) VALUES ('music_library_v1_migrated', 'true') ON CONFLICT(key) DO UPDATE SET value = 'true'");
  await AsyncStorage.removeItem(STORAGE_KEY);
}

function legacyName(uri: string) {
  return decodeURIComponent(uri.split('/').at(-1) ?? 'Untitled audio').replace(/\.[^.]+$/, '') || 'Untitled audio';
}

export async function importMusicFile(uri: string, name: string): Promise<MusicTrack> {
  musicDirectory.create({ idempotent: true, intermediates: true });
  const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const destination = new File(musicDirectory, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName || 'audio'}`);
  await new File(uri).copy(destination);
  const id = await hashFile(destination);
  const metadata = await readTags(destination);
  const track: MusicTrack = {
    id,
    title: metadata?.common.title?.trim() || name.replace(/\.[^.]+$/, '') || 'Untitled audio',
    artist: metadata?.common.artist?.trim() || 'Unknown artist',
    album: metadata?.common.album ?? null,
    durationMs: metadata?.format.duration ? Math.round(metadata.format.duration * 1000) : null,
    uri: destination.uri,
    favorite: false,
  };
  const db = await getDatabase();
  const saved = await db.getFirstAsync<{ is_favorite: number }>('SELECT is_favorite FROM music_tracks WHERE id = ?', id);
  track.favorite = Boolean(saved?.is_favorite);
  await db.runAsync('INSERT INTO music_local_files (track_id, local_file_uri, updated_at) VALUES (?, ?, ?) ON CONFLICT(track_id) DO UPDATE SET local_file_uri = excluded.local_file_uri, updated_at = excluded.updated_at', id, destination.uri, new Date().toISOString());
  return track;
}

export async function relinkMusicFile(trackId: string, uri: string, name: string) {
  const file = new File(uri);
  musicDirectory.create({ idempotent: true, intermediates: true });
  const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const destination = new File(musicDirectory, `relinked-${Date.now()}-${safeName || 'audio'}`);
  await file.copy(destination);
  const db = await getDatabase();
  await db.runAsync('INSERT INTO music_local_files (track_id, local_file_uri, updated_at) VALUES (?, ?, ?) ON CONFLICT(track_id) DO UPDATE SET local_file_uri = excluded.local_file_uri, updated_at = excluded.updated_at', trackId, destination.uri, new Date().toISOString());
  return true;
}

export async function removeMusicFile(track: MusicTrack) {
  if (!track.uri) return;
  const file = new File(track.uri);
  if (file.exists) file.delete();
}
