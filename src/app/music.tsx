import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Heading, Label } from '@/components/AppUI';
import { useMusicPlayer } from '../../components/MusicPlayer';
import { theme } from '@/constants/theme';
import { importMusicFile, readMusicLibrary, relinkMusicFile, removeMusicFile, type MusicPlaylist } from '@/lib/musicLibrary';

export default function MusicScreen() {
  const { library, current, queue, shuffle, repeatMode, status, player, playTrack, playPause, advance, toggleShuffle, cycleRepeat, setLibraryAndSave, setQueueAndPlay } = useMusicPlayer();
  const [playlistName, setPlaylistName] = useState('');
  const [query, setQuery] = useState('');
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [artistDraft, setArtistDraft] = useState('');
  const [progressWidth, setProgressWidth] = useState(0);
  const visible = library.tracks.filter((track) => `${track.title} ${track.artist}`.toLowerCase().includes(query.toLowerCase()));

  const importFiles = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
    if (result.canceled) return;
    try {
      const imported = await Promise.all(result.assets.map((asset) => importMusicFile(asset.uri, asset.name)));
      const byId = new Map(library.tracks.map((track) => [track.id, track]));
      for (const track of imported) byId.set(track.id, { ...byId.get(track.id), ...track });
      await setLibraryAndSave({ ...library, tracks: [...byId.values()] });
    } catch { Alert.alert('Import failed', 'The selected audio could not be copied into Kinetrek storage.'); }
  };

  const relinkTrack = async (trackId: string) => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: false, copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    try {
      await relinkMusicFile(trackId, asset.uri, asset.name);
      const refreshed = await readMusicLibrary();
      await setLibraryAndSave(refreshed);
    } catch {
      Alert.alert('Relink failed', 'This audio file could not be copied into Kinetrek storage.');
    }
  };

  const updateTrack = async (trackId: string, update: { favorite?: boolean; title?: string; artist?: string }) => {
    const next = { ...library, tracks: library.tracks.map((track) => track.id === trackId ? { ...track, ...update } : track) };
    await setLibraryAndSave(next);
    if (current?.id === trackId) player.setActiveForLockScreen(true, { title: next.tracks.find((track) => track.id === trackId)?.title, artist: next.tracks.find((track) => track.id === trackId)?.artist });
  };

  const createPlaylist = async () => {
    const name = playlistName.trim();
    if (!name) return;
    const next = { ...library, playlists: [...library.playlists, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, trackIds: [] }] };
    await setLibraryAndSave(next); setPlaylistName('');
  };

  const addToPlaylist = async (playlistId: string, trackId: string) => {
    const next = { ...library, playlists: library.playlists.map((list) => list.id === playlistId && !list.trackIds.includes(trackId) ? { ...list, trackIds: [...list.trackIds, trackId] } : list) };
    await setLibraryAndSave(next);
  };

  const updatePlaylist = async (playlist: MusicPlaylist) => setLibraryAndSave({ ...library, playlists: library.playlists.map((item) => item.id === playlist.id ? playlist : item) });
  const removeTrack = (id: string) => Alert.alert('Remove audio?', 'This deletes the imported copy from this device and removes it from playlists.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => {
      const track = library.tracks.find((item) => item.id === id);
      if (!track) return;
      const next = { ...library, tracks: library.tracks.filter((item) => item.id !== id), playlists: library.playlists.map((list) => ({ ...list, trackIds: list.trackIds.filter((trackId) => trackId !== id) })) };
      void setLibraryAndSave(next).then(() => removeMusicFile(track));
      if (current?.id === id) { player.pause(); player.setActiveForLockScreen(false); }
    } },
  ]);

  const seekFromPress = (x: number) => {
    if (progressWidth > 0 && status.duration > 0) player.seekTo(Math.min(status.duration, Math.max(0, x / progressWidth * status.duration)));
  };

  const currentQueue = queue.map((id) => library.tracks.find((track) => track.id === id)).filter((track) => track !== undefined);

  return <ScrollView contentContainerStyle={styles.content}>
    <Heading eyebrow="OFFLINE AUDIO" title="Music" subtitle="Audio files stay on this device. Signed-in accounts can sync track details, favorites, and playlists." />
    <Button title="Import audio" onPress={() => void importFiles()} />
    <TextInput accessibilityLabel="Search music" placeholder="Search your library" placeholderTextColor={theme.muted} value={query} onChangeText={setQuery} style={styles.search} />
    {current ? <Card>
      <Label>NOW PLAYING</Label>
      <Text style={styles.trackTitle}>{current.title}</Text><Text style={styles.muted}>{current.artist}</Text>
      <Pressable accessibilityRole="adjustable" accessibilityLabel="Seek in current track" accessibilityValue={{ min: 0, max: Math.floor(status.duration), now: Math.floor(status.currentTime) }} onLayout={(event) => setProgressWidth(event.nativeEvent.layout.width)} onPress={(event) => seekFromPress(event.nativeEvent.locationX)} style={styles.trackProgress}><View style={[styles.trackProgressFill, { width: `${status.duration ? Math.min(100, status.currentTime / status.duration * 100) : 0}%` }]} /></Pressable>
      <Text style={styles.muted}>{formatTime(status.currentTime)} / {formatTime(status.duration)}</Text>
      <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous track" onPress={() => advance(-1)}><Text style={styles.control}>⏮</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause' : 'Play'} onPress={playPause}><Text style={styles.control}>{status.playing ? 'Ⅱ' : '▶'}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next track" onPress={() => advance(1)}><Text style={styles.control}>⏭</Text></Pressable>
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Shuffle ${shuffle ? 'on' : 'off'}`} accessibilityState={{ selected: shuffle }} onPress={toggleShuffle}><Text style={[styles.action, shuffle && styles.selectedAction]}>Shuffle {shuffle ? 'on' : 'off'}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Repeat ${repeatMode}`} onPress={cycleRepeat}><Text style={[styles.action, repeatMode !== 'off' && styles.selectedAction]}>Repeat {repeatMode}</Text></Pressable>
      </View>
      <Label>UP NEXT · {currentQueue.length}</Label>
      <Text style={styles.muted}>{currentQueue.map((track) => track.id === current.id ? `• ${track.title} (now)` : track.title).join('  ·  ') || 'Queue is empty'}</Text>
    </Card> : null}
    <Label>LIBRARY · {library.tracks.length}</Label>
    {!visible.length ? <Card><Text style={styles.muted}>No audio yet. Import music from Files or another provider.</Text></Card> : visible.map((track) => {
      const exists = Boolean(track.uri) && new File(track.uri).exists;
      return <Card key={track.id}><View style={styles.row}>
        <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Play ${track.title}`} onPress={() => void playTrack(track.id).catch((error: unknown) => Alert.alert('Unable to play audio', error instanceof Error ? error.message : 'This file may be unsupported.'))}><Text style={styles.trackTitle}>{track.title}</Text><Text style={styles.muted}>{track.artist}{exists ? '' : ' · unavailable'}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={track.favorite ? 'Remove favorite' : 'Add favorite'} onPress={() => void updateTrack(track.id, { favorite: !track.favorite })}><Text style={styles.action}>{track.favorite ? '★' : '☆'}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit metadata for ${track.title}`} onPress={() => { setEditingTrackId(track.id); setTitleDraft(track.title); setArtistDraft(track.artist); }}><Text style={styles.action}>Edit</Text></Pressable>
        {!exists ? <Pressable accessibilityRole="button" accessibilityLabel={`Relink audio for ${track.title}`} onPress={() => void relinkTrack(track.id)}><Text style={styles.action}>Relink</Text></Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Remove track" onPress={() => removeTrack(track.id)}><Text style={styles.action}>×</Text></Pressable>
      </View>
      {editingTrackId === track.id ? <View style={styles.editPanel}><TextInput accessibilityLabel="Track title" value={titleDraft} onChangeText={setTitleDraft} placeholder="Title" placeholderTextColor={theme.muted} style={styles.search} /><TextInput accessibilityLabel="Track artist" value={artistDraft} onChangeText={setArtistDraft} placeholder="Artist" placeholderTextColor={theme.muted} style={styles.search} /><View style={styles.row}><Pressable accessibilityRole="button" onPress={() => { void updateTrack(track.id, { title: titleDraft.trim() || 'Untitled audio', artist: artistDraft.trim() || 'Unknown artist' }); setEditingTrackId(null); }}><Text style={styles.action}>Save details</Text></Pressable><Pressable accessibilityRole="button" onPress={() => setEditingTrackId(null)}><Text style={styles.muted}>Cancel</Text></Pressable></View></View> : null}
      {library.playlists.length ? <View style={styles.row}>{library.playlists.map((list) => <Pressable key={list.id} accessibilityRole="button" accessibilityLabel={`Add ${track.title} to ${list.name}`} onPress={() => void addToPlaylist(list.id, track.id)}><Text style={styles.pill}>+ {list.name}</Text></Pressable>)}</View> : null}
    </Card>;
    })}
    <Label>PLAYLISTS</Label>
    <View style={styles.row}><TextInput accessibilityLabel="New playlist name" placeholder="Playlist name" placeholderTextColor={theme.muted} value={playlistName} onChangeText={setPlaylistName} style={[styles.search, { flex: 1 }]} /><Pressable accessibilityRole="button" onPress={() => void createPlaylist()}><Text style={styles.action}>Create</Text></Pressable></View>
    {library.playlists.map((list) => {
      const tracks = list.trackIds.map((id) => library.tracks.find((track) => track.id === id)).filter((track) => track !== undefined);
      return <Card key={list.id}>
        <View style={styles.row}><Text style={[styles.trackTitle, { flex: 1 }]}>{list.name}</Text><Pressable accessibilityRole="button" onPress={() => void setQueueAndPlay(list.trackIds)}><Text style={styles.action}>Play playlist</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Delete playlist ${list.name}`} onPress={() => Alert.alert('Delete playlist?', `${list.name} will be removed. Imported audio stays in your library.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void setLibraryAndSave({ ...library, playlists: library.playlists.filter((item) => item.id !== list.id) }) }])}><Text style={styles.action}>×</Text></Pressable></View>
        <Text style={styles.muted}>{tracks.length} tracks · reorder with the arrows below</Text>
        {tracks.map((track, index) => <View key={track.id} style={styles.playlistRow}>
          <Pressable style={{ flex: 1 }} accessibilityRole="button" onPress={() => track.uri ? void setQueueAndPlay(list.trackIds, track.id) : void relinkTrack(track.id)}><Text style={styles.trackTitle}>{track.title}</Text><Text style={styles.muted}>{track.artist}{track.uri ? '' : ' · unavailable · tap to relink'}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Move ${track.title} up`} disabled={index === 0} onPress={() => { const ids = [...list.trackIds]; [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]]; void updatePlaylist({ ...list, trackIds: ids }); }}><Text style={[styles.action, index === 0 && styles.disabled]}>↑</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Move ${track.title} down`} disabled={index === tracks.length - 1} onPress={() => { const ids = [...list.trackIds]; [ids[index], ids[index + 1]] = [ids[index + 1], ids[index]]; void updatePlaylist({ ...list, trackIds: ids }); }}><Text style={[styles.action, index === tracks.length - 1 && styles.disabled]}>↓</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${track.title} from ${list.name}`} onPress={() => void updatePlaylist({ ...list, trackIds: list.trackIds.filter((id) => id !== track.id) })}><Text style={styles.action}>×</Text></Pressable>
        </View>)}
      </Card>;
    })}
  </ScrollView>;
}

function formatTime(value: number) {
  const seconds = Math.max(0, Math.floor(value));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create({ content: { padding: 20, paddingBottom: 44, gap: 14, backgroundColor: theme.background }, search: { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12 }, row: { flexDirection: 'row', alignItems: 'center', gap: 10 }, trackTitle: { color: theme.text, fontSize: 16, fontWeight: '700' }, muted: { color: theme.muted, marginTop: 4 }, controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 36, marginVertical: 8 }, control: { color: theme.accent, fontSize: 24, padding: 8 }, action: { color: theme.accent, fontSize: 14, fontWeight: '700', padding: 8 }, selectedAction: { color: theme.text, backgroundColor: theme.accentDark, borderRadius: 10 }, pill: { color: theme.accent, backgroundColor: theme.accentDark, padding: 8, borderRadius: 12 }, trackProgress: { height: 12, marginTop: 14, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surfaceRaised, justifyContent: 'center' }, trackProgressFill: { height: 4, backgroundColor: theme.accent }, editPanel: { gap: 8, marginTop: 8 }, playlistRow: { flexDirection: 'row', alignItems: 'center', gap: 4, borderTopColor: theme.border, borderTopWidth: 1, paddingVertical: 6 }, disabled: { opacity: 0.35 } });
