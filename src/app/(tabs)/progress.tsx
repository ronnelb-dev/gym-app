import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Card, EmptyState, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getWorkoutHistory, getWorkoutProgress, type WorkoutSession } from '@/lib/workouts';
import { addBodyWeightEntry, deleteBodyWeightEntry, formatWeight, getWeightUnit, listBodyWeightEntries, setWeightUnit, type BodyWeightEntry, type WeightUnit } from '@/lib/bodyWeight';

type Progress = Awaited<ReturnType<typeof getWorkoutProgress>>;

export default function ProgressScreen() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [history, setHistory] = useState<WorkoutSession[]>([]);
  const [error, setError] = useState('');
  const [weightEntries, setWeightEntries] = useState<BodyWeightEntry[]>([]);
  const [weightUnit, setUnit] = useState<WeightUnit>('kg');
  const [weightInput, setWeightInput] = useState('');
  const [weightError, setWeightError] = useState('');
  useFocusEffect(useCallback(() => {
    let active = true;
    void Promise.all([getWorkoutProgress(), getWorkoutHistory(), listBodyWeightEntries(), getWeightUnit()]).then(([metrics, sessions, entries, unit]) => {
      if (active) { setProgress(metrics); setHistory(sessions); setWeightEntries(entries); setUnit(unit); setError(''); }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load workout progress.'); });
    return () => { active = false; };
  }, []));

  async function saveWeight() {
    const value = Number(weightInput.trim());
    if (!Number.isFinite(value) || value <= 0) { setWeightError('Enter your weight to log a check-in.'); return; }
    try {
      await addBodyWeightEntry(value, weightUnit);
      setWeightInput(''); setWeightError(''); setWeightEntries(await listBodyWeightEntries());
    } catch (reason) { setWeightError(reason instanceof Error ? reason.message : 'Could not save this check-in.'); }
  }

  async function changeWeightUnit(unit: WeightUnit) {
    await setWeightUnit(unit); setUnit(unit);
  }

  function confirmDeleteWeight(entry: BodyWeightEntry) {
    Alert.alert('Delete check-in?', `Remove ${formatWeight(entry.weight_kg, weightUnit)} from your history?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void deleteBodyWeightEntry(entry.id).then(() => listBodyWeightEntries()).then(setWeightEntries); } },
    ]);
  }

  const weightTrend = weightEntries.length >= 2 ? weightEntries[0].weight_kg - weightEntries[Math.min(6, weightEntries.length - 1)].weight_kg : null;

  return <Screen>
    <Heading eyebrow="YOUR HISTORY" title="Progress" subtitle="Training history and records from what you logged." />
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <Card>
      <Label>BODY WEIGHT</Label>
      <View style={styles.weightHead}>
        <Text style={styles.weekTitle}>{weightEntries[0] ? formatWeight(weightEntries[0].weight_kg, weightUnit) : 'No check-ins yet'}</Text>
        <View style={styles.unitToggle}>{(['kg', 'lb'] as const).map((unit) => <Pressable key={unit} accessibilityRole="button" accessibilityState={{ selected: weightUnit === unit }} onPress={() => void changeWeightUnit(unit)} style={[styles.unit, weightUnit === unit && styles.selectedUnit]}><Text style={[styles.unitText, weightUnit === unit && styles.selectedUnitText]}>{unit}</Text></Pressable>)}</View>
      </View>
      <Text style={styles.muted}>{weightTrend === null ? 'Log a few check-ins to see your trend.' : `Change across your last ${Math.min(6, weightEntries.length - 1)} check-ins: ${weightTrend > 0 ? '+' : ''}${formatWeight(weightTrend, weightUnit)}.`}</Text>
      <View style={styles.weightInputRow}><TextInput accessibilityLabel={`Body weight in ${weightUnit}`} keyboardType="decimal-pad" value={weightInput} onChangeText={setWeightInput} placeholder={`Weight (${weightUnit})`} placeholderTextColor={theme.muted} style={styles.weightInput} /><Pressable accessibilityRole="button" onPress={() => void saveWeight()} style={styles.logButton}><Text style={styles.logButtonText}>Log today</Text></Pressable></View>
      {weightError ? <Text accessibilityRole="alert" style={styles.error}>{weightError}</Text> : null}
      {weightEntries.length ? <View style={styles.weightList}>{weightEntries.slice(0, 5).map((entry) => <View key={entry.id} style={styles.weightRow}><View><Text style={styles.weightValue}>{formatWeight(entry.weight_kg, weightUnit)}</Text><Text style={styles.muted}>{new Date(entry.measured_at).toLocaleDateString()}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Delete ${formatWeight(entry.weight_kg, weightUnit)} check-in`} onPress={() => confirmDeleteWeight(entry)}><Text style={styles.deleteWeight}>Delete</Text></Pressable></View>)}</View> : null}
      <Text style={styles.muted}>Stored in kilograms for consistent calculations. Weight changes are descriptive and are not a health assessment.</Text>
    </Card>
    <View style={styles.metrics}>
      <Metric label="SESSIONS" value={progress?.totals.session_count ?? 0} />
      <Metric label="COMPLETED SETS" value={progress?.totals.set_count ?? 0} />
      <Metric label="TRAINING TIME" value={`${Math.floor((progress?.totals.duration_seconds ?? 0) / 3600)}h`} />
    </View>
    <Card><Label>TOTAL VOLUME</Label><Text style={styles.volume}>{formatWeight(progress?.totals.volume_kg ?? 0, weightUnit)}</Text><Text style={styles.muted}>Sum of logged reps × load. Bodyweight and unloaded sets are not included.</Text></Card>
    <Label>RECENT WEEKS</Label>
    {progress?.weekly.length ? progress.weekly.map((week) => <Card key={week.week_start} style={styles.week}><Text style={styles.weekTitle}>{new Date(`${week.week_start}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text><Text style={styles.muted}>{week.sessions} sessions · {week.sets} sets · {formatWeight(week.volume_kg, weightUnit)} volume</Text></Card>) : <EmptyState title="Your first trend starts here" body="Complete a workout to see weekly session, set, and volume totals." />}
    <Label>BEST LOGGED VALUES</Label>
    {progress?.bests.length ? progress.bests.map((best) => <Card key={best.exercise_name}><Text style={styles.weekTitle}>{best.exercise_name}</Text><Text style={styles.muted}>Heaviest {formatWeight(best.best_weight_kg, weightUnit)} · Most reps {best.best_reps} · Best set volume {formatWeight(best.best_volume_kg, weightUnit)}</Text></Card>) : <Text style={styles.muted}>Best values appear as you log completed sets.</Text>}
    <Label>WORKOUT HISTORY</Label>
    {history.length ? history.map((session) => <Pressable key={session.id} accessibilityRole="button" accessibilityLabel={`Open ${session.name}, ${session.exercise_count} exercises, ${session.set_count} sets`} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: session.id } })}>
      <Card style={styles.history}><View style={{ flex: 1 }}><Text style={styles.weekTitle}>{session.name}</Text><Text style={styles.muted}>{new Date(session.started_at).toLocaleDateString()} · {session.exercise_count} exercises · {session.set_count} sets</Text></View><Text style={styles.open}>›</Text></Card>
    </Pressable>) : <Text style={styles.muted}>Completed workouts will appear here. All values are descriptive history, not coaching or medical advice.</Text>}
  </Screen>;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <Card style={styles.metric}><Label>{label}</Label><Text style={styles.metricValue}>{value}</Text></Card>;
}

const styles = StyleSheet.create({ metrics: { flexDirection: 'row', gap: 8 }, metric: { flex: 1, padding: 12, gap: 6 }, metricValue: { color: theme.text, fontSize: 20, fontWeight: '900' }, volume: { color: theme.accent, fontSize: 28, fontWeight: '900' }, muted: { color: theme.muted, fontSize: 12, lineHeight: 18 }, week: { gap: 4 }, weekTitle: { color: theme.text, fontSize: 15, fontWeight: '800' }, history: { flexDirection: 'row', alignItems: 'center' }, open: { color: theme.accent, fontSize: 24, fontWeight: '800' }, error: { color: theme.danger }, weightHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, unitToggle: { flexDirection: 'row', borderRadius: 10, padding: 3, backgroundColor: theme.surfaceRaised }, unit: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 }, selectedUnit: { backgroundColor: theme.accentDark }, unitText: { color: theme.muted, fontWeight: '700' }, selectedUnitText: { color: theme.accent }, weightInputRow: { flexDirection: 'row', gap: 8, marginTop: 10 }, weightInput: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.border, color: theme.text, paddingHorizontal: 12, backgroundColor: theme.surfaceRaised }, logButton: { paddingHorizontal: 14, borderRadius: 12, backgroundColor: theme.accentDark, justifyContent: 'center' }, logButtonText: { color: theme.accent, fontWeight: '800' }, weightList: { marginTop: 6, borderTopColor: theme.border, borderTopWidth: 1 }, weightRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomColor: theme.border, borderBottomWidth: 1 }, weightValue: { color: theme.text, fontWeight: '700' }, deleteWeight: { color: theme.danger, fontWeight: '700', padding: 8 } });
