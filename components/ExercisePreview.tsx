import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import type { CatalogExercise } from '@/lib/exercises';
import { theme } from '@/constants/theme';

export function ExercisePreview({ exercise, size = 56 }: { exercise: CatalogExercise; size?: number }) {
  return (
    <View style={styles.row}>
      {exercise.localFrames.slice(0, 3).map((frame, index) => (
        <View key={`${exercise.slug}-${index}`} style={[styles.frame, { width: size, height: size }]}>
          <Image source={frame} contentFit="contain" style={styles.image} accessibilityLabel={`${exercise.name} movement frame ${index + 1}`} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 5 },
  frame: { borderRadius: 12, backgroundColor: theme.surfaceRaised, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
});
