import { useCallback, useState } from 'react';
import { Link, useFocusEffect, type Href } from 'expo-router';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Card, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getSettings, updateSettings, type AppSettings } from '@/lib/settings';

const presets = [60, 90, 120, 150, 180];

export default function ProfileScreen() {
  const [settings, setSettings] = useState<AppSettings>({ defaultRestSeconds: 90, autoStartRest: true });
  const [customSeconds, setCustomSeconds] = useState('');
  useFocusEffect(useCallback(() => { void getSettings().then(setSettings); }, []));
  async function setRest(defaultRestSeconds: number) {
    const next = { ...settings, defaultRestSeconds };
    setSettings(next);
    await updateSettings(next);
  }
  async function toggleAuto(autoStartRest: boolean) {
    const next = { ...settings, autoStartRest };
    setSettings(next);
    await updateSettings(next);
  }
  return <Screen>
    <Heading eyebrow="PREFERENCES" title="Profile" subtitle="Your training settings stay on this device." />
    <Card>
      <Label>WORKOUT DEFAULTS</Label>
      <Text style={styles.title}>Rest time after a set</Text>
      <View style={styles.presets}>{presets.map((seconds) => <Pressable key={seconds} onPress={() => void setRest(seconds)} style={[styles.preset, settings.defaultRestSeconds === seconds && styles.activePreset]}><Text style={[styles.presetText, settings.defaultRestSeconds === seconds && styles.activeText]}>{seconds / 60}{seconds % 60 ? ':30' : ':00'}</Text></Pressable>)}</View>
      <View style={styles.customRow}><TextInput keyboardType="number-pad" value={customSeconds} onChangeText={setCustomSeconds} placeholder="Custom seconds · 15–900" placeholderTextColor={theme.muted} style={styles.customInput} /><Pressable onPress={() => { const seconds = Number(customSeconds); if (seconds >= 15 && seconds <= 900) void setRest(seconds); }} style={styles.customButton}><Text style={styles.activeText}>Set</Text></Pressable></View>
      <View style={styles.switchRow}><View style={{ flex: 1 }}><Text style={styles.title}>Start timer after a set</Text><Text style={styles.caption}>You can skip or adjust it while it runs.</Text></View><Switch value={settings.autoStartRest} onValueChange={(value) => void toggleAuto(value)} trackColor={{ false: theme.border, true: '#526C2D' }} thumbColor={settings.autoStartRest ? theme.accent : '#E2E8E4'} /></View>
      <Text style={styles.caption}>A routine rest override takes priority over an exercise override, then this profile default is used.</Text>
    </Card>
    <Link href="/settings/backup" asChild><Pressable style={styles.backupLink}><View style={{ flex: 1, gap: 3 }}><Text style={styles.title}>Backup & restore</Text><Text style={styles.caption}>Export your local data or restore a backup file.</Text></View><Text style={styles.arrow}>›</Text></Pressable></Link>
    <Link href={'/music' as Href} asChild><Pressable style={styles.backupLink}><View style={{ flex: 1, gap: 3 }}><Text style={styles.title}>Music player</Text><Text style={styles.caption}>Import audio, build playlists, and play offline.</Text></View><Text style={styles.arrow}>›</Text></Pressable></Link>
    <Link href="/settings/account" asChild><Pressable style={styles.backupLink}><View style={{ flex: 1, gap: 3 }}><Text style={styles.title}>Account & sync</Text><Text style={styles.caption}>Keep guest mode or sync your local data across devices.</Text></View><Text style={styles.arrow}>›</Text></Pressable></Link>
    <Card><Label>ABOUT KINETREK</Label><Text style={styles.title}>Offline-first training</Text><Text style={styles.caption}>Your workouts and exercise guide stay on this device. Optional cloud sync is available when this build is configured.</Text><Text style={styles.license}>Exercise image attribution: Bryl Lim and Everkinetic · CC BY-SA 4.0</Text></Card>
  </Screen>;
}

const styles = StyleSheet.create({ title: { color: theme.text, fontSize: 15, fontWeight: '800' }, caption: { color: theme.muted, fontSize: 12, lineHeight: 18 }, presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }, preset: { minWidth: 54, paddingVertical: 10, borderRadius: 12, alignItems: 'center', backgroundColor: theme.surfaceRaised, borderWidth: 1, borderColor: theme.border }, activePreset: { borderColor: theme.accent, backgroundColor: theme.accentDark }, presetText: { color: theme.muted, fontWeight: '700' }, activeText: { color: theme.accent }, customRow: { flexDirection: 'row', gap: 8 }, customInput: { flex: 1, minHeight: 42, borderRadius: 12, paddingHorizontal: 12, color: theme.text, backgroundColor: theme.surfaceRaised, borderWidth: 1, borderColor: theme.border }, customButton: { minWidth: 64, borderRadius: 12, backgroundColor: theme.accentDark, justifyContent: 'center', alignItems: 'center' }, switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14, borderTopColor: theme.border, borderTopWidth: 1, paddingTop: 12, marginTop: 4 }, license: { color: theme.muted, fontSize: 11, marginTop: 5 }, backupLink: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface }, arrow: { color: theme.accent, fontSize: 28, fontWeight: '700' } });
