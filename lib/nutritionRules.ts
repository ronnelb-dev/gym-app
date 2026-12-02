export type FormulaFactor = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high' | 'very_high';
export type NutritionGoalType = 'maintenance' | 'deficit' | 'surplus' | 'custom';

export type TdeeProfileInput = {
  ageYears: number;
  heightCm: number;
  weightKg: number;
  formulaFactor: FormulaFactor;
  activityLevel: ActivityLevel;
};

export type TdeeEstimate = {
  bmrKcal: number;
  maintenanceKcal: number;
  activityMultiplier: number;
  formulaVersion: string;
  activityFactorVersion: string;
};

export type NutrientValue = { key: string; amount: number; unit: 'kcal' | 'g' | 'mg' };
export type FixedNutrientValue = { key: string; amountScaled: number; unit: 'kcal' | 'g' | 'mg' };
export type MacroTargets = {
  proteinGrams: number;
  carbohydrateGrams: number;
  fatGrams: number;
  proteinPercent: number | null;
  carbohydratePercent: number | null;
  fatPercent: number | null;
  mode: 'percentage_split' | 'manual_grams';
};

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  very_high: 1.9,
};

export const DEFAULT_MACRO_SPLIT = { protein: 30, carbohydrate: 45, fat: 25 } as const;
export const FORMULA_VERSION = 'mifflin-st-jeor-1990-v1';
export const ACTIVITY_FACTOR_VERSION = 'tdee-five-level-v1';
export const NUTRIENT_SCALE = 1_000_000;

function toScaledAmount(value: number): bigint {
  if (!Number.isFinite(value) || value < 0) throw new Error('Nutrient amounts must be zero or greater.');
  const scaled = Math.round(value * NUTRIENT_SCALE);
  if (!Number.isSafeInteger(scaled)) throw new Error('Nutrient amount is too large.');
  return BigInt(scaled);
}

function roundedDivide(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

export function toFixedNutrientAmount(value: number): number {
  return Number(toScaledAmount(value));
}

export function fromFixedNutrientAmount(value: number): number {
  return value / NUTRIENT_SCALE;
}

function finitePositive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} must be greater than zero.`);
}

export function calculateTdee(profile: TdeeProfileInput): TdeeEstimate {
  if (!Number.isInteger(profile.ageYears) || profile.ageYears < 18 || profile.ageYears > 120) {
    throw new Error('TDEE estimates are available for adults ages 18 and older.');
  }
  finitePositive(profile.heightCm, 'Height');
  finitePositive(profile.weightKg, 'Weight');
  const multiplier = ACTIVITY_MULTIPLIERS[profile.activityLevel];
  if (!multiplier) throw new Error('Choose an activity level.');

  const constant = profile.formulaFactor === 'male' ? 5 : -161;
  const bmr = (10 * profile.weightKg) + (6.25 * profile.heightCm) - (5 * profile.ageYears) + constant;
  return {
    bmrKcal: Math.round(bmr),
    maintenanceKcal: Math.round(bmr * multiplier),
    activityMultiplier: multiplier,
    formulaVersion: FORMULA_VERSION,
    activityFactorVersion: ACTIVITY_FACTOR_VERSION,
  };
}

export function suggestedEnergyTarget(maintenanceKcal: number, goalType: NutritionGoalType): number {
  finitePositive(maintenanceKcal, 'Maintenance calories');
  const factor = goalType === 'deficit' ? 0.9 : goalType === 'surplus' ? 1.05 : 1;
  return Math.round((maintenanceKcal * factor) / 10) * 10;
}

export function macroTargetsFromSplit(energyKcal: number, split: { protein: number; carbohydrate: number; fat: number } = DEFAULT_MACRO_SPLIT): MacroTargets {
  finitePositive(energyKcal, 'Daily calorie target');
  const percentages = [split.protein, split.carbohydrate, split.fat];
  const total = percentages.reduce((sum, value) => sum + value, 0);
  if (percentages.some((value) => !Number.isFinite(value) || value < 0 || value > 100) || Math.abs(total - 100) > 0.000001) {
    throw new Error('Protein, carbohydrate, and fat percentages must total 100%.');
  }
  return {
    proteinGrams: Math.round((energyKcal * split.protein / 100 / 4) * 10) / 10,
    carbohydrateGrams: Math.round((energyKcal * split.carbohydrate / 100 / 4) * 10) / 10,
    fatGrams: Math.round((energyKcal * split.fat / 100 / 9) * 10) / 10,
    proteinPercent: split.protein,
    carbohydratePercent: split.carbohydrate,
    fatPercent: split.fat,
    mode: 'percentage_split',
  };
}

export function manualMacroTargets(proteinGrams: number, carbohydrateGrams: number, fatGrams: number): MacroTargets {
  const values = [proteinGrams, carbohydrateGrams, fatGrams];
  if (values.some((value) => !Number.isFinite(value) || value < 0)) throw new Error('Macro targets cannot be negative.');
  return {
    proteinGrams: Math.round(proteinGrams * 10) / 10,
    carbohydrateGrams: Math.round(carbohydrateGrams * 10) / 10,
    fatGrams: Math.round(fatGrams * 10) / 10,
    proteinPercent: null,
    carbohydratePercent: null,
    fatPercent: null,
    mode: 'manual_grams',
  };
}

export function scaleNutrients(nutrients: NutrientValue[], grams: number): NutrientValue[] {
  return scaleNutrientsToFixed(nutrients, grams).map((nutrient) => ({ key: nutrient.key, amount: fromFixedNutrientAmount(nutrient.amountScaled), unit: nutrient.unit }));
}

export function scaleNutrientsToFixed(nutrients: NutrientValue[], grams: number): FixedNutrientValue[] {
  finitePositive(grams, 'Food amount');
  const gramsScaled = toScaledAmount(grams);
  return nutrients.map((nutrient) => ({
    key: nutrient.key,
    amountScaled: Number(roundedDivide(toScaledAmount(nutrient.amount) * gramsScaled, 100n * BigInt(NUTRIENT_SCALE))),
    unit: nutrient.unit,
  }));
}

export function rescaleNutrientSnapshot(
  nutrients: FixedNutrientValue[],
  previousGrams: number,
  nextGrams: number,
): FixedNutrientValue[] {
  finitePositive(previousGrams, 'Previous food amount');
  finitePositive(nextGrams, 'Food amount');
  const previousScaled = toScaledAmount(previousGrams);
  const nextScaled = toScaledAmount(nextGrams);
  if (previousScaled === nextScaled) return nutrients.map((nutrient) => ({ ...nutrient }));
  return nutrients.map((nutrient) => ({
    key: nutrient.key,
    amountScaled: Number(roundedDivide(BigInt(nutrient.amountScaled) * nextScaled, previousScaled)),
    unit: nutrient.unit,
  }));
}

export function displayNutrientAmount(nutrient: NutrientValue): number {
  if (!Number.isFinite(nutrient.amount) || nutrient.amount < 0) return 0;
  if (nutrient.unit === 'kcal' || nutrient.unit === 'mg') return Math.round(nutrient.amount);
  return Math.round(nutrient.amount * 10) / 10;
}

export function parsePositiveAmount(value: string, label: string): number {
  const amount = Number(value.trim());
  if (!Number.isFinite(amount) || amount <= 0) throw new Error(`Enter a valid ${label}.`);
  return amount;
}

export function currentLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidLocalDateKey(dateKey: string): boolean {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
  return currentLocalDateKey(date) === dateKey;
}

export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day + days, 12, 0, 0);
  return currentLocalDateKey(date);
}
