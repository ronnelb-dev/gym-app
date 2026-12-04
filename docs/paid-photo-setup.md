# Paid photo-estimate setup

The source code intentionally fails closed until the paid products and provider are configured.

1. Link the Supabase CLI to the `kinetrek-dev` project and apply the migration:
   `npx supabase link --project-ref <project-ref>` then `npx supabase db push`.
2. Set Edge Function secrets (never add these to `.env` or the app bundle):
   `SUPABASE_SERVICE_ROLE_KEY`, `AI_MEAL_PROVIDER`, `OPENAI_API_KEY` or `GEMINI_API_KEY`, the selected model variable, `AI_MONTHLY_ALLOWANCE`, and `REVENUECAT_WEBHOOK_SECRET`.
3. Create one entitlement and monthly product in RevenueCat for each store. Set the iOS and Android public SDK keys as `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` and `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` in the build environment. Build a development client because RevenueCat is native.
4. Configure the RevenueCat webhook to `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook` with `Authorization: Bearer <REVENUECAT_WEBHOOK_SECRET>`.
5. Run the 30-photo provider benchmark in `docs/ai-provider-benchmark.md`; set exactly one provider after reviewing cost, accuracy, retention, and region terms.
6. Test sandbox purchase, restore, expiry, credit exhaustion, provider failure, duplicate idempotency, result recovery, save/discard cleanup, account deletion, and offline manual fallback on physical iOS and Android devices.

Also enable Supabase Auth leaked-password protection in the project dashboard; the remote security advisor currently reports it disabled.

The migration keeps server-owned tables in `public` only because Supabase PostgREST must expose them to the Edge Function. RLS is enabled, all client grants and policies are absent, and only the service role can read or write them.
