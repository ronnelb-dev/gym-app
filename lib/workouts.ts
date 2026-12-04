import { getDatabase, createLocalId } from '@/lib/database';
import type { CatalogExercise } from '@/lib/exercises';
import { prepareSetEntry, type SetType } from '@/lib/workoutRules';

export type ExerciseInput = Pick<CatalogExercise, 'slug' | 'name'> & Partial<Pick<CatalogExercise, 'primaryMuscle' | 'secondaryMuscles' | 'equipment' | 'localFrames'>> & {
  description?: string;
  id?: string;
  isCustom?: boolean;
};

export type RoutineExerciseInput = ExerciseInput & {
  targetSets?: number | null;
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
  restOverrideSeconds?: number | null;
  notes?: string | null;
};

export type Routine = {
  id: string;
  name: string;
  exercise_count: number;
  rest_override_seconds: number | null;
  archived_at: string | null;
  notes: string | null;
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

export type SetEntry = {
  id: string;
  set_index: number;
  set_type: SetType;
  reps: number | null;
  load_kg: number | null;
  rpe: number | null;
  notes: string | null;
  is_completed: number;
  completed_at: string | null;
};

export type WorkoutExercise = {
  id: string;
  session_id: string;
  exercise_id: string | null;
  exercise_slug: string;
  exercise_name_snapshot: string;
  rest_override_seconds: number | null;
  routine_rest_override_seconds: number | null;
  position: number;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  notes: string | null;
  primary_muscle: string | null;
  sets: SetEntry[];
  last_set: Pick<SetEntry, 'reps' | 'load_kg' | 'rpe' | 'set_type' | 'notes'> | null;
};

type CustomExerciseRow = {
  id: string;
  name: string;
  description: string | null;
  primary_muscles_json: string;
  secondary_muscles_json: string;
  equipment_json: string;
  movement_category: string | null;
  rest_seconds_override: number | null;
};

export type CustomExerciseInput = {
  name: string;
  primaryMuscle: string;
  equipment: string;
  secondaryMuscles?: string[];
  description?: string;
  movementCategory?: string;
  restSecondsOverride?: number | null;
};

function exerciseSlug(exercise: ExerciseInput) {
  return exercise.isCustom ? `custom:${exercise.id}` : exercise.slug;
}

function validOptionalInteger(value: number | null | undefined, label: string) {
  if (value == null) return null;
  if (!Number.isInteger(value) || value < 0) throw new Error(`${label} must be a whole number of zero or more.`);
  return value;
}

function normalizeRestOverride(seconds: number | null | undefined) {
  if (seconds == null) return null;
  if (!Number.isFinite(seconds)) throw new Error('Rest duration must be a number.');
  return Math.min(900, Math.max(15, Math.round(seconds)));
}

function parseStringArray(value: string) {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

function normalizeRoutineExercise(exercise: RoutineExerciseInput) {
  return {
    slug: exerciseSlug(exercise),
    name: exercise.name.trim(),
    exerciseId: exercise.isCustom ? exercise.id ?? null : null,
    targetSets: validOptionalInteger(exercise.targetSets, 'Target sets'),
    targetRepsMin: validOptionalInteger(exercise.targetRepsMin, 'Minimum reps'),
    targetRepsMax: validOptionalInteger(exercise.targetRepsMax, 'Maximum reps'),
    restOverrideSeconds: normalizeRestOverride(exercise.restOverrideSeconds),
    notes: exercise.notes?.trim() || null,
  };
}

async function insertRoutineExercises(db: Awaited<ReturnType<typeof getDatabase>>, routineId: string, exercises: RoutineExerciseInput[], now: string) {
  for (const [position, exercise] of exercises.entries()) {
    const row = normalizeRoutineExercise(exercise);
    await db.runAsync(
      `INSERT INTO routine_exercises
        (id, routine_id, exercise_id, exercise_slug, exercise_name, position, target_sets,
         target_reps_min, target_reps_max, rest_override_seconds, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      createLocalId(), routineId, row.exerciseId, row.slug, row.name, position,
      row.targetSets, row.targetRepsMin, row.targetRepsMax, row.restOverrideSeconds, row.notes, now, now,
    );
  }
}

export async function createRoutine(name: string, exercises: RoutineExerciseInput[], restOverrideSeconds?: number | null, notes?: string | null) {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Give your routine a name first.');
  if (!exercises.length) throw new Error('Add at least one exercise to this routine.');

  const db = await getDatabase();
  const normalizedRest = normalizeRestOverride(restOverrideSeconds);
  const id = createLocalId();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO routines (id, name, rest_override_seconds, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      id, trimmedName, normalizedRest, notes?.trim() || null, now, now,
    );
    await insertRoutineExercises(db, id, exercises, now);
  });
  return id;
}

export async function updateRoutine(routineId: string, name: string, exercises: RoutineExerciseInput[], restOverrideSeconds?: number | null, notes?: string | null) {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Give your routine a name first.');
  if (!exercises.length) throw new Error('Add at least one exercise to this routine.');

  const db = await getDatabase();
  const normalizedRest = normalizeRestOverride(restOverrideSeconds);
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      'UPDATE routines SET name = ?, rest_override_seconds = ?, notes = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL',
      trimmedName, normalizedRest, notes?.trim() || null, now, routineId,
    );
    if (result.changes === 0) throw new Error('This routine is no longer available.');
    await db.runAsync('DELETE FROM routine_exercises WHERE routine_id = ?', routineId);
    await insertRoutineExercises(db, routineId, exercises, now);
  });
}

export async function getRoutine(routineId: string): Promise<Routine | null> {
  const db = await getDatabase();
  return db.getFirstAsync<Routine>(`
    SELECT r.id, r.name, r.rest_override_seconds, r.archived_at, r.notes,
      COUNT(re.id) AS exercise_count
    FROM routines r LEFT JOIN routine_exercises re ON re.routine_id = r.id AND re.deleted_at IS NULL
    WHERE r.id = ? AND r.deleted_at IS NULL GROUP BY r.id
  `, routineId);
}

export async function listRoutines(includeArchived = false): Promise<Routine[]> {
  const db = await getDatabase();
  return db.getAllAsync<Routine>(`
    SELECT r.id, r.name, r.rest_override_seconds, r.archived_at, r.notes,
      COUNT(re.id) AS exercise_count
    FROM routines r LEFT JOIN routine_exercises re ON re.routine_id = r.id AND re.deleted_at IS NULL
    WHERE r.deleted_at IS NULL AND (? = 1 OR r.archived_at IS NULL)
    GROUP BY r.id ORDER BY r.updated_at DESC
  `, includeArchived ? 1 : 0);
}

export async function getRoutineExercises(routineId: string): Promise<RoutineExerciseInput[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    exercise_id: string | null;
    exercise_slug: string;
    exercise_name: string;
    position: number;
    target_sets: number | null;
    target_reps_min: number | null;
    target_reps_max: number | null;
    rest_override_seconds: number | null;
    notes: string | null;
    primary_muscles_json: string | null;
    secondary_muscles_json: string | null;
    equipment_json: string | null;
    description: string | null;
    movement_category: string | null;
  }>(`
    SELECT re.exercise_id, re.exercise_slug, re.exercise_name, re.position,
      re.target_sets, re.target_reps_min, re.target_reps_max, re.rest_override_seconds, re.notes,
      e.primary_muscles_json, e.secondary_muscles_json, e.equipment_json, e.description, e.movement_category
    FROM routine_exercises re LEFT JOIN exercises e ON e.id = re.exercise_id AND e.deleted_at IS NULL
    WHERE re.routine_id = ? AND re.deleted_at IS NULL ORDER BY re.position
  `, routineId);
  return rows.map((row) => ({
    id: row.exercise_id ?? undefined,
    slug: row.exercise_slug,
    name: row.exercise_name,
    isCustom: !!row.exercise_id,
    primaryMuscle: parseStringArray(row.primary_muscles_json ?? '[]')[0],
    secondaryMuscles: parseStringArray(row.secondary_muscles_json ?? '[]'),
    equipment: parseStringArray(row.equipment_json ?? '[]').join(', '),
    description: row.description ?? undefined,
    targetSets: row.target_sets,
    targetRepsMin: row.target_reps_min,
    targetRepsMax: row.target_reps_max,
    restOverrideSeconds: row.rest_override_seconds,
    notes: row.notes,
  }));
}

export async function reorderRoutineExercises(routineId: string, orderedIds: string[]) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM routine_exercises WHERE routine_id = ? AND deleted_at IS NULL ORDER BY position', routineId,
  );
  if (rows.length !== orderedIds.length || new Set(orderedIds).size !== orderedIds.length
    || rows.some((row) => !orderedIds.includes(row.id))) {
    throw new Error('Routine order must include each exercise exactly once.');
  }
  await db.withTransactionAsync(async () => {
    for (const [position, id] of orderedIds.entries()) {
      await db.runAsync('UPDATE routine_exercises SET position = ?, updated_at = ? WHERE id = ?', -position - 1, new Date().toISOString(), id);
    }
    for (const [position, id] of orderedIds.entries()) {
      await db.runAsync('UPDATE routine_exercises SET position = ?, updated_at = ? WHERE id = ?', position, new Date().toISOString(), id);
    }
    await db.runAsync('UPDATE routines SET updated_at = ? WHERE id = ?', new Date().toISOString(), routineId);
  });
}

export async function duplicateRoutine(routineId: string) {
  const routine = await getRoutine(routineId);
  if (!routine || routine.archived_at) throw new Error('This routine is no longer available.');
  const exercises = await getRoutineExercises(routineId);
  return createRoutine(`${routine.name} copy`, exercises, routine.rest_override_seconds, routine.notes);
}

export async function archiveRoutine(routineId: string) {
  const db = await getDatabase();
  await db.runAsync('UPDATE routines SET archived_at = ?, updated_at = ? WHERE id = ?', new Date().toISOString(), new Date().toISOString(), routineId);
}

export async function createCustomExercise(input: CustomExerciseInput) {
  const name = input.name.trim();
  const primaryMuscle = input.primaryMuscle.trim();
  const equipment = input.equipment.trim();
  if (!name) throw new Error('Give your exercise a name.');
  if (!primaryMuscle) throw new Error('Choose a primary muscle group.');
  if (!equipment) throw new Error('Enter the equipment or choose bodyweight.');

  const db = await getDatabase();
  const id = createLocalId();
  const now = new Date().toISOString();
  const rest = input.restSecondsOverride == null ? null : Math.min(900, Math.max(15, Math.round(input.restSecondsOverride)));
  await db.runAsync(`
    INSERT INTO exercises (id, source_key, name, description, primary_muscles_json, secondary_muscles_json,
      equipment_json, movement_category, rest_seconds_override, is_custom, created_at, updated_at)
    VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `, id, name, input.description?.trim() || null, JSON.stringify([primaryMuscle]),
  JSON.stringify(input.secondaryMuscles ?? []), JSON.stringify([equipment]), input.movementCategory?.trim() || null,
  rest, now, now);
  return id;
}

export async function updateCustomExercise(id: string, input: CustomExerciseInput) {
  const name = input.name.trim();
  const primaryMuscle = input.primaryMuscle.trim();
  const equipment = input.equipment.trim();
  if (!name || !primaryMuscle || !equipment) throw new Error('Name, primary muscle, and equipment are required.');
  const db = await getDatabase();
  const rest = input.restSecondsOverride == null ? null : Math.min(900, Math.max(15, Math.round(input.restSecondsOverride)));
  const result = await db.runAsync(`
    UPDATE exercises SET name = ?, description = ?, primary_muscles_json = ?, secondary_muscles_json = ?,
      equipment_json = ?, movement_category = ?, rest_seconds_override = ?, updated_at = ?
    WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL
  `, name, input.description?.trim() || null, JSON.stringify([primaryMuscle]),
  JSON.stringify(input.secondaryMuscles ?? []), JSON.stringify([equipment]), input.movementCategory?.trim() || null,
  rest, new Date().toISOString(), id);
  if (!result.changes) throw new Error('Custom exercise not found.');
}

export async function listCustomExercises(query = ''): Promise<CustomExerciseRow[]> {
  const db = await getDatabase();
  return db.getAllAsync<CustomExerciseRow>(`
    SELECT id, name, description, primary_muscles_json, secondary_muscles_json, equipment_json,
      movement_category, rest_seconds_override
    FROM exercises WHERE is_custom = 1 AND deleted_at IS NULL AND name LIKE ? COLLATE NOCASE
    ORDER BY name COLLATE NOCASE
  `, `%${query.trim()}%`);
}

export async function getCustomExercise(id: string): Promise<CustomExerciseRow | null> {
  const db = await getDatabase();
  return db.getFirstAsync<CustomExerciseRow>(`
    SELECT id, name, description, primary_muscles_json, secondary_muscles_json, equipment_json,
      movement_category, rest_seconds_override
    FROM exercises WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL
  `, id);
}

export async function deleteCustomExercise(id: string) {
  const db = await getDatabase();
  await db.runAsync('UPDATE exercises SET deleted_at = ?, updated_at = ? WHERE id = ? AND is_custom = 1', new Date().toISOString(), new Date().toISOString(), id);
}

export async function startWorkout(routineId?: string) {
  const db = await getDatabase();
  const id = createLocalId();
  const now = new Date().toISOString();
  const routine = routineId
    ? await db.getFirstAsync<{ id: string; name: string; rest_override_seconds: number | null }>(
      'SELECT id, name, rest_override_seconds FROM routines WHERE id = ? AND archived_at IS NULL AND deleted_at IS NULL', routineId,
    )
    : null;
  if (routineId && !routine) throw new Error('This routine is no longer available.');
  await db.withTransactionAsync(async () => {
    await db.runAsync(`
      INSERT INTO workout_sessions (id, name, routine_id, status, started_at, updated_at)
      VALUES (?, ?, ?, 'active', ?, ?)
    `, id, routine?.name ?? 'Free Workout', routine?.id ?? null, now, now);
    if (routine) {
      const routineExercises = await db.getAllAsync<{
        id: string; exercise_id: string | null; exercise_slug: string; exercise_name: string; position: number;
        target_sets: number | null; target_reps_min: number | null; target_reps_max: number | null; rest_override_seconds: number | null; notes: string | null;
      }>(`SELECT re.id, re.exercise_id, re.exercise_slug, re.exercise_name, re.position,
          re.target_sets, re.target_reps_min, re.target_reps_max,
          COALESCE(re.rest_override_seconds, e.rest_seconds_override) AS rest_override_seconds, re.notes
        FROM routine_exercises re LEFT JOIN exercises e ON e.id = re.exercise_id AND e.deleted_at IS NULL
        WHERE re.routine_id = ? AND re.deleted_at IS NULL ORDER BY re.position`, routine.id);
      for (const exercise of routineExercises) {
        await db.runAsync(`
          INSERT INTO workout_exercises
            (id, session_id, exercise_id, exercise_slug, exercise_name_snapshot, rest_override_seconds,
             routine_rest_override_seconds, position, target_sets, target_reps_min, target_reps_max, notes, created_at, started_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, createLocalId(), id, exercise.exercise_id, exercise.exercise_slug, exercise.exercise_name,
        exercise.rest_override_seconds, routine.rest_override_seconds, exercise.position,
        exercise.target_sets, exercise.target_reps_min, exercise.target_reps_max, exercise.notes, now, now, now);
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
    LEFT JOIN workout_exercises e ON e.session_id = s.id AND e.deleted_at IS NULL
    LEFT JOIN set_entries set_entry ON set_entry.workout_exercise_id = e.id AND set_entry.is_completed = 1 AND set_entry.deleted_at IS NULL
    WHERE s.status = 'active' AND s.deleted_at IS NULL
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
    LEFT JOIN workout_exercises e ON e.session_id = s.id AND e.deleted_at IS NULL
    LEFT JOIN set_entries set_entry ON set_entry.workout_exercise_id = e.id AND set_entry.is_completed = 1 AND set_entry.deleted_at IS NULL
    WHERE s.status = 'completed' AND s.deleted_at IS NULL
    GROUP BY s.id ORDER BY s.started_at DESC LIMIT 5
  `);
}

export async function getWorkoutHistory(): Promise<WorkoutSession[]> {
  const db = await getDatabase();
  return db.getAllAsync<WorkoutSession>(`
    SELECT s.id, s.name, s.status, s.started_at, s.ended_at,
      COUNT(DISTINCT e.id) AS exercise_count,
      COUNT(DISTINCT set_entry.id) AS set_count
    FROM workout_sessions s
    LEFT JOIN workout_exercises e ON e.session_id = s.id AND e.deleted_at IS NULL
    LEFT JOIN set_entries set_entry ON set_entry.workout_exercise_id = e.id AND set_entry.is_completed = 1 AND set_entry.deleted_at IS NULL
    WHERE s.status = 'completed' AND s.deleted_at IS NULL
    GROUP BY s.id ORDER BY s.started_at DESC
  `);
}

export async function getWorkoutProgress() {
  const db = await getDatabase();
  const totals = await db.getFirstAsync<{ session_count: number; set_count: number; volume_kg: number; duration_seconds: number }>(`
    SELECT COUNT(DISTINCT s.id) AS session_count,
      COUNT(DISTINCT se.id) AS set_count,
      COALESCE(SUM(CASE WHEN se.reps IS NOT NULL AND se.load_kg IS NOT NULL THEN se.reps * se.load_kg ELSE 0 END), 0) AS volume_kg,
      COALESCE((SELECT SUM(MAX(0, (julianday(ended_at) - julianday(started_at)) * 86400)) FROM workout_sessions WHERE status = 'completed' AND deleted_at IS NULL AND ended_at IS NOT NULL), 0) AS duration_seconds
    FROM workout_sessions s
    LEFT JOIN workout_exercises we ON we.session_id = s.id AND we.deleted_at IS NULL
    LEFT JOIN set_entries se ON se.workout_exercise_id = we.id AND se.is_completed = 1 AND se.deleted_at IS NULL
    WHERE s.status = 'completed' AND s.deleted_at IS NULL
  `);
  const weekly = await db.getAllAsync<{ week_start: string; sessions: number; sets: number; volume_kg: number }>(`
    SELECT date(s.started_at, 'weekday 0', '-6 days') AS week_start,
      COUNT(DISTINCT s.id) AS sessions, COUNT(DISTINCT se.id) AS sets,
      COALESCE(SUM(CASE WHEN se.reps IS NOT NULL AND se.load_kg IS NOT NULL THEN se.reps * se.load_kg ELSE 0 END), 0) AS volume_kg
    FROM workout_sessions s
    LEFT JOIN workout_exercises we ON we.session_id = s.id AND we.deleted_at IS NULL
    LEFT JOIN set_entries se ON se.workout_exercise_id = we.id AND se.is_completed = 1 AND se.deleted_at IS NULL
    WHERE s.status = 'completed' AND s.deleted_at IS NULL AND s.started_at >= datetime('now', '-7 months')
    GROUP BY week_start ORDER BY week_start DESC LIMIT 8
  `);
  const bests = await db.getAllAsync<{ exercise_name: string; best_weight_kg: number; best_reps: number; best_volume_kg: number }>(`
    SELECT we.exercise_name_snapshot AS exercise_name,
      MAX(COALESCE(se.load_kg, 0)) AS best_weight_kg,
      MAX(COALESCE(se.reps, 0)) AS best_reps,
      MAX(COALESCE(se.load_kg, 0) * COALESCE(se.reps, 0)) AS best_volume_kg
    FROM workout_exercises we JOIN workout_sessions s ON s.id = we.session_id
    JOIN set_entries se ON se.workout_exercise_id = we.id
    WHERE s.status = 'completed' AND s.deleted_at IS NULL AND we.deleted_at IS NULL AND se.deleted_at IS NULL AND se.is_completed = 1
    GROUP BY COALESCE(we.exercise_id, we.exercise_slug) ORDER BY best_weight_kg DESC LIMIT 10
  `);
  return { totals: totals ?? { session_count: 0, set_count: 0, volume_kg: 0, duration_seconds: 0 }, weekly, bests };
}

export async function renameWorkout(sessionId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Workout name cannot be empty.');
  const db = await getDatabase();
  const result = await db.runAsync("UPDATE workout_sessions SET name = ?, updated_at = ? WHERE id = ? AND status = 'completed' AND deleted_at IS NULL", trimmed, new Date().toISOString(), sessionId);
  if (!result.changes) throw new Error('Completed workout not found.');
}

export async function getWorkoutSession(sessionId: string) {
  const db = await getDatabase();
  return db.getFirstAsync<WorkoutSession>(`
    SELECT s.id, s.name, s.status, s.started_at, s.ended_at,
      COUNT(DISTINCT we.id) AS exercise_count, COUNT(DISTINCT se.id) AS set_count
    FROM workout_sessions s
    LEFT JOIN workout_exercises we ON we.session_id = s.id AND we.deleted_at IS NULL
    LEFT JOIN set_entries se ON se.workout_exercise_id = we.id AND se.is_completed = 1 AND se.deleted_at IS NULL
    WHERE s.id = ? AND s.deleted_at IS NULL GROUP BY s.id
  `, sessionId);
}

export async function deleteWorkout(sessionId: string) {
  const db = await getDatabase();
  const result = await db.runAsync("DELETE FROM workout_sessions WHERE id = ? AND status = 'completed'", sessionId);
  if (!result.changes) throw new Error('Completed workout not found.');
}

export async function repeatWorkout(sessionId: string) {
  const db = await getDatabase();
  const source = await db.getFirstAsync<{ name: string }>("SELECT name FROM workout_sessions WHERE id = ? AND status = 'completed' AND deleted_at IS NULL", sessionId);
  if (!source) throw new Error('Completed workout not found.');
  const exercises = await db.getAllAsync<{ exercise_id: string | null; exercise_slug: string; exercise_name_snapshot: string; rest_override_seconds: number | null; position: number; notes: string | null }>(
    'SELECT exercise_id, exercise_slug, exercise_name_snapshot, rest_override_seconds, position, notes FROM workout_exercises WHERE session_id = ? AND deleted_at IS NULL ORDER BY position', sessionId,
  );
  const id = createLocalId(); const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync("INSERT INTO workout_sessions (id, name, status, started_at, updated_at) VALUES (?, ?, 'active', ?, ?)", id, source.name, now, now);
    for (const exercise of exercises) await db.runAsync(`
      INSERT INTO workout_exercises (id, session_id, exercise_id, exercise_slug, exercise_name_snapshot, rest_override_seconds, position, notes, created_at, started_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, createLocalId(), id, exercise.exercise_id, exercise.exercise_slug, exercise.exercise_name_snapshot, exercise.rest_override_seconds, exercise.position, exercise.notes, now, now, now);
  });
  return id;
}

export async function saveWorkoutAsRoutine(sessionId: string) {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ name: string }>("SELECT name FROM workout_sessions WHERE id = ? AND status = 'completed'", sessionId);
  if (!session) throw new Error('Completed workout not found.');
  const exercises = await db.getAllAsync<{ id: string | null; slug: string; name: string; targetSets: number | null; targetRepsMin: number | null; targetRepsMax: number | null; restOverrideSeconds: number | null; notes: string | null }>(`
    SELECT we.exercise_id AS id, we.exercise_slug AS slug, we.exercise_name_snapshot AS name,
      COUNT(se.id) AS targetSets, MIN(se.reps) AS targetRepsMin, MAX(se.reps) AS targetRepsMax,
      we.rest_override_seconds AS restOverrideSeconds, we.notes
    FROM workout_exercises we LEFT JOIN set_entries se ON se.workout_exercise_id = we.id AND se.is_completed = 1 AND se.deleted_at IS NULL
    WHERE we.session_id = ? AND we.deleted_at IS NULL GROUP BY we.id ORDER BY we.position
  `, sessionId);
  if (!exercises.length) throw new Error('This workout has no exercises to save.');
  return createRoutine(session.name, exercises.map((exercise) => ({ ...exercise, id: exercise.id ?? undefined, isCustom: !!exercise.id })));
}

export async function addExerciseToWorkout(sessionId: string, exercise: ExerciseInput) {
  const db = await getDatabase();
  const customRest = exercise.isCustom && exercise.id
    ? await db.getFirstAsync<{ rest_seconds_override: number | null }>('SELECT rest_seconds_override FROM exercises WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL', exercise.id)
    : null;
  const position = await db.getFirstAsync<{ next_position: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next_position FROM workout_exercises WHERE session_id = ? AND deleted_at IS NULL', sessionId,
  );
  const now = new Date().toISOString();
  await db.runAsync(`
    INSERT INTO workout_exercises (id, session_id, exercise_id, exercise_slug, exercise_name_snapshot, rest_override_seconds, position, notes, created_at, started_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, createLocalId(), sessionId, exercise.isCustom ? exercise.id ?? null : null, exerciseSlug(exercise), exercise.name,
  customRest?.rest_seconds_override ?? null, position?.next_position ?? 0, null, now, now, now);
}

export async function removeExerciseFromWorkout(workoutExerciseId: string) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ session_status: string }>(`
    SELECT s.status AS session_status
    FROM workout_exercises we JOIN workout_sessions s ON s.id = we.session_id
    WHERE we.id = ? AND we.deleted_at IS NULL
  `, workoutExerciseId);
  if (!row || row.session_status !== 'active') throw new Error('Only exercises in an active workout can be removed.');
  await db.runAsync('DELETE FROM workout_exercises WHERE id = ?', workoutExerciseId);
}

export async function getLatestSetForExercise(exerciseSlugValue: string, exerciseId?: string | null) {
  const db = await getDatabase();
  return db.getFirstAsync<Pick<SetEntry, 'reps' | 'load_kg' | 'rpe' | 'set_type' | 'notes'>>(`
    SELECT se.reps, se.load_kg, se.rpe, se.set_type, se.notes
    FROM set_entries se
    JOIN workout_exercises we ON we.id = se.workout_exercise_id
    JOIN workout_sessions s ON s.id = we.session_id
    WHERE se.is_completed = 1 AND se.deleted_at IS NULL AND we.deleted_at IS NULL
      AND s.status IN ('active', 'completed')
      AND ((? IS NOT NULL AND we.exercise_id = ?) OR (? IS NULL AND we.exercise_slug = ?))
    ORDER BY se.completed_at DESC LIMIT 1
  `, exerciseId ?? null, exerciseId ?? null, exerciseId ?? null, exerciseSlugValue);
}

export async function getWorkoutExercises(sessionId: string): Promise<WorkoutExercise[]> {
  const db = await getDatabase();
  const exercises = await db.getAllAsync<Omit<WorkoutExercise, 'sets' | 'last_set'>>(`
    SELECT we.id, we.session_id, we.exercise_id, we.exercise_slug, we.exercise_name_snapshot,
      we.rest_override_seconds, we.routine_rest_override_seconds, we.position, we.target_sets,
      we.target_reps_min, we.target_reps_max, we.notes,
      (SELECT json_extract(e.primary_muscles_json, '$[0]') FROM exercises e WHERE e.id = we.exercise_id) AS primary_muscle
    FROM workout_exercises we WHERE we.session_id = ? AND we.deleted_at IS NULL ORDER BY we.position
  `, sessionId);
  const results: WorkoutExercise[] = [];
  for (const exercise of exercises) {
    const [sets, lastSet] = await Promise.all([
      db.getAllAsync<SetEntry>(`
        SELECT id, set_index, set_type, reps, load_kg, rpe, notes, is_completed, completed_at
        FROM set_entries WHERE workout_exercise_id = ? AND deleted_at IS NULL ORDER BY set_index
      `, exercise.id),
      getLatestSetForExercise(exercise.exercise_slug, exercise.exercise_id),
    ]);
    results.push({ ...exercise, sets, last_set: lastSet });
  }
  return results;
}

export async function completeSet(input: {
  workoutExerciseId: string;
  reps: string;
  loadKg: string;
  rpe?: string;
  setType: SetType;
  notes?: string;
}) {
  const values = prepareSetEntry(input);
  const db = await getDatabase();
  const exercise = await db.getFirstAsync<{ status: string }>(`
    SELECT s.status FROM workout_exercises we
    JOIN workout_sessions s ON s.id = we.session_id
    WHERE we.id = ? AND we.deleted_at IS NULL
  `, input.workoutExerciseId);
  if (!exercise || exercise.status !== 'active') throw new Error('Sets can only be logged in an active workout.');
  const lastSet = await db.getFirstAsync<{ next_index: number }>(
    'SELECT COALESCE(MAX(set_index), 0) + 1 AS next_index FROM set_entries WHERE workout_exercise_id = ? AND deleted_at IS NULL', input.workoutExerciseId,
  );
  const now = new Date().toISOString();
  await db.runAsync(`
    INSERT INTO set_entries (id, workout_exercise_id, set_index, set_type, reps, load_kg, rpe, is_completed, completed_at, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `, createLocalId(), input.workoutExerciseId, lastSet?.next_index ?? 1, values.setType,
  values.reps, values.loadKg, values.rpe, now, values.notes, now, now);
}

export async function setWorkoutExerciseRestOverride(workoutExerciseId: string, seconds: number | null) {
  const db = await getDatabase();
  const duration = seconds === null ? null : Math.min(900, Math.max(15, Math.round(seconds)));
  await db.runAsync('UPDATE workout_exercises SET rest_override_seconds = ?, updated_at = ? WHERE id = ?', duration, new Date().toISOString(), workoutExerciseId);
}

export async function finishWorkout(sessionId: string) {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync("UPDATE workout_sessions SET status = 'completed', ended_at = ?, updated_at = ? WHERE id = ? AND status = 'active'", now, now, sessionId);
}

export async function getWorkoutSummary(sessionId: string) {
  const db = await getDatabase();
  return db.getFirstAsync<{
    name: string; started_at: string; ended_at: string | null; exercise_count: number; set_count: number; volume_kg: number;
  }>(`
    SELECT s.name, s.started_at, s.ended_at,
      COUNT(DISTINCT e.id) AS exercise_count,
      COUNT(DISTINCT set_entry.id) AS set_count,
      COALESCE(SUM(CASE WHEN set_entry.reps IS NOT NULL AND set_entry.load_kg IS NOT NULL THEN set_entry.reps * set_entry.load_kg ELSE 0 END), 0) AS volume_kg
    FROM workout_sessions s
    LEFT JOIN workout_exercises e ON e.session_id = s.id AND e.deleted_at IS NULL
    LEFT JOIN set_entries set_entry ON set_entry.workout_exercise_id = e.id AND set_entry.is_completed = 1 AND set_entry.deleted_at IS NULL
    WHERE s.id = ? GROUP BY s.id
  `, sessionId);
}
