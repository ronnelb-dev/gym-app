import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, EmptyState, Heading, Label, Screen } from '@/components/AppUI';
import { ExercisePreview } from '@/components/ExercisePreview';
import { RestTimerPanel } from '@/components/RestTimerPanel';
import { theme } from '@/constants/theme';
import { getSettings } from '@/lib/settings';
import { completeSet, finishWorkout, getActiveWorkout, getWorkoutExercises, setWorkoutExerciseRestOverride, type WorkoutExercise, type WorkoutSession } from '@/lib/workouts';
import { clearRestTimerForWorkout, startRestTimer } from '@/lib/restTimer';
import { getCatalogExercise } from '@/lib/exercises';

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [exercises, setExercises] = useState<WorkoutExercise[]>([]);
  const [busyId, setBusyId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { reps: string; load: string }>>({});
  const [restOptionsFor, setRestOptionsFor] = useState('');
  const load = useCallback(async () => {
    if (!id) return;
    const [active, rows] = await Promise.all([getActiveWorkout(), getWorkoutExercises(id)]);
    setSession(active?.id === id ? active : { id, name: 'Workout', status: 'completed', started_at: '', ended_at: null, exercise_count: rows.length, set_count: 0 });
    setExercises(rows);
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function logSet(exercise: WorkoutExercise) {
    try {
      setBusyId(exercise.id);
      const draft = drafts[exercise.id] ?? { reps: '10', load: '20' };
      await completeSet({ workoutExerciseId: exercise.id, reps: Number(draft.reps) || 0, loadKg: Number(draft.load) || 0 });
      const settings = await getSettings();
      if (settings.autoStartRest && session?.status === 'active') await startRestTimer(id, exercise.rest_override_seconds ?? settings.defaultRestSeconds);
      await load();
    } catch (e) { Alert.alert('Could not log set', e instanceof Error ? e.message : 'Try again.'); }
    finally { setBusyId(''); }
  }
  async function endWorkout() {
    if (!id) return;
    try { await finishWorkout(id); await clearRestTimerForWorkout(id); router.replace({ pathname: '/workout/summary', params: { id } }); }
    catch (e) { Alert.alert('Could not finish workout', e instanceof Error ? e.message : 'Try again.'); }
  }

  if (!session) return <Screen><Heading title="Loading workout…" /></Screen>;
  return <Screen>
    <Heading eyebrow={session.status === 'active' ? 'SESSION IN PROGRESS' : 'SESSION DETAILS'} title={session.name} subtitle={`${exercises.length} exercises · ${exercises.reduce((n, e) => n + e.sets.length, 0)} sets recorded`} />
    {session.status === 'active' ? <RestTimerPanel sessionId={id} /> : null}
    {exercises.length ? exercises.map((exercise) => {
      const catalog = getCatalogExercise(exercise.exercise_slug);
      return <Card key={exercise.id} style={styles.exerciseCard}>
        <Pressable style={styles.exerciseHeader} onPress={() => router.push({ pathname: '/exercise/[slug]', params: { slug: exercise.exercise_slug } })}>
          {catalog ? <ExercisePreview exercise={catalog} size={46} /> : null}
          <View style={{ flex: 1 }}><Text style={styles.exerciseName}>{exercise.exercise_name_snapshot}</Text><Text style={styles.muted}>{catalog?.primaryMuscle ?? 'Movement'} · Tap for form guide</Text></View>
          <Text style={styles.count}>{exercise.sets.length} sets</Text>
        </Pressable>
        {exercise.sets.length ? <View style={styles.setTable}><Label>SET</Label><Label>REPS</Label><Label>LOAD · KG</Label>{exercise.sets.map((set) => <View key={set.id} style={styles.setRow}><Text style={styles.cell}>{set.set_index}</Text><Text style={styles.cell}>{set.reps}</Text><Text style={styles.cell}>{set.load_kg}</Text></View>)}</View> : <Text style={styles.muted}>No sets logged yet.</Text>}
        {session.status === 'active' ? <>
          <Pressable onPress={() => setRestOptionsFor(restOptionsFor === exercise.id ? '' : exercise.id)} style={styles.restChoice}><Text style={styles.muted}>Rest for this exercise</Text><Text style={styles.restChoiceValue}>{exercise.rest_override_seconds ? `${exercise.rest_override_seconds}s override` : 'Use workout default'} ⌄</Text></Pressable>
          {restOptionsFor === exercise.id ? <View style={styles.restPresets}>{[null, 60, 90, 120, 150, 180].map((seconds) => <Pressable key={seconds ?? 'default'} onPress={async () => { await setWorkoutExerciseRestOverride(exercise.id, seconds); setRestOptionsFor(''); await load(); }} style={styles.restPreset}><Text style={styles.restPresetText}>{seconds ? `${seconds}s` : 'Default'}</Text></Pressable>)}</View> : null}
          <View style={styles.inputRow}>
            <View style={styles.inputBlock}><Text style={styles.inputLabel}>REPS</Text><TextInput keyboardType="number-pad" value={drafts[exercise.id]?.reps ?? '10'} onChangeText={(reps) => setDrafts((values) => ({ ...values, [exercise.id]: { reps, load: values[exercise.id]?.load ?? '20' } }))} selectTextOnFocus style={styles.input} /></View>
            <View style={styles.inputBlock}><Text style={styles.inputLabel}>LOAD · KG</Text><TextInput keyboardType="decimal-pad" value={drafts[exercise.id]?.load ?? '20'} onChangeText={(load) => setDrafts((values) => ({ ...values, [exercise.id]: { reps: values[exercise.id]?.reps ?? '10', load } }))} selectTextOnFocus style={styles.input} /></View>
          </View>
          <Button title={busyId === exercise.id ? 'Saving…' : 'Complete set'} disabled={!!busyId} onPress={() => void logSet(exercise)} />
        </> : null}
      </Card>;
    }) : <EmptyState title="Add your first exercise" body="Choose movements from the offline exercise catalog to build this session." />}
    {session.status === 'active' ? <><Button title="+ Add exercise" secondary onPress={() => router.push({ pathname: '/exercise/select', params: { sessionId: id } })} /><Button title="Finish workout" onPress={() => void endWorkout()} /></> : <Button title="Back to today" onPress={() => router.replace('/(tabs)')} />}
  </Screen>;
}

const styles = StyleSheet.create({ exerciseCard: { gap: 12 }, exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 }, exerciseName: { color: theme.text, fontSize: 16, fontWeight: '800' }, muted: { color: theme.muted, fontSize: 12, marginTop: 3 }, count: { color: theme.accent, fontSize: 12, fontWeight: '800' }, setTable: { display: 'flex', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 }, setRow: { width: '100%', flexDirection: 'row', borderTopColor: theme.border, borderTopWidth: 1, paddingTop: 7 }, cell: { flex: 1, color: theme.text, fontSize: 13 }, restChoice: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopColor: theme.border, borderTopWidth: 1, paddingTop: 8 }, restChoiceValue: { color: theme.accent, fontSize: 12, fontWeight: '800' }, restPresets: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' }, restPreset: { backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 }, restPresetText: { color: theme.text, fontSize: 11, fontWeight: '700' }, inputRow: { flexDirection: 'row', gap: 10 }, inputBlock: { flex: 1, gap: 5 }, inputLabel: { color: theme.muted, fontSize: 10, fontWeight: '800' }, input: { backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderWidth: 1, borderRadius: 12, minHeight: 46, paddingHorizontal: 12, color: theme.text, fontSize: 16 } });
