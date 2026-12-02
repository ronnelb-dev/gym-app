import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ExercisePreview } from '@/components/ExercisePreview';
import { theme } from '@/constants/theme';
import type { ExerciseChoice } from '@/lib/exerciseChoices';

export function ExerciseRow({ exercise, onPress, selected = false }: {
  exercise: ExerciseChoice;
  onPress: () => void;
  selected?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.row, selected && styles.selected]} accessibilityRole="button">
      <ExercisePreview exercise={exercise} size={42} />
      <View style={styles.copy}>
        <Text style={styles.name} numberOfLines={1}>{exercise.name}</Text>
        <Text style={styles.meta} numberOfLines={1}>{exercise.primaryMuscle} · {exercise.equipment}{exercise.isCustom ? ' · Custom' : ''}</Text>
      </View>
      <Text style={styles.action}>{selected ? '✓' : '+'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 10, borderRadius: 16, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, marginBottom: 8 },
  selected: { borderColor: theme.accent },
  copy: { flex: 1 },
  name: { color: theme.text, fontWeight: '700', fontSize: 14 },
  meta: { color: theme.muted, fontSize: 12, marginTop: 4 },
  action: { color: theme.accent, fontSize: 24, fontWeight: '700', width: 25, textAlign: 'center' },
});
