# ADR 0003: Portable local backups

- Status: Accepted
- Date: 2026-12-02

## Context

The app is usable without an account, so users need a way to move their personal records between devices and preserve them outside the app. The SQLite database also contains bundled exercise and USDA catalogs, device-local timer state, and settings that are not user data. Copying the database file would couple backups to implementation details and duplicate bundled data.

## Decision

Use a versioned JSON envelope for local export and restore. Version 2 exports user-created exercises and foods, routines, workouts, nutrition profile and goals, body-weight check-ins, diary entries with nutrient snapshots, favorite IDs for bundled foods, and approved workout preferences. Do not export bundled catalog rows/nutrients, ownership credentials, timer state, notification IDs, catalog seed metadata, or music files/metadata/playlists. Validate the full payload before asking the user to replace local records, then apply restore in a single SQLite transaction. Accept the prior v1 envelope as a legacy import with an empty body-weight section.

## Consequences

- Backups are portable across app database migrations when supported versions are implemented explicitly.
- Existing bundled catalogs remain installed and are seeded before restoring diary references.
- Restoring replaces device-local user records; UI must explain this and require explicit confirmation.
- Adding user-owned tables requires an explicit versioned backup-format change and migration policy.
