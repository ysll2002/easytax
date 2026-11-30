import { useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, Text } from 'react-native';
import { Banner, Button, Field, H1, P, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { WEB_BASE } from '@/lib/config';
import { colors, space } from '@/lib/theme';

export default function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(''); setBusy(true);
    try { await signIn(email.trim(), password); }
    catch (e) { setError(e instanceof Error ? e.message : 'Sign in failed.'); }
    finally { setBusy(false); }
  }

  return (
    <Screen>
      <H1>Sign in</H1>
      <P muted style={{ marginBottom: space(6) }}>Use the email and password for your MTD Buddy account.</P>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" onSubmitEditing={submit} />
      <Button title="Sign in" onPress={submit} loading={busy} disabled={!email || !password} />
      <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${WEB_BASE}/forgot-password`)} style={{ paddingVertical: space(4) }}>
        <Text style={{ color: colors.accent, fontWeight: '600', textAlign: 'center' }}>Forgot your password?</Text>
      </Pressable>
    </Screen>
  );
}
