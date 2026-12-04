create table if not exists public.music_tracks (
  id text primary key check (id ~ '^sha256:[0-9a-f]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  artist text not null,
  album text,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  is_favorite boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table if not exists public.music_playlists (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table if not exists public.music_playlist_tracks (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  playlist_id text not null,
  track_id text not null,
  position integer not null check (position >= 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (playlist_id, track_id),
  foreign key (playlist_id, owner_id) references public.music_playlists(id, owner_id) on delete cascade,
  foreign key (track_id, owner_id) references public.music_tracks(id, owner_id) on delete cascade
);

create index if not exists music_tracks_owner_updated_idx
  on public.music_tracks(owner_id, updated_at, id);
create index if not exists music_playlists_owner_updated_idx
  on public.music_playlists(owner_id, updated_at, id);
create index if not exists music_playlist_tracks_owner_updated_idx
  on public.music_playlist_tracks(owner_id, updated_at, id);
create index if not exists music_playlist_tracks_order_idx
  on public.music_playlist_tracks(owner_id, playlist_id, position) where deleted_at is null;

alter table public.sync_tombstones drop constraint if exists sync_tombstones_entity_type_check;
alter table public.sync_tombstones add constraint sync_tombstones_entity_type_check
  check (entity_type in (
    'routines', 'exercises', 'routine_exercises', 'workout_sessions', 'workout_exercises',
    'set_entries', 'nutrition_profile', 'body_weight_entries', 'music_tracks',
    'music_playlists', 'music_playlist_tracks', 'foods', 'food_logs', 'nutrition_goals',
    'user_settings', 'catalog_food_favorites'
  ));

do $$
declare
  table_name text;
begin
  foreach table_name in array array['music_tracks', 'music_playlists', 'music_playlist_tracks'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('create policy owner_select on public.%I for select to authenticated using ((select auth.uid()) = owner_id)', table_name);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select auth.uid()) = owner_id)', table_name);
    execute format('create policy owner_update on public.%I for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', table_name);
    execute format('create policy owner_delete on public.%I for delete to authenticated using ((select auth.uid()) = owner_id)', table_name);
  end loop;
end $$;
