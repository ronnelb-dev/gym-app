export type SetType = 'warmup' | 'working' | 'drop' | 'other';

export type SetEntryInput = {
  reps: string;
  loadKg: string;
  rpe?: string;
  setType: string;
  notes?: string;
};

export type SetEntryValues = {
  reps: number;
  loadKg: number;
  rpe: number | null;
  setType: SetType;
  notes: string | null;
};

export function resolveRestSeconds(input: {
  routineOverrideSeconds?: number | null;
  exerciseOverrideSeconds?: number | null;
  profileDefaultSeconds: number;
}) {
  const seconds = input.routineOverrideSeconds ?? input.exerciseOverrideSeconds ?? input.profileDefaultSeconds;
  if (!Number.isFinite(seconds)) throw new Error('Rest duration must be a number.');
  return Math.min(900, Math.max(15, Math.round(seconds)));
}

export function prepareSetEntry(input: SetEntryInput): SetEntryValues {
  if (!input.reps.trim()) throw new Error('Enter the number of reps.');
  if (!input.loadKg.trim()) throw new Error('Enter the load, or use 0 for bodyweight.');
  const reps = Number(input.reps);
  const loadKg = Number(input.loadKg);
  const rpeText = input.rpe?.trim() ?? '';
  const rpe = rpeText ? Number(rpeText) : null;
  const setTypes: SetType[] = ['warmup', 'working', 'drop', 'other'];

  if (!Number.isInteger(reps) || reps < 0) throw new Error('Reps must be a whole number of zero or more.');
  if (!Number.isFinite(loadKg) || loadKg < 0) throw new Error('Load must be zero or more.');
  if (rpe !== null && (!Number.isFinite(rpe) || rpe < 0 || rpe > 10)) {
    throw new Error('RPE must be between 0 and 10.');
  }
  if (!setTypes.includes(input.setType as SetType)) throw new Error('Choose a valid set type.');

  return {
    reps,
    loadKg,
    rpe,
    setType: input.setType as SetType,
    notes: input.notes?.trim() || null,
  };
}

export function moveBy<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  const result = [...items];
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)
    || fromIndex < 0 || fromIndex >= result.length || toIndex < 0 || toIndex >= result.length) {
    return result;
  }
  const [item] = result.splice(fromIndex, 1);
  result.splice(toIndex, 0, item);
  return result;
}
