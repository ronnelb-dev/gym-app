import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261203105042_paid_ai_meal_estimates.sql', import.meta.url), 'utf8');
const edge = await readFile(new URL('../supabase/functions/ai-meal-estimates/index.ts', import.meta.url), 'utf8');

test('paid meal estimate schema is server owned and transient', () => {
  assert.match(migration, /alter table public\.photo_estimates enable row level security/);
  assert.match(migration, /revoke all on public\.subscription_entitlements, public\.ai_credit_ledger, public\.photo_estimates, public\.revenuecat_events from anon, authenticated/);
  assert.match(migration, /expires_at[^\n]*24 hours/);
  assert.match(migration, /raw_image_retained boolean not null default false check \(raw_image_retained = false\)/);
  assert.match(migration, /complete_photo_estimate/);
});

test('edge contract validates image size, type, and idempotency before provider work', () => {
  assert.match(edge, /photo\.size > 5 \* 1024 \* 1024/);
  assert.match(edge, /\['image\/jpeg', 'image\/png', 'image\/webp'\]/);
  assert.match(edge, /invalid_idempotency_key/);
  assert.match(edge, /complete_photo_estimate/);
  assert.match(edge, /result_payload: null/);
});
