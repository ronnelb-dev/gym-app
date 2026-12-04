create table if not exists public.body_weight_entries (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  weight_kg double precision not null check (weight_kg > 0 and weight_kg < 1000),
  measured_at timestamptz not null,
  notes text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id)
);

create index if not exists body_weight_entries_owner_measured_idx
  on public.body_weight_entries(owner_id, measured_at desc, id);

alter table public.user_settings drop constraint if exists user_settings_key_check;
alter table public.user_settings add constraint user_settings_key_check
  check (key in ('default_rest_seconds', 'auto_start_rest', 'weight_display_unit'));

alter table public.sync_tombstones drop constraint if exists sync_tombstones_entity_type_check;
alter table public.sync_tombstones add constraint sync_tombstones_entity_type_check
  check (entity_type in (
    'routines', 'exercises', 'routine_exercises', 'workout_sessions', 'workout_exercises',
    'set_entries', 'nutrition_profile', 'body_weight_entries', 'foods', 'food_logs',
    'nutrition_goals', 'user_settings', 'catalog_food_favorites'
  ));

alter table public.body_weight_entries enable row level security;
grant select, insert, update, delete on public.body_weight_entries to authenticated;
create policy owner_select on public.body_weight_entries for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy owner_insert on public.body_weight_entries for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy owner_update on public.body_weight_entries for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy owner_delete on public.body_weight_entries for delete to authenticated
  using ((select auth.uid()) = owner_id);
