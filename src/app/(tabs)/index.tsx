import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { Alert, Pressable, Text, View, StyleSheet } from 'react-native';

import { Button, Card, EmptyState, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import type { Routine, WorkoutSession } from '@/lib/workouts';
import { archiveRoutine, duplicateRoutine, getActiveWorkout, getRecentWorkouts, listRoutines, startWorkout } from '@/lib/workouts';

export default function TodayScreen() {
  const [active, setActive] = useState<WorkoutSession | null>(null);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [recent, setRecent] = useState<WorkoutSession[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const [session, savedRoutines, history] = await Promise.all([getActiveWorkout(), listRoutines(), getRecentWorkouts()]);
      setActive(session);
      setRoutines(savedRoutines);
      setRecent(history);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load your workout data.'); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function begin(routineId?: string) {
    try {
      const id = await startWorkout(routineId);
      router.push({ pathname: '/workout/[id]', params: { id } });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not start workout.'); }
  }

  async function duplicate(id: string) {
    try { await duplicateRoutine(id); await load(); }
    catch (e) { Alert.alert('Could not duplicate routine', e instanceof Error ? e.message : 'Try again.'); }
  }
  function archive(id: string, name: string) {
    Alert.alert('Archive routine?', `${name} will be hidden from your routine list. Existing workouts remain in your history.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Archive', style: 'destructive', onPress: () => { void archiveRoutine(id).then(load).catch((e: unknown) => Alert.alert('Could not archive', e instanceof Error ? e.message : 'Try again.')); } },
    ]);
  }

  return <Screen>
    <Heading eyebrow="KINETREK · TODAY" title="Ready when you are." subtitle={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} />
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {active ? <Card style={styles.activeCard}><Label>IN PROGRESS</Label><Text style={styles.cardTitle}>{active.name}</Text><Text style={styles.meta}>{active.exercise_count} exercises · {active.set_count} sets logged</Text><Button title="Resume workout" onPress={() => router.push({ pathname: '/workout/[id]', params: { id: active.id } })} /></Card> : <Card style={styles.hero}><Label>YOUR NEXT SESSION</Label><Text style={styles.heroTitle}>Build a little momentum.</Text><Text style={styles.meta}>Start a free workout or pick a saved routine. Everything stays on this device.</Text><Button title="Start free workout" onPress={() => void begin()} /></Card>}
    <View style={styles.row}><Text style={styles.section}>Your routines</Text><Text onPress={() => router.push('/routine/new')} style={styles.link}>+ New routine</Text></View>
    {routines.length ? routines.map((routine) => <Card key={routine.id} style={styles.routine}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{routine.name}</Text><Text style={styles.meta}>{routine.exercise_count} exercises · {routine.rest_override_seconds ? `${routine.rest_override_seconds}s rest` : 'default rest'}</Text><View style={styles.routineActions}><Text accessibilityRole="button" onPress={() => router.push({ pathname: '/routine/new', params: { id: routine.id } })} style={styles.action}>Edit</Text><Text accessibilityRole="button" onPress={() => void duplicate(routine.id)} style={styles.action}>Duplicate</Text><Text accessibilityRole="button" onPress={() => archive(routine.id, routine.name)} style={styles.archive}>Archive</Text></View></View><Text accessibilityRole="button" onPress={() => void begin(routine.id)} style={styles.start}>Start →</Text></Card>) : <EmptyState title="No routines yet" body="Create a routine from the exercise catalog, then launch it here whenever you train." />}
    <Text style={styles.section}>Recent sessions</Text>
    {recent.length ? recent.map((workout) => <Pressable key={workout.id} accessibilityRole="button" accessibilityLabel={`Open ${workout.name} workout details`} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: workout.id } })}><Card><Text style={styles.cardTitle}>{workout.name}</Text><Text style={styles.meta}>{new Date(workout.started_at).toLocaleDateString()} · {workout.exercise_count} exercises · {workout.set_count} sets</Text></Card></Pressable>) : <Text style={styles.meta}>Completed workouts will show up here.</Text>}
  </Screen>;
}

const styles = StyleSheet.create({
  hero: { padding: 20, backgroundColor: theme.accentDark, borderColor: '#4A6227' },
  activeCard: { borderColor: theme.accent },
  heroTitle: { color: theme.text, fontSize: 23, fontWeight: '800' },
  cardTitle: { color: theme.text, fontSize: 16, fontWeight: '800' },
  meta: { color: theme.muted, lineHeight: 20 },
  section: { color: theme.text, fontSize: 18, fontWeight: '800', marginTop: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  link: { color: theme.accent, fontWeight: '800', padding: 6 },
  routine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  start: { color: theme.accent, fontWeight: '800' },
  routineActions: { flexDirection: 'row', gap: 14, marginTop: 7 },
  action: { color: theme.accent, fontSize: 12, fontWeight: '700' },
  archive: { color: theme.danger, fontSize: 12, fontWeight: '700' },
  error: { color: theme.danger },
});
