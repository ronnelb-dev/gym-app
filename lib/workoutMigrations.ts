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

async function migrateFromV4(db: MigrationDatabase) {
  await db.execAsync(`
    ALTER TABLE routines ADD COLUMN owner_id TEXT;
    ALTER TABLE routine_exercises ADD COLUMN owner_id TEXT;
    ALTER TABLE workout_sessions ADD COLUMN owner_id TEXT;
    ALTER TABLE workout_exercises ADD COLUMN owner_id TEXT;
    ALTER TABLE set_entries ADD COLUMN owner_id TEXT;
    ALTER TABLE food_nutrients ADD COLUMN owner_id TEXT;
    ALTER TABLE food_log_nutrients ADD COLUMN owner_id TEXT;

    CREATE TABLE sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      owner_id TEXT,
      operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
      queued_at TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_error_code TEXT,
      UNIQUE (entity_type, entity_id)
    );
    CREATE INDEX sync_queue_pending_idx ON sync_queue(queued_at, id);

    CREATE TABLE sync_state (
      entity_type TEXT PRIMARY KEY NOT NULL,
      cursor_updated_at TEXT,
      cursor_id TEXT,
      last_successful_sync_at TEXT,
      device_id TEXT NOT NULL
    );

    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('sync_current_owner_id', '');
    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('sync_linked_owner_id', '');
    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('sync_remote_apply', 'false');
  `);

  const definitions = [
    { table: 'routines', entity: 'routines', id: 'id', owner: 'NEW.owner_id' },
    { table: 'routine_exercises', entity: 'routine_exercises', id: 'id', owner: "COALESCE(NEW.owner_id, (SELECT owner_id FROM routines WHERE id = NEW.routine_id))" },
    { table: 'workout_sessions', entity: 'workout_sessions', id: 'id', owner: 'NEW.owner_id' },
    { table: 'workout_exercises', entity: 'workout_exercises', id: 'id', owner: "COALESCE(NEW.owner_id, (SELECT owner_id FROM workout_sessions WHERE id = NEW.session_id))" },
    { table: 'set_entries', entity: 'set_entries', id: 'id', owner: "COALESCE(NEW.owner_id, (SELECT owner_id FROM workout_exercises WHERE id = NEW.workout_exercise_id))" },
    { table: 'exercises', entity: 'exercises', id: 'id', owner: 'NEW.owner_id', filter: 'NEW.is_custom = 1', oldFilter: 'OLD.is_custom = 1' },
    { table: 'nutrition_profile', entity: 'nutrition_profile', id: 'id', owner: 'NEW.owner_id' },
    { table: 'foods', entity: 'foods', id: 'id', owner: 'NEW.owner_id', filter: "NEW.is_custom = 1 AND NEW.source = 'custom'", oldFilter: "OLD.is_custom = 1 AND OLD.source = 'custom'" },
    { table: 'food_logs', entity: 'food_logs', id: 'id', owner: 'NEW.owner_id' },
    { table: 'nutrition_goals', entity: 'nutrition_goals', id: 'id', owner: 'NEW.owner_id' },
    { table: 'food_nutrients', entity: 'foods', id: 'food_id', owner: "COALESCE(NEW.owner_id, (SELECT owner_id FROM foods WHERE id = NEW.food_id))", filter: "EXISTS (SELECT 1 FROM foods WHERE id = NEW.food_id AND is_custom = 1)", oldFilter: "EXISTS (SELECT 1 FROM foods WHERE id = OLD.food_id AND is_custom = 1)" },
    { table: 'food_log_nutrients', entity: 'food_logs', id: 'food_log_id', owner: "COALESCE(NEW.owner_id, (SELECT owner_id FROM food_logs WHERE id = NEW.food_log_id))" },
  ];

  for (const definition of definitions) {
    const { table, entity, id, owner } = definition;
    const customFilter = 'filter' in definition ? definition.filter : '1 = 1';
    const oldCustomFilter = 'oldFilter' in definition ? definition.oldFilter : '1 = 1';
    const ignoreRemoteApply = "(SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'";
    if (table !== 'food_nutrients' && table !== 'food_log_nutrients') {
      const parentOwner = table === 'routine_exercises'
        ? '(SELECT owner_id FROM routines WHERE id = NEW.routine_id)'
        : table === 'workout_exercises'
          ? '(SELECT owner_id FROM workout_sessions WHERE id = NEW.session_id)'
          : table === 'set_entries'
            ? '(SELECT owner_id FROM workout_exercises WHERE id = NEW.workout_exercise_id)'
            : 'NULL';
      const ownerValue = `COALESCE(NEW.owner_id, ${parentOwner}, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), ''))`;
      await db.execAsync(`
        CREATE TRIGGER sync_${table}_assign_owner_insert AFTER INSERT ON ${table}
        WHEN NEW.owner_id IS NULL AND (${ownerValue}) IS NOT NULL
        BEGIN
          UPDATE ${table} SET owner_id = ${ownerValue} WHERE ${id} = NEW.${id};
        END;
      `);
      if (table === 'foods') {
        await db.execAsync(`
          CREATE TRIGGER sync_${table}_capture_insert AFTER INSERT ON ${table}
          WHEN ${ignoreRemoteApply} AND ${customFilter}
          BEGIN
            INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
            VALUES ('${entity}', NEW.${id}, COALESCE(NEW.owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
          END;

          CREATE TRIGGER sync_${table}_capture_update AFTER UPDATE ON ${table}
          WHEN ${ignoreRemoteApply} AND (${customFilter} OR ${oldCustomFilter})
          BEGIN
            INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
            VALUES ('${entity}', NEW.${id}, COALESCE(NEW.owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
          END;

          CREATE TRIGGER sync_${table}_capture_delete AFTER DELETE ON ${table}
          WHEN ${ignoreRemoteApply} AND ${oldCustomFilter}
          BEGIN
            INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
            VALUES ('${entity}', OLD.${id}, COALESCE(OLD.owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'delete', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'delete', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
          END;
        `);
      } else {
        await db.execAsync(`
          CREATE TRIGGER sync_${table}_capture_insert AFTER INSERT ON ${table}
          WHEN ${ignoreRemoteApply} AND ${customFilter}
          BEGIN
            INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
            VALUES ('${entity}', NEW.${id}, COALESCE(NEW.owner_id, ${parentOwner}, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
          END;

          CREATE TRIGGER sync_${table}_capture_update AFTER UPDATE ON ${table}
          WHEN ${ignoreRemoteApply} AND (${customFilter} OR ${oldCustomFilter})
          BEGIN
            INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
            VALUES ('${entity}', NEW.${id}, COALESCE(NEW.owner_id, ${parentOwner}, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
          END;

          CREATE TRIGGER sync_${table}_capture_delete AFTER DELETE ON ${table}
          WHEN ${ignoreRemoteApply} AND (${oldCustomFilter})
          BEGIN
            INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
            VALUES ('${entity}', OLD.${id}, OLD.owner_id, 'delete', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'delete', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
          END;
        `);
      }
    } else {
      const parentId = table === 'food_nutrients' ? 'food_id' : 'food_log_id';
      const parentTable = table === 'food_nutrients' ? 'foods' : 'food_logs';
      const parentFilter = table === 'food_nutrients' ? ' AND is_custom = 1' : '';
      await db.execAsync(`
        CREATE TRIGGER sync_${table}_assign_owner_insert AFTER INSERT ON ${table}
        WHEN NEW.owner_id IS NULL AND (SELECT owner_id FROM ${parentTable} WHERE id = NEW.${parentId}) IS NOT NULL
        BEGIN
          UPDATE ${table} SET owner_id = (SELECT owner_id FROM ${parentTable} WHERE id = NEW.${parentId}) WHERE ${parentId} = NEW.${parentId} AND nutrient_key = NEW.nutrient_key;
        END;

        CREATE TRIGGER sync_${table}_capture_insert AFTER INSERT ON ${table}
        WHEN ${ignoreRemoteApply} AND EXISTS (SELECT 1 FROM ${parentTable} WHERE id = NEW.${parentId}${parentFilter})
        BEGIN
          INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
          SELECT '${entity}', NEW.${parentId}, COALESCE(NEW.owner_id, owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM ${parentTable} WHERE id = NEW.${parentId}
          ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
        END;

        CREATE TRIGGER sync_${table}_capture_update AFTER UPDATE ON ${table}
        WHEN ${ignoreRemoteApply} AND EXISTS (SELECT 1 FROM ${parentTable} WHERE id = NEW.${parentId}${parentFilter})
        BEGIN
          INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
          SELECT '${entity}', NEW.${parentId}, COALESCE(NEW.owner_id, owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM ${parentTable} WHERE id = NEW.${parentId}
          ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
        END;

        CREATE TRIGGER sync_${table}_capture_delete AFTER DELETE ON ${table}
        WHEN ${ignoreRemoteApply} AND EXISTS (SELECT 1 FROM ${parentTable} WHERE id = OLD.${parentId}${parentFilter})
        BEGIN
          INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
          VALUES ('${entity}', OLD.${parentId}, OLD.owner_id, 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
          ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
        END;
      `);
    }
  }

  await db.execAsync(`
    CREATE TRIGGER sync_catalog_food_favorite AFTER UPDATE OF is_favorite ON foods
    WHEN (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
      AND NEW.is_custom = 0 AND OLD.is_custom = 0 AND NEW.is_favorite <> OLD.is_favorite
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('catalog_food_favorites', NEW.id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), ''), CASE WHEN NEW.is_favorite = 1 THEN 'upsert' ELSE 'delete' END, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = excluded.operation, queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;

    CREATE TRIGGER sync_user_setting_insert AFTER INSERT ON app_settings
    WHEN NEW.key IN ('default_rest_seconds', 'auto_start_rest', 'weight_display_unit')
      AND (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('user_settings', NEW.key, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), ''), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;

    CREATE TRIGGER sync_user_setting_update AFTER UPDATE ON app_settings
    WHEN NEW.key IN ('default_rest_seconds', 'auto_start_rest', 'weight_display_unit')
      AND (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('user_settings', NEW.key, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), ''), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;

    INSERT OR IGNORE INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      SELECT 'catalog_food_favorites', id, NULL, 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now')
      FROM foods
      WHERE is_custom = 0 AND is_favorite = 1;

    INSERT OR IGNORE INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      SELECT 'user_settings', key, NULL, 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now')
      FROM app_settings
      WHERE (key = 'default_rest_seconds' AND value <> '90')
        OR (key = 'auto_start_rest' AND value <> 'true')
        OR (key = 'weight_display_unit' AND value <> 'kg');
  `);
}

async function migrateFromV5(db: MigrationDatabase) {
  await db.execAsync(`
    ALTER TABLE workout_exercises ADD COLUMN target_sets INTEGER;
    ALTER TABLE workout_exercises ADD COLUMN target_reps_min INTEGER;
    ALTER TABLE workout_exercises ADD COLUMN target_reps_max INTEGER;
  `);
}

async function migrateFromV6(db: MigrationDatabase) {
  await db.execAsync(`
    CREATE TABLE body_weight_entries (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      weight_kg REAL NOT NULL CHECK (weight_kg > 0 AND weight_kg < 1000),
      measured_at TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX body_weight_entries_measured_at_idx ON body_weight_entries(measured_at DESC) WHERE deleted_at IS NULL;

    CREATE TRIGGER sync_body_weight_entries_assign_owner_insert AFTER INSERT ON body_weight_entries
    WHEN NEW.owner_id IS NULL
      AND NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '') IS NOT NULL
    BEGIN
      UPDATE body_weight_entries SET owner_id = NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '') WHERE id = NEW.id;
    END;

    CREATE TRIGGER sync_body_weight_entries_capture_insert AFTER INSERT ON body_weight_entries
    WHEN (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('body_weight_entries', NEW.id, COALESCE(NEW.owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;

    CREATE TRIGGER sync_body_weight_entries_capture_update AFTER UPDATE ON body_weight_entries
    WHEN (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('body_weight_entries', NEW.id, COALESCE(NEW.owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;

    CREATE TRIGGER sync_body_weight_entries_capture_delete AFTER DELETE ON body_weight_entries
    WHEN (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('body_weight_entries', OLD.id, OLD.owner_id, 'delete', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'delete', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;

    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('weight_display_unit', 'kg');
    DROP TRIGGER sync_user_setting_insert;
    DROP TRIGGER sync_user_setting_update;
    CREATE TRIGGER sync_user_setting_insert AFTER INSERT ON app_settings
    WHEN NEW.key IN ('default_rest_seconds', 'auto_start_rest', 'weight_display_unit')
      AND (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('user_settings', NEW.key, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), ''), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;
    CREATE TRIGGER sync_user_setting_update AFTER UPDATE ON app_settings
    WHEN NEW.key IN ('default_rest_seconds', 'auto_start_rest', 'weight_display_unit')
      AND (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
    BEGIN
      INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
      VALUES ('user_settings', NEW.key, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), ''), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = COALESCE(excluded.owner_id, sync_queue.owner_id), operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
    END;
  `);
}

async function migrateFromV7(db: MigrationDatabase) {
  await db.execAsync(`
    CREATE TABLE music_tracks (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      duration_ms INTEGER,
      is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE music_playlists (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE music_playlist_tracks (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      playlist_id TEXT NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      position INTEGER NOT NULL CHECK (position >= 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      UNIQUE (playlist_id, track_id)
    );
    CREATE TABLE music_local_files (
      track_id TEXT PRIMARY KEY NOT NULL,
      local_file_uri TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX music_playlist_tracks_order_idx ON music_playlist_tracks(playlist_id, position) WHERE deleted_at IS NULL;

    CREATE TRIGGER sync_music_tracks_assign_owner_insert AFTER INSERT ON music_tracks
    WHEN NEW.owner_id IS NULL AND NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '') IS NOT NULL
    BEGIN
      UPDATE music_tracks SET owner_id = NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '') WHERE id = NEW.id;
    END;
    CREATE TRIGGER sync_music_playlists_assign_owner_insert AFTER INSERT ON music_playlists
    WHEN NEW.owner_id IS NULL AND NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '') IS NOT NULL
    BEGIN
      UPDATE music_playlists SET owner_id = NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '') WHERE id = NEW.id;
    END;
    CREATE TRIGGER sync_music_playlist_tracks_assign_owner_insert AFTER INSERT ON music_playlist_tracks
    WHEN NEW.owner_id IS NULL
    BEGIN
      UPDATE music_playlist_tracks SET owner_id = COALESCE((SELECT owner_id FROM music_playlists WHERE id = NEW.playlist_id), NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')) WHERE id = NEW.id;
    END;
  `);

  for (const table of ['music_tracks', 'music_playlists', 'music_playlist_tracks']) {
    const portableTrackFilter = table === 'music_tracks' ? "AND NEW.id LIKE 'sha256:%'" : table === 'music_playlist_tracks' ? "AND NEW.track_id LIKE 'sha256:%'" : '';
    const portableOldTrackFilter = table === 'music_playlist_tracks' ? "AND OLD.track_id LIKE 'sha256:%'" : '';
    await db.execAsync(`
      CREATE TRIGGER sync_${table}_capture_insert AFTER INSERT ON ${table}
      WHEN (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
        AND (SELECT value FROM app_settings WHERE key = 'sync_current_owner_id') <> ''
        ${portableTrackFilter}
      BEGIN
        INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
        VALUES ('${table}', NEW.id, COALESCE(NEW.owner_id, NULLIF((SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'), '')), 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = excluded.owner_id, operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
      END;
      CREATE TRIGGER sync_${table}_capture_update AFTER UPDATE ON ${table}
      WHEN (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true'
        AND COALESCE(NEW.owner_id, '') <> ''
        ${portableTrackFilter}
      BEGIN
        INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
        VALUES ('${table}', NEW.id, NEW.owner_id, 'upsert', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = excluded.owner_id, operation = 'upsert', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
      END;
      CREATE TRIGGER sync_${table}_capture_delete AFTER DELETE ON ${table}
      WHEN (SELECT value FROM app_settings WHERE key = 'sync_remote_apply') <> 'true' AND COALESCE(OLD.owner_id, '') <> ''
        ${portableOldTrackFilter}
      BEGIN
        INSERT INTO sync_queue (entity_type, entity_id, owner_id, operation, queued_at)
        VALUES ('${table}', OLD.id, OLD.owner_id, 'delete', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        ON CONFLICT(entity_type, entity_id) DO UPDATE SET owner_id = excluded.owner_id, operation = 'delete', queued_at = excluded.queued_at, attempt_count = 0, last_error_code = NULL;
      END;
    `);
  }
}

export async function migrateWorkoutDatabase(db: MigrationDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version > 8) throw new Error(`Workout database version ${version} is newer than this app supports.`);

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
    version = 4;
  }

  if (version === 4) {
    await db.withTransactionAsync(async () => {
      await migrateFromV4(db);
      await db.execAsync('PRAGMA user_version = 5');
    });
    version = 5;
  }

  if (version === 5) {
    await db.withTransactionAsync(async () => {
      await migrateFromV5(db);
      await db.execAsync('PRAGMA user_version = 6');
    });
    version = 6;
  }

  if (version === 6) {
    await db.withTransactionAsync(async () => {
      await migrateFromV6(db);
      await db.execAsync('PRAGMA user_version = 7');
    });
    version = 7;
  }

  if (version === 7) {
    await db.withTransactionAsync(async () => {
      await migrateFromV7(db);
      await db.execAsync('PRAGMA user_version = 8');
    });
  }
}
