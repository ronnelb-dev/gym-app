import { getDatabase, createLocalId } from '@/lib/database';
import type { CatalogExercise } from '@/lib/exercises';

export type Routine = {
  id: string;
  name: string;
  exercise_count: number;
  rest_override_seconds: number | null;
};

export type WorkoutSession = {
  id: string;
  name: string;
  status: 'active' | 'completed' | 'discarded';
  started_at: string;
  ended_at: string | null;
  exercise_count: number;
  set_count: number;
};

export type WorkoutExercise = {
  id: string;
  session_id: string;
  exercise_slug: string;
  exercise_name_snapshot: string;
  rest_override_seconds: number | null;
  position: number;
  sets: Array<{
    id: string;
    set_index: number;
    reps: number;
    load_kg: number;
    rpe: number | null;
    completed_at: string;
  }>;
};

export async function createRoutine(name: string, exercises: CatalogExercise[], restOverrideSeconds?: number | null) {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Give your routine a name first.');
  if (!exercises.length) throw new Error('Add at least one exercise to this routine.');

  const db = await getDatabase();
  const id = createLocalId();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO routines (id, name, rest_override_seconds, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      id,
      trimmedName,
      restOverrideSeconds ?? null,
      now,
      now,
    );
    for (const [position, exercise] of exercises.entries()) {
      await db.runAsync(
        'INSERT INTO routine_exercises (id, routine_id, exercise_slug, exercise_name, position) VALUES (?, ?, ?, ?, ?)',
        createLocalId(),
        id,
        exercise.slug,
        exercise.name,
        position,
      );
    }
  });
  return id;
}

export async function listRoutines(): Promise<Routine[]> {
  const db = await getDatabase();
  return db.getAllAsync<Routine>(`
    SELECT r.id, r.name, r.rest_override_seconds,
      COUNT(re.id) AS exercise_count
    FROM routines r LEFT JOIN routine_exercises re ON re.routine_id = r.id
    GROUP BY r.id ORDER BY r.updated_at DESC
  `);
}

export async function getRoutineExercises(routineId: string) {
  const db = await getDatabase();
  return db.getAllAsync<{ exercise_slug: string; exercise_name: string; position: number }>(
    'SELECT exercise_slug, exercise_name, position FROM routine_exercises WHERE routine_id = ? ORDER BY position',
    routineId,
  );
}

export async function startWorkout(routineId?: string) {
  const db = await getDatabase();
  const id = createLocalId();
  const now = new Date().toISOString();
    const routine = routineId
    ? await db.getFirstAsync<{ id: string; name: string; rest_override_seconds: number | null }>('SELECT id, name, rest_override_seconds FROM routines WHERE id = ?', routineId)
    : null;
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO workout_sessions (id, name, routine_id, status, started_at) VALUES (?, ?, ?, ?, ?)',
      id,
      routine ? routine.name : 'Free Workout',
      routine?.id ?? null,
      'active',
      now,
    );
    if (routineId) {
      const routineExercises = await db.getAllAsync<{ exercise_slug: string; exercise_name: string; position: number }>(
        'SELECT exercise_slug, exercise_name, position FROM routine_exercises WHERE routine_id = ? ORDER BY position',
        routineId,
      );
      for (const exercise of routineExercises) {
        await db.runAsync(
          'INSERT INTO workout_exercises (id, session_id, exercise_slug, exercise_name_snapshot, rest_override_seconds, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          createLocalId(),
          id,
          exercise.exercise_slug,
          exercise.exercise_name,
          routine?.rest_override_seconds ?? null,
          exercise.position,
          now,
        );
      }
    }
  });
  return id;
}

export async function getActiveWorkout(): Promise<WorkoutSession | null> {
  const db = await getDatabase();
  return db.getFirstAsync<WorkoutSession>(`
    SELECT s.id, s.name, s.status, s.started_at, s.ended_at,
      COUNT(DISTINCT e.id) AS exercise_count,
      COUNT(DISTINCT set_entry.id) AS set_count
    FROM workout_sessions s
    LEFT JOIN workout_exercises e ON e.session_id = s.id
    LEFT JOIN set_entries set_entry ON set_entry.workout_exercise_id = e.id
    WHERE s.status = 'active'
    GROUP BY s.id ORDER BY s.started_at DESC LIMIT 1
  `);
}

export async function getRecentWorkouts(): Promise<WorkoutSession[]> {
  const db = await getDatabase();
  return db.getAllAsync<WorkoutSession>(`
    SELECT s.id, s.name, s.status, s.started_at, s.ended_at,
      COUNT(DISTINCT e.id) AS exercise_count,
      COUNT(DISTINCT set_entry.id) AS set_count
    FROM workout_sessions s
    LEFT JOIN workout_exercises e ON e.session_id = s.id
    LEFT JOIN set_entries set_entry ON set_entry.workout_exercise_id = e.id
    WHERE s.status = 'completed'
    GROUP BY s.id ORDER BY s.started_at DESC LIMIT 5
  `);
}

export async function addExerciseToWorkout(sessionId: string, exercise: CatalogExercise) {
  const db = await getDatabase();
  const position = await db.getFirstAsync<{ next_position: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next_position FROM workout_exercises WHERE session_id = ?',
    sessionId,
  );
  await db.runAsync(
    'INSERT INTO workout_exercises (id, session_id, exercise_slug, exercise_name_snapshot, position, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    createLocalId(),
    sessionId,
    exercise.slug,
    exercise.name,
    position?.next_position ?? 0,
    new Date().toISOString(),
  );
}

export async function getWorkoutExercises(sessionId: string): Promise<WorkoutExercise[]> {
  const db = await getDatabase();
  const exercises = await db.getAllAsync<Omit<WorkoutExercise, 'sets'>>(
    'SELECT id, session_id, exercise_slug, exercise_name_snapshot, rest_override_seconds, position FROM workout_exercises WHERE session_id = ? ORDER BY position',
    sessionId,
  );
  const results: WorkoutExercise[] = [];
  for (const exercise of exercises) {
    const sets = await db.getAllAsync<WorkoutExercise['sets'][number]>(
      'SELECT id, set_index, reps, load_kg, rpe, completed_at FROM set_entries WHERE workout_exercise_id = ? ORDER BY set_index',
      exercise.id,
    );
    results.push({ ...exercise, sets });
  }
  return results;
}

export async function completeSet(input: {
  workoutExerciseId: string;
  reps: number;
  loadKg: number;
  rpe?: number;
}) {
  const db = await getDatabase();
  const lastSet = await db.getFirstAsync<{ next_index: number }>(
    'SELECT COALESCE(MAX(set_index), 0) + 1 AS next_index FROM set_entries WHERE workout_exercise_id = ?',
    input.workoutExerciseId,
  );
  await db.runAsync(
    'INSERT INTO set_entries (id, workout_exercise_id, set_index, reps, load_kg, rpe, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    createLocalId(),
    input.workoutExerciseId,
    lastSet?.next_index ?? 1,
    Math.max(0, Math.round(input.reps)),
    Math.max(0, input.loadKg),
    input.rpe ?? null,
    new Date().toISOString(),
  );
}

export async function setWorkoutExerciseRestOverride(workoutExerciseId: string, seconds: number | null) {
  const db = await getDatabase();
  const duration = seconds === null ? null : Math.min(900, Math.max(15, Math.round(seconds)));
  await db.runAsync('UPDATE workout_exercises SET rest_override_seconds = ? WHERE id = ?', duration, workoutExerciseId);
}

export async function finishWorkout(sessionId: string) {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE workout_sessions SET status = 'completed', ended_at = ? WHERE id = ? AND status = 'active'",
    new Date().toISOString(),
    sessionId,
  );
}

export async function getWorkoutSummary(sessionId: string) {
  const db = await getDatabase();
  return db.getFirstAsync<{ name: string; started_at: string; ended_at: string | null; exercise_count: number; set_count: number }>(`
    SELECT s.name, s.started_at, s.ended_at,
      COUNT(DISTINCT e.id) AS exercise_count,
      COUNT(DISTINCT set_entry.id) AS set_count
    FROM workout_sessions s
    LEFT JOIN workout_exercises e ON e.session_id = s.id
    LEFT JOIN set_entries set_entry ON set_entry.workout_exercise_id = e.id
    WHERE s.id = ? GROUP BY s.id
  `, sessionId);
}
