import foodCatalog from '@/src/data/usda-foods.json';

import { createLocalId } from '@/lib/ids';
import {
  fromFixedNutrientAmount,
  isValidLocalDateKey,
  rescaleNutrientSnapshot,
  scaleNutrientsToFixed,
  toFixedNutrientAmount,
  type MacroTargets,
  type NutrientValue,
  type NutritionGoalType,
} from '@/lib/nutritionRules';

export type NutritionDatabase = {
  getFirstAsync<T>(sql: string, ...values: (string | number | null)[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...values: (string | number | null)[]): Promise<T[]>;
  runAsync(sql: string, ...values: (string | number | null)[]): Promise<unknown>;
  execAsync(sql: string): Promise<void>;
  withTransactionAsync(callback: () => Promise<void>): Promise<void>;
};

export type FoodNutrient = NutrientValue & { amountPer100g: number };
export type Food = {
  id: string;
  source: 'usda' | 'custom';
  source_food_id: string | null;
  name: string;
  brand: string | null;
  serving_description: string | null;
  is_custom: number;
  is_favorite: number;
  nutrients: FoodNutrient[];
};
export type NutritionProfile = {
  id: string;
  age_years: number | null;
  formula_factor: 'male' | 'female' | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity_level: 'sedentary' | 'light' | 'moderate' | 'high' | 'very_high' | null;
  weight_unit: 'kg' | 'lb';
  height_unit: 'cm' | 'ft_in';
};
export type FoodLog = {
  id: string;
  food_id: string | null;
  food_name_snapshot: string;
  brand_snapshot: string | null;
  consumed_grams: number;
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'other';
  consumed_at: string;
  local_date: string;
  notes: string | null;
  nutrients: NutrientValue[];
};
export type NutritionGoal = {
  id: string;
  goal_type: NutritionGoalType;
  daily_energy_target_kcal: number;
  macro_mode: MacroTargets['mode'];
  protein_target_g: number;
  carbohydrate_target_g: number;
  fat_target_g: number;
  protein_percent: number | null;
  carbohydrate_percent: number | null;
  fat_percent: number | null;
  starts_on: string;
  ends_on: string | null;
  source: 'tdee_estimate' | 'manual';
  calculation_inputs_json: string | null;
  formula_version: string | null;
  activity_factor_version: string | null;
  estimated_at: string | null;
};

type CatalogNutrient = { amountPer100g: number; unit: 'kcal' | 'g' | 'mg' };
type CatalogFood = { id: string; sourceFoodId: string; name: string; nutrients: Record<string, CatalogNutrient> };
type Catalog = { source: string; sourceUrl: string; license: string; foods: CatalogFood[] };
const catalog = foodCatalog as Catalog;
const CATALOG_VERSION = 'usda-sr-legacy-2018-04-v1';
const CATALOG_SETTING = 'usda_food_catalog_version';
const NUTRIENT_LABEL = 'USDA FoodData Central SR Legacy, April 2018';

const nutrientLabels: Record<string, { label: string; unit: 'kcal' | 'g' | 'mg' }> = {
  energy_kcal: { label: 'Calories', unit: 'kcal' },
  protein_g: { label: 'Protein', unit: 'g' },
  carbohydrate_g: { label: 'Carbohydrate', unit: 'g' },
  fat_g: { label: 'Fat', unit: 'g' },
  fiber_g: { label: 'Fiber', unit: 'g' },
  sugar_g: { label: 'Sugar', unit: 'g' },
  sodium_mg: { label: 'Sodium', unit: 'mg' },
  saturated_fat_g: { label: 'Saturated fat', unit: 'g' },
  cholesterol_mg: { label: 'Cholesterol', unit: 'mg' },
  calcium_mg: { label: 'Calcium', unit: 'mg' },
  iron_mg: { label: 'Iron', unit: 'mg' },
  magnesium_mg: { label: 'Magnesium', unit: 'mg' },
  phosphorus_mg: { label: 'Phosphorus', unit: 'mg' },
  potassium_mg: { label: 'Potassium', unit: 'mg' },
  zinc_mg: { label: 'Zinc', unit: 'mg' },
  vitamin_c_mg: { label: 'Vitamin C', unit: 'mg' },
  caffeine_mg: { label: 'Caffeine', unit: 'mg' },
};

function q(value: string): string { return `'${value.replaceAll("'", "''")}'`; }
function nowIso() { return new Date().toISOString(); }

export async function ensureFoodCatalogSeeded(db: NutritionDatabase) {
  const installed = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', CATALOG_SETTING);
  if (installed?.value === CATALOG_VERSION) return;

  await db.withTransactionAsync(async () => {
    for (let start = 0; start < catalog.foods.length; start += 250) {
      const batch = catalog.foods.slice(start, start + 250);
      const foodRows = batch.map((food) => `(${q(food.id)}, 'usda', ${q(food.sourceFoodId)}, ${q(food.name)}, 0, 0, NULL, ${q(nowIso())}, ${q(nowIso())})`).join(',');
      const nutrientRows = batch.flatMap((food) => Object.entries(food.nutrients).map(([key, nutrient]) => `(${q(food.id)}, ${q(key)}, ${toFixedNutrientAmount(nutrient.amountPer100g)}, ${q(nutrient.unit)}, ${q(NUTRIENT_LABEL)})`)).join(',');
      await db.execAsync(`INSERT OR IGNORE INTO foods (id, source, source_food_id, name, is_custom, is_favorite, brand, created_at, updated_at) VALUES ${foodRows};`);
      await db.execAsync(`INSERT OR IGNORE INTO food_nutrients (food_id, nutrient_key, amount_per_100g_scaled, unit, source_label) VALUES ${nutrientRows};`);
    }
    const owner = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'sync_current_owner_id'");
    if (owner?.value) {
      const pendingFavorites = await db.getAllAsync<{ key: string }>(
        'SELECT key FROM app_settings WHERE key LIKE ?',
        `sync_catalog_food_favorite:${owner.value}:%`,
      );
      for (const { key } of pendingFavorites) {
        const foodId = key.slice(`sync_catalog_food_favorite:${owner.value}:`.length);
        await db.runAsync('UPDATE foods SET is_favorite = 1 WHERE id = ? AND is_custom = 0', foodId);
        await db.runAsync('DELETE FROM app_settings WHERE key = ?', key);
      }
    }
    await db.runAsync(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      CATALOG_SETTING,
      CATALOG_VERSION,
    );
  });
}

async function nutrientsForFood(db: NutritionDatabase, foodId: string): Promise<FoodNutrient[]> {
  const rows = await db.getAllAsync<{ nutrient_key: string; amount_per_100g_scaled: number; unit: 'kcal' | 'g' | 'mg' }>(
    'SELECT nutrient_key, amount_per_100g_scaled, unit FROM food_nutrients WHERE food_id = ? ORDER BY nutrient_key', foodId,
  );
  return rows.map((row) => ({ key: row.nutrient_key, amount: fromFixedNutrientAmount(row.amount_per_100g_scaled), amountPer100g: fromFixedNutrientAmount(row.amount_per_100g_scaled), unit: row.unit }));
}

type FoodJoinRow = Omit<Food, 'nutrients'> & {
  nutrient_key: string | null;
  amount_per_100g_scaled: number | null;
  unit: 'kcal' | 'g' | 'mg' | null;
};

function groupFoodRows(rows: FoodJoinRow[]): Food[] {
  const foods = new Map<string, Food>();
  for (const row of rows) {
    let food = foods.get(row.id);
    if (!food) {
      food = { id: row.id, source: row.source, source_food_id: row.source_food_id, name: row.name, brand: row.brand, serving_description: row.serving_description, is_custom: row.is_custom, is_favorite: row.is_favorite, nutrients: [] };
      foods.set(row.id, food);
    }
    if (row.nutrient_key && row.amount_per_100g_scaled !== null && row.unit) {
      const amount = fromFixedNutrientAmount(row.amount_per_100g_scaled);
      food.nutrients.push({ key: row.nutrient_key, amount, amountPer100g: amount, unit: row.unit });
    }
  }
  return [...foods.values()];
}

export async function searchFoods(db: NutritionDatabase, query: string, limit = 40): Promise<Food[]> {
  await ensureFoodCatalogSeeded(db);
  const trimmed = query.trim();
  const pattern = `%${trimmed}%`;
  const rows = await db.getAllAsync<FoodJoinRow>(`
    WITH matching AS (
      SELECT id, source, source_food_id, name, brand, serving_description, is_custom, is_favorite
      FROM foods WHERE deleted_at IS NULL AND (? = '' OR name LIKE ? COLLATE NOCASE OR brand LIKE ? COLLATE NOCASE)
      ORDER BY is_favorite DESC, is_custom DESC, name COLLATE NOCASE LIMIT ?
    )
    SELECT f.id, f.source, f.source_food_id, f.name, f.brand, f.serving_description, f.is_custom, f.is_favorite,
      n.nutrient_key, n.amount_per_100g_scaled, n.unit
    FROM matching f LEFT JOIN food_nutrients n ON n.food_id = f.id
    ORDER BY f.is_favorite DESC, f.is_custom DESC, f.name COLLATE NOCASE, n.nutrient_key
  `, trimmed, pattern, pattern, Math.max(1, Math.min(limit, 100)));
  return groupFoodRows(rows);
}

export async function getFood(db: NutritionDatabase, foodId: string): Promise<Food | null> {
  const row = await db.getFirstAsync<Omit<Food, 'nutrients'>>(`
    SELECT id, source, source_food_id, name, brand, serving_description, is_custom, is_favorite
    FROM foods WHERE id = ? AND deleted_at IS NULL
  `, foodId);
  return row ? { ...row, nutrients: await nutrientsForFood(db, foodId) } : null;
}

export async function listRecentFoods(db: NutritionDatabase, limit = 10): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodJoinRow>(`
    WITH recent AS (
      SELECT food_id, MAX(consumed_at) AS last_used FROM food_logs WHERE deleted_at IS NULL AND food_id IS NOT NULL GROUP BY food_id ORDER BY last_used DESC LIMIT ?
    )
    SELECT f.id, f.source, f.source_food_id, f.name, f.brand, f.serving_description, f.is_custom, f.is_favorite,
      n.nutrient_key, n.amount_per_100g_scaled, n.unit
    FROM recent r JOIN foods f ON f.id = r.food_id LEFT JOIN food_nutrients n ON n.food_id = f.id
    WHERE f.deleted_at IS NULL ORDER BY r.last_used DESC, f.name COLLATE NOCASE, n.nutrient_key
  `, limit);
  return groupFoodRows(rows);
}

export async function listFavoriteFoods(db: NutritionDatabase, limit = 20): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodJoinRow>(`
    WITH favorites AS (
      SELECT id, source, source_food_id, name, brand, serving_description, is_custom, is_favorite
      FROM foods WHERE deleted_at IS NULL AND is_favorite = 1 ORDER BY name COLLATE NOCASE LIMIT ?
    )
    SELECT f.id, f.source, f.source_food_id, f.name, f.brand, f.serving_description, f.is_custom, f.is_favorite,
      n.nutrient_key, n.amount_per_100g_scaled, n.unit
    FROM favorites f LEFT JOIN food_nutrients n ON n.food_id = f.id ORDER BY f.name COLLATE NOCASE, n.nutrient_key
  `, limit);
  return groupFoodRows(rows);
}

export async function setFoodFavorite(db: NutritionDatabase, foodId: string, isFavorite: boolean) {
  await db.runAsync('UPDATE foods SET is_favorite = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', isFavorite ? 1 : 0, nowIso(), foodId);
}

export type CustomFoodInput = {
  id?: string;
  name: string;
  brand?: string;
  servingDescription?: string;
  nutrientsPer100g: Partial<Record<string, number>>;
};

function validateCustomFood(input: CustomFoodInput) {
  const name = input.name.trim();
  if (!name) throw new Error('Enter a food name.');
  for (const key of Object.keys(nutrientLabels)) {
    const value = input.nutrientsPer100g[key];
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new Error('Nutrient values cannot be negative.');
  }
  if (input.nutrientsPer100g.energy_kcal === undefined) throw new Error('Enter calories per 100 g.');
  return name;
}

export async function saveCustomFood(db: NutritionDatabase, input: CustomFoodInput): Promise<string> {
  const name = validateCustomFood(input);
  const id = input.id ?? createLocalId();
  const timestamp = nowIso();
  await db.withTransactionAsync(async () => {
    if (input.id) {
      await db.runAsync('UPDATE foods SET name = ?, brand = ?, serving_description = ?, updated_at = ? WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL', name, input.brand?.trim() || null, input.servingDescription?.trim() || null, timestamp, id);
      await db.runAsync('DELETE FROM food_nutrients WHERE food_id = ?', id);
    } else {
      await db.runAsync(`INSERT INTO foods (id, source, name, brand, serving_description, is_custom, is_favorite, created_at, updated_at)
        VALUES (?, 'custom', ?, ?, ?, 1, 0, ?, ?)`, id, name, input.brand?.trim() || null, input.servingDescription?.trim() || null, timestamp, timestamp);
    }
    for (const [key, value] of Object.entries(input.nutrientsPer100g)) {
      if (value === undefined || !nutrientLabels[key]) continue;
      await db.runAsync(`INSERT INTO food_nutrients (food_id, nutrient_key, amount_per_100g_scaled, unit, source_label)
        VALUES (?, ?, ?, ?, 'User entered')`, id, key, toFixedNutrientAmount(value), nutrientLabels[key].unit);
    }
  });
  return id;
}

export async function deleteCustomFood(db: NutritionDatabase, foodId: string) {
  await db.runAsync('UPDATE foods SET deleted_at = ?, updated_at = ? WHERE id = ? AND is_custom = 1 AND deleted_at IS NULL', nowIso(), nowIso(), foodId);
}

export type FoodLogInput = {
  id?: string;
  foodId: string;
  grams: number;
  mealType: FoodLog['meal_type'];
  consumedAt: string;
  localDate: string;
  notes?: string;
};

export type ReviewedFoodLogInput = {
  id?: string;
  foodId?: string | null;
  name: string;
  brand?: string | null;
  grams: number;
  nutrients: NutrientValue[];
  mealType: FoodLog['meal_type'];
  consumedAt: string;
  localDate: string;
  notes?: string;
};

/** Saves a reviewed estimate without requiring a catalog food row. Nutrients are snapshots. */
export async function saveReviewedFoodLog(db: NutritionDatabase, input: ReviewedFoodLogInput): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Enter a food name.');
  if (!Number.isFinite(input.grams) || input.grams <= 0) throw new Error('Food amount must be greater than zero grams.');
  if (!isValidLocalDateKey(input.localDate)) throw new Error('Enter a valid diary date.');
  if (Number.isNaN(new Date(input.consumedAt).getTime())) throw new Error('Enter a valid food time.');
  if (!input.nutrients.length) throw new Error('The reviewed food needs at least one nutrient value.');
  if (input.nutrients.some((nutrient) => !Number.isFinite(nutrient.amount) || nutrient.amount < 0)) throw new Error('Nutrient values cannot be negative.');
  const id = input.id ?? createLocalId();
  const timestamp = nowIso();
  const scaled = scaleNutrientsToFixed(input.nutrients, input.grams);
  await db.withTransactionAsync(async () => {
    await db.runAsync(`INSERT INTO food_logs (id, food_id, food_name_snapshot, brand_snapshot, consumed_grams, meal_type, consumed_at, local_date, notes, source_kind, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'photo_estimate', ?, ?)
      ON CONFLICT(id) DO UPDATE SET food_id = excluded.food_id, food_name_snapshot = excluded.food_name_snapshot,
      brand_snapshot = excluded.brand_snapshot, consumed_grams = excluded.consumed_grams, meal_type = excluded.meal_type,
      consumed_at = excluded.consumed_at, local_date = excluded.local_date, notes = excluded.notes, source_kind = 'photo_estimate', updated_at = excluded.updated_at, deleted_at = NULL`,
    id, input.foodId ?? null, name, input.brand?.trim() || null, input.grams, input.mealType, input.consumedAt, input.localDate, input.notes?.trim() || null, timestamp, timestamp);
    await db.runAsync('DELETE FROM food_log_nutrients WHERE food_log_id = ?', id);
    for (const nutrient of scaled) await db.runAsync('INSERT INTO food_log_nutrients (food_log_id, nutrient_key, amount_scaled, unit) VALUES (?, ?, ?, ?)', id, nutrient.key, nutrient.amountScaled, nutrient.unit);
  });
  return id;
}

export async function saveFoodLog(db: NutritionDatabase, input: FoodLogInput): Promise<string> {
  if (!Number.isFinite(input.grams) || input.grams <= 0) throw new Error('Food amount must be greater than zero grams.');
  if (!isValidLocalDateKey(input.localDate)) throw new Error('Enter a valid diary date.');
  if (Number.isNaN(new Date(input.consumedAt).getTime())) throw new Error('Enter a valid food time.');
  const food = await getFood(db, input.foodId);
  if (!food) throw new Error('This food is no longer available.');
  const id = input.id ?? createLocalId();
  const timestamp = nowIso();
  const previous = input.id ? await getFoodLog(db, input.id) : null;
  const previousFixed = previous?.food_id === food.id
    ? await db.getAllAsync<{ nutrient_key: string; amount_scaled: number; unit: 'kcal' | 'g' | 'mg' }>(
      'SELECT nutrient_key, amount_scaled, unit FROM food_log_nutrients WHERE food_log_id = ? ORDER BY nutrient_key', input.id!,
    )
    : [];
  const scaled = previous && previous.food_id === food.id && previousFixed.length > 0
    ? rescaleNutrientSnapshot(previousFixed.map((row) => ({ key: row.nutrient_key, amountScaled: row.amount_scaled, unit: row.unit })), previous.consumed_grams, input.grams)
    : scaleNutrientsToFixed(food.nutrients.map(({ key, amount, unit }) => ({ key, amount, unit })), input.grams);
  await db.withTransactionAsync(async () => {
    await db.runAsync(`INSERT INTO food_logs (id, food_id, food_name_snapshot, brand_snapshot, consumed_grams, meal_type, consumed_at, local_date, notes, source_kind, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)
      ON CONFLICT(id) DO UPDATE SET food_id = excluded.food_id, food_name_snapshot = excluded.food_name_snapshot,
      brand_snapshot = excluded.brand_snapshot, consumed_grams = excluded.consumed_grams, meal_type = excluded.meal_type,
      consumed_at = excluded.consumed_at, local_date = excluded.local_date, notes = excluded.notes, updated_at = excluded.updated_at, deleted_at = NULL`,
    id, food.id, food.name, food.brand, input.grams, input.mealType, input.consumedAt, input.localDate, input.notes?.trim() || null, timestamp, timestamp);
    await db.runAsync('DELETE FROM food_log_nutrients WHERE food_log_id = ?', id);
    for (const nutrient of scaled) {
      await db.runAsync('INSERT INTO food_log_nutrients (food_log_id, nutrient_key, amount_scaled, unit) VALUES (?, ?, ?, ?)', id, nutrient.key, nutrient.amountScaled, nutrient.unit);
    }
  });
  return id;
}

export async function getFoodLog(db: NutritionDatabase, logId: string): Promise<FoodLog | null> {
  const log = await db.getFirstAsync<Omit<FoodLog, 'nutrients'>>('SELECT id, food_id, food_name_snapshot, brand_snapshot, consumed_grams, meal_type, consumed_at, local_date, notes FROM food_logs WHERE id = ? AND deleted_at IS NULL', logId);
  if (!log) return null;
  const nutrients = await db.getAllAsync<{ nutrient_key: string; amount_scaled: number; unit: 'kcal' | 'g' | 'mg' }>('SELECT nutrient_key, amount_scaled, unit FROM food_log_nutrients WHERE food_log_id = ? ORDER BY nutrient_key', logId);
  return { ...log, nutrients: nutrients.map((item) => ({ key: item.nutrient_key, amount: fromFixedNutrientAmount(item.amount_scaled), unit: item.unit })) };
}

export async function listFoodLogs(db: NutritionDatabase, date: string): Promise<FoodLog[]> {
  const rows = await db.getAllAsync<Omit<FoodLog, 'nutrients'> & { nutrient_key: string | null; nutrient_amount_scaled: number | null; nutrient_unit: 'kcal' | 'g' | 'mg' | null }>(`
    SELECT l.id, l.food_id, l.food_name_snapshot, l.brand_snapshot, l.consumed_grams, l.meal_type, l.consumed_at, l.local_date, l.notes,
      n.nutrient_key, n.amount_scaled AS nutrient_amount_scaled, n.unit AS nutrient_unit
    FROM food_logs l LEFT JOIN food_log_nutrients n ON n.food_log_id = l.id
    WHERE l.local_date = ? AND l.deleted_at IS NULL ORDER BY l.consumed_at, l.id
  `, date);
  const logs = new Map<string, FoodLog>();
  for (const row of rows) {
    let log = logs.get(row.id);
    if (!log) {
      log = { id: row.id, food_id: row.food_id, food_name_snapshot: row.food_name_snapshot, brand_snapshot: row.brand_snapshot, consumed_grams: row.consumed_grams, meal_type: row.meal_type, consumed_at: row.consumed_at, local_date: row.local_date, notes: row.notes, nutrients: [] };
      logs.set(row.id, log);
    }
    if (row.nutrient_key && row.nutrient_amount_scaled !== null && row.nutrient_unit) log.nutrients.push({ key: row.nutrient_key, amount: fromFixedNutrientAmount(row.nutrient_amount_scaled), unit: row.nutrient_unit });
  }
  return [...logs.values()];
}

export async function deleteFoodLog(db: NutritionDatabase, logId: string) {
  const timestamp = nowIso();
  await db.runAsync('UPDATE food_logs SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', timestamp, timestamp, logId);
}

export async function getDailyNutrientTotals(db: NutritionDatabase, date: string): Promise<Record<string, NutrientValue>> {
  const rows = await db.getAllAsync<{ nutrient_key: string; amount_scaled: number; unit: 'kcal' | 'g' | 'mg' }>(`
    SELECT n.nutrient_key, SUM(n.amount_scaled) AS amount_scaled, n.unit
    FROM food_log_nutrients n JOIN food_logs l ON l.id = n.food_log_id
    WHERE l.local_date = ? AND l.deleted_at IS NULL GROUP BY n.nutrient_key, n.unit
  `, date);
  return Object.fromEntries(rows.map((row) => [row.nutrient_key, { key: row.nutrient_key, amount: fromFixedNutrientAmount(row.amount_scaled), unit: row.unit }]));
}

export async function getNutritionProfile(db: NutritionDatabase): Promise<NutritionProfile | null> {
  return db.getFirstAsync<NutritionProfile>('SELECT id, age_years, formula_factor, height_cm, weight_kg, activity_level, weight_unit, height_unit FROM nutrition_profile ORDER BY updated_at DESC LIMIT 1');
}

export async function saveNutritionProfile(db: NutritionDatabase, profile: Omit<NutritionProfile, 'id'> & { id?: string }) {
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM nutrition_profile ORDER BY updated_at DESC LIMIT 1');
  const id = profile.id ?? existing?.id ?? createLocalId();
  const timestamp = nowIso();
  await db.runAsync(`INSERT INTO nutrition_profile (id, age_years, formula_factor, height_cm, weight_kg, activity_level, weight_unit, height_unit, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET age_years = excluded.age_years, formula_factor = excluded.formula_factor,
      height_cm = excluded.height_cm, weight_kg = excluded.weight_kg, activity_level = excluded.activity_level,
      weight_unit = excluded.weight_unit, height_unit = excluded.height_unit, updated_at = excluded.updated_at`,
  id, profile.age_years, profile.formula_factor, profile.height_cm, profile.weight_kg, profile.activity_level, profile.weight_unit, profile.height_unit, timestamp, timestamp);
}

export async function getActiveNutritionGoal(db: NutritionDatabase, date: string): Promise<NutritionGoal | null> {
  return db.getFirstAsync<NutritionGoal>(`SELECT id, goal_type, daily_energy_target_kcal, macro_mode, protein_target_g, carbohydrate_target_g, fat_target_g,
      protein_percent, carbohydrate_percent, fat_percent, starts_on, ends_on, source, calculation_inputs_json, formula_version, activity_factor_version, estimated_at
    FROM nutrition_goals WHERE starts_on <= ? AND (ends_on IS NULL OR ends_on >= ?) AND deleted_at IS NULL
    ORDER BY starts_on DESC, created_at DESC LIMIT 1`, date, date);
}

export async function saveNutritionGoal(db: NutritionDatabase, input: Omit<NutritionGoal, 'id' | 'ends_on'> & { id?: string }) {
  const id = input.id ?? createLocalId();
  const timestamp = nowIso();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE nutrition_goals SET ends_on = date(?, \'-1 day\'), updated_at = ? WHERE deleted_at IS NULL AND starts_on <= ? AND (ends_on IS NULL OR ends_on >= ?)', input.starts_on, timestamp, input.starts_on, input.starts_on);
    await db.runAsync(`INSERT INTO nutrition_goals (id, goal_type, daily_energy_target_kcal, macro_mode, protein_target_g, carbohydrate_target_g, fat_target_g,
      protein_percent, carbohydrate_percent, fat_percent, starts_on, source, calculation_inputs_json, formula_version, activity_factor_version, estimated_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET goal_type = excluded.goal_type, daily_energy_target_kcal = excluded.daily_energy_target_kcal, macro_mode = excluded.macro_mode,
        protein_target_g = excluded.protein_target_g, carbohydrate_target_g = excluded.carbohydrate_target_g, fat_target_g = excluded.fat_target_g,
        protein_percent = excluded.protein_percent, carbohydrate_percent = excluded.carbohydrate_percent, fat_percent = excluded.fat_percent,
        starts_on = excluded.starts_on, ends_on = NULL, source = excluded.source, calculation_inputs_json = excluded.calculation_inputs_json,
        formula_version = excluded.formula_version, activity_factor_version = excluded.activity_factor_version, estimated_at = excluded.estimated_at,
        updated_at = excluded.updated_at, deleted_at = NULL`,
    id, input.goal_type, input.daily_energy_target_kcal, input.macro_mode, input.protein_target_g, input.carbohydrate_target_g, input.fat_target_g,
    input.protein_percent, input.carbohydrate_percent, input.fat_percent, input.starts_on, input.source, input.calculation_inputs_json,
    input.formula_version, input.activity_factor_version, input.estimated_at, timestamp, timestamp);
  });
}

export const foodNutrientLabels = nutrientLabels;
export const foodCatalogMetadata = { source: catalog.source, sourceUrl: catalog.sourceUrl, license: catalog.license, version: CATALOG_VERSION, foodCount: catalog.foods.length };
