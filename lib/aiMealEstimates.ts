import { File } from 'expo-file-system';

import { requireSupabase } from '@/lib/supabase';

export type EstimateNutrient = { key: string; amountPer100g: number; unit: 'kcal' | 'g' | 'mg' };
export type MealEstimateItem = {
  id: string;
  name: string;
  brand: string | null;
  grams: number;
  confidence: 'low' | 'medium' | 'high';
  catalogFoodId: string | null;
  catalogSource: 'usda' | 'ai_estimate';
  nutrients: EstimateNutrient[];
};
export type MealEstimate = {
  id: string;
  provider: string;
  modelVersion: string;
  estimatedAt: string;
  expiresAt: string;
  creditCost: number;
  items: MealEstimateItem[];
};
export type CreditStatus = { entitled: boolean; remaining: number; allowance: number; periodEndsAt: string | null; configured: boolean };

export async function getAICreditStatus(): Promise<CreditStatus> {
  const { data, error } = await requireSupabase().functions.invoke('ai-meal-estimates', { body: { action: 'credits' } });
  if (error) throw error;
  return data as CreditStatus;
}

export async function prepareMealPhoto(uri: string): Promise<{ uri: string; size: number }> {
  const file = new File(uri);
  if (!file.exists) throw new Error('The selected photo is no longer available.');
  const size = file.size ?? 0;
  if (size > 5 * 1024 * 1024) throw new Error('Choose a meal photo smaller than 5 MB.');
  return { uri, size };
}

export async function requestMealEstimate(uri: string, idempotencyKey: string): Promise<MealEstimate> {
  const prepared = await prepareMealPhoto(uri);
  const form = new FormData();
  form.append('action', 'estimate');
  form.append('idempotency_key', idempotencyKey);
  form.append('photo', { uri: prepared.uri, name: 'meal.jpg', type: 'image/jpeg' } as unknown as Blob);
  const { data, error } = await requireSupabase().functions.invoke('ai-meal-estimates', { body: form, headers: { 'x-idempotency-key': idempotencyKey } });
  if (error) throw error;
  return data as MealEstimate;
}

export async function recoverMealEstimate(id: string): Promise<MealEstimate> {
  const { data, error } = await requireSupabase().functions.invoke('ai-meal-estimates', { body: { action: 'recover', estimate_id: id } });
  if (error) throw error;
  return data as MealEstimate;
}

export async function completeMealEstimate(id: string, outcome: 'saved' | 'discarded', foodLogIds?: string[]) {
  const { error } = await requireSupabase().functions.invoke('ai-meal-estimates', { body: { action: 'complete', estimate_id: id, outcome, food_log_ids: foodLogIds ?? [] } });
  if (error) throw error;
}
