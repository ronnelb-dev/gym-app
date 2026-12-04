import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!);
const secret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET') ?? '';

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });
  try {
    const payload = await req.json() as { event?: Record<string, unknown> };
    const event = payload.event ?? {};
    const eventId = String(event.id ?? '');
    if (!eventId) return new Response('Missing event id', { status: 400 });
    const ownerId = String(event.app_user_id ?? '');
    const type = String(event.type ?? '');
    const { data: existing } = await supabase.from('revenuecat_events').select('event_id').eq('event_id', eventId).maybeSingle();
    if (existing) return Response.json({ ok: true, duplicate: true });
    const store = String(event.store ?? '').toLowerCase() === 'play_store' ? 'play_store' : 'app_store';
    const productId = String(event.product_id ?? event.product_identifier ?? 'unknown');
    const status = ['CANCELLATION', 'EXPIRATION', 'REFUND'].includes(type) ? (type === 'EXPIRATION' ? 'expired' : 'revoked') : ['BILLING_ISSUE'].includes(type) ? 'billing_retry' : 'active';
    const startMs = Number(event.period_start_ms ?? event.purchased_at_ms ?? Date.now());
    const endMs = Number(event.expiration_at_ms ?? Date.now());
    if (ownerId && /^[0-9a-f-]{36}$/i.test(ownerId) && !['TRANSFER', 'TEST'].includes(type)) {
      await supabase.from('subscription_entitlements').upsert({ owner_id: ownerId, store, product_id: productId, status, current_period_start: new Date(startMs).toISOString(), current_period_end: new Date(endMs).toISOString(), store_transaction_reference: String(event.transaction_id ?? event.original_transaction_id ?? ''), last_verified_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'owner_id,store,product_id' });
    }
    const { error } = await supabase.from('revenuecat_events').insert({ event_id: eventId, owner_id: /^[0-9a-f-]{36}$/i.test(ownerId) ? ownerId : null, event_type: type, payload });
    if (error && error.code !== '23505') throw error;
    return Response.json({ ok: true });
  } catch (error) { console.error('revenuecat webhook failed', error instanceof Error ? error.message : 'unknown'); return Response.json({ error: 'webhook_failed' }, { status: 500 }); }
});
