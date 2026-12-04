# Optional account sync setup

Guest mode works without a Supabase project. The development Supabase project is `kinetrek-dev` (`leukcohkpnuhifvwzloc`) in Singapore (`ap-southeast-1`) on the Free plan. Its schema and account deletion function are deployed. To finish account sync setup:

1. Supabase Auth has email/password sign-in enabled, email confirmations on, and `kinetrek://auth/callback` in its allowed redirect URLs.
2. Supabase's built-in email sender is suitable for development only; configure a production SMTP provider before a public release.
3. `.env` is configured locally with this project's URL and publishable key. It is gitignored. Never add a secret or service-role key to the app build.
4. Sign in on the device, then choose **Merge local data and sync**. Upload is explicit so another account on a shared device does not silently inherit local workout data.

The app stores auth credentials using device-backed SecureStore keys and encrypted AsyncStorage on native platforms. The SQLite database remains the offline source of truth. Sign-out detaches local records and clears the sync queue while retaining those records on the device. Account deletion removes the Supabase user (and owner-cascaded remote records) while retaining the local copy.

The Supabase schema applies row-level security to every user table. The app uses the publishable key; user table reads and writes are constrained by `auth.uid()`. The deletion function verifies the caller's access token before using the server-side secret key. It accepts Supabase's current `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` environment values, with legacy key variables as a fallback.

The project has migration `optional_account_sync` applied, all 15 app tables have RLS enabled, and `delete-account` is deployed with JWT verification. Email confirmation is enabled and `kinetrek://auth/callback` is allow-listed. Free projects can pause after inactivity; this is a development backend, not a production availability guarantee.
