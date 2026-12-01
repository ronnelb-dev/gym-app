# Kinetrek: Gym App Specification

Kinetrek is the working name for an offline-first gym tracker for iOS and Android. These documents define the first release, later feature phases, interaction flows, data model, architecture, privacy requirements, and acceptance criteria.

## Documents

- [Product specification](docs/product-spec.md) — audience, goals, scope, requirements, and release phases.
- [Screens and flows](docs/screens-and-flows.md) — screen inventory and primary user journeys.
- [Data schema](docs/data-schema.md) — local SQLite schema and cloud sync mapping.
- [Technical architecture](docs/technical-architecture.md) — app stack, offline-first behavior, sync, and service boundaries.
- [Privacy, safety, and licensing](docs/privacy-safety-licensing.md) — health guidance boundaries, image handling, account controls, and third-party asset obligations.
- [Acceptance criteria](docs/acceptance-criteria.md) — behavior-level acceptance scenarios for implementation and QA.
- [Roadmap](docs/roadmap.md) — staged delivery sequence and dependencies.
- [Glossary](GLOSSARY.md) — shared product and domain terms.
- [Architecture decisions](docs/adr/README.md) — durable decisions and known follow-up checks.

## Working assumptions

- English-first; adults 18+; metric defaults with an imperial setting.
- App features work without an account or network. A free optional account enables cloud backup and device sync.
- Food photo estimates and video playback are later phases. Local music playback is in the first release.
- “Kinetrek” is a candidate name, not a legal or store-availability clearance.

## Run the app

```sh
npm install
npx expo start
```

Use a development build for native notification behavior. To run on a connected simulator/device, use `npx expo run:ios` or `npx expo run:android` after the native toolchain is set up.

The bundled exercise catalog is `@bryllim/workout-guide`. If its version changes, regenerate the statically bundled local image map with:

```sh
node scripts/generate-exercise-assets.mjs
```
