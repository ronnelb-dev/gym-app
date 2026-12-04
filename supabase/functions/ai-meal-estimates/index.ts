import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Nutrient = { key: string; amountPer100g: number; unit: 'kcal' | 'g' | 'mg' };
type Item = { id: string; name: string; brand: string | null; grams: number; confidence: 'low' | 'medium' | 'high'; catalogFoodId: string | null; catalogSource: 'usda' | 'ai_estimate'; nutrients: Nutrient[] };

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!;
const admin = createClient(supabaseUrl, serviceKey);
const allowance = Math.max(1, Number(Deno.env.get('AI_MONTHLY_ALLOWANCE') ?? 10));
const provider = Deno.env.get('AI_MEAL_PROVIDER') ?? '';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function bearer(req: Request) { const value = req.headers.get('authorization') ?? ''; return value.startsWith('Bearer ') ? value.slice(7) : ''; }
async function userId(req: Request) {
  const token = bearer(req);
  if (!token) throw new Error('Sign in required.');
  const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new Error('Sign in required.');
  return data.user.id;
}

function cleanItems(value: unknown): Item[] {
  if (!Array.isArray(value)) throw new Error('Provider returned no food items.');
  return value.slice(0, 12).map((raw, index): Item => {
    const item = raw as Record<string, unknown>;
    const grams = Number(item.grams);
    const nutrients = Array.isArray(item.nutrients) ? item.nutrients : [];
    if (typeof item.name !== 'string' || !Number.isFinite(grams) || grams <= 0 || grams > 10000) throw new Error('Provider returned an invalid food item.');
    return { id: typeof item.id === 'string' ? item.id : `item-${index + 1}`, name: item.name.trim().slice(0, 120), brand: typeof item.brand === 'string' ? item.brand.slice(0, 120) : null, grams, confidence: item.confidence === 'high' || item.confidence === 'medium' ? item.confidence : 'low', catalogFoodId: typeof item.catalogFoodId === 'string' ? item.catalogFoodId : null, catalogSource: item.catalogSource === 'usda' ? 'usda' : 'ai_estimate', nutrients: nutrients.slice(0, 24).map((n) => ({ key: String((n as Record<string, unknown>).key), amountPer100g: Math.max(0, Number((n as Record<string, unknown>).amountPer100g)), unit: (['kcal', 'g', 'mg'] as const).includes((n as Record<string, unknown>).unit as 'kcal' | 'g' | 'mg') ? (n as Record<string, unknown>).unit as 'kcal' | 'g' | 'mg' : 'g' })).filter((n) => Number.isFinite(n.amountPer100g)) };
  }).filter((item) => item.nutrients.length > 0);
}

async function providerEstimate(bytes: Uint8Array, mimeType: string): Promise<{ items: Item[]; provider: string; modelVersion: string }> {
  const prompt = 'Identify each visible food item and estimate edible grams. Return JSON only: {"items":[{"id":"item-1","name":"string","brand":null,"grams":100,"confidence":"low|medium|high","catalogFoodId":null,"catalogSource":"ai_estimate","nutrients":[{"key":"energy_kcal","amountPer100g":0,"unit":"kcal"},{"key":"protein_g","amountPer100g":0,"unit":"g"},{"key":"carbohydrate_g","amountPer100g":0,"unit":"g"},{"key":"fat_g","amountPer100g":0,"unit":"g"}]}]}. Nutrients are per 100g. Do not claim certainty.';
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  const base64 = btoa(binary);
  let content: string;
  let modelVersion: string;
  if (provider === 'gemini') {
    const key = Deno.env.get('GEMINI_API_KEY'); if (!key) throw new Error('provider_not_configured');
    modelVersion = Deno.env.get('GEMINI_MODEL') ?? 'gemini-2.5-flash';
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelVersion}:generateContent?key=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64 } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } }) });
    if (!response.ok) throw new Error('provider_failed');
    const body = await response.json(); content = body.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  } else if (provider === 'openai') {
    const key = Deno.env.get('OPENAI_API_KEY'); if (!key) throw new Error('provider_not_configured');
    modelVersion = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4.1-mini';
    const response = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: modelVersion, input: [{ role: 'user', content: [{ type: 'input_text', text: prompt }, { type: 'input_image', image_url: `data:${mimeType};base64,${base64}` }] }] }) });
    if (!response.ok) throw new Error('provider_failed');
    const body = await response.json(); content = body.output_text ?? body.output?.flatMap((o: { content?: { text?: string }[] }) => o.content ?? []).map((p: { text?: string }) => p.text ?? '').join('') ?? '';
  } else throw new Error('provider_not_configured');
  const parsed = JSON.parse(content.replace(/^```json\s*|\s*```$/g, '').trim());
  return { items: cleanItems(parsed.items), provider: provider || 'openai', modelVersion };
}

async function credits(ownerId: string) {
  await admin.rpc('cleanup_expired_photo_estimates');
  const { data: entitlement } = await admin.from('subscription_entitlements').select('status,current_period_start,current_period_end').eq('owner_id', ownerId).in('status', ['active', 'grace_period', 'billing_retry']).gt('current_period_end', new Date().toISOString()).order('current_period_end', { ascending: false }).limit(1).maybeSingle();
  const { data: ledger } = entitlement ? await admin.from('ai_credit_ledger').select('credit_delta').eq('owner_id', ownerId).eq('period_start', entitlement.current_period_start) : { data: [] };
  const remaining = (ledger ?? []).reduce((sum, row) => sum + Number(row.credit_delta), 0);
  return { entitled: Boolean(entitlement), remaining: Math.max(0, remaining), allowance, periodEndsAt: entitlement?.current_period_end ?? null, configured: Boolean(provider && (provider === 'gemini' ? Deno.env.get('GEMINI_API_KEY') : Deno.env.get('OPENAI_API_KEY'))) };
}

Deno.serve(async (req) => {
  try {
    const ownerId = await userId(req);
    const contentType = req.headers.get('content-type') ?? '';
    const body = contentType.includes('multipart/form-data') ? await req.formData() : await req.json();
    const action = body instanceof FormData ? String(body.get('action') ?? 'estimate') : String(body.action ?? 'credits');
    if (action === 'credits') return json(await credits(ownerId));
    if (action === 'recover') {
      await admin.rpc('cleanup_expired_photo_estimates');
      const { data, error } = await admin.from('photo_estimates').select('id,provider,model_version,estimated_at,expires_at,credit_cost,result_payload').eq('owner_id', ownerId).eq('id', String(body.estimate_id)).eq('status', 'ready').gt('expires_at', new Date().toISOString()).maybeSingle();
      if (error || !data) return json({ error: 'estimate_not_found' }, 404);
      return json({ id: data.id, provider: data.provider, modelVersion: data.model_version, estimatedAt: data.estimated_at, expiresAt: data.expires_at, creditCost: data.credit_cost, ...(data.result_payload as object) });
    }
    if (action === 'complete') {
      const id = String(body.estimate_id); const outcome = body.outcome === 'saved' ? 'saved' : 'discarded';
      await admin.from('photo_estimates').update({ status: outcome, result_payload: null, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('owner_id', ownerId).eq('id', id);
      return json({ ok: true });
    }
    if (action !== 'estimate' || !(body instanceof FormData)) return json({ error: 'invalid_request' }, 400);
    const photo = body.get('photo'); if (!(photo instanceof File)) return json({ error: 'photo_required' }, 400);
    if (photo.size <= 0 || photo.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) return json({ error: 'invalid_photo' }, 400);
    if (!provider) return json({ error: 'provider_not_configured' }, 503);
    const idem = req.headers.get('x-idempotency-key') ?? String(body.get('idempotency_key') ?? '');
    if (!/^[A-Za-z0-9_-]{16,120}$/.test(idem)) return json({ error: 'invalid_idempotency_key' }, 400);
    const { data: started, error: startError } = await admin.rpc('begin_photo_estimate', { p_owner_id: ownerId, p_idempotency_key: idem, p_allowance: allowance });
    if (startError) return json({ error: startError.message.includes('credits_exhausted') ? 'credits_exhausted' : startError.message.includes('paid_entitlement_required') ? 'paid_entitlement_required' : 'estimate_unavailable' }, 402);
    if (started.status === 'ready') {
      const { data } = await admin.from('photo_estimates').select('*').eq('id', started.estimate_id).single();
      return json({ id: data.id, provider: data.provider, modelVersion: data.model_version, estimatedAt: data.estimated_at, expiresAt: data.expires_at, creditCost: data.credit_cost, ...(data.result_payload as object) });
    }
    if (started.status === 'processing') return json({ error: 'estimate_in_progress', estimate_id: started.estimate_id }, 409);
    if (['saved', 'discarded', 'expired'].includes(started.status)) return json({ error: 'estimate_already_completed' }, 409);
    let result: { items: Item[]; provider: string; modelVersion: string };
    try {
      result = await providerEstimate(new Uint8Array(await photo.arrayBuffer()), photo.type);
    } catch (providerError) {
      await admin.from('photo_estimates').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', started.estimate_id).eq('owner_id', ownerId);
      throw providerError;
    }
    const now = new Date().toISOString();
    const { data: completed, error: completionError } = await admin.rpc('complete_photo_estimate', { p_owner_id: ownerId, p_estimate_id: started.estimate_id, p_provider: result.provider, p_model_version: result.modelVersion, p_result_payload: { items: result.items }, p_estimated_at: now, p_period_start: started.period_start, p_period_end: started.period_end });
    if (completionError || completed !== true) throw new Error('estimate_completion_failed');
    return json({ id: started.estimate_id, provider: result.provider, modelVersion: result.modelVersion, estimatedAt: now, expiresAt: new Date(Date.now() + 86400000).toISOString(), creditCost: 1, items: result.items });
  } catch (error) {
    console.error('ai-meal-estimates failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: error instanceof Error ? error.message : 'estimate_failed' }, 500);
  }
});
