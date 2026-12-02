export type MigrationDatabase = {
  getFirstAsync<T>(sql: string): Promise<T | null>;
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...values: (string | number | null)[]): Promise<unknown>;
  withTransactionAsync(callback: () => Promise<void>): Promise<void>;
};

const BASE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS routines (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    rest_override_seconds INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS routine_exercises (
    id TEXT PRIMARY KEY NOT NULL,
    routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    exercise_slug TEXT NOT NULL,
    exercise_name TEXT NOT NULL,
    position INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS workout_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'discarded')),
    started_at TEXT NOT NULL,
    ended_at TEXT
  );
  CREATE TABLE IF NOT EXISTS workout_exercises (
    id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
    exercise_slug TEXT NOT NULL,
    exercise_name_snapshot TEXT NOT NULL,
    rest_override_seconds INTEGER,
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS set_entries (
    id TEXT PRIMARY KEY NOT NULL,
    workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
    set_index INTEGER NOT NULL,
    set_type TEXT NOT NULL DEFAULT 'working' CHECK (set_type IN ('warmup', 'working')),
    reps INTEGER NOT NULL,
    load_kg REAL NOT NULL DEFAULT 0,
    rpe REAL,
    completed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS active_rest_timer (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    session_id TEXT NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
    duration_seconds INTEGER NOT NULL,
    end_at_ms INTEGER NOT NULL,
    notification_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('running', 'finished', 'skipped')),
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS workout_sessions_started_at_idx ON workout_sessions(started_at DESC);
  CREATE INDEX IF NOT EXISTS workout_exercises_session_order_idx ON workout_exercises(session_id, position);
  CREATE INDEX IF NOT EXISTS set_entries_workout_exercise_idx ON set_entries(workout_exercise_id, set_index);
  CREATE INDEX IF NOT EXISTS routine_exercises_order_idx ON routine_exercises(routine_id, position);
`;

async function migrateFromV1(db: MigrationDatabase) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS exercises (
      id TEXT PRIMARY KEY NOT NULL,
      source_key TEXT,
      owner_id TEXT,
      name TEXT NOT NULL,
      description TEXT,
      primary_muscles_json TEXT NOT NULL DEFAULT '[]',
      secondary_muscles_json TEXT NOT NULL DEFAULT '[]',
      equipment_json TEXT NOT NULL DEFAULT '[]',
      movement_category TEXT,
      rest_seconds_override INTEGER,
      attribution TEXT,
      license_id TEXT,
      is_custom INTEGER NOT NULL DEFAULT 1 CHECK (is_custom IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    ALTER TABLE routines ADD COLUMN notes TEXT;
    ALTER TABLE routines ADD COLUMN archived_at TEXT;
    ALTER TABLE routines ADD COLUMN deleted_at TEXT;

    ALTER TABLE routine_exercises ADD COLUMN exercise_id TEXT REFERENCES exercises(id) ON DELETE SET NULL;
    ALTER TABLE routine_exercises ADD COLUMN target_sets INTEGER;
    ALTER TABLE routine_exercises ADD COLUMN target_reps_min INTEGER;
    ALTER TABLE routine_exercises ADD COLUMN target_reps_max INTEGER;
    ALTER TABLE routine_exercises ADD COLUMN rest_override_seconds INTEGER;
    ALTER TABLE routine_exercises ADD COLUMN notes TEXT;
    ALTER TABLE routine_exercises ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
    ALTER TABLE routine_exercises ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
    ALTER TABLE routine_exercises ADD COLUMN deleted_at TEXT;

    ALTER TABLE workout_sessions ADD COLUMN notes TEXT;
    ALTER TABLE workout_sessions ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
    ALTER TABLE workout_sessions ADD COLUMN deleted_at TEXT;

    ALTER TABLE workout_exercises ADD COLUMN exercise_id TEXT REFERENCES exercises(id) ON DELETE SET NULL;
    ALTER TABLE workout_exercises ADD COLUMN routine_rest_override_seconds INTEGER;
    ALTER TABLE workout_exercises ADD COLUMN notes TEXT;
    ALTER TABLE workout_exercises ADD COLUMN started_at TEXT;
    ALTER TABLE workout_exercises ADD COLUMN completed_at TEXT;
    ALTER TABLE workout_exercises ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
    ALTER TABLE workout_exercises ADD COLUMN deleted_at TEXT;

    UPDATE routine_exercises SET created_at = datetime('now'), updated_at = datetime('now') WHERE created_at = '';
    UPDATE workout_sessions SET updated_at = COALESCE(ended_at, started_at) WHERE updated_at = '';
    UPDATE workout_exercises SET started_at = created_at, updated_at = created_at WHERE updated_at = '';
  `);

  await db.execAsync(`
    CREATE TABLE set_entries_v2 (
      id TEXT PRIMARY KEY NOT NULL,
      workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
      set_index INTEGER NOT NULL,
      set_type TEXT NOT NULL DEFAULT 'working' CHECK (set_type IN ('warmup', 'working', 'drop', 'other')),
      reps INTEGER,
      load_kg REAL,
      rpe REAL,
      duration_seconds INTEGER,
      distance_meters REAL,
      is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
      completed_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      deleted_at TEXT
    );
    INSERT INTO set_entries_v2 (id, workout_exercise_id, set_index, set_type, reps, load_kg, rpe, is_completed, completed_at, created_at, updated_at)
      SELECT id, workout_exercise_id, set_index, set_type, reps, load_kg, rpe, 1, completed_at, completed_at, completed_at FROM set_entries;
    DROP TABLE set_entries;
    ALTER TABLE set_entries_v2 RENAME TO set_entries;
    CREATE INDEX IF NOT EXISTS set_entries_workout_exercise_idx ON set_entries(workout_exercise_id, set_index);
    CREATE INDEX IF NOT EXISTS routine_exercises_order_idx ON routine_exercises(routine_id, position);
    CREATE INDEX IF NOT EXISTS exercises_custom_name_idx ON exercises(is_custom, name COLLATE NOCASE);
  `);
}

async function migrateFromV2(db: MigrationDatabase) {
  await db.execAsync(`
    CREATE TABLE nutrition_profile (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      age_years INTEGER,
      formula_factor TEXT CHECK (formula_factor IN ('male', 'female') OR formula_factor IS NULL),
      height_cm REAL,
      weight_kg REAL,
      activity_level TEXT CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'high', 'very_high') OR activity_level IS NULL),
      weight_unit TEXT NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb')),
      height_unit TEXT NOT NULL DEFAULT 'cm' CHECK (height_unit IN ('cm', 'ft_in')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE foods (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      source TEXT NOT NULL CHECK (source IN ('usda', 'custom')),
      source_food_id TEXT,
      name TEXT NOT NULL,
      brand TEXT,
      serving_description TEXT,
      is_custom INTEGER NOT NULL DEFAULT 0 CHECK (is_custom IN (0, 1)),
      is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      UNIQUE (source, source_food_id)
    );

    CREATE TABLE food_nutrients (
      food_id TEXT NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
      nutrient_key TEXT NOT NULL,
      amount_per_100g REAL NOT NULL CHECK (amount_per_100g >= 0),
      unit TEXT NOT NULL CHECK (unit IN ('kcal', 'g', 'mg')),
      source_label TEXT,
      PRIMARY KEY (food_id, nutrient_key)
    );

    CREATE TABLE food_logs (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      food_id TEXT REFERENCES foods(id) ON DELETE SET NULL,
      food_name_snapshot TEXT NOT NULL,
      brand_snapshot TEXT,
      consumed_grams REAL NOT NULL CHECK (consumed_grams > 0),
      meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack', 'other')),
      consumed_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      notes TEXT,
      source_kind TEXT NOT NULL DEFAULT 'manual' CHECK (source_kind IN ('manual', 'photo_estimate')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE food_log_nutrients (
      food_log_id TEXT NOT NULL REFERENCES food_logs(id) ON DELETE CASCADE,
      nutrient_key TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount >= 0),
      unit TEXT NOT NULL CHECK (unit IN ('kcal', 'g', 'mg')),
      PRIMARY KEY (food_log_id, nutrient_key)
    );

    CREATE TABLE nutrition_goals (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      goal_type TEXT NOT NULL CHECK (goal_type IN ('maintenance', 'deficit', 'surplus', 'custom')),
      daily_energy_target_kcal REAL NOT NULL CHECK (daily_energy_target_kcal > 0),
      macro_mode TEXT NOT NULL CHECK (macro_mode IN ('percentage_split', 'manual_grams')),
      protein_target_g REAL NOT NULL CHECK (protein_target_g >= 0),
      carbohydrate_target_g REAL NOT NULL CHECK (carbohydrate_target_g >= 0),
      fat_target_g REAL NOT NULL CHECK (fat_target_g >= 0),
      protein_percent REAL,
      carbohydrate_percent REAL,
      fat_percent REAL,
      starts_on TEXT NOT NULL,
      ends_on TEXT,
      source TEXT NOT NULL CHECK (source IN ('tdee_estimate', 'manual')),
      calculation_inputs_json TEXT,
      formula_version TEXT,
      activity_factor_version TEXT,
      estimated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      CHECK (
        (macro_mode = 'percentage_split' AND protein_percent IS NOT NULL AND carbohydrate_percent IS NOT NULL AND fat_percent IS NOT NULL
          AND ABS(protein_percent + carbohydrate_percent + fat_percent - 100) < 0.000001)
        OR macro_mode = 'manual_grams'
      )
    );

    CREATE INDEX foods_name_idx ON foods(name COLLATE NOCASE) WHERE deleted_at IS NULL;
    CREATE INDEX food_logs_date_meal_idx ON food_logs(local_date, consumed_at) WHERE deleted_at IS NULL;
    CREATE INDEX food_logs_food_idx ON food_logs(food_id) WHERE deleted_at IS NULL;
    CREATE INDEX nutrition_goals_period_idx ON nutrition_goals(starts_on, ends_on) WHERE deleted_at IS NULL;
  `);
}

export async function migrateWorkoutDatabase(db: MigrationDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version > 4) throw new Error(`Workout database version ${version} is newer than this app supports.`);

  if (version === 0) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(BASE_SCHEMA);
      await db.execAsync('PRAGMA user_version = 1');
    });
    version = 1;
  }

  if (version === 1) {
    await db.withTransactionAsync(async () => {
      await migrateFromV1(db);
      await db.execAsync('PRAGMA user_version = 2');
    });
    version = 2;
  }

  if (version === 2) {
    await db.withTransactionAsync(async () => {
      await migrateFromV2(db);
      await db.execAsync('PRAGMA user_version = 3');
    });
    version = 3;
  }

  if (version === 3) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE food_nutrients_v4 (
          food_id TEXT NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
          nutrient_key TEXT NOT NULL,
          amount_per_100g_scaled INTEGER NOT NULL CHECK (amount_per_100g_scaled >= 0),
          unit TEXT NOT NULL CHECK (unit IN ('kcal', 'g', 'mg')),
          source_label TEXT,
          PRIMARY KEY (food_id, nutrient_key)
        );
        INSERT INTO food_nutrients_v4 (food_id, nutrient_key, amount_per_100g_scaled, unit, source_label)
          SELECT food_id, nutrient_key, CAST(ROUND(amount_per_100g * 1000000) AS INTEGER), unit, source_label FROM food_nutrients;
        DROP TABLE food_nutrients;
        ALTER TABLE food_nutrients_v4 RENAME TO food_nutrients;

        CREATE TABLE food_log_nutrients_v4 (
          food_log_id TEXT NOT NULL REFERENCES food_logs(id) ON DELETE CASCADE,
          nutrient_key TEXT NOT NULL,
          amount_scaled INTEGER NOT NULL CHECK (amount_scaled >= 0),
          unit TEXT NOT NULL CHECK (unit IN ('kcal', 'g', 'mg')),
          PRIMARY KEY (food_log_id, nutrient_key)
        );
        INSERT INTO food_log_nutrients_v4 (food_log_id, nutrient_key, amount_scaled, unit)
          SELECT food_log_id, nutrient_key, CAST(ROUND(amount * 1000000) AS INTEGER), unit FROM food_log_nutrients;
        DROP TABLE food_log_nutrients;
        ALTER TABLE food_log_nutrients_v4 RENAME TO food_log_nutrients;

        CREATE TABLE nutrition_goals_v4 (
          id TEXT PRIMARY KEY NOT NULL,
          owner_id TEXT,
          goal_type TEXT NOT NULL CHECK (goal_type IN ('maintenance', 'deficit', 'surplus', 'custom')),
          daily_energy_target_kcal REAL NOT NULL CHECK (daily_energy_target_kcal > 0),
          macro_mode TEXT NOT NULL CHECK (macro_mode IN ('percentage_split', 'manual_grams')),
          protein_target_g REAL NOT NULL CHECK (protein_target_g >= 0),
          carbohydrate_target_g REAL NOT NULL CHECK (carbohydrate_target_g >= 0),
          fat_target_g REAL NOT NULL CHECK (fat_target_g >= 0),
          protein_percent REAL,
          carbohydrate_percent REAL,
          fat_percent REAL,
          starts_on TEXT NOT NULL,
          ends_on TEXT,
          source TEXT NOT NULL CHECK (source IN ('tdee_estimate', 'manual')),
          calculation_inputs_json TEXT,
          formula_version TEXT,
          activity_factor_version TEXT,
          estimated_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          CHECK (
            (macro_mode = 'percentage_split' AND protein_percent IS NOT NULL AND carbohydrate_percent IS NOT NULL AND fat_percent IS NOT NULL
              AND ABS(protein_percent + carbohydrate_percent + fat_percent - 100) < 0.000001)
            OR macro_mode = 'manual_grams'
          )
        );
        INSERT INTO nutrition_goals_v4 SELECT * FROM nutrition_goals;
        DROP TABLE nutrition_goals;
        ALTER TABLE nutrition_goals_v4 RENAME TO nutrition_goals;
        CREATE INDEX nutrition_goals_period_idx ON nutrition_goals(starts_on, ends_on) WHERE deleted_at IS NULL;
      `);
      await db.execAsync('PRAGMA user_version = 4');
    });
  }
}
