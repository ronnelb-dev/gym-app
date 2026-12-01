import { useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, TextInput, StyleSheet } from 'react-native';

import { Heading, Screen } from '@/components/AppUI';
import { ExerciseRow } from '@/components/ExerciseRow';
import { theme } from '@/constants/theme';
import { findExercises } from '@/lib/exercises';
import { addExerciseToWorkout } from '@/lib/workouts';

export default function SelectExerciseScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const results = useMemo(() => findExercises(query).slice(0, 80), [query]);
  async function add(slug: string) {
    const exercise = findExercises('').find((item) => item.slug === slug);
    if (!exercise || !sessionId || busy) return;
    try { setBusy(true); await addExerciseToWorkout(sessionId, exercise); router.back(); }
    catch (e) { Alert.alert('Could not add exercise', e instanceof Error ? e.message : 'Try again.'); }
    finally { setBusy(false); }
  }
  return <Screen>
    <Heading eyebrow="ADD TO SESSION" title="Choose an exercise" subtitle="The visual movement guide is available offline." />
    <TextInput value={query} onChangeText={setQuery} placeholder="Search exercises or muscles" placeholderTextColor={theme.muted} style={styles.search} />
    {results.map((exercise) => <ExerciseRow key={exercise.slug} exercise={exercise} onPress={() => void add(exercise.slug)} />)}
  </Screen>;
}

const styles = StyleSheet.create({ search: { minHeight: 50, borderRadius: 15, paddingHorizontal: 15, backgroundColor: theme.surfaceRaised, color: theme.text, borderColor: theme.border, borderWidth: 1, marginBottom: 8 } });
