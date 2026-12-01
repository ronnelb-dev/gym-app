# Privacy, Safety, and Licensing

## User data and account controls

- Core workout, food, goal, and progress records live locally and work without account creation.
- Explain clearly which fields are stored locally and which are uploaded when the user enables sync.
- Provide data export and account deletion. Account deletion must remove remote user records and invalidate credentials; local data can either be retained as guest data or deleted based on a clear user choice.
- Protect cloud rows with Supabase row-level security and least-privilege policies. Do not ship service-role credentials in the mobile application.
- Do not sync imported audio bytes or raw meal images. Avoid collecting location, contacts, or unrelated device data.
- Include a privacy notice before account creation/sync and a separate just-in-time disclosure before any future food photo is sent for analysis.

## Health and fitness safety

- App is for adults 18+ and general fitness tracking. It is not a medical device and does not diagnose, prevent, or treat disease.
- TDEE, calorie targets, food nutrients, and photo results are estimates. Show assumptions, permit edits, and avoid promising exact results.
- Formula factor is an explicit calculator setting, separate from gender identity. Let users skip it and enter their own energy target.
- Avoid extreme diet instructions, medical condition-specific advice, or claims that an estimate is suitable for every person. Include a concise “consult a qualified professional for medical needs” note in nutrition settings/help.
- Exercise illustrations are references, not individualized coaching. Encourage users to stop if they feel pain and consult a qualified trainer or clinician for form/injury concerns.
- Do not claim rest notifications always make sound. Users can silence notifications, use Focus modes, revoke permission, or have device-specific scheduling restrictions.

## AI meal image handling (later phase)

- Make photo analysis opt-in and paid; disclose credit cost and that portion/nutrient values are estimates before upload.
- Send image only to the configured processor through the backend. Do not retain raw image in app database, backend object storage, analytics, crash reports, or request logs.
- Allow cancel before submission and discard after response. Persist only reviewed structured nutrition data and minimal audit metadata.
- Provide manual entry as an equivalent path if users decline image processing, lose network, or run out of credits.
- Vet provider retention, training-use, deletion, regional processing, and security terms before launch. Document the selected provider in an ADR.

## Exercise library licensing

- `bryllim/workout-guide` describes its code/documentation as MIT and visual assets as CC BY-SA 4.0; the source artwork includes Everkinetic-derived poses. Keep these licenses separate in bundled notices.
- The repository currently documents 302 exercises and three consistent illustration frames per exercise. Recheck the repository at implementation time before generating the bundled catalog.
- Include a visible attribution page and bundled license text/links naming the asset authors and source. Preserve attribution and share-alike requirements for modified artwork.
- Do not imply that MIT code licensing also covers the image assets.
- Before app-store submission, review whether redistributed/modified artwork and the app's distribution model meet CC BY-SA 4.0 obligations. If not, replace the image set before release.

## Food data attribution

- Cite USDA FoodData Central in app attribution/help and retain source IDs/version metadata.
- USDA states its data are public domain/CC0; still include the requested source citation and keep source provenance.

## Local audio

- Import only files the OS file picker exposes to the app. Do not circumvent DRM or streaming-service restrictions.
- Tell the user that audio is copied into app-managed local storage and provide remove-from-library/delete-file controls with clear semantics.
- Do not upload audio files to cloud sync. If syncing playlist names/order, explain that referenced tracks remain device-specific.

## Naming

- “Kinetrek” is a working candidate only. Before branding or release, check app stores, domain availability, company names, and trademark registers in launch markets; update this specification if a conflicting mark is found.
