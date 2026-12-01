import { useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Text } from 'react-native';
import { Banner, Button, Field, H1, P, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { WEB_BASE } from '@/lib/config';
import { colors, space } from '@/lib/theme';

export default function Register() {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    setBusy(true);
    try { await register(name.trim(), email.trim(), password); }
    catch (e) { setError(e instanceof Error ? e.message : 'Registration failed.'); }
    finally { setBusy(false); }
  }

  return (
    <Screen>
      <H1>Create your account</H1>
      <P muted style={{ marginBottom: space(6) }}>Free for individuals. No card needed.</P>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <Field label="Password (8+ characters)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <Button title="Create account" onPress={submit} loading={busy} disabled={!email || !password} />
      <P muted style={{ fontSize: 13, marginTop: space(4) }}>
        By creating an account you agree to our{' '}
        <Text style={{ color: colors.accent }} onPress={() => WebBrowser.openBrowserAsync(`${WEB_BASE}/terms`)}>terms</Text> and{' '}
        <Text style={{ color: colors.accent }} onPress={() => WebBrowser.openBrowserAsync(`${WEB_BASE}/privacy`)}>privacy policy</Text>.
        Accounting firms sign up on mtdbuddy.com.
      </P>
    </Screen>
  );
}
