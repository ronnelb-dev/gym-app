export const LOCAL_BACKUP_FORMAT = 'kinetrek-local-backup';
export const LOCAL_BACKUP_VERSION = 2;

export type BackupScalar = string | number | null;
export type BackupRow = Record<string, BackupScalar>;
export type LocalBackup = {
  format: typeof LOCAL_BACKUP_FORMAT;
  version: typeof LOCAL_BACKUP_VERSION;
  createdAt: string;
  catalogFoodFavoriteIds: string[];
  data: Record<BackupTable, BackupRow[]>;
};

export type BackupDatabase = {
  getAllAsync<T>(sql: string): Promise<T[]>;
  runAsync(sql: string, ...values: BackupScalar[]): Promise<unknown>;
  withTransactionAsync(callback: () => Promise<void>): Promise<void>;
};

type BackupTable = keyof typeof tableDefinitions;
type TableDefinition = { columns: readonly string[]; required: readonly string[]; select?: string };

const tableDefinitions = {
  routines: { columns: ['id', 'name', 'rest_override_seconds', 'created_at', 'updated_at', 'notes', 'archived_at', 'deleted_at'], required: ['id', 'name', 'created_at', 'updated_at'] },
  exercises: { columns: ['id', 'source_key', 'name', 'description', 'primary_muscles_json', 'secondary_muscles_json', 'equipment_json', 'movement_category', 'rest_seconds_override', 'attribution', 'license_id', 'is_custom', 'created_at', 'updated_at', 'deleted_at'], required: ['id', 'name', 'is_custom', 'created_at', 'updated_at'], select: 'SELECT id, source_key, name, description, primary_muscles_json, secondary_muscles_json, equipment_json, movement_category, rest_seconds_override, attribution, license_id, is_custom, created_at, updated_at, deleted_at FROM exercises WHERE is_custom = 1' },
  routine_exercises: { columns: ['id', 'routine_id', 'exercise_slug', 'exercise_name', 'position', 'exercise_id', 'target_sets', 'target_reps_min', 'target_reps_max', 'rest_override_seconds', 'notes', 'created_at', 'updated_at', 'deleted_at'], required: ['id', 'routine_id', 'exercise_slug', 'exercise_name', 'position', 'created_at', 'updated_at'] },
  workout_sessions: { columns: ['id', 'name', 'routine_id', 'status', 'started_at', 'ended_at', 'notes', 'updated_at', 'deleted_at'], required: ['id', 'name', 'status', 'started_at', 'updated_at'] },
  workout_exercises: { columns: ['id', 'session_id', 'exercise_slug', 'exercise_name_snapshot', 'rest_override_seconds', 'position', 'created_at', 'exercise_id', 'routine_rest_override_seconds', 'notes', 'started_at', 'completed_at', 'updated_at', 'deleted_at'], required: ['id', 'session_id', 'exercise_slug', 'exercise_name_snapshot', 'position', 'created_at', 'updated_at'] },
  set_entries: { columns: ['id', 'workout_exercise_id', 'set_index', 'set_type', 'reps', 'load_kg', 'rpe', 'duration_seconds', 'distance_meters', 'is_completed', 'completed_at', 'notes', 'created_at', 'updated_at', 'deleted_at'], required: ['id', 'workout_exercise_id', 'set_index', 'set_type', 'is_completed', 'created_at', 'updated_at'] },
  nutrition_profile: { columns: ['id', 'age_years', 'formula_factor', 'height_cm', 'weight_kg', 'activity_level', 'weight_unit', 'height_unit', 'created_at', 'updated_at'], required: ['id', 'weight_unit', 'height_unit', 'created_at', 'updated_at'] },
  body_weight_entries: { columns: ['id', 'weight_kg', 'measured_at', 'notes', 'created_at', 'updated_at', 'deleted_at'], required: ['id', 'weight_kg', 'measured_at', 'created_at', 'updated_at'] },
  foods: { columns: ['id', 'source', 'source_food_id', 'name', 'brand', 'serving_description', 'is_custom', 'is_favorite', 'created_at', 'updated_at', 'deleted_at'], required: ['id', 'source', 'name', 'is_custom', 'is_favorite', 'created_at', 'updated_at'], select: 'SELECT id, source, source_food_id, name, brand, serving_description, is_custom, is_favorite, created_at, updated_at, deleted_at FROM foods WHERE is_custom = 1' },
  food_nutrients: { columns: ['food_id', 'nutrient_key', 'amount_per_100g_scaled', 'unit', 'source_label'], required: ['food_id', 'nutrient_key', 'amount_per_100g_scaled', 'unit'], select: 'SELECT n.food_id, n.nutrient_key, n.amount_per_100g_scaled, n.unit, n.source_label FROM food_nutrients n JOIN foods f ON f.id = n.food_id WHERE f.is_custom = 1' },
  food_logs: { columns: ['id', 'food_id', 'food_name_snapshot', 'brand_snapshot', 'consumed_grams', 'meal_type', 'consumed_at', 'local_date', 'notes', 'source_kind', 'created_at', 'updated_at', 'deleted_at'], required: ['id', 'food_name_snapshot', 'consumed_grams', 'meal_type', 'consumed_at', 'local_date', 'source_kind', 'created_at', 'updated_at'] },
  food_log_nutrients: { columns: ['food_log_id', 'nutrient_key', 'amount_scaled', 'unit'], required: ['food_log_id', 'nutrient_key', 'amount_scaled', 'unit'] },
  nutrition_goals: { columns: ['id', 'goal_type', 'daily_energy_target_kcal', 'macro_mode', 'protein_target_g', 'carbohydrate_target_g', 'fat_target_g', 'protein_percent', 'carbohydrate_percent', 'fat_percent', 'starts_on', 'ends_on', 'source', 'calculation_inputs_json', 'formula_version', 'activity_factor_version', 'estimated_at', 'created_at', 'updated_at', 'deleted_at'], required: ['id', 'goal_type', 'daily_energy_target_kcal', 'macro_mode', 'protein_target_g', 'carbohydrate_target_g', 'fat_target_g', 'starts_on', 'source', 'created_at', 'updated_at'] },
  app_settings: { columns: ['key', 'value'], required: ['key', 'value'], select: "SELECT key, value FROM app_settings WHERE key IN ('default_rest_seconds', 'auto_start_rest', 'weight_display_unit')" },
} as const satisfies Record<string, TableDefinition>;

const tableNames = Object.keys(tableDefinitions) as BackupTable[];
const insertOrder: BackupTable[] = ['exercises', 'routines', 'routine_exercises', 'workout_sessions', 'workout_exercises', 'set_entries', 'nutrition_profile', 'body_weight_entries', 'foods', 'food_nutrients', 'food_logs', 'food_log_nutrients', 'nutrition_goals', 'app_settings'];
const deleteOrder: BackupTable[] = ['set_entries', 'workout_exercises', 'workout_sessions', 'routine_exercises', 'routines', 'food_log_nutrients', 'food_logs', 'food_nutrients', 'foods', 'nutrition_goals', 'body_weight_entries', 'nutrition_profile', 'exercises', 'app_settings'];
const settingKeys = new Set(['default_rest_seconds', 'auto_start_rest', 'weight_display_unit']);

export async function createLocalBackup(db: BackupDatabase): Promise<LocalBackup> {
  const data = {} as LocalBackup['data'];
  for (const table of tableNames) {
    const definition = tableDefinitions[table];
    const sql = 'select' in definition && definition.select ? definition.select : `SELECT ${definition.columns.join(', ')} FROM ${table}`;
    data[table] = await db.getAllAsync<BackupRow>(sql);
  }
  const favorites = await db.getAllAsync<{ id: string }>('SELECT id FROM foods WHERE is_custom = 0 AND is_favorite = 1');
  return { format: LOCAL_BACKUP_FORMAT, version: LOCAL_BACKUP_VERSION, createdAt: new Date().toISOString(), catalogFoodFavoriteIds: favorites.map(({ id }) => id), data };
}

export function parseLocalBackup(input: string | unknown): LocalBackup {
  let candidate: unknown = input;
  if (typeof input === 'string') {
    try { candidate = JSON.parse(input); }
    catch { throw new Error('This file is not valid JSON.'); }
  }
  if (!isRecord(candidate) || candidate.format !== LOCAL_BACKUP_FORMAT || (candidate.version !== 1 && candidate.version !== LOCAL_BACKUP_VERSION)) {
    throw new Error('This file is not a supported Kinetrek backup.');
  }
  if (typeof candidate.createdAt !== 'string' || !Number.isFinite(Date.parse(candidate.createdAt)) || !isRecord(candidate.data) || !Array.isArray(candidate.catalogFoodFavoriteIds) || candidate.catalogFoodFavoriteIds.some((id) => typeof id !== 'string')) {
    throw new Error('This backup file is incomplete or damaged.');
  }
  const envelopeKeys = ['format', 'version', 'createdAt', 'catalogFoodFavoriteIds', 'data'];
  if (Object.keys(candidate).length !== envelopeKeys.length || Object.keys(candidate).some((key) => !envelopeKeys.includes(key))) throw new Error('This backup contains unsupported data.');
  const keys = Object.keys(candidate.data);
  const expectedTables = candidate.version === 1 ? tableNames.filter((table) => table !== 'body_weight_entries') : tableNames;
  if (keys.length !== expectedTables.length || keys.some((key) => !expectedTables.includes(key as BackupTable))) throw new Error('This backup contains unsupported data.');

  const data = {} as LocalBackup['data'];
  for (const table of tableNames) {
    const rows = candidate.data[table] ?? (candidate.version === 1 && table === 'body_weight_entries' ? [] : undefined);
    if (!Array.isArray(rows)) throw new Error(`Backup section ${table} is invalid.`);
    const definition = tableDefinitions[table];
    data[table] = rows.map((row) => validateRow(table, row, definition));
  }
  validateUserOnlyData(data);
  return { format: LOCAL_BACKUP_FORMAT, version: LOCAL_BACKUP_VERSION, createdAt: candidate.createdAt, catalogFoodFavoriteIds: candidate.catalogFoodFavoriteIds as string[], data };
}

function validateRow(table: BackupTable, value: unknown, definition: TableDefinition): BackupRow {
  if (!isRecord(value)) throw new Error(`Backup section ${table} contains an invalid row.`);
  for (const key of Object.keys(value)) {
    if (!definition.columns.includes(key)) throw new Error(`Backup section ${table} contains unsupported fields.`);
  }
  for (const key of definition.required) {
    if (!(key in value) || value[key] === null) throw new Error(`Backup section ${table} is missing required data.`);
  }
  const row: BackupRow = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== null && typeof item !== 'string' && (typeof item !== 'number' || !Number.isFinite(item))) throw new Error(`Backup section ${table} contains an invalid value.`);
    row[key] = item as BackupScalar;
  }
  return row;
}

function validateUserOnlyData(data: LocalBackup['data']) {
  if (data.exercises.some((row) => row.is_custom !== 1)) throw new Error('Backup contains bundled exercises.');
  if (data.foods.some((row) => row.is_custom !== 1 || row.source !== 'custom')) throw new Error('Backup contains bundled foods.');
  if (data.app_settings.some((row) => !settingKeys.has(String(row.key)) || (row.key === 'weight_display_unit' && row.value !== 'kg' && row.value !== 'lb'))) throw new Error('Backup contains unsupported settings.');
}

export async function restoreLocalBackup(db: BackupDatabase, backup: LocalBackup | string) {
  const validated = parseLocalBackup(backup);
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM active_rest_timer');
    await db.runAsync('UPDATE foods SET is_favorite = 0 WHERE is_custom = 0');
    for (const table of deleteOrder) {
      const where = table === 'exercises' || table === 'foods' ? ' WHERE is_custom = 1' : table === 'app_settings' ? " WHERE key IN ('default_rest_seconds', 'auto_start_rest', 'weight_display_unit')" : '';
      await db.runAsync(`DELETE FROM ${table}${where}`);
    }
    for (const table of insertOrder) {
      const columns = tableDefinitions[table].columns;
      for (const row of validated.data[table]) {
        const includedColumns = columns.filter((column) => column in row);
        const placeholders = includedColumns.map(() => '?').join(', ');
        await db.runAsync(`INSERT INTO ${table} (${includedColumns.join(', ')}) VALUES (${placeholders})`, ...includedColumns.map((column) => row[column]));
      }
    }
    for (const id of validated.catalogFoodFavoriteIds) {
      await db.runAsync('UPDATE foods SET is_favorite = 1 WHERE id = ? AND is_custom = 0', id);
    }
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
