import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AudioStatus } from 'expo-audio';

import { theme } from '@/constants/theme';
import type { MusicTrack } from '@/lib/musicLibrary';

export function MusicMiniPlayer({ current, status, onPlayPause, onNext }: {
  current: MusicTrack | null;
  status: AudioStatus;
  onPlayPause: () => void;
  onNext: () => void;
}) {
  if (!current) return null;
  return <View style={styles.bar}>
    <Pressable accessibilityRole="button" accessibilityLabel="Open music player" onPress={() => router.push('/music')} style={styles.track}>
      <Text numberOfLines={1} style={styles.title}>{current.title}</Text>
      <Text numberOfLines={1} style={styles.artist}>{current.artist}</Text>
    </Pressable>
    <Text accessibilityLabel={status.playing ? 'Playing' : 'Paused'} style={styles.state}>{status.playing ? 'PLAYING' : 'PAUSED'}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause music' : 'Resume music'} onPress={onPlayPause} style={styles.control}><Text style={styles.symbol}>{status.playing ? 'Ⅱ' : '▶'}</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Next track" onPress={onNext} style={styles.control}><Text style={styles.symbol}>⏭</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  bar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopColor: theme.border, borderTopWidth: 1, backgroundColor: theme.surface },
  track: { flex: 1, gap: 2 }, title: { color: theme.text, fontWeight: '800', fontSize: 13 }, artist: { color: theme.muted, fontSize: 11 }, state: { color: theme.muted, fontSize: 9, fontWeight: '800' }, control: { minWidth: 40, minHeight: 42, alignItems: 'center', justifyContent: 'center' }, symbol: { color: theme.accent, fontSize: 19, fontWeight: '800' },
});
