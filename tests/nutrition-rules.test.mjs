import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateTdee,
  currentLocalDateKey,
  displayNutrientAmount,
  isValidLocalDateKey,
  macroTargetsFromSplit,
  manualMacroTargets,
  scaleNutrients,
  rescaleNutrientSnapshot,
  scaleNutrientsToFixed,
  shiftDateKey,
  suggestedEnergyTarget,
} from '../lib/nutritionRules.ts';

test('TDEE estimate uses Mifflin-St Jeor and the selected activity factor', () => {
  assert.deepEqual(calculateTdee({
    ageYears: 30,
    heightCm: 165,
    weightKg: 60,
    formulaFactor: 'female',
    activityLevel: 'moderate',
  }), {
    bmrKcal: 1320,
    maintenanceKcal: 2046,
    activityMultiplier: 1.55,
    formulaVersion: 'mifflin-st-jeor-1990-v1',
    activityFactorVersion: 'tdee-five-level-v1',
  });
});

test('TDEE requires adult profile values and a valid activity level', () => {
  assert.throws(() => calculateTdee({ ageYears: 17, heightCm: 165, weightKg: 60, formulaFactor: 'female', activityLevel: 'moderate' }), /18 and older/);
  assert.throws(() => calculateTdee({ ageYears: 30, heightCm: 0, weightKg: 60, formulaFactor: 'female', activityLevel: 'moderate' }), /Height/);
});

test('deficit and surplus suggestions are rounded to the nearest 10 kcal', () => {
  assert.equal(suggestedEnergyTarget(2046, 'deficit'), 1840);
  assert.equal(suggestedEnergyTarget(2046, 'surplus'), 2150);
  assert.equal(suggestedEnergyTarget(2046, 'maintenance'), 2050);
});

test('macro targets derive grams from an editable percentage split', () => {
  assert.deepEqual(macroTargetsFromSplit(2000), {
    proteinGrams: 150,
    carbohydrateGrams: 225,
    fatGrams: 55.6,
    proteinPercent: 30,
    carbohydratePercent: 45,
    fatPercent: 25,
    mode: 'percentage_split',
  });
  assert.throws(() => macroTargetsFromSplit(2000, { protein: 30, carbohydrate: 40, fat: 20 }), /total 100%/);
  assert.equal(macroTargetsFromSplit(2000, { protein: 30.5, carbohydrate: 44.5, fat: 25 }).proteinPercent, 30.5);
  assert.throws(() => macroTargetsFromSplit(2000, { protein: 30.5, carbohydrate: 44.5, fat: 24 }), /total 100%/);
});

test('manual macro targets preserve gram values and do not retain a percentage split', () => {
  assert.deepEqual(manualMacroTargets(120.04, 210, 60), {
    proteinGrams: 120,
    carbohydrateGrams: 210,
    fatGrams: 60,
    proteinPercent: null,
    carbohydratePercent: null,
    fatPercent: null,
    mode: 'manual_grams',
  });
});

test('food nutrients scale from 100 g and round only for display', () => {
  const scaled = scaleNutrients([
    { key: 'energy_kcal', amount: 130, unit: 'kcal' },
    { key: 'protein_g', amount: 2.7, unit: 'g' },
    { key: 'sodium_mg', amount: 220, unit: 'mg' },
  ], 150);
  assert.deepEqual(scaled.map((item) => item.amount), [195, 4.05, 330]);
  assert.deepEqual(scaled.map(displayNutrientAmount), [195, 4.1, 330]);
});

test('nutrient snapshots use fixed-point values and retain their basis when same-food grams change', () => {
  const original = scaleNutrientsToFixed([
    { key: 'energy_kcal', amount: 388.9, unit: 'kcal' },
    { key: 'protein_g', amount: 16.9, unit: 'g' },
  ], 50);
  assert.deepEqual(original.map(({ amountScaled }) => amountScaled), [194450000, 8450000]);
  assert.deepEqual(rescaleNutrientSnapshot(original, 50, 50), original);
  assert.deepEqual(rescaleNutrientSnapshot(original, 50, 100).map(({ amountScaled }) => amountScaled), [388900000, 16900000]);
});

test('diary date helpers use local calendar dates and handle month boundaries', () => {
  assert.equal(currentLocalDateKey(new Date(2026, 0, 2, 23, 30)), '2026-01-02');
  assert.equal(shiftDateKey('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(isValidLocalDateKey('2026-02-29'), false);
  assert.equal(isValidLocalDateKey('2028-02-29'), true);
});
