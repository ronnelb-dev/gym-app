# Product Specification

## 1. Product overview

**Working name:** Kinetrek  
**Platforms:** iOS and Android, built with React Native and Expo native development builds  
**Audience:** Adult general gym-goers, from beginners through intermediate users  
**Product model:** Free offline-first core, optional free account for cloud backup/sync, later paid subscription for a capped monthly allowance of AI meal photo estimates.

Kinetrek combines exercise guidance, routine planning, workout logging, rest timing, food tracking, and basic energy-goal planning. It should make recording a workout fast enough to use between sets and keep core data available when a gym has poor or no connectivity.

## 2. Product goals

1. Make it quick to find an exercise, understand its movement, and add it to a routine.
2. Make set logging and rest timing reliable during an active workout, including when the app is backgrounded.
3. Let users estimate energy needs and track food by weight in grams, with clear correction and custom-food paths.
4. Keep core product data on-device and available offline; make sync optional and understandable.
5. Add AI nutrition features only when cost, privacy, and estimate-quality controls are in place.

## 3. Release scope

### First release

- Exercise catalog with movement illustrations, searchable by name, muscle group, equipment, and movement type.
- Exercise detail with instructions, image sequence, equipment, target muscles, and safety note where supplied by the source.
- Create, edit, reorder, duplicate, and archive user routines. Support both routine-based and free-form workouts.
- Active workout logging: exercises and sets, repetitions, load, optional RPE, warm-up/work-set type, notes, set completion, and previous-session context.
- Rest timer with global, exercise, and routine settings; presets, custom values, auto-start, ±15-second adjustment, skip, and system notification.
- Workout history, exercise history, basic volume/consistency trends, personal records derived from logged data, and body-weight trend entries.
- Manual food logging from a bundled searchable nutrient catalog and user-created foods. Amounts are entered in grams; nutrients are scaled from per-100-gram values.
- TDEE estimate and user-adjustable calorie target for maintenance, deficit, or surplus goals.
- Local audio import, playback, playlists, favorites, background playback, and lock-screen/notification controls.
- Optional account creation and free sync/backup. Guest users can continue without an account.
- Data export, account deletion, privacy controls, accessibility support, and metric/imperial setting.

### Later phase: AI meal estimates

- Paid, auto-renewing subscription with a monthly photo-estimate allowance. Credit count and price remain configurable until the provider benchmark and store products are approved.
- User selects or captures a meal photo. The service returns candidate foods, portion estimates, confidence or uncertainty cues, calories, and nutrients.
- User reviews and edits each food and amount before saving. No AI estimate is silently added to the food diary.
- Raw image is transient and discarded after processing. Persist the reviewed food log and estimate metadata, not the source photo.
- AI credentials remain server-side. Requests pass through an authenticated backend endpoint that checks entitlement and remaining credits.

### Later phase: video

- Add local video import and playback in the exercise catalog and training flow.
- Specify video storage policy, supported formats, download limits, and sync behavior before implementation. Do not silently sync large media files.

## 4. Main requirements

### Exercise library

- Seed the library from `bryllim/workout-guide` and bundle its required exercise illustrations for offline display.
- Preserve source identifiers and license/attribution metadata in the catalog.
- Allow custom exercises with a name, muscles, equipment, optional instructions, and optional user image.
- Users can still log an exercise if its image is unavailable; missing art must not block a workout.

### Workout planning and logging

- A routine contains ordered exercises, optional target sets/reps, and optional rest-time override.
- An exercise can have its own rest override. Resolution order is routine override → exercise override → user default.
- A workout session may be started from a routine or as a free-form session.
- Set logging should support a fast path: show the prior value where available, allow editing, mark complete, and begin rest automatically when enabled.
- Deleting or editing a past session must preserve a reliable local history and sync the change to other devices.
- Basic progress: session count, time, completed sets, volume where load and reps exist, and best logged values. These are descriptive statistics, not coaching or medical claims.

### Rest timer

- Presets: 60, 90, 120, 150, and 180 seconds.
- Default: 90 seconds. Custom range: 15 seconds through 15 minutes.
- Auto-start on set completion is on by default and can be disabled globally.
- During countdown, user can add or subtract 15 seconds or skip.
- Persist an absolute end timestamp; recompute remaining time on resume and after process restart. Do not rely on a JavaScript interval as the source of truth.
- Schedule a local notification for the deadline; cancel/replace it after skip, reset, or adjustment. Use a high-importance Android notification channel with vibration enabled by default; iOS notification sound follows system notification and silent-mode behavior.
- Request notification permission at a contextual moment. On Android, check exact-alarm capability where required. If permission is absent, keep the timer usable and accurate, show an in-app warning, and link to settings.
- Notification sound and vibration are subject to operating-system settings, silent mode, focus modes, channel configuration, and permissions. Do not promise an unconditional alarm.

### Nutrition and energy goals

- Food entry supports search, recent foods, favorites, custom foods, serving amount in grams, and meal/time category.
- Core nutrients: energy (kcal), protein, carbohydrate, fat, fiber, sugar, and sodium. Display other source nutrients on food detail when available.
- Store nutrition as per-100-gram values and snapshot actual nutrients onto each food log so later catalog updates do not rewrite past intake.
- Bundle the USDA FoodData Central SR Legacy April 2018 food catalog with the core nutrients, source IDs, source release, and source citation; search it without connectivity. Custom food creation covers items missing from the bundle.
- TDEE inputs: age, height, weight, activity category, and user-selected Mifflin–St Jeor formula factor. Provide a skip path and allow the user to enter an independent calorie target.
- Use the original Mifflin–St Jeor equation and a versioned five-level activity factor table. Store the input snapshot and formula/activity versions with every calculated goal. Provide editable 10% deficit and 5% surplus suggestions; preserve a goal when profile inputs change until the user explicitly saves a new one.
- Default macro goals to a 30% protein / 45% carbohydrate / 25% fat split. Users can edit percentages or switch the entire macro target set to manual grams. Percentage mode recalculates grams when energy changes; manual grams remain fixed.
- TDEE is a starting estimate; show the inputs, goal progress, and a clearly labeled estimate of intake difference from maintenance. Do not label it as precise measurement or medical guidance.
- Weight check-ins are optional and used for trend display, not required to use calorie logging.

### Accounts and sync

- Guest mode is the default; do not block onboarding or core use behind sign-in.
- A free account enables backup and sync across a user's devices.
- Local database remains available and writable offline. Queue changes locally and sync when connectivity returns.
- Sync profile, routines, exercise customizations, sessions, sets, food logs/custom foods, goals, and preferences.
- Keep imported audio files and local file URIs on the device; sync only portable playlist metadata if the same track can be matched on the receiving device.
- Provide sign-out, export, account deletion, sync status, and a clear explanation before linking guest data to an account.

### Music

- Use the system document/file picker to import accessible local audio; copy accepted files into app-managed storage so moving or deleting the original file does not break playback.
- Provide library browsing, search, playlist creation/reordering, favorites, queue, shuffle, repeat, playback progress, and play/pause/skip.
- Support background audio and OS lock-screen/media notification controls.
- Do not access third-party streaming services or bypass DRM. A user can import only audio files the operating system makes available to the app.

## 5. Navigation and screen inventory

Use a five-destination bottom navigation: **Today**, **Train**, **Food**, **Progress**, and **Profile**. Show a compact persistent audio control while audio is playing. See [screens and flows](screens-and-flows.md) for screen detail.

## 6. Success measures

- A new user can create a routine and begin a first workout without creating an account.
- Logging a set and starting rest takes a small number of taps and remains usable one-handed.
- A completed workout remains available after force-close, restart, and offline use.
- Users can enter a food amount in grams and see recalculated nutrients without network access.
- Optional sync can be enabled later without losing guest data.
- Paid photo analysis is opt-in, reviewable, credit-limited, and does not retain raw food images.

## 7. Out of scope for first release

- Social feed, trainer marketplace, public sharing, gym membership tools, wearable integrations, barcode scanning, exercise video hosting, AI-generated training plans, or automatic calorie burn estimates.
- Medical diagnosis, eating-disorder treatment, therapeutic dietary advice, and minors' accounts.
- Streaming-service playback or downloading copyrighted media from remote sources.

## 8. Source references

- [Workout Guide exercise illustration catalog](https://github.com/bryllim/workout-guide)
- [USDA FoodData Central API and data license](https://fdc.nal.usda.gov/api-guide/)
- [TDEECalculator.net methodology](https://tdeecalculator.net/about.php)
- [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/), [Expo Audio](https://docs.expo.dev/versions/latest/sdk/audio/), and [Expo Notifications](https://docs.expo.dev/versions/latest/sdk/notifications/)
- [Supabase Expo React Native quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native)
