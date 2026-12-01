import { useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { Card, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getCatalogExercise } from '@/lib/exercises';

export default function ExerciseGuideScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const exercise = useMemo(() => getCatalogExercise(slug ?? ''), [slug]);
  if (!exercise) return <Screen><Heading title="Exercise unavailable" subtitle="This exercise is not in the bundled catalog." /></Screen>;
  return <Screen>
    <Heading eyebrow="MOVEMENT GUIDE" title={exercise.name} subtitle={`${exercise.primaryMuscle} · ${exercise.equipment}`} />
    <Label>VISUAL MOVEMENT SEQUENCE</Label>
    <View style={styles.frames}>{exercise.localFrames.map((frame, index) => <View key={`${slug}-${index}`} style={styles.frame}><Image source={frame} contentFit="contain" style={styles.image} /><Text style={styles.frameLabel}>STEP {index + 1}</Text></View>)}</View>
    <Card>
      <Text style={styles.copy}>Use these images as a visual reference for the movement. Adjust the range and load to your comfort, and ask a qualified trainer for help if you&apos;re unsure about your form.</Text>
      <Text style={styles.copy}>Primary focus: {exercise.primaryMuscle}{exercise.secondaryMuscles.length ? ` · Also: ${exercise.secondaryMuscles.join(', ')}` : ''}</Text>
    </Card>
  </Screen>;
}

const styles = StyleSheet.create({ frames: { flexDirection: 'row', gap: 7 }, frame: { flex: 1, aspectRatio: 0.83, backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderWidth: 1, borderRadius: 17, overflow: 'hidden' }, image: { width: '100%', flex: 1 }, frameLabel: { color: theme.muted, fontSize: 9, fontWeight: '800', textAlign: 'center', paddingVertical: 6 }, copy: { color: theme.muted, fontSize: 14, lineHeight: 21 } });
