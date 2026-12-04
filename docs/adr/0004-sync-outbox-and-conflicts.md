# ADR 0004: Local outbox and timestamp-based sync conflicts

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Optional account sync must preserve guest data, tolerate offline edits, and keep writes retryable without making cloud availability a prerequisite for local use.

## Decision

- SQLite remains the source of truth for the active device. Database triggers enqueue local changes in a durable outbox; sync sends idempotent upserts and deletion tombstones.
- When an account is linked, existing local records are assigned to that account and queued. Existing catalog food favorites and non-default synced preferences are also queued during migration.
- Sync pulls remote changes before uploading pending local changes. For the same record ID, a newer `updated_at` wins; a pending local write with a later timestamp is retained. Equal timestamps resolve to the remote row. Append-only workout sets and food logs keep distinct IDs.
- Per-device cursors and retry state are stored locally. Failures use a capped increasing delay series, while a detected connectivity recovery can trigger an immediate retry.
- Sign-out detaches local ownership and clears account-scoped sync state while preserving local records.

## Consequences

- Timestamps are part of conflict resolution, so device clock skew can affect which edit wins. The account screen exposes pending and last-sync state; users can retry after connectivity returns.
- Tombstones are required so deletions propagate without relying on hard deletion from the remote tables.
- Migration and integration checks must verify that pre-link records enter the outbox and that remote application does not create feedback writes.

## Revisit when

Conflict reports or clock-skew measurements show that timestamp-based last-write-wins loses user edits; consider explicit conflict copies or server revisions.
