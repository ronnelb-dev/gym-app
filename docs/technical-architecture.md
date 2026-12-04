# Technical Architecture

## Recommended stack

- React Native + TypeScript using Expo and Expo development builds. Use the current stable Expo SDK when implementation begins; avoid pinning this specification to a future SDK number.
- Expo Router for navigation; use native builds for notification, audio background-mode, and file-picker configuration.
- `expo-sqlite` for durable local relational storage and migrations.
- `expo-notifications` for rest timer local notifications. Android exact-alarm and notification-channel behavior must be configured and tested on physical devices.
- `expo-audio` for local playback, background mode, and lock-screen controls; verify import/copy behavior and supported formats per OS.
- Supabase Auth + Postgres for optional accounts and sync. Keep the Supabase service-role key and AI provider keys off-device.
- A small repository/service layer separates screens from SQLite, sync, timer scheduling, food calculations, audio import/playback, and remote services.

## High-level components

1. **Presentation:** Expo Router screens; form validation and accessible controls.
2. **Domain services:** Workout session, routine, food calculation, TDEE, rest timer, library search, and progress aggregation.
3. **Local repositories:** SQLite queries, migrations, seed loading, transactions, and local asset/file handling.
4. **Sync engine:** SQLite trigger outbox, remote pagination/cursors, timestamp conflict handling, tombstones, and per-device sync state.
5. **Backend:** Supabase Auth and RLS-protected Postgres data. Later, authenticated Edge Function/API for AI requests and credit accounting.
6. **Native adapters:** Local notification scheduler, audio session/player, document picker, app lifecycle, and secure session persistence.

## Local-first data flow

- Read and write local data first. UI should not wait for cloud requests to show catalog, routine, workout, food log, or goals.
- Every user-data change commits to SQLite before adding a sync outbox record.
- A sync worker runs on app launch/resume after the user explicitly links this device. It batches outbox changes; failures remain queued for the next resume or an explicit retry.
- Remote writes are idempotent by UUID. RLS validates ownership; client-provided owner IDs are never trusted without an authenticated session.
- On guest-to-account linking, preserve local records and queue them for idempotent upload. Pull remote data first, then upload queued rows; newer timestamps win for the same record ID. Append-only workout sets and food logs retain distinct IDs.
- Keep explicit “last synced” and pending/error indicators in the account/sync screen.

## Rest timer lifecycle

- On set completion, resolve routine > exercise > profile default and persist `end_at_utc = now + duration`.
- Schedule one local notification and store its native identifier.
- Configure Android with a high-importance timer channel and vibration; configure iOS sound through a local notification sound. Respect OS notification and silent settings.
- On app resume, recompute `remaining = max(0, end_at_utc - now)`. When complete, mark finished and clear the scheduled ID.
- On ±15 adjustment, update deadline and replace notification. On skip/cancel, cancel notification and persist terminal status.
- A running workout and rest deadline are device-local and survive relaunch, but are not synced to another device.
- If operating-system scheduling is unavailable, continue in-app countdown and surface permission state. The OS remains the final authority for sound/vibration and delivery behavior.

## Food calculations

- Seed a compact versioned USDA FoodData Central subset and search it locally. Store original source ID and source date/version.
- Nutrients are values per 100 g. For a log amount `g`, compute `logged nutrient = per-100g nutrient * g / 100` using decimal-safe arithmetic and a consistent display-rounding policy.
- Snapshot computed values into fixed-point `food_log_nutrients`; a catalog refresh or custom-food edit does not silently change historical diaries.
- Custom food editor writes equivalent per-100-g values. Keep units explicit per nutrient.
- Display kcal and mg as whole numbers and gram values to one decimal place; retain 1,000,000-scale fixed-point nutrient snapshots in SQLite.
- Food diary reports progress against the selected intake target separately from estimated intake difference against maintenance TDEE.

## TDEE calculation boundary

- Calculation is a pure domain function: profile inputs → BMR estimate → activity-adjusted TDEE → editable suggested target.
- Use the original Mifflin–St Jeor coefficients with the user's optional formula factor, age, height in cm, and mass in kg: `10 × kg + 6.25 × cm − 5 × age + 5` or `−161` for the selected formula factor.
- Version the activity multipliers: sedentary `1.2`, light `1.375`, moderate `1.55`, high `1.725`, very high `1.9`. Store the selected factor and formula versions on the goal record.
- Maintenance target is TDEE; deficit and surplus suggestions are 90% and 105% of TDEE, rounded to the nearest 10 kcal and editable. Manual targets do not require calculator inputs.
- An editable 30/45/25 protein/carbohydrate/fat split converts calories to grams at 4/4/9 kcal per gram. Manual gram targets are independent of later calorie edits.
- Keep the formula factor separate from gender identity. Allow skip/manual target. Store calculation inputs and timestamp on the goal record if auditability is desired.

## Future AI service interface

- Mobile client sends an authenticated request to a backend endpoint with a temporary image upload or multipart body; provider secrets stay server-side.
- Endpoint validates file type/size, checks paid entitlement and remaining monthly credits, calls the configured vision/nutrition provider, normalizes the response, and returns candidate foods, grams, nutrient estimates, uncertainty, provider/model version, and credit status.
- Do not retain image in object storage or logs. Avoid logging image payloads and personal nutrition details. Apply a short timeout, idempotency key, request-size limit, and explicit retry behavior.
- Debit a credit only on a successful estimate response; protect against duplicate charges with an idempotency key.

## Failure handling

- SQLite migration/seed failure: preserve the database, show recoverable startup error, and do not delete user data automatically.
- Cloud unavailable: continue offline and retain outbox entries.
- Sync conflict: keep the newer row by timestamp; rows queued locally after the remote version win. Retain append-only sets and food logs as distinct records.
- Notification denied: no crash or blocked workout; explain limitation and provide Settings shortcut.
- Imported file missing/unsupported: mark track unavailable with re-import action; do not remove playlist or exercise data.
- AI provider failure: retain no image, do not consume credit, offer retry or manual food entry.

## Primary technical references

- [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/)
- [Expo Audio background playback](https://docs.expo.dev/versions/latest/sdk/audio/)
- [Expo Notifications scheduling and Android exact alarms](https://docs.expo.dev/versions/latest/sdk/notifications/)
- [Supabase Expo React Native setup](https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native)
- [Android exact alarm permission behavior](https://developer.android.com/about/versions/14/changes/schedule-exact-alarms)
