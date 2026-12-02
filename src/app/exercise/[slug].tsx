import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { parseExerciseStringArray } from '@/lib/exerciseChoices';
import { getCatalogExercise } from '@/lib/exercises';
import { getCustomExercise } from '@/lib/workouts';

export default function ExerciseGuideScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const exercise = useMemo(() => getCatalogExercise(slug ?? ''), [slug]);
  const [custom, setCustom] = useState<{ id: string; name: string; description: string | null; primary: string; secondary: string[]; equipment: string } | null>(null);
  const customId = slug?.startsWith('custom:') ? slug.slice(7) : '';
  const load = useCallback(async () => {
    if (!customId) { setCustom(null); return; }
    const row = await getCustomExercise(customId);
    if (!row) { setCustom(null); return; }
    setCustom({ id: row.id, name: row.name, description: row.description, primary: parseExerciseStringArray(row.primary_muscles_json)[0] ?? 'General', secondary: parseExerciseStringArray(row.secondary_muscles_json), equipment: parseExerciseStringArray(row.equipment_json).join(', ') });
  }, [customId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (!exercise && !custom) return <Screen><Heading title="Exercise unavailable" subtitle="This exercise is not available in the local library." /></Screen>;
  const name = exercise?.name ?? custom!.name;
  const primary = exercise?.primaryMuscle ?? custom!.primary;
  const secondary = exercise?.secondaryMuscles ?? custom!.secondary;
  const equipment = exercise?.equipment ?? custom!.equipment;
  return <Screen>
    <Heading eyebrow={custom ? 'CUSTOM MOVEMENT' : 'MOVEMENT GUIDE'} title={name} subtitle={`${primary} · ${equipment}`} />
    {exercise ? <><Label>VISUAL MOVEMENT SEQUENCE</Label><View style={styles.frames}>{exercise.localFrames.map((frame, index) => <View key={`${slug}-${index}`} style={styles.frame}><Image source={frame} contentFit="contain" style={styles.image} /><Text style={styles.frameLabel}>STEP {index + 1}</Text></View>)}</View></> : <Card><Text style={styles.copy}>This custom movement has no bundled demonstration images yet.</Text><Button title="Edit custom exercise" secondary onPress={() => router.push({ pathname: '/exercise/custom', params: { id: custom!.id } })} /></Card>}
    <Card>
      <Text style={styles.copy}>{exercise ? 'Use these images as a visual reference for the movement. Adjust the range and load to your comfort, and ask a qualified trainer for help if you’re unsure about your form.' : custom?.description || 'Add form cues when you edit this movement.'}</Text>
      <Text style={styles.copy}>Primary focus: {primary}{secondary.length ? ` · Also: ${secondary.join(', ')}` : ''}</Text>
    </Card>
  </Screen>;
}

const styles = StyleSheet.create({ frames: { flexDirection: 'row', gap: 7 }, frame: { flex: 1, aspectRatio: 0.83, backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderWidth: 1, borderRadius: 17, overflow: 'hidden' }, image: { width: '100%', flex: 1 }, frameLabel: { color: theme.muted, fontSize: 9, fontWeight: '800', textAlign: 'center', paddingVertical: 6 }, copy: { color: theme.muted, fontSize: 14, lineHeight: 21 } });
