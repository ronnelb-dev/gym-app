-- Content hashes are shared by users who import the same bytes, so identities
-- must be unique within an account rather than globally across the project.
alter table public.music_tracks drop constraint music_tracks_pkey;
alter table public.music_tracks add primary key (owner_id, id);

alter table public.music_playlists drop constraint music_playlists_pkey;
alter table public.music_playlists add primary key (owner_id, id);

alter table public.music_playlist_tracks
  drop constraint music_playlist_tracks_pkey,
  drop constraint music_playlist_tracks_playlist_id_track_id_key;
alter table public.music_playlist_tracks add primary key (owner_id, id);
alter table public.music_playlist_tracks add constraint music_playlist_tracks_owner_playlist_track_key
  unique (owner_id, playlist_id, track_id);
