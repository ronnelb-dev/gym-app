import * as Linking from 'expo-linking';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';

import { requireSupabase, isSupabaseConfigured } from '@/lib/supabase';

export type AccountState =
  | { status: 'unconfigured' }
  | { status: 'guest' }
  | { status: 'signed_in'; userId: string; email: string | null };

export function getAccountState(session: Session | null): AccountState {
  if (!isSupabaseConfigured) return { status: 'unconfigured' };
  if (!session?.user) return { status: 'guest' };
  return { status: 'signed_in', userId: session.user.id, email: session.user.email ?? null };
}

export async function getCurrentAccountState(): Promise<AccountState> {
  if (!isSupabaseConfigured) return { status: 'unconfigured' };
  const { data, error } = await requireSupabase().auth.getSession();
  if (error) throw error;
  return getAccountState(data.session);
}

export function subscribeToAccountState(listener: (state: AccountState, event: AuthChangeEvent) => void) {
  if (!isSupabaseConfigured) return () => {};
  const { data } = requireSupabase().auth.onAuthStateChange((event, session) => listener(getAccountState(session), event));
  return () => data.subscription.unsubscribe();
}

function redirectUrl() {
  return Linking.createURL('auth/callback');
}

export async function signUpWithEmail(email: string, password: string) {
  const { data, error } = await requireSupabase().auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { emailRedirectTo: redirectUrl() },
  });
  if (error) throw error;
  return data;
}

export async function signInWithEmail(email: string, password: string) {
  const { data, error } = await requireSupabase().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw error;
  return data;
}

export async function sendPasswordReset(email: string) {
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: redirectUrl() });
  if (error) throw error;
}

export async function updateAccountPassword(password: string) {
  const { error } = await requireSupabase().auth.updateUser({ password });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await requireSupabase().auth.signOut();
  if (error) throw error;
}

export async function signOutLocally() {
  const { error } = await requireSupabase().auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function deleteRemoteAccount() {
  const { data, error } = await requireSupabase().functions.invoke('delete-account', { body: {} });
  if (error) throw error;
  return data as { deleted: boolean };
}

export async function completeAuthCallback(url: string) {
  const client = requireSupabase();
  const parsed = new URL(url);
  const code = parsed.searchParams.get('code');
  if (code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return parsed.searchParams.get('type') === 'recovery' ? 'recovery' : 'complete';
  }

  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (accessToken && refreshToken) {
    const { error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error) throw error;
    return hash.get('type') === 'recovery' ? 'recovery' : 'complete';
  }

  const errorDescription = parsed.searchParams.get('error_description') ?? hash.get('error_description');
  if (errorDescription) throw new Error(errorDescription);
  return 'complete';
}

export function accountUser(session: Session | null): User | null {
  return session?.user ?? null;
}
