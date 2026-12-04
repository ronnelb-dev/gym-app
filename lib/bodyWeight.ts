import { getDatabase } from '@/lib/database';
import { createLocalId } from '@/lib/ids';

export type WeightUnit = 'kg' | 'lb';
export type BodyWeightEntry = { id: string; weight_kg: number; measured_at: string; notes: string | null };
const KG_PER_LB = 0.45359237;

export function toKilograms(value: number, unit: WeightUnit) {
  return unit === 'lb' ? value * KG_PER_LB : value;
}

export function fromKilograms(value: number, unit: WeightUnit) {
  return unit === 'lb' ? value / KG_PER_LB : value;
}

export function formatWeight(kg: number, unit: WeightUnit) {
  return `${fromKilograms(kg, unit).toFixed(1)} ${unit}`;
}

export async function getWeightUnit(): Promise<WeightUnit> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_settings WHERE key = 'weight_display_unit'");
  return row?.value === 'lb' ? 'lb' : 'kg';
}

export async function setWeightUnit(unit: WeightUnit) {
  const db = await getDatabase();
  await db.runAsync('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'weight_display_unit', unit);
}

export async function listBodyWeightEntries(): Promise<BodyWeightEntry[]> {
  const db = await getDatabase();
  return db.getAllAsync<BodyWeightEntry>('SELECT id, weight_kg, measured_at, notes FROM body_weight_entries WHERE deleted_at IS NULL ORDER BY measured_at DESC, created_at DESC');
}

export async function addBodyWeightEntry(value: number, unit: WeightUnit, notes = '') {
  if (!Number.isFinite(value) || value <= 0 || value > 1000) throw new Error('Enter a weight greater than zero and below 1,000.');
  const weightKg = toKilograms(value, unit);
  if (weightKg < 1 || weightKg > 500) throw new Error(`Enter a weight between ${unit === 'lb' ? '2.2' : '1'} and ${unit === 'lb' ? '1,102' : '500'} ${unit}.`);
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync('INSERT INTO body_weight_entries (id, weight_kg, measured_at, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', createLocalId(), weightKg, now, notes.trim() || null, now, now);
}

export async function deleteBodyWeightEntry(id: string) {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM body_weight_entries WHERE id = ?', id);
}
