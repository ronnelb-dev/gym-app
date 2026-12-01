# ADR 0001: Offline-first Expo app with optional Supabase sync

- **Status:** Accepted for product specification
- **Date:** 2026-12-01

## Context

The app must work in gyms without reliable connectivity, support users who do not want an account, and offer optional cross-device backup. Workouts and food records are relational and benefit from a relational cloud model.

## Decision

Use React Native with Expo development builds, SQLite as the local working database, and Supabase Auth/Postgres for optional sync. Screens read/write local repositories first; a queued sync worker reconciles user-owned records later. Never require sign-in for core use.

## Consequences

- Local schema and migrations are first-class. Every synced row needs a stable UUID and ownership metadata.
- Conflict handling, tombstones, RLS, export, and account deletion must be implemented and verified.
- Native development builds are required for realistic background audio and notification validation.
- Cloud outage does not stop the core app; sync and account features depend on network/backend availability.

## Revisit when

Measured sync complexity, data volume, backend cost, or operational requirements make a custom API or different backend materially better.
