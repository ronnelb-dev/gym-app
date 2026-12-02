create table if not exists public.routines (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  rest_override_seconds integer,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  notes text,
  archived_at timestamptz,
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table if not exists public.exercises (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  source_key text,
  name text not null,
  description text,
  primary_muscles_json text not null default '[]',
  secondary_muscles_json text not null default '[]',
  equipment_json text not null default '[]',
  movement_category text,
  rest_seconds_override integer,
  attribution text,
  license_id text,
  is_custom boolean not null default true check (is_custom),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table if not exists public.routine_exercises (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  routine_id uuid not null,
  exercise_slug text not null,
  exercise_name text not null,
  position integer not null,
  exercise_id uuid,
  target_sets integer,
  target_reps_min integer,
  target_reps_max integer,
  rest_override_seconds integer,
  notes text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  foreign key (routine_id, owner_id) references public.routines(id, owner_id) on delete cascade,
  foreign key (exercise_id, owner_id) references public.exercises(id, owner_id) on delete set null (exercise_id)
);

create table if not exists public.workout_sessions (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  routine_id uuid,
  status text not null check (status in ('active', 'completed', 'discarded')),
  started_at timestamptz not null,
  ended_at timestamptz,
  notes text,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id),
  foreign key (routine_id, owner_id) references public.routines(id, owner_id) on delete set null (routine_id)
);

create table if not exists public.workout_exercises (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  exercise_slug text not null,
  exercise_name_snapshot text not null,
  rest_override_seconds integer,
  position integer not null,
  created_at timestamptz not null,
  exercise_id uuid,
  routine_rest_override_seconds integer,
  notes text,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id),
  foreign key (session_id, owner_id) references public.workout_sessions(id, owner_id) on delete cascade,
  foreign key (exercise_id, owner_id) references public.exercises(id, owner_id) on delete set null (exercise_id)
);

create table if not exists public.set_entries (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  workout_exercise_id uuid not null,
  set_index integer not null,
  set_type text not null check (set_type in ('warmup', 'working', 'drop', 'other')),
  reps integer,
  load_kg double precision,
  rpe double precision,
  duration_seconds integer,
  distance_meters double precision,
  is_completed boolean not null default false,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  foreign key (workout_exercise_id, owner_id) references public.workout_exercises(id, owner_id) on delete cascade
);

create table if not exists public.nutrition_profile (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  age_years integer,
  formula_factor text check (formula_factor in ('male', 'female') or formula_factor is null),
  height_cm double precision,
  weight_kg double precision,
  activity_level text check (activity_level in ('sedentary', 'light', 'moderate', 'high', 'very_high') or activity_level is null),
  weight_unit text not null check (weight_unit in ('kg', 'lb')),
  height_unit text not null check (height_unit in ('cm', 'ft_in')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (id, owner_id)
);

create table if not exists public.foods (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source = 'custom'),
  source_food_id text,
  name text not null,
  brand text,
  serving_description text,
  is_custom boolean not null default true check (is_custom),
  is_favorite boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table if not exists public.food_nutrients (
  food_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  nutrient_key text not null,
  amount_per_100g_scaled bigint not null check (amount_per_100g_scaled >= 0),
  unit text not null check (unit in ('kcal', 'g', 'mg')),
  source_label text,
  primary key (food_id, nutrient_key),
  foreign key (food_id, owner_id) references public.foods(id, owner_id) on delete cascade
);

create table if not exists public.food_logs (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  food_id text,
  food_name_snapshot text not null,
  brand_snapshot text,
  consumed_grams double precision not null check (consumed_grams > 0),
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack', 'other')),
  consumed_at timestamptz not null,
  local_date date not null,
  notes text,
  source_kind text not null check (source_kind in ('manual', 'photo_estimate')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table if not exists public.food_log_nutrients (
  food_log_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  nutrient_key text not null,
  amount_scaled bigint not null check (amount_scaled >= 0),
  unit text not null check (unit in ('kcal', 'g', 'mg')),
  primary key (food_log_id, nutrient_key),
  foreign key (food_log_id, owner_id) references public.food_logs(id, owner_id) on delete cascade
);

create table if not exists public.nutrition_goals (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  goal_type text not null check (goal_type in ('maintenance', 'deficit', 'surplus', 'custom')),
  daily_energy_target_kcal double precision not null check (daily_energy_target_kcal > 0),
  macro_mode text not null check (macro_mode in ('percentage_split', 'manual_grams')),
  protein_target_g double precision not null check (protein_target_g >= 0),
  carbohydrate_target_g double precision not null check (carbohydrate_target_g >= 0),
  fat_target_g double precision not null check (fat_target_g >= 0),
  protein_percent double precision,
  carbohydrate_percent double precision,
  fat_percent double precision,
  starts_on date not null,
  ends_on date,
  source text not null check (source in ('tdee_estimate', 'manual')),
  calculation_inputs_json text,
  formula_version text,
  activity_factor_version text,
  estimated_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id),
  check (
    macro_mode = 'manual_grams'
    or (protein_percent is not null and carbohydrate_percent is not null and fat_percent is not null
      and abs(protein_percent + carbohydrate_percent + fat_percent - 100) < 0.000001)
  )
);

create table if not exists public.user_settings (
  owner_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (key in ('default_rest_seconds', 'auto_start_rest')),
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);

create table if not exists public.catalog_food_favorites (
  owner_id uuid not null references auth.users(id) on delete cascade,
  food_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, food_id)
);

create table if not exists public.sync_tombstones (
  owner_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in (
    'routines', 'exercises', 'routine_exercises', 'workout_sessions', 'workout_exercises',
    'set_entries', 'nutrition_profile', 'foods', 'food_logs', 'nutrition_goals',
    'user_settings', 'catalog_food_favorites'
  )),
  entity_id text not null,
  deleted_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (owner_id, entity_type, entity_id)
);

create index if not exists routines_owner_updated_idx on public.routines(owner_id, updated_at, id);
create index if not exists routine_exercises_owner_updated_idx on public.routine_exercises(owner_id, updated_at, id);
create index if not exists workout_sessions_owner_updated_idx on public.workout_sessions(owner_id, updated_at, id);
create index if not exists workout_exercises_owner_updated_idx on public.workout_exercises(owner_id, updated_at, id);
create index if not exists set_entries_owner_updated_idx on public.set_entries(owner_id, updated_at, id);
create index if not exists exercises_owner_updated_idx on public.exercises(owner_id, updated_at, id);
create index if not exists nutrition_profile_owner_updated_idx on public.nutrition_profile(owner_id, updated_at, id);
create index if not exists foods_owner_updated_idx on public.foods(owner_id, updated_at, id);
create index if not exists food_logs_owner_updated_idx on public.food_logs(owner_id, updated_at, id);
create index if not exists nutrition_goals_owner_updated_idx on public.nutrition_goals(owner_id, updated_at, id);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'routines', 'exercises', 'routine_exercises', 'workout_sessions', 'workout_exercises',
    'set_entries', 'nutrition_profile', 'foods', 'food_nutrients', 'food_logs',
    'food_log_nutrients', 'nutrition_goals', 'user_settings', 'catalog_food_favorites', 'sync_tombstones'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('create policy owner_select on public.%I for select to authenticated using ((select auth.uid()) = owner_id)', table_name);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select auth.uid()) = owner_id)', table_name);
    execute format('create policy owner_update on public.%I for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', table_name);
    execute format('create policy owner_delete on public.%I for delete to authenticated using ((select auth.uid()) = owner_id)', table_name);
  end loop;
end $$;
