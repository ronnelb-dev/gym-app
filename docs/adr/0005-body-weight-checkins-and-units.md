# ADR 0005: Body-weight check-ins and shared weight units

- Status: Accepted
- Date: 2026-12-02

## Context

Users need a simple weight history alongside training progress. A single unit preference should apply consistently to body-weight entries and lifting loads, while synced records and calculations need a stable representation.

## Decision

- Store body-weight measurements and lifting loads in kilograms.
- Store one `weight_display_unit` preference (`kg` or `lb`) with the user's other syncable settings.
- Convert only at input and display boundaries; never rewrite historical measurements when the preference changes.
- Include body-weight check-ins in version 2 local backups and account sync. Version 1 backups remain importable with an empty check-in section.
- Weight history is descriptive and does not generate health or coaching recommendations.

## Consequences

- Both devices show the same values regardless of display preference.
- The account sync migration must be applied before body-weight check-ins can sync.
- Imported music bytes, local file URIs, and playback state remain outside backup and account sync. For signed-in accounts, track metadata, favorites, and playlist membership/order may sync when tracks match by exact file SHA-256. A track without the same local file remains unavailable until re-imported or manually relinked.
