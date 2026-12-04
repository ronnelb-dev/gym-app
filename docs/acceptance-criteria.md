# Acceptance Criteria and Verification Scenarios

These scenarios define what implementation and QA must verify. They are not a claim that the app has been implemented or tested.

## Offline-first behavior

- A guest can browse the bundled exercise library, create/edit a routine, start/log/finish a workout, and review history in airplane mode.
- A guest can search the bundled food catalog, enter grams, save a meal, and see daily nutrient totals without network access.
- Closing and relaunching does not lose completed records or an active workout.
- A cloud outage does not block local reads/writes; queued sync changes remain pending and retry later.

## Exercise and routine behavior

- Catalog search/filter returns matching bundled and custom exercises.
- Each source exercise displays its available illustration frames; missing media does not prevent logging.
- Routine exercise order persists after reordering, app restart, and account sync.
- User can start a free-form session and add/remove exercises while it is active.

## Set logging and rest timer

- Set records accept repetitions, zero or positive load, optional RPE, and warm-up/working type; invalid negatives are rejected.
- Completing a set starts rest when auto-start is on and does not start it when off.
- Duration resolution is routine override, then exercise override, then profile default; default is 90 seconds.
- Presets are 60/90/120/150/180 seconds; custom duration accepts 15–900 seconds.
- Adding/subtracting 15 seconds updates both displayed remaining time and scheduled notification.
- Skip cancels the scheduled notification and advances workout flow.
- Force-close/reopen while timer runs restores remaining time from stored absolute deadline, not stale tick count.
- Test foreground, background, locked screen, notification permission granted/denied, Android exact-alarm unavailable/granted, iOS silent switch/Focus, and device restart behavior. Verify the product communicates OS-dependent delivery limits.

## Nutrition and TDEE

- Given per-100-g values and a quantity, the app calculates nutrient totals as quantity × value ÷ 100 and displays consistent rounding.
- Editing grams updates all nutrient totals; changing catalog data does not alter an existing food-log snapshot.
- Custom foods work offline and can be edited/deleted without corrupting old logs.
- TDEE calculation uses stored profile inputs and versioned activity factor; skipped formula factor permits manual goal entry.
- Mifflin–St Jeor uses the original published coefficients; age below 18, missing, non-finite, and non-positive inputs cannot produce an estimate.
- Result is labeled estimate. Maintenance uses estimated TDEE, deficit suggests 90%, surplus suggests 105%, and targets remain editable.
- Default macro split is 30/45/25; decimal percentages may be used if they total 100 and derive protein/carbohydrate grams at 4 kcal/g and fat at 9 kcal/g. Manual mode stores all three gram targets and changing calories does not change them.
- Changing profile inputs does not silently change the active goal; saving a reviewed goal versions it by effective date and retains its calculation inputs.
- Food diary shows remaining calories against the selected target and labels the intake difference from maintenance TDEE as an estimate.
- Food diary totals are correct across meal categories, dates, timezone boundaries, and deleted entries.

## Audio playback

- User can select a supported local file, import/copy it, play/pause/seek, favorite it, and add it to a playlist.
- Playback continues after screen lock and app backgrounding; OS media controls show track metadata and can control playback.
- Missing or unsupported source files show an unavailable state and do not crash or erase playlist metadata.
- Verify interruption behavior for phone calls, Bluetooth/headphone disconnect, and another app taking audio focus.

## Account and sync

- User can use the app without an account and later link guest data without duplicate records.
- Sign-in on a second device downloads the account’s routines, workout/food logs, goals, and settings.
- Offline edits sync on reconnection; retry is idempotent and does not duplicate sessions/food logs.
- Concurrent appends create distinct logs. Same-row edits follow the timestamp conflict rule; tombstones propagate deletion.
- RLS tests confirm one account cannot read/write another account's data.
- Export produces a readable backup. Account deletion removes remote records and follows the user's local-data choice.

## Paid photo estimates

- Free user cannot submit an estimate and receives a clear premium explanation; manual nutrition still works.
- Paid user with credits can request a photo estimate; result is editable and is not logged until confirmation.
- Failed, invalid, or duplicate requests do not incorrectly consume credits.
- Credit limit, renewal boundary, restore purchase, expired entitlement, and offline behavior are verified.
- Raw image bytes are absent from app database, backend storage, analytics, and logs after the request completes.
- A successful request uses exactly one credit even when the user later discards it; provider failures, malformed/oversized photos, and idempotent duplicates do not charge.
- Unreviewed server results expire after 24 hours and are cleared on save or discard.

## Accessibility and quality

- Interactive controls have screen-reader labels, adequate touch targets, and do not rely on color alone.
- Dynamic text sizing does not hide primary set-entry or timer actions.
- Empty, loading, error, permission-denied, offline, and unavailable-media states are designed for each primary flow.
