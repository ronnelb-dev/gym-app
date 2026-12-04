# Data Schema

## Principles

- Use UUID primary keys generated on the device so records can be created offline and later synced without ID remapping.
- Store timestamps as UTC ISO-8601 / epoch milliseconds and retain a local date key for daily food summaries.
- Keep canonical catalog data separate from user-owned data.
- Store loads in kilograms internally and heights in centimeters; convert at the presentation boundary.
- Store nutrients as fixed-point integers at 1,000,000 units per kcal, gram, or milligram. Snapshot nutrient totals onto each food log and convert at the repository boundary.
- Use `created_at`, `updated_at`, and `deleted_at` on syncable user data. A non-null `deleted_at` is a tombstone until every device has acknowledged it.
- SQLite is the local runtime schema. Supabase Postgres mirrors syncable user-owned entities with `owner_id` and row-level security.

## Local SQLite tables

### `nutrition_profile`

One local nutrition profile per installation until an account is linked. Workout defaults stay in `app_settings`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | TEXT PK | Stable local UUID. |
| `owner_id` | TEXT NULL | Supabase auth user ID after linking. |
| `display_name` | TEXT NULL | Optional. |
| `age_years` | INTEGER NULL | User-entered age for TDEE; avoid collecting full birth date for this feature. |
| `formula_factor` | TEXT NULL | `male`, `female`, or null; user-selected calculator factor, not a gender identity field. |
| `height_cm` | REAL NULL | Current height. |
| `weight_kg` | REAL NULL | Latest weight used for TDEE; historical measurements live in `body_weight_entries`. |
| `activity_level` | TEXT NULL | Enum: sedentary, light, moderate, high, very_high. |
| `weight_unit` | TEXT | `kg` or `lb`; default `kg`. |
| `height_unit` | TEXT | `cm` or `ft_in`; default `cm`. |
| `created_at`, `updated_at` | TEXT | UTC timestamps. |

### Exercise and routine catalog

#### `exercises`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | TEXT PK | UUID for custom entries; stable source ID for imported catalog where possible. |
| `source_key` | TEXT NULL | External catalog key. |
| `owner_id` | TEXT NULL | Null for bundled catalog; set for custom exercises. |
| `name` | TEXT | Display name. |
| `description` | TEXT NULL | Instructions. |
| `primary_muscles_json` | TEXT | JSON array. |
| `secondary_muscles_json` | TEXT | JSON array. |
| `equipment_json` | TEXT | JSON array. |
| `movement_category` | TEXT NULL | Push, pull, hinge, squat, carry, core, other. |
| `rest_seconds_override` | INTEGER NULL | Optional per-exercise default. |
| `attribution` | TEXT NULL | Creator/source credit. |
| `license_id` | TEXT NULL | e.g. CC BY-SA 4.0 for artwork source. |
| `is_custom` | INTEGER | Boolean. |
| sync timestamps | TEXT | Only user-owned/custom rows sync. |

#### `exercise_media`

`id` PK, `exercise_id` FK, `sequence_index`, `local_asset_key`, `media_type`, `attribution`, `license_id`. Seed three illustration frames per source exercise when present. Bundle catalog media locally; custom media remains on-device unless the user explicitly opts to sync it.

#### `routines`

`id` PK, `owner_id`, `name`, `notes`, `rest_seconds_override` nullable, `archived_at`, timestamps, `deleted_at`.

#### `routine_exercises`

`id` PK, `routine_id` FK, `exercise_id` FK, `position`, `target_sets` nullable, `target_reps_min` nullable, `target_reps_max` nullable, `rest_seconds_override` nullable, `notes`, timestamps, `deleted_at`.

### Workout records

#### `workout_sessions`

`id` PK, `owner_id`, `routine_id` nullable, `name`, `status` (`active`, `completed`, `discarded`), `started_at`, `ended_at` nullable, `notes`, timestamps, `deleted_at`.

#### `workout_exercises`

`id` PK, `session_id` FK, `exercise_id` nullable, `exercise_name_snapshot`, `position`, `notes`, `started_at`, `completed_at` nullable, timestamps, `deleted_at`. Snapshot name preserves readable history if an exercise is later removed.

#### `set_entries`

`id` PK, `workout_exercise_id` FK, `set_index`, `set_type` (`warmup`, `working`, `drop`, `other`), `reps` nullable, `load_kg` nullable, `rpe` nullable, `duration_seconds` nullable, `distance_meters` nullable, `is_completed`, `completed_at` nullable, `notes`, timestamps, `deleted_at`.

#### `active_rest_timer`

Device-local singleton: `id`, `session_id`, `set_entry_id`, `status` (`running`, `paused`, `finished`, `skipped`), `duration_seconds`, `end_at_utc` nullable, `paused_remaining_seconds` nullable, `notification_id` nullable, `updated_at`. Never sync the active countdown between devices.

### Food and goals

#### `foods`

`id` PK, `owner_id` nullable, `source` (`usda`, `custom`), `source_food_id` nullable, `name`, `brand` nullable, `serving_description` nullable, `is_custom`, `is_favorite`, timestamps, `deleted_at`. Bundled IDs use `usda-<fdcId>` and are seeded idempotently from the catalog release.

#### `food_nutrients`

`food_id` FK, `nutrient_key`, `amount_per_100g_scaled` INTEGER, `unit`, `source_label` nullable. Composite PK: (`food_id`, `nutrient_key`). Divide scaled amounts by 1,000,000 at the repository boundary. Seed energy_kcal, protein_g, carbohydrate_g, fat_g, fiber_g, sugar_g, sodium_mg, saturated_fat_g, cholesterol_mg, calcium_mg, iron_mg, magnesium_mg, phosphorus_mg, potassium_mg, zinc_mg, vitamin_c_mg, and caffeine_mg when available.

#### `food_logs`

`id` PK, `owner_id`, `food_id` nullable, `food_name_snapshot`, `brand_snapshot` nullable, `consumed_grams`, `meal_type` (`breakfast`, `lunch`, `dinner`, `snack`, `other`), `consumed_at`, `local_date`, `notes`, `source_kind` (`manual`, future `photo_estimate`), timestamps, `deleted_at`.

#### `food_log_nutrients`

`food_log_id` FK, `nutrient_key`, `amount_scaled` INTEGER, `unit`; composite PK (`food_log_id`, `nutrient_key`). Snapshot totals for the logged grams. Same-food edits rescale the existing snapshot so catalog edits do not rewrite history.

#### `body_weight_entries`

`id` PK, `owner_id`, `weight_kg`, `measured_at`, `notes` nullable, timestamps, `deleted_at`.

#### `nutrition_goals`

`id` PK, `owner_id`, `goal_type` (`maintenance`, `deficit`, `surplus`, `custom`), `daily_energy_target_kcal`, `macro_mode` (`percentage_split`, `manual_grams`), `protein_target_g`, `carbohydrate_target_g`, `fat_target_g`, `protein_percent`, `carbohydrate_percent`, `fat_percent`, `starts_on`, `ends_on` nullable, `source` (`tdee_estimate`, `manual`), `calculation_inputs_json` nullable, `formula_version` nullable, `activity_factor_version` nullable, `estimated_at` nullable, timestamps, `deleted_at`.

### Audio

#### `music_tracks`

Account-owned portable metadata: composite primary key (`owner_id`, `id`), where `id` is the exact file content key `sha256:<hex>`, plus `title`, `artist`, `album`, `duration_ms`, `is_favorite`, timestamps, and `deleted_at`. A legacy track whose file cannot be hashed remains local and is excluded from account sync until it is imported again. Metadata edits and favorites sync for signed-in accounts.

#### `music_playlists` and `music_playlist_tracks`

`music_playlists`: `id`, `owner_id`, `name`, timestamps, and `deleted_at`. `music_playlist_tracks`: stable row `id` (`playlist_id:track_id`), `owner_id`, `playlist_id`, `track_id` (the content hash), `position`, timestamps, and `deleted_at`. Playlist names, ordering, and track references sync for signed-in accounts. If another device has not imported the exact same file bytes, the track remains visible as unavailable; re-importing the same bytes matches automatically. A user can manually relink a different local copy. Guest music remains local.

#### `music_local_files`

Device-local only: `track_id` (content hash) and `local_file_uri`. Never upload audio bytes, local paths, or playback state. Imported media stays in app-managed storage. Metadata tag extraction supports MP3, M4A, FLAC, and WAV where tags are present; title and artist remain editable.

### Future AI and sync metadata

#### `photo_estimates` (server-owned, paid feature)

`id`, `owner_id`, `idempotency_key` unique, `status` (`processing`, `ready`, `saved`, `discarded`, `expired`, `failed`), `provider`, `model_version`, `result_payload` nullable, `estimated_at`, `reviewed_at`, `expires_at` (24 hours), `credit_cost`, `confidence_json`, `raw_image_retained` (always false), timestamps. The payload is cleared on save, discard, or expiry. Never store a raw image path or binary. RLS has no client policies; only the authenticated Edge Function service role accesses these rows.

#### `subscription_entitlements` (server-owned)

`owner_id`, `product_id`, `status`, `store` (`app_store`, `play_store`), `current_period_start`, `current_period_end`, `store_transaction_reference`, `last_verified_at`, `updated_at`. Backend/store verification is authoritative; the mobile client may cache entitlement for presentation but cannot grant itself access.

#### `ai_credit_ledger` (server-owned)

`id` PK, `owner_id`, `idempotency_key` unique, `estimate_id` nullable, `credit_delta`, `reason` (`monthly_grant`, `estimate_success`, `refund`, `adjustment`), `period_start`, `period_end`, `created_at`. Derive balance from ledger or maintain a transactionally updated balance; never trust a client-supplied remaining-credit count.

#### `sync_queue`

`id`, `entity_type`, `entity_id`, `operation`, `payload_version`, `queued_at`, `attempt_count`, `last_error_code` nullable. Store retryable metadata; avoid duplicating sensitive payloads when row data can be read from SQLite.

#### `sync_state`

`entity_type`, `last_successful_cursor`, `last_successful_sync_at`, `device_id`; one row per synced collection/device.

## Indexes and constraints

- Index `workout_sessions(started_at)`, `workout_exercises(session_id, position)`, `set_entries(workout_exercise_id, set_index)`, `food_logs(local_date, consumed_at)`, `food_logs(food_id)`, `body_weight_entries(measured_at)`, and `routine_exercises(routine_id, position)`.
- Unique source key for bundled catalog exercises; unique (`food_id`, `nutrient_key`) and (`food_log_id`, `nutrient_key`).
- Validate positive duration/amounts; allow zero load for bodyweight-only sets, but never negative load, reps, grams, or energy.
- Enable SQLite foreign keys. Use transactional migrations and seed versioning.

## Remote schema and sync

- Mirror syncable user-owned rows in Supabase Postgres with UUID IDs and `owner_id` referencing the authenticated user.
- Enable row-level security on every user table. Policies restrict select/insert/update/delete to rows where `owner_id = auth.uid()`.
- Bundled exercise and USDA food data are versioned public catalog data, not copied to user tables. Custom rows and logs are user-owned.
- Sync via a local outbox and idempotent upserts. Use per-row `updated_at` and server `updated_at`; tombstones propagate deletions. For concurrently edited scalar records, newest `updated_at` wins; append-only workout sets and food log entries remain separate rows.
- Exercise media bytes, audio files, raw meal photos, local file URIs, playback state, and active timer state are excluded from cloud sync. Portable music metadata, favorites, and playlists sync only for signed-in accounts; audio content is matched by exact SHA-256 file identity.
- Meal photo estimates are not part of ordinary sync. The server keeps a reviewed-result payload for at most 24 hours for recovery, then clears it; saved food logs contain nutrient snapshots only. Monthly allowance and period boundaries come from RevenueCat webhooks. Unused units reset at the next period while this policy is reviewed against store rules; no credit packs are sold.

## Local backup format

- Export a versioned JSON envelope (`format: kinetrek-local-backup`, `version: 2`) containing routines, workout history, custom exercises and foods, nutrition profile, body-weight entries, food diary snapshots, nutrition goals, favorite IDs for bundled foods, and workout defaults including weight display unit. Version 1 remains importable.
- Omit `owner_id`, bundled exercise/USDA catalog rows and nutrients, catalog seed-version settings, active rest timer state, notification identifiers, credentials, and device file URIs.
- Preserve record IDs, tombstones, timestamps, and nutrient snapshots so restored history remains stable and does not duplicate on repeated restore. Music files, metadata, playlists, local URIs, and playback state remain outside portable backups.
- Parse and validate the full file before prompting for replacement. Apply replacement in one SQLite transaction; rollback on any schema or foreign-key error.
