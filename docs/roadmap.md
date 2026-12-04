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
- Profile inputs, versioned TDEE estimate, editable energy and macro targets, and offline body-weight check-ins stored in kilograms with kg/lb display conversion.
- Optional email/password account, explicit guest-data linking, SQLite outbox, Supabase row-level security schema, tombstones, sync status, and account deletion are implemented behind optional environment configuration.
- Supabase schema and account deletion function are deployed; authentication, RLS, and multi-device behavior have been validated on physical devices. See [account sync setup](account-sync-setup.md).

## Phase 3: Local music

- File picker/import and app-managed audio storage.
- Read common MP3, M4A, FLAC, and WAV metadata with editable title and artist; use a chunked SHA-256 content identity for exact cross-device matching.
- Library, favorites, playlists, queue, background playback, lock-screen/system controls. For signed-in accounts sync portable metadata, favorites, and playlist ordering only; keep audio bytes, local URIs, and playback state local. Unmatched tracks remain visible and can be manually relinked.
- Supported formats and behavior have been validated on the user's physical Android phone and iPad.

## V1 device acceptance

- User reported the physical-device checks pass on Android and iPad, including music, rest alarms, offline use, backup/restore, and account sync (2026-12-03).

## Phase 4: Paid AI meal estimate

- Select and contract-check provider; measure per-estimate cost, latency, quality, retention and regional processing.
- Implemented the local capture/compression/review flow, server endpoint contract, entitlement/credit tables, idempotency, transient result cleanup, and RevenueCat webhook adapter. Before launch, configure a provider and RevenueCat products, run the 30-photo weighed benchmark, and complete sandbox purchase tests on both stores.
- Set prices and monthly allowance from measured costs; keep the product config changeable.
- Setup and launch runbook: `docs/paid-photo-setup.md`.

## Phase 5: Video and extensions

- Decide supported local video formats, storage policy, and whether user media metadata syncs.
- Add local video playback to exercise details or workout screen. Consider barcode lookup, wearable integrations, or guided plans only after product feedback.
