import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Alert, Pressable, Text, TextInput, StyleSheet, View } from 'react-native';

import { Button, Heading, Screen } from '@/components/AppUI';
import { ExerciseRow } from '@/components/ExerciseRow';
import { theme } from '@/constants/theme';
import { findExercises, type CatalogExercise } from '@/lib/exercises';
import { createRoutine } from '@/lib/workouts';

export default function NewRoutineScreen() {
  const [name, setName] = useState('My routine');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CatalogExercise[]>([]);
  const [restSeconds, setRestSeconds] = useState<number | null>(null);
  const [customRest, setCustomRest] = useState('');
  const [saving, setSaving] = useState(false);
  const results = useMemo(() => findExercises(query).slice(0, 60), [query]);
  async function save() {
    try {
      setSaving(true);
      await createRoutine(name, selected, restSeconds);
      router.back();
    } catch (e) { Alert.alert('Could not save routine', e instanceof Error ? e.message : 'Try again.'); }
    finally { setSaving(false); }
  }
  return <Screen>
    <Heading eyebrow="ROUTINE BUILDER" title="Create a routine" subtitle={`${selected.length} movements selected · tap to add or remove`} />
    <TextInput value={name} onChangeText={setName} placeholder="Routine name" placeholderTextColor={theme.muted} style={styles.input} />
    <Text style={styles.restLabel}>REST DEFAULT · {restSeconds ? `${restSeconds}s` : 'Use profile default'}</Text>
    <View style={styles.restRow}>{[null, 60, 90, 120, 150, 180].map((seconds) => <Pressable key={seconds ?? 'profile'} onPress={() => setRestSeconds(seconds)} style={[styles.preset, restSeconds === seconds && styles.activePreset]}><Text style={[styles.presetText, restSeconds === seconds && styles.activeText]}>{seconds ? `${seconds}s` : 'Profile'}</Text></Pressable>)}</View>
    <View style={styles.customRow}><TextInput value={customRest} onChangeText={setCustomRest} keyboardType="number-pad" placeholder="Custom rest seconds · 15–900" placeholderTextColor={theme.muted} style={[styles.input, { flex: 1 }]} /><Pressable onPress={() => { const value = Number(customRest); if (value >= 15 && value <= 900) setRestSeconds(value); }} style={styles.setButton}><Text style={styles.activeText}>Set</Text></Pressable></View>
    <TextInput value={query} onChangeText={setQuery} placeholder="Search movement library" placeholderTextColor={theme.muted} style={styles.input} />
    <Button title={saving ? 'Saving…' : `Save routine · ${selected.length} exercises`} disabled={saving} onPress={() => void save()} />
    {results.map((exercise) => <ExerciseRow key={exercise.slug} exercise={exercise} selected={selected.some((item) => item.slug === exercise.slug)} onPress={() => setSelected((items) => items.some((item) => item.slug === exercise.slug) ? items.filter((item) => item.slug !== exercise.slug) : [...items, exercise])} />)}
  </Screen>;
}

const styles = StyleSheet.create({ input: { minHeight: 50, borderRadius: 15, paddingHorizontal: 15, backgroundColor: theme.surfaceRaised, color: theme.text, borderColor: theme.border, borderWidth: 1, marginBottom: 8 }, restLabel: { color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1 }, restRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 2 }, preset: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: theme.surfaceRaised, borderWidth: 1, borderColor: theme.border }, activePreset: { borderColor: theme.accent, backgroundColor: theme.accentDark }, presetText: { color: theme.muted, fontSize: 12, fontWeight: '700' }, activeText: { color: theme.accent, fontWeight: '800' }, customRow: { flexDirection: 'row', gap: 8 }, setButton: { justifyContent: 'center', paddingHorizontal: 18, borderRadius: 12, backgroundColor: theme.accentDark, marginBottom: 8 } });
