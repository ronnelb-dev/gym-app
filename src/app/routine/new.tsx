import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Heading, Screen } from '@/components/AppUI';
import { ExerciseRow } from '@/components/ExerciseRow';
import { theme } from '@/constants/theme';
import { catalogChoice, customChoice, type ExerciseChoice } from '@/lib/exerciseChoices';
import { findExercises } from '@/lib/exercises';
import { moveBy } from '@/lib/workoutRules';
import { createRoutine, getRoutine, getRoutineExercises, listCustomExercises, updateRoutine, type RoutineExerciseInput } from '@/lib/workouts';

export default function NewRoutineScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id;
  const [name, setName] = useState('My routine');
  const [notes, setNotes] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<RoutineExerciseInput[]>([]);
  const [customExercises, setCustomExercises] = useState<ExerciseChoice[]>([]);
  const [restSeconds, setRestSeconds] = useState<number | null>(null);
  const [customRest, setCustomRest] = useState('');
  const [saving, setSaving] = useState(false);
  const results = useMemo(() => findExercises(query).slice(0, 60).map(catalogChoice), [query]);
  const shown = useMemo(() => [...results, ...customExercises.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))], [results, customExercises, query]);

  const load = useCallback(async () => {
    const customs = await listCustomExercises();
    setCustomExercises(customs.map(customChoice));
    if (!id) return;
    const [routine, exercises] = await Promise.all([getRoutine(id), getRoutineExercises(id)]);
    if (!routine) { Alert.alert('Routine unavailable', 'This routine may have been archived or removed.'); router.back(); return; }
    setName(routine.name);
    setNotes(routine.notes ?? '');
    setRestSeconds(routine.rest_override_seconds);
    setSelected(exercises);
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function toggle(choice: ExerciseChoice) {
    setSelected((items) => items.some((item) => item.slug === choice.slug)
      ? items.filter((item) => item.slug !== choice.slug)
      : [...items, { ...choice, targetSets: 3, targetRepsMin: 8, targetRepsMax: 12 }]);
  }
  function updateExercise(index: number, patch: Partial<RoutineExerciseInput>) {
    setSelected((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }
  async function save() {
    try {
      setSaving(true);
      if (editing && id) await updateRoutine(id, name, selected, restSeconds, notes);
      else await createRoutine(name, selected, restSeconds, notes);
      router.back();
    } catch (e) { Alert.alert('Could not save routine', e instanceof Error ? e.message : 'Try again.'); }
    finally { setSaving(false); }
  }
  return <Screen>
    <Heading eyebrow="ROUTINE BUILDER" title={editing ? 'Edit routine' : 'Create a routine'} subtitle={`${selected.length} movements · reorder and set targets for each one`} />
    <TextInput value={name} onChangeText={setName} placeholder="Routine name" placeholderTextColor={theme.muted} style={styles.input} />
    <TextInput value={notes} onChangeText={setNotes} placeholder="Routine notes (optional)" placeholderTextColor={theme.muted} multiline style={[styles.input, styles.notes]} />
    <Text style={styles.restLabel}>ROUTINE REST · takes priority over exercise rest</Text>
    <View style={styles.restRow}>{[null, 60, 90, 120, 150, 180].map((seconds) => <Pressable key={seconds ?? 'profile'} onPress={() => setRestSeconds(seconds)} style={[styles.preset, restSeconds === seconds && styles.activePreset]}><Text style={[styles.presetText, restSeconds === seconds && styles.activeText]}>{seconds ? `${seconds}s` : 'Profile'}</Text></Pressable>)}</View>
    <View style={styles.customRow}><TextInput value={customRest} onChangeText={setCustomRest} keyboardType="number-pad" placeholder="Custom seconds · 15–900" placeholderTextColor={theme.muted} style={[styles.input, { flex: 1 }]} /><Pressable onPress={() => { const value = Number(customRest); if (Number.isInteger(value) && value >= 15 && value <= 900) setRestSeconds(value); else Alert.alert('Invalid rest time', 'Enter a whole number from 15 to 900 seconds.'); }} style={styles.setButton}><Text style={styles.activeText}>Set</Text></Pressable></View>
    <TextInput value={query} onChangeText={setQuery} placeholder="Search movement library" placeholderTextColor={theme.muted} style={styles.input} />
    <Button title="+ Create custom exercise" secondary onPress={() => router.push('/exercise/custom')} />
    <Text style={styles.section}>Selected exercises</Text>
    {selected.map((exercise, index) => <Card key={`${exercise.slug}-${index}`} style={styles.selectedCard}>
      <View style={styles.selectedHeader}><Text style={styles.selectedName}>{exercise.name}</Text><View style={styles.controls}><Text onPress={() => setSelected((items) => moveBy(items, index, index - 1))} style={styles.move}>↑</Text><Text onPress={() => setSelected((items) => moveBy(items, index, index + 1))} style={styles.move}>↓</Text><Text onPress={() => toggle(exercise as ExerciseChoice)} style={styles.remove}>Remove</Text></View></View>
      <View style={styles.targets}><TextInput value={exercise.targetSets == null ? '' : String(exercise.targetSets)} onChangeText={(value) => updateExercise(index, { targetSets: value ? Number(value) : null })} keyboardType="number-pad" placeholder="Sets" placeholderTextColor={theme.muted} style={styles.targetInput} /><Text style={styles.to}>×</Text><TextInput value={exercise.targetRepsMin == null ? '' : String(exercise.targetRepsMin)} onChangeText={(value) => updateExercise(index, { targetRepsMin: value ? Number(value) : null })} keyboardType="number-pad" placeholder="Min reps" placeholderTextColor={theme.muted} style={styles.targetInput} /><Text style={styles.to}>–</Text><TextInput value={exercise.targetRepsMax == null ? '' : String(exercise.targetRepsMax)} onChangeText={(value) => updateExercise(index, { targetRepsMax: value ? Number(value) : null })} keyboardType="number-pad" placeholder="Max reps" placeholderTextColor={theme.muted} style={styles.targetInput} /></View>
      <TextInput value={exercise.restOverrideSeconds == null ? '' : String(exercise.restOverrideSeconds)} onChangeText={(value) => updateExercise(index, { restOverrideSeconds: value ? Number(value) : null })} keyboardType="number-pad" placeholder="Exercise rest override seconds (optional)" placeholderTextColor={theme.muted} style={styles.input} />
      <TextInput value={exercise.notes ?? ''} onChangeText={(value) => updateExercise(index, { notes: value })} placeholder="Exercise notes or cues" placeholderTextColor={theme.muted} style={styles.input} />
    </Card>)}
    <Button title={saving ? 'Saving…' : `Save routine · ${selected.length} exercises`} disabled={saving} onPress={() => void save()} />
    <Text style={styles.section}>Exercise library</Text>
    {shown.map((exercise) => <ExerciseRow key={exercise.slug} exercise={exercise} selected={selected.some((item) => item.slug === exercise.slug)} onPress={() => toggle(exercise)} />)}
  </Screen>;
}

const styles = StyleSheet.create({ input: { minHeight: 50, borderRadius: 15, paddingHorizontal: 15, backgroundColor: theme.surfaceRaised, color: theme.text, borderColor: theme.border, borderWidth: 1, marginBottom: 8 }, notes: { minHeight: 72, paddingTop: 13, textAlignVertical: 'top' }, restLabel: { color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1 }, restRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 2 }, preset: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: theme.surfaceRaised, borderWidth: 1, borderColor: theme.border }, activePreset: { borderColor: theme.accent, backgroundColor: theme.accentDark }, presetText: { color: theme.muted, fontSize: 12, fontWeight: '700' }, activeText: { color: theme.accent, fontWeight: '800' }, customRow: { flexDirection: 'row', gap: 8 }, setButton: { justifyContent: 'center', paddingHorizontal: 18, borderRadius: 12, backgroundColor: theme.accentDark, marginBottom: 8 }, section: { color: theme.text, fontSize: 16, fontWeight: '800', marginTop: 5 }, selectedCard: { gap: 8 }, selectedHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, selectedName: { color: theme.text, flex: 1, fontWeight: '800' }, controls: { flexDirection: 'row', gap: 12, alignItems: 'center' }, move: { color: theme.accent, fontWeight: '900', fontSize: 18, paddingHorizontal: 3 }, remove: { color: theme.danger, fontSize: 12, fontWeight: '700' }, targets: { flexDirection: 'row', gap: 5, alignItems: 'center' }, targetInput: { flex: 1, minWidth: 48, minHeight: 42, borderRadius: 10, backgroundColor: theme.surfaceRaised, color: theme.text, paddingHorizontal: 8, borderColor: theme.border, borderWidth: 1, textAlign: 'center' }, to: { color: theme.muted } });
