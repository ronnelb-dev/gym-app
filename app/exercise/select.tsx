import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Text, TextInput, StyleSheet } from 'react-native';

import { Button, Heading, Screen } from '@/components/AppUI';
import { ExerciseRow } from '@/components/ExerciseRow';
import { theme } from '@/constants/theme';
import { catalogChoice, customChoice, type ExerciseChoice } from '@/lib/exerciseChoices';
import { findExercises } from '@/lib/exercises';
import { addExerciseToWorkout, listCustomExercises } from '@/lib/workouts';

export default function SelectExerciseScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [customExercises, setCustomExercises] = useState<ExerciseChoice[]>([]);
  const results = useMemo(() => findExercises(query).slice(0, 80).map(catalogChoice), [query]);
  const shown = useMemo(() => [...results, ...customExercises.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))], [results, customExercises, query]);
  const load = useCallback(async () => { setCustomExercises((await listCustomExercises()).map(customChoice)); }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function add(exercise: ExerciseChoice) {
    if (!sessionId || busy) return;
    try { setBusy(true); await addExerciseToWorkout(sessionId, exercise); router.back(); }
    catch (e) { Alert.alert('Could not add exercise', e instanceof Error ? e.message : 'Try again.'); }
    finally { setBusy(false); }
  }
  return <Screen>
    <Heading eyebrow="ADD TO SESSION" title="Choose an exercise" subtitle="The bundled visual movement guides work offline. Custom exercises can be added too." />
    <TextInput value={query} onChangeText={setQuery} placeholder="Search exercises or muscles" placeholderTextColor={theme.muted} style={styles.search} />
    <Button title="+ Create custom exercise" secondary onPress={() => router.push('/exercise/custom')} />
    {shown.map((exercise) => <ExerciseRow key={exercise.slug} exercise={exercise} onPress={() => void add(exercise)} />)}
    {!shown.length ? <Text style={styles.empty}>No matching exercises. Create a custom movement above.</Text> : null}
  </Screen>;
}

const styles = StyleSheet.create({ search: { minHeight: 50, borderRadius: 15, paddingHorizontal: 15, backgroundColor: theme.surfaceRaised, color: theme.text, borderColor: theme.border, borderWidth: 1, marginBottom: 8 }, empty: { color: theme.muted, textAlign: 'center', padding: 18 } });
