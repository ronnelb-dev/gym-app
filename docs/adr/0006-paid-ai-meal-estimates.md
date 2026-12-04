# ADR 0006: Paid AI meal estimates with transient server results

- **Status:** Accepted for Phase 4 implementation
- **Date:** 2026-12-03

## Decision

Meal photo analysis is an opt-in paid feature that requires a signed-in Kinetrek account. The device compresses and re-encodes one selected image as JPEG (5 MB maximum) and sends it to an authenticated Supabase Edge Function. Provider credentials stay server-side. The result contains editable food candidates, grams, confidence, and nutrient values; the user must review and save before any local food log is created. A saved log stores nutrient snapshots and `source_kind = photo_estimate`, never the source image.

RevenueCat is the store integration for iOS and Android. Supabase owns entitlement rows and an append-only credit ledger, updated from a signed webhook. A credit is debited once after a valid provider response and is protected by an idempotency key. Failed, invalid, and duplicate requests do not debit. The server clears unreviewed result payloads on save/discard or within 24 hours. Monthly allowance and provider/model remain configuration until a consented benchmark of 30 weighed meal photos selects the launch provider.

## Consequences

The core diary remains free and offline. Photo estimates require network, account, active entitlement, and remaining credits; manual grams entry is the fallback. Subscription products, provider keys, webhook secrets, and store sandbox verification are release configuration and cannot be safely completed from source code alone.
