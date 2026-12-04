# Screens and User Flows

## Navigation model

Bottom tabs: **Today**, **Train**, **Food**, **Progress**, and **Profile**. The active workout and rest timer are focused full-screen flows. When audio is active, show a compact player that opens the full player.

## Screen inventory

| Screen | Main content and actions |
| --- | --- |
| Welcome / guest start | Continue without account, sign in, create account; explain local-first behavior. |
| Profile setup | Age (18+), height, weight, activity, formula factor (optional), goal, units. Allow skipping TDEE inputs. |
| Today dashboard | Today's workout, start/resume actions, calorie summary, next routine, recent progress, active timer/audio indicators. |
| Exercise library | Search; filter by muscle, equipment, movement category; browse offline catalog and custom exercises. |
| Exercise detail | Name, target muscles, equipment, instructions, three-frame illustration sequence when available, add to routine or workout. |
| Routine list/detail | View, start, duplicate, edit, archive; exercise order, target sets/reps, per-routine rest setting. |
| Routine editor | Add/reorder/remove exercises, enter target sets/reps, choose routine rest override. |
| Active workout | Current exercise, movement cue/art, previous result, set rows, reps/load/RPE inputs, set type, notes, complete set, skip/add exercise, finish workout. |
| Rest timer | Remaining time derived from deadline, add/subtract 15 seconds, skip, cancel; permission warning when alerts cannot be scheduled. |
| Workout summary | Duration, exercises, sets, volume where calculable, notes, detected records, save/close. |
| Workout history/detail | Calendar/list, session detail, edit/delete, repeat as workout or save as routine. |
| Progress | Workout frequency, volume trends, exercise history/records, optional body-weight trend. |
| Food diary | Daily calories and nutrients, meal groups, add food, edit/delete log, date navigation, progress to goal and estimated difference from maintenance TDEE. |
| Food search/detail | Offline USDA/custom search, recent/favorites, per-100-g nutrients, enter consumed grams and review scaled values. |
| Custom food editor | Name, source/brand note, required calories and optional per-100-g nutrients, saved locally. |
| TDEE and goal | Input profile data and units, activity level, optional formula factor, estimated BMR/TDEE, editable 10% deficit / 5% surplus suggestions, or manual target. |
| Music library | Imported tracks, playlists, favorites, add/import, search, track actions. |
| Playlist detail | Reorder/remove tracks, play queue, shuffle/repeat. |
| Full audio player | Artwork if available, title/artist, seek, play/pause/next/previous, shuffle/repeat. |
| Account and sync | Create/sign in, sync status, last sync, retry, sign out, link guest data, export/delete account. |
| Settings | Units, default rest time, auto-start, alert permissions, audio settings, privacy, attribution, support, app version. |
| Backup & restore | Export local user data to a versioned JSON file or validate and restore a selected file after explicit replacement confirmation. |
| Premium offer (later) | Subscription period, included monthly photo credits, renewal terms, restore purchases, manage subscription. |
| Meal photo review (later) | Capture/select image, processing state, candidate foods and grams, confidence cues, editable result, save/discard. |
| Video detail/player (later) | Local video selection and playback; exact supported formats and storage policy are a later design decision. |

## Core flows

### First use and optional account

1. Welcome screen offers guest use, sign-in, and account creation.
2. Guest user can skip profile details and begin exploring exercises.
3. Onboarding collects only profile values required for selected features. TDEE is optional.
4. Before a guest links an account, explain that local records will be uploaded for sync; preserve local data if the operation fails.

### Create routine and complete a workout

1. Open Train → create routine → search/add exercises → reorder and set targets.
2. Optionally select a routine rest duration; otherwise use exercise override, then user default.
3. Start routine. Active workout shows one exercise at a time with an alternate list view available.
4. Enter reps, load, optional RPE, and set type; complete set.
5. If auto-start is enabled, start rest and schedule/update the local notification.
6. Adjust by ±15 seconds or skip. Continue to next set/exercise.
7. Finish workout and review summary; session remains saved offline.

### Log food and adjust calorie goal

1. Open Food → search the offline USDA bundle, recent foods, favorites, or custom food. Remove custom foods from the list after confirmation; saved diary nutrient snapshots remain intact.
2. Enter consumed grams and meal/date/time; preview scaled nutrient values before saving.
3. Review daily nutrient totals and remaining calories against the active goal. When calculator inputs exist, also show the estimated intake difference from maintenance TDEE.
4. Set a TDEE-based goal or skip the calculator and use a manual calorie target. Select the 30/45/25 macro percentage split, edit it, or switch to manual macro grams.

### Import and play local music

1. Open Music → import using the operating-system file picker.
2. Copy supported file into app-managed local storage and read available metadata.
3. Add to a playlist or favorites and play.
4. Audio continues in the background with system lock-screen controls; missing source files can be re-imported without affecting workout data.

### Back up and restore local data

1. Open Profile → Backup & restore and review the included personal data.
2. Create a JSON backup and save it through the operating system's share sheet.
3. To restore, select a backup file. The app checks its format and version before asking to replace current local data.
4. Confirm replacement. The app restores all records in one transaction and keeps bundled exercise/food catalogs on the device. A failed restore leaves existing data intact.

### Paid photo-estimate flow

1. Signed-in user opens the photo estimate action, sees the active plan, one-credit cost, privacy disclosure, and a manual-entry fallback.
2. Backend verifies entitlement/credits and sends the image to the configured estimate provider.
3. Return suggestions with uncertainty; let user edit food matches and grams.
4. Save only after confirmation; the server clears the result and the device retains only nutrient snapshots. One credit is charged after a valid provider response; failed/invalid requests do not consume a credit.
