import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Text, StyleSheet } from 'react-native';

import { Button, Card, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getWorkoutSummary } from '@/lib/workouts';
import { formatWeight, getWeightUnit, type WeightUnit } from '@/lib/bodyWeight';

type Summary = { name: string; started_at: string; ended_at: string | null; exercise_count: number; set_count: number; volume_kg: number };

export default function WorkoutSummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  useEffect(() => { if (id) void Promise.all([getWorkoutSummary(id), getWeightUnit()]).then(([value, unit]) => { setSummary(value); setWeightUnit(unit); }); }, [id]);
  const minutes = summary?.ended_at && summary.started_at ? Math.max(1, Math.round((Date.parse(summary.ended_at) - Date.parse(summary.started_at)) / 60000)) : 0;
  return <Screen>
    <Heading eyebrow="SESSION COMPLETE" title="Nice work." subtitle={summary?.name ?? 'Your workout is saved on this device.'} />
    <Card style={styles.hero}><Label>WORKOUT SUMMARY</Label><Text style={styles.big}>{summary?.set_count ?? 0}</Text><Text style={styles.copy}>sets completed</Text><Text style={styles.copy}>{summary?.exercise_count ?? 0} exercises · {minutes} minutes</Text><Text style={styles.copy}>{formatWeight(summary?.volume_kg ?? 0, weightUnit)} logged volume</Text></Card>
    <Text style={styles.note}>Workout history is available offline. Your progress reflects what you logged and does not estimate calories burned.</Text>
    <Button title="Back to today" onPress={() => router.replace('/(tabs)')} />
  </Screen>;
}

const styles = StyleSheet.create({ hero: { alignItems: 'center', padding: 28, backgroundColor: theme.accentDark, borderColor: '#4A6227' }, big: { color: theme.accent, fontSize: 68, fontWeight: '900' }, copy: { color: theme.text, fontSize: 15, fontWeight: '700' }, note: { color: theme.muted, fontSize: 13, lineHeight: 20, marginVertical: 5 } });
