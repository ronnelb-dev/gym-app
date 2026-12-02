import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { Button, Card, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { deleteRemoteAccount, getCurrentAccountState, sendPasswordReset, signInWithEmail, signOut, signOutLocally, signUpWithEmail, type AccountState } from '@/lib/account';
import { detachCurrentAccount, getLocalSyncStatus, syncCurrentDevice } from '@/lib/accountSync';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { SyncResult } from '@/lib/syncTypes';

export default function AccountScreen() {
  const [account, setAccount] = useState<AccountState>({ status: isSupabaseConfigured ? 'guest' : 'unconfigured' });
  const [mode, setMode] = useState<'sign_in' | 'sign_up'>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [lastSync, setLastSync] = useState<SyncResult | null>(null);
  const [syncStatus, setSyncStatus] = useState<{ pendingCount: number; lastSyncedAt: string | null; retryAfter: string | null }>({ pendingCount: 0, lastSyncedAt: null, retryAfter: null });

  useFocusEffect(useCallback(() => {
    let active = true;
    void getCurrentAccountState().then((state) => { if (active) setAccount(state); }).catch((error) => { if (active) setMessage(errorMessage(error)); });
    void getLocalSyncStatus().then((status) => { if (active) setSyncStatus(status); }).catch(() => {});
    return () => { active = false; };
  }, []));

  async function submitAuth() {
    setBusy(true); setMessage('');
    try {
      if (mode === 'sign_up') {
        const result = await signUpWithEmail(email, password);
        if (!result.session) setMessage('Check your email to confirm your account, then return here to sign in.');
      } else await signInWithEmail(email, password);
      setAccount(await getCurrentAccountState());
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function resetPassword() {
    if (!email.trim()) { setMessage('Enter your email address first.'); return; }
    setBusy(true); setMessage('');
    try { await sendPasswordReset(email); setMessage('Password reset instructions sent. Check your email.'); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function syncLocal() {
    if (account.status !== 'signed_in') return;
    setBusy(true); setMessage('');
    try {
      const result = await syncCurrentDevice(account.userId, true);
      if (!result) throw new Error('Choose “Merge local data and sync” to enable sync on this device.');
      setLastSync(result);
      setSyncStatus({ pendingCount: result.pendingCount, lastSyncedAt: result.lastSyncedAt, retryAfter: result.retryAfter });
      setMessage(result.retryAfter
        ? `Sync is waiting to retry after ${new Date(result.retryAfter).toLocaleTimeString()}. Your local changes remain saved.`
        : `Sync complete. ${result.uploaded} local changes uploaded and ${result.downloaded} changes downloaded.`);
    } catch (error) {
      setMessage(errorMessage(error));
      void getLocalSyncStatus().then(setSyncStatus).catch(() => {});
    }
    finally { setBusy(false); }
  }

  async function doSignOut() {
    setBusy(true);
    try { await detachCurrentAccount(); await signOut(); setAccount({ status: 'guest' }); setLastSync(null); setMessage('Signed out. Your records remain on this device.'); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  function confirmDeleteAccount() {
    Alert.alert('Delete cloud account?', 'This removes your synced cloud data and account. Your local records will remain on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete account', style: 'destructive', onPress: () => { void (async () => {
        setBusy(true);
        try { await deleteRemoteAccount(); await detachCurrentAccount(); await signOutLocally(); setAccount({ status: 'guest' }); setMessage('Cloud account and synced data deleted. Local records remain on this device.'); }
        catch (error) { setMessage(errorMessage(error)); }
        finally { setBusy(false); }
      })(); } },
    ]);
  }

  return <Screen>
    <Heading eyebrow="ACCOUNT" title="Account & sync" subtitle="Workouts and food logs stay available offline. Sign in only when you want to sync across devices." />
    {account.status === 'unconfigured' ? <Card>
      <Label>CLOUD SYNC NOT SET UP</Label>
      <Text style={styles.body}>Guest mode is ready. Cloud accounts become available after a Supabase project is provisioned and this build is configured.</Text>
      <Text style={styles.caption}>Your local workouts, routines, food log, TDEE profile, and settings continue to work on this device.</Text>
    </Card> : account.status === 'signed_in' ? <>
      <Card>
        <Label>SIGNED IN</Label>
        <Text style={styles.title}>{account.email || 'Email account'}</Text>
        <Text style={styles.caption}>Cloud data belongs to this account. This device only uploads its local records when you choose to merge and sync.</Text>
        <Button title={busy ? 'Syncing…' : 'Merge local data and sync'} onPress={() => void syncLocal()} disabled={busy} />
        {lastSync?.lastSyncedAt || syncStatus.lastSyncedAt ? <Text style={styles.caption}>Last sync {new Date(lastSync?.lastSyncedAt ?? syncStatus.lastSyncedAt ?? '').toLocaleString()} · {lastSync?.pendingCount ?? syncStatus.pendingCount} pending{syncStatus.retryAfter ? ` · retry after ${new Date(syncStatus.retryAfter).toLocaleTimeString()}` : ''}</Text> : <Text style={styles.caption}>{syncStatus.pendingCount} local changes waiting to sync{syncStatus.retryAfter ? ` · retry after ${new Date(syncStatus.retryAfter).toLocaleTimeString()}` : ''}.</Text>}
        <Button title="Sign out and keep local data" onPress={() => void doSignOut()} secondary disabled={busy} />
      </Card>
      <Card><Label>PRIVACY</Label><Text style={styles.body}>Deleting the account removes cloud data. Local records remain on this device and can still be used offline.</Text><Pressable accessibilityRole="button" onPress={confirmDeleteAccount} disabled={busy}><Text style={styles.destructive}>Delete cloud account</Text></Pressable></Card>
    </> : <Card>
      <Label>OPTIONAL CLOUD ACCOUNT</Label>
      <View style={styles.modeRow}><Pressable onPress={() => setMode('sign_in')}><Text style={[styles.mode, mode === 'sign_in' && styles.selectedMode]}>Sign in</Text></Pressable><Pressable onPress={() => setMode('sign_up')}><Text style={[styles.mode, mode === 'sign_up' && styles.selectedMode]}>Create account</Text></Pressable></View>
      <TextInput accessibilityLabel="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="Email" placeholderTextColor={theme.muted} value={email} onChangeText={setEmail} style={styles.input} />
      <TextInput accessibilityLabel="Password" autoCapitalize="none" autoComplete={mode === 'sign_up' ? 'new-password' : 'password'} secureTextEntry placeholder="Password" placeholderTextColor={theme.muted} value={password} onChangeText={setPassword} style={styles.input} />
      <Button title={busy ? 'Please wait…' : mode === 'sign_up' ? 'Create account' : 'Sign in'} onPress={() => void submitAuth()} disabled={busy || !email.trim() || password.length < 8} />
      {mode === 'sign_in' ? <Pressable onPress={() => void resetPassword()} disabled={busy}><Text style={styles.reset}>Forgot password?</Text></Pressable> : null}
      <Text style={styles.caption}>Use a password with at least 8 characters. You can keep using the app as a guest at any time.</Text>
    </Card>}
    {message ? <Card><Text style={styles.body}>{message}</Text></Card> : null}
  </Screen>;
}

function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'Something went wrong. Try again.'; }

const styles = StyleSheet.create({ title: { color: theme.text, fontSize: 17, fontWeight: '800' }, body: { color: theme.text, lineHeight: 21 }, caption: { color: theme.muted, fontSize: 12, lineHeight: 18 }, modeRow: { flexDirection: 'row', gap: 20 }, mode: { color: theme.muted, fontWeight: '700', paddingVertical: 6 }, selectedMode: { color: theme.accent }, input: { minHeight: 48, paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceRaised, color: theme.text, fontSize: 16 }, destructive: { color: '#FF8A80', fontWeight: '800', paddingVertical: 8 }, reset: { color: theme.accent, fontWeight: '700', paddingVertical: 6 } });
