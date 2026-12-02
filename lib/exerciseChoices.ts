import type { CatalogExercise } from '@/lib/exercises';
import type { ExerciseInput } from '@/lib/workouts';

export type ExerciseChoice = ExerciseInput & {
  primaryMuscle: string;
  secondaryMuscles: string[];
  equipment: string;
  localFrames: readonly number[];
};

export function parseExerciseStringArray(value: string | null | undefined) {
  try { const parsed: unknown = JSON.parse(value ?? '[]'); return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []; }
  catch { return []; }
}

export function catalogChoice(exercise: CatalogExercise): ExerciseChoice {
  return { ...exercise, isCustom: false };
}

export function customChoice(row: {
  id: string;
  name: string;
  description: string | null;
  primary_muscles_json: string;
  secondary_muscles_json: string;
  equipment_json: string;
}): ExerciseChoice {
  return {
    id: row.id,
    slug: `custom:${row.id}`,
    name: row.name,
    description: row.description ?? undefined,
    primaryMuscle: parseExerciseStringArray(row.primary_muscles_json)[0] ?? 'General',
    secondaryMuscles: parseExerciseStringArray(row.secondary_muscles_json),
    equipment: parseExerciseStringArray(row.equipment_json).join(', ') || 'Bodyweight',
    localFrames: [],
    isCustom: true,
  };
}
