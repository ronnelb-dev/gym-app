import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';

import { completeAuthCallback, updateAccountPassword } from '@/lib/account';
import { theme } from '@/constants/theme';

export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{ code?: string; access_token?: string; refresh_token?: string; error_description?: string }>();
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    let handled = false;
    async function finish(url: string) {
      if (handled) return;
      handled = true;
      try {
        const result = await completeAuthCallback(url);
        if (!active) return;
        if (result === 'recovery') setRecovery(true);
        else router.replace('/settings/account');
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not confirm the account.');
      }
    }
    const subscription = Linking.addEventListener('url', ({ url }) => { void finish(url); });
    void Linking.getInitialURL().then((url) => {
      if (url) return finish(url);
      if (params.code || params.access_token || params.error_description) {
        const search = new URLSearchParams();
        if (params.code) search.set('code', params.code);
        if (params.error_description) search.set('error_description', params.error_description);
        const fragment = new URLSearchParams();
        if (params.access_token) fragment.set('access_token', params.access_token);
        if (params.refresh_token) fragment.set('refresh_token', params.refresh_token);
        const urlFromParams = `kinetrek://auth/callback?${search.toString()}${fragment.size ? `#${fragment.toString()}` : ''}`;
        return finish(urlFromParams);
      }
      return undefined;
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not open the confirmation link.'); });
    return () => { active = false; subscription.remove(); };
  }, [params.access_token, params.code, params.error_description, params.refresh_token]);

  async function savePassword() {
    setSaving(true); setError('');
    try { await updateAccountPassword(password); router.replace('/settings/account'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update the password.'); }
    finally { setSaving(false); }
  }

  return <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12 }}>
    {recovery ? <>
      <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800' }}>Choose a new password</Text>
      <TextInput accessibilityLabel="New password" secureTextEntry autoComplete="new-password" placeholder="New password" placeholderTextColor={theme.muted} value={password} onChangeText={setPassword} style={{ width: '100%', minHeight: 48, paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, color: theme.text }} />
      <Text onPress={() => void savePassword()} style={{ color: theme.accent, fontWeight: '800' }}>{saving ? 'Saving…' : 'Update password'}</Text>
      {error ? <Text style={{ color: '#FF8A80', textAlign: 'center' }}>{error}</Text> : null}
    </> : error ? <Text style={{ color: theme.text, textAlign: 'center' }}>{error}</Text> : <><ActivityIndicator color={theme.accent} /><Text style={{ color: theme.text }}>Confirming account…</Text></>}
  </View>;
}
