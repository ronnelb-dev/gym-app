import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { TextInput, StyleSheet, Text } from 'react-native';

import { ExerciseRow } from '@/components/ExerciseRow';
import { Heading, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { findExercises } from '@/lib/exercises';

export default function TrainScreen() {
  const [query, setQuery] = useState('');
  const results = useMemo(() => findExercises(query).slice(0, 80), [query]);
  return <Screen>
    <Heading eyebrow="MOVEMENT LIBRARY" title="Train" subtitle="Find a movement and learn its setup from the visual guide." />
    <TextInput value={query} onChangeText={setQuery} placeholder="Search exercises or muscles" placeholderTextColor={theme.muted} style={styles.search} />
    <Text style={styles.count}>{results.length} shown · 302 movements available offline</Text>
    {results.map((exercise) => <ExerciseRow key={exercise.slug} exercise={exercise} onPress={() => router.push({ pathname: '/exercise/[slug]', params: { slug: exercise.slug } })} />)}
  </Screen>;
}

const styles = StyleSheet.create({ search: { minHeight: 50, borderRadius: 15, paddingHorizontal: 15, backgroundColor: theme.surfaceRaised, color: theme.text, borderColor: theme.border, borderWidth: 1 }, count: { color: theme.muted, fontSize: 12, marginVertical: 2 } });
