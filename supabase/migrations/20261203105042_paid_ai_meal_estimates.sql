-- Phase 4 paid meal-photo estimates. Server-owned rows have no client policies;
-- the mobile publishable key cannot read or grant credits directly.
-- These tables use the exposed `public` schema only so the Edge Function can use
-- PostgREST. RLS has no client policies and all client grants are revoked;
-- service-role is the only application path.

create table if not exists public.subscription_entitlements (
  owner_id uuid not null references auth.users(id) on delete cascade,
  store text not null check (store in ('app_store', 'play_store')),
  product_id text not null,
  status text not null check (status in ('active', 'grace_period', 'billing_retry', 'expired', 'revoked')),
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  store_transaction_reference text,
  last_verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, store, product_id)
);

create table if not exists public.ai_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text unique,
  estimate_id uuid,
  credit_delta integer not null check (credit_delta <> 0),
  reason text not null check (reason in ('monthly_grant', 'estimate_success', 'refund', 'adjustment')),
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.photo_estimates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null unique,
  status text not null check (status in ('processing', 'ready', 'saved', 'discarded', 'expired', 'failed')),
  provider text,
  model_version text,
  result_payload jsonb,
  estimated_at timestamptz,
  reviewed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  credit_cost integer not null default 0 check (credit_cost >= 0),
  confidence_json jsonb,
  raw_image_retained boolean not null default false check (raw_image_retained = false),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.revenuecat_events (
  event_id text primary key,
  owner_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  received_at timestamptz not null default now(),
  payload jsonb not null
);

create index if not exists ai_credit_ledger_owner_period_idx on public.ai_credit_ledger(owner_id, period_start, period_end);
create index if not exists photo_estimates_owner_status_idx on public.photo_estimates(owner_id, status, expires_at);
create index if not exists subscription_entitlements_active_idx on public.subscription_entitlements(owner_id, status, current_period_end);

alter table public.subscription_entitlements enable row level security;
alter table public.ai_credit_ledger enable row level security;
alter table public.photo_estimates enable row level security;
alter table public.revenuecat_events enable row level security;
revoke all on public.subscription_entitlements, public.ai_credit_ledger, public.photo_estimates, public.revenuecat_events from anon, authenticated;

create or replace function public.cleanup_expired_photo_estimates()
returns integer language plpgsql security definer set search_path = public as $$
declare affected integer;
begin
  update public.photo_estimates
  set status = 'expired', result_payload = null, updated_at = now()
  where status in ('processing', 'ready') and expires_at <= now();
  get diagnostics affected = row_count;
  return affected;
end;
$$;

create or replace function public.begin_photo_estimate(p_owner_id uuid, p_idempotency_key text, p_allowance integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ent public.subscription_entitlements%rowtype; existing public.photo_estimates%rowtype; balance integer; in_flight integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));
  perform public.cleanup_expired_photo_estimates();
  select * into ent from public.subscription_entitlements
    where owner_id = p_owner_id and status in ('active', 'grace_period', 'billing_retry') and current_period_end > now()
    order by current_period_end desc limit 1;
  select * into existing from public.photo_estimates where owner_id = p_owner_id and idempotency_key = p_idempotency_key;
  if existing.id is not null then return jsonb_build_object('estimate_id', existing.id, 'status', existing.status, 'remaining', 0, 'period_start', ent.current_period_start, 'period_end', ent.current_period_end); end if;
  if ent.owner_id is null then raise exception using errcode = 'P0001', message = 'paid_entitlement_required'; end if;
  if not exists (select 1 from public.ai_credit_ledger where owner_id = p_owner_id and reason = 'monthly_grant' and period_start = ent.current_period_start) then
    insert into public.ai_credit_ledger(owner_id, idempotency_key, credit_delta, reason, period_start, period_end)
      values (p_owner_id, 'grant:' || ent.current_period_start::text, p_allowance, 'monthly_grant', ent.current_period_start, ent.current_period_end);
  end if;
  select coalesce(sum(credit_delta), 0) into balance from public.ai_credit_ledger where owner_id = p_owner_id and period_start = ent.current_period_start;
  select count(*) into in_flight from public.photo_estimates where owner_id = p_owner_id and status = 'processing' and expires_at > now();
  if balance - in_flight < 1 then raise exception using errcode = 'P0001', message = 'credits_exhausted'; end if;
  insert into public.photo_estimates(owner_id, idempotency_key) values (p_owner_id, p_idempotency_key) returning * into existing;
  return jsonb_build_object('estimate_id', existing.id, 'status', existing.status, 'remaining', balance, 'period_start', ent.current_period_start, 'period_end', ent.current_period_end);
end;
$$;

create or replace function public.complete_photo_estimate(p_owner_id uuid, p_estimate_id uuid, p_provider text, p_model_version text, p_result_payload jsonb, p_estimated_at timestamptz, p_period_start timestamptz, p_period_end timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));
  if not exists (select 1 from public.photo_estimates where id = p_estimate_id and owner_id = p_owner_id and status = 'processing') then
    return false;
  end if;
  insert into public.ai_credit_ledger(owner_id, idempotency_key, estimate_id, credit_delta, reason, period_start, period_end)
    values (p_owner_id, 'debit:' || p_estimate_id::text, p_estimate_id, -1, 'estimate_success', p_period_start, p_period_end)
    on conflict (idempotency_key) do nothing;
  update public.photo_estimates set status = 'ready', provider = p_provider, model_version = p_model_version, estimated_at = p_estimated_at, updated_at = p_estimated_at, credit_cost = 1, result_payload = p_result_payload where id = p_estimate_id and owner_id = p_owner_id;
  return true;
end;
$$;

revoke all on function public.cleanup_expired_photo_estimates() from public, anon, authenticated;
revoke all on function public.begin_photo_estimate(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.complete_photo_estimate(uuid, uuid, text, text, jsonb, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.cleanup_expired_photo_estimates() to service_role;
grant execute on function public.begin_photo_estimate(uuid, text, integer) to service_role;
grant execute on function public.complete_photo_estimate(uuid, uuid, text, text, jsonb, timestamptz, timestamptz, timestamptz) to service_role;
