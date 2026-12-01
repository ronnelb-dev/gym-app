import { exercises as sourceExercises, searchExercises } from '@bryllim/workout-guide';

import { exerciseFrameAssets } from '@/src/data/exercise-assets';

export type CatalogExercise = (typeof sourceExercises)[number] & {
  localFrames: readonly number[];
};

export const exerciseCatalog: CatalogExercise[] = sourceExercises.map((exercise) => ({
  ...exercise,
  localFrames: exerciseFrameAssets[exercise.slug] ?? [],
}));

export function findExercises(query: string) {
  if (!query.trim()) return exerciseCatalog;
  const matches = new Set(searchExercises(query).map((exercise) => exercise.slug));
  return exerciseCatalog.filter((exercise) => matches.has(exercise.slug));
}

export function getCatalogExercise(slug: string) {
  return exerciseCatalog.find((exercise) => exercise.slug === slug);
}
