import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import type { CatalogExercise } from '@/lib/exercises';
import { theme } from '@/constants/theme';

export function ExercisePreview({ exercise, size = 56 }: { exercise: Pick<CatalogExercise, 'slug' | 'name' | 'localFrames'>; size?: number }) {
  return (
    <View style={styles.row}>
      {exercise.localFrames.length ? exercise.localFrames.slice(0, 3).map((frame, index) => (
        <View key={`${exercise.slug}-${index}`} style={[styles.frame, { width: size, height: size }]}>
          <Image source={frame} contentFit="contain" style={styles.image} accessibilityLabel={`${exercise.name} movement frame ${index + 1}`} />
        </View>
      )) : <View style={[styles.frame, styles.placeholder, { width: size, height: size }]}><Text style={styles.initials}>{exercise.name.slice(0, 1).toUpperCase()}</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 5 },
  frame: { borderRadius: 12, backgroundColor: theme.surfaceRaised, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  initials: { color: theme.accent, fontSize: 22, fontWeight: '800' },
});
