import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL('../src/data/usda-foods.json', import.meta.url), 'utf8'));

test('offline catalog is versioned USDA data with unique FDC source IDs', () => {
  assert.equal(catalog.source, 'USDA FoodData Central SR Legacy, April 2018');
  assert.equal(catalog.license, 'CC0 1.0');
  assert.equal(catalog.foods.length, 7793);
  assert.equal(new Set(catalog.foods.map((food) => food.sourceFoodId)).size, catalog.foods.length);
  assert.ok(catalog.foods.every((food) => food.id === `usda-${food.sourceFoodId}`));
});

test('each bundled food has required energy/macros and valid nutrient amounts', () => {
  const core = ['energy_kcal', 'protein_g', 'carbohydrate_g', 'fat_g'];
  for (const food of catalog.foods) {
    for (const key of core) assert.ok(food.nutrients[key], `${food.name} has ${key}`);
    for (const nutrient of Object.values(food.nutrients)) {
      assert.ok(Number.isFinite(nutrient.amountPer100g));
      assert.ok(nutrient.amountPer100g >= 0);
      assert.ok(['kcal', 'g', 'mg'].includes(nutrient.unit));
    }
  }
});
