# Delivery Roadmap

Implementation phases below are build order, not separate public releases. The first public v1 includes phases 1–3: offline workouts, nutrition, optional free cloud sync, and local music. Cloud sync follows the offline foundation but must be complete before v1 ships.

## Phase 0: Product and technical foundation

- Confirm name clearance and attribution approach for CC BY-SA artwork.
- Initialize Expo TypeScript app, navigation, design tokens, SQLite migrations, local seed import, and service/repository boundaries.
- Create Supabase project/schema and RLS policies for syncable user rows; build guest-first flow.
- Establish automated unit/integration/device test plans from acceptance criteria.

## Phase 1: Offline workout tracker

- Exercise catalog, detail, offline illustrations, custom exercises.
- Routine builder, active workout, set logging, session history, simple progress metrics.
- Persistent rest timer with notifications, per-level duration overrides, and permission fallback.
- Local export/import backup before cloud sync rollout.

## Phase 2: Nutrition and optional sync

- Offline USDA food catalog, custom food editor, gram-based diary, nutrient snapshots and summaries.
- Profile inputs, versioned TDEE estimate, editable energy and macro targets; weigh-in history remains a later optional addition.
- Optional email/password account, explicit guest-data linking, SQLite outbox, Supabase row-level security schema, tombstones, sync status, and account deletion are implemented behind optional environment configuration.
- Apply the schema and deploy the deletion function using [account sync setup](account-sync-setup.md), then validate authentication, RLS, and multi-device behavior against a provisioned Supabase project before shipping.

## Phase 3: Local music

- File picker/import and app-managed audio storage.
- Library, favorites, playlists, queue, background playback, lock-screen/system controls.
- Validate supported formats and behavior on current iOS and Android versions.

## Phase 4: Paid AI meal estimate

- Select and contract-check provider; measure per-estimate cost, latency, quality, retention and regional processing.
- Implement server-side provider proxy, entitlement and monthly credit ledger, privacy controls, review/edit UI, and subscription restore/manage flows.
- Set prices and monthly allowance from measured costs; keep the product config changeable.

## Phase 5: Video and extensions

- Decide supported local video formats, storage policy, and whether user media metadata syncs.
- Add local video playback to exercise details or workout screen. Consider barcode lookup, wearable integrations, or guided plans only after product feedback.
