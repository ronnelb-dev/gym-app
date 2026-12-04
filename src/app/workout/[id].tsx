import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, EmptyState, Heading, Label, Screen } from '@/components/AppUI';
import { ExercisePreview } from '@/components/ExercisePreview';
import { RestTimerPanel } from '@/components/RestTimerPanel';
import { theme } from '@/constants/theme';
import { getSettings } from '@/lib/settings';
import { resolveRestSeconds, type SetType } from '@/lib/workoutRules';
import { completeSet, deleteWorkout, finishWorkout, getActiveWorkout, getWorkoutExercises, getWorkoutSession, removeExerciseFromWorkout, renameWorkout, repeatWorkout, saveWorkoutAsRoutine, setWorkoutExerciseRestOverride, type WorkoutExercise, type WorkoutSession } from '@/lib/workouts';
import { clearRestTimerForWorkout, startRestTimer } from '@/lib/restTimer';
import { getCatalogExercise } from '@/lib/exercises';
import { fromKilograms, getWeightUnit, toKilograms, type WeightUnit } from '@/lib/bodyWeight';

type Draft = { reps: string; load: string; rpe: string; setType: SetType; notes: string };
const types: { value: SetType; label: string }[] = [{ value: 'warmup', label: 'Warm-up' }, { value: 'working', label: 'Working' }, { value: 'drop', label: 'Drop' }, { value: 'other', label: 'Other' }];

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [exercises, setExercises] = useState<WorkoutExercise[]>([]);
  const [busyId, setBusyId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [restOptionsFor, setRestOptionsFor] = useState('');
  const [customRest, setCustomRest] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  const load = useCallback(async () => {
    if (!id) return;
    const [active, rows, stored, unit] = await Promise.all([getActiveWorkout(), getWorkoutExercises(id), getWorkoutSession(id), getWeightUnit()]);
    if (unit !== weightUnit) {
      setDrafts((previous) => Object.fromEntries(Object.entries(previous).map(([exerciseId, draft]) => {
        const value = Number(draft.load);
        return [exerciseId, { ...draft, load: Number.isFinite(value) ? String(Number(fromKilograms(toKilograms(value, weightUnit), unit).toFixed(1))) : draft.load }];
      })));
    }
    setSession(active?.id === id ? active : stored);
    setExercises(rows);
    setWeightUnit(unit);
  }, [id, weightUnit]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function draftFor(exercise: WorkoutExercise): Draft {
    return drafts[exercise.id] ?? {
      reps: String(exercise.last_set?.reps ?? exercise.target_reps_min ?? 10),
      load: String(exercise.last_set?.load_kg == null ? 0 : Number(fromKilograms(exercise.last_set.load_kg, weightUnit).toFixed(1))),
      rpe: exercise.last_set?.rpe == null ? '' : String(exercise.last_set.rpe),
      setType: 'working', notes: '',
    };
  }
  function patchDraft(exercise: WorkoutExercise, patch: Partial<Draft>) { setDrafts((current) => ({ ...current, [exercise.id]: { ...draftFor(exercise), ...patch } })); }
  async function logSet(exercise: WorkoutExercise) {
    try {
      setBusyId(exercise.id);
      const draft = draftFor(exercise);
      const loadKg = Number(draft.load);
      await completeSet({ workoutExerciseId: exercise.id, reps: draft.reps, loadKg: String(toKilograms(loadKg, weightUnit)), rpe: draft.rpe, setType: draft.setType, notes: draft.notes });
      const settings = await getSettings();
      if (settings.autoStartRest && session?.status === 'active') {
        const restSeconds = resolveRestSeconds({ routineOverrideSeconds: exercise.routine_rest_override_seconds, exerciseOverrideSeconds: exercise.rest_override_seconds, profileDefaultSeconds: settings.defaultRestSeconds });
        await startRestTimer(id, restSeconds);
      }
      setDrafts((current) => ({ ...current, [exercise.id]: { ...draft, notes: '' } }));
      await load();
    } catch (e) { Alert.alert('Could not log set', e instanceof Error ? e.message : 'Try again.'); }
    finally { setBusyId(''); }
  }
  async function endWorkout() {
    if (!id) return;
    try { await finishWorkout(id); await clearRestTimerForWorkout(id); router.replace({ pathname: '/workout/summary', params: { id } }); }
    catch (e) { Alert.alert('Could not finish workout', e instanceof Error ? e.message : 'Try again.'); }
  }
  function removeExercise(exercise: WorkoutExercise) {
    const setWarning = exercise.sets.length ? ` This will also delete ${exercise.sets.length} logged ${exercise.sets.length === 1 ? 'set' : 'sets'} from this workout.` : '';
    Alert.alert('Remove exercise?', `Remove ${exercise.exercise_name_snapshot} from this workout?${setWarning}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void (async () => { try { await removeExerciseFromWorkout(exercise.id); await load(); } catch (e) { Alert.alert('Cannot remove exercise', e instanceof Error ? e.message : 'Try again.'); } })(); } },
    ]);
  }
  async function setRest(exercise: WorkoutExercise, seconds: number | null) { await setWorkoutExerciseRestOverride(exercise.id, seconds); setRestOptionsFor(''); await load(); }

  async function repeat() {
    try { const nextId = await repeatWorkout(id); router.replace({ pathname: '/workout/[id]', params: { id: nextId } }); }
    catch (e) { Alert.alert('Could not repeat workout', e instanceof Error ? e.message : 'Try again.'); }
  }
  async function saveRoutine() {
    try { const routineId = await saveWorkoutAsRoutine(id); Alert.alert('Routine saved', 'This workout is now available as a routine.', [{ text: 'OK', onPress: () => router.push({ pathname: '/routine/new', params: { id: routineId } }) }]); }
    catch (e) { Alert.alert('Could not save routine', e instanceof Error ? e.message : 'Try again.'); }
  }
  async function removeWorkout() {
    Alert.alert('Delete workout?', 'This removes the completed workout and its sets from your history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void deleteWorkout(id).then(() => router.replace('/(tabs)/progress')).catch((e: unknown) => Alert.alert('Could not delete workout', e instanceof Error ? e.message : 'Try again.')); } },
    ]);
  }
  async function saveName() {
    try { await renameWorkout(id, nameDraft); setEditingName(false); await load(); }
    catch (e) { Alert.alert('Could not update workout', e instanceof Error ? e.message : 'Try again.'); }
  }

  if (!session) return <Screen><Heading title="Loading workout…" /></Screen>;
  return <Screen>
    <Heading eyebrow={session.status === 'active' ? 'SESSION IN PROGRESS' : 'SESSION DETAILS'} title={session.name} subtitle={`${exercises.length} exercises · ${exercises.reduce((n, e) => n + e.sets.length, 0)} sets recorded`} />
    {session.status === 'completed' ? <Card style={{ gap: 10 }}>
      {editingName ? <><TextInput accessibilityLabel="Workout name" value={nameDraft} onChangeText={setNameDraft} style={styles.input} /><Button title="Save name" onPress={() => void saveName()} /><Button title="Cancel" secondary onPress={() => setEditingName(false)} /></> : <Button title="Edit workout name" secondary onPress={() => { setNameDraft(session.name); setEditingName(true); }} />}
      <Button title="Repeat workout" onPress={() => void repeat()} />
      <Button title="Save as routine" secondary onPress={() => void saveRoutine()} />
      <Button title="Delete workout" secondary onPress={() => void removeWorkout()} />
    </Card> : null}
    {session.status === 'active' ? <RestTimerPanel sessionId={id} /> : null}
    {exercises.length ? exercises.map((exercise) => {
      const catalog = getCatalogExercise(exercise.exercise_slug);
      const draft = draftFor(exercise);
      return <Card key={exercise.id} style={styles.exerciseCard}>
        <Pressable style={styles.exerciseHeader} onPress={() => router.push({ pathname: '/exercise/[slug]', params: { slug: exercise.exercise_slug } })}>
          {catalog ? <ExercisePreview exercise={catalog} size={46} /> : <View style={styles.customMark}><Text style={styles.customInitial}>{exercise.exercise_name_snapshot.slice(0, 1)}</Text></View>}
          <View style={{ flex: 1 }}><Text style={styles.exerciseName}>{exercise.exercise_name_snapshot}</Text><Text style={styles.muted}>{catalog?.primaryMuscle ?? exercise.primary_muscle ?? 'Custom movement'} · Tap for form guide</Text></View>
          <Text style={styles.count}>{exercise.sets.length}{exercise.target_sets ? `/${exercise.target_sets}` : ''} sets</Text>
        </Pressable>
        {exercise.sets.length ? <View style={styles.setTable}><Label>SET</Label><Label>TYPE</Label><Label>REPS</Label><Label>{weightUnit.toUpperCase()}</Label><Label>RPE</Label>{exercise.sets.map((set) => <View key={set.id} style={styles.setRow}><Text style={styles.cell}>{set.set_index}</Text><Text style={styles.cell}>{set.set_type}</Text><Text style={styles.cell}>{set.reps ?? '—'}</Text><Text style={styles.cell}>{set.load_kg == null ? '—' : fromKilograms(set.load_kg, weightUnit).toFixed(1)}</Text><Text style={styles.cell}>{set.rpe ?? '—'}</Text></View>)}</View> : <Text style={styles.muted}>No sets logged yet.</Text>}
        {session.status === 'active' ? <>
          {exercise.routine_rest_override_seconds !== null ? <View style={styles.restChoice}><Text style={styles.muted}>Rest after set</Text><Text style={styles.restChoiceValue}>{exercise.routine_rest_override_seconds}s routine</Text></View> : <Pressable onPress={() => setRestOptionsFor(restOptionsFor === exercise.id ? '' : exercise.id)} style={styles.restChoice}><Text style={styles.muted}>Rest after set</Text><Text style={styles.restChoiceValue}>{exercise.rest_override_seconds ? `${exercise.rest_override_seconds}s exercise` : 'Use profile default'} ⌄</Text></Pressable>}
          {restOptionsFor === exercise.id && exercise.routine_rest_override_seconds === null ? <View style={styles.restPicker}>
            <View style={styles.restPresets}>{[null, 60, 90, 120, 150, 180].map((seconds) => <Pressable key={seconds ?? 'default'} onPress={() => void setRest(exercise, seconds)} style={styles.restPreset}><Text style={styles.restPresetText}>{seconds ? `${seconds}s` : 'Default'}</Text></Pressable>)}</View>
            <View style={styles.customRestRow}><TextInput value={customRest} onChangeText={setCustomRest} keyboardType="number-pad" placeholder="Custom · 15–900 sec" placeholderTextColor={theme.muted} style={[styles.input, { flex: 1 }]} /><Pressable onPress={() => { const value = Number(customRest); if (Number.isInteger(value) && value >= 15 && value <= 900) void setRest(exercise, value); else Alert.alert('Invalid rest time', 'Enter a whole number from 15 to 900 seconds.'); }}><Text style={styles.restChoiceValue}>Apply</Text></Pressable></View>
          </View> : null}
          <View style={styles.inputRow}>
            <View style={styles.inputBlock}><Text style={styles.inputLabel}>REPS</Text><TextInput keyboardType="number-pad" value={draft.reps} onChangeText={(reps) => patchDraft(exercise, { reps })} selectTextOnFocus style={styles.input} /></View>
            <View style={styles.inputBlock}><Text style={styles.inputLabel}>LOAD · {weightUnit.toUpperCase()}</Text><TextInput keyboardType="decimal-pad" value={draft.load} onChangeText={(load) => patchDraft(exercise, { load })} selectTextOnFocus style={styles.input} /></View>
            <View style={styles.inputBlock}><Text style={styles.inputLabel}>RPE</Text><TextInput keyboardType="decimal-pad" value={draft.rpe} onChangeText={(rpe) => patchDraft(exercise, { rpe })} placeholder="—" placeholderTextColor={theme.muted} selectTextOnFocus style={styles.input} /></View>
          </View>
          <View style={styles.typeRow}>{types.map((type) => <Pressable key={type.value} onPress={() => patchDraft(exercise, { setType: type.value })} style={[styles.typeChip, draft.setType === type.value && styles.typeSelected]}><Text style={[styles.typeText, draft.setType === type.value && styles.typeTextSelected]}>{type.label}</Text></Pressable>)}</View>
          <TextInput value={draft.notes} onChangeText={(notes) => patchDraft(exercise, { notes })} placeholder="Set notes (optional)" placeholderTextColor={theme.muted} style={styles.input} />
          <Button title={busyId === exercise.id ? 'Saving…' : 'Complete set'} disabled={!!busyId} onPress={() => void logSet(exercise)} />
          <Text onPress={() => removeExercise(exercise)} style={styles.remove}>Remove exercise</Text>
        </> : null}
      </Card>;
    }) : <EmptyState title="Add your first exercise" body="Choose movements from the offline exercise library or create your own custom exercise." />}
    {session.status === 'active' ? <><Button title="+ Add exercise" secondary onPress={() => router.push({ pathname: '/exercise/select', params: { sessionId: id } })} /><Button title="Finish workout" onPress={() => void endWorkout()} /></> : <Button title="Back to today" onPress={() => router.replace('/(tabs)')} />}
  </Screen>;
}

const styles = StyleSheet.create({ exerciseCard: { gap: 12 }, exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 }, exerciseName: { color: theme.text, fontSize: 16, fontWeight: '800' }, muted: { color: theme.muted, fontSize: 12, marginTop: 3 }, count: { color: theme.accent, fontSize: 12, fontWeight: '800' }, setTable: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 }, setRow: { width: '100%', flexDirection: 'row', borderTopColor: theme.border, borderTopWidth: 1, paddingTop: 7 }, cell: { flex: 1, color: theme.text, fontSize: 11 }, restChoice: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopColor: theme.border, borderTopWidth: 1, paddingTop: 8 }, restChoiceValue: { color: theme.accent, fontSize: 12, fontWeight: '800' }, restPicker: { gap: 9 }, restPresets: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' }, restPreset: { backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 }, restPresetText: { color: theme.text, fontSize: 11, fontWeight: '700' }, customRestRow: { flexDirection: 'row', gap: 9, alignItems: 'center' }, inputRow: { flexDirection: 'row', gap: 8 }, inputBlock: { flex: 1, gap: 5 }, inputLabel: { color: theme.muted, fontSize: 10, fontWeight: '800' }, input: { backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderWidth: 1, borderRadius: 12, minHeight: 46, paddingHorizontal: 12, color: theme.text, fontSize: 16 }, typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, typeChip: { borderColor: theme.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }, typeSelected: { borderColor: theme.accent, backgroundColor: theme.accentDark }, typeText: { color: theme.muted, fontSize: 11, fontWeight: '700' }, typeTextSelected: { color: theme.accent }, customMark: { width: 46, height: 46, borderRadius: 12, backgroundColor: theme.surfaceRaised, justifyContent: 'center', alignItems: 'center' }, customInitial: { color: theme.accent, fontSize: 20, fontWeight: '800' }, remove: { color: theme.danger, fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 5 } });
