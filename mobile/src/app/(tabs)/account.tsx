import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { api, type Me } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { APP_VERSION, WEB_BASE } from '@/lib/config';
import { Banner, Button, Card, Field, H2, P, Screen } from '@/components/ui';
import { colors, space } from '@/lib/theme';

const NINO_RE = /^[A-CEGHJ-PR-TW-Z]{2}\d{6}[A-D]$/;

export default function Account() {
  const { signOut } = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [nino, setNino] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useFocusEffect(useCallback(() => {
    api<Me>('/me').then(setMe).catch(() => {});
    api<{ nino: string | null }>('/tax-ids').then(r => setNino(r.nino ?? '')).catch(() => {});
  }, []));

  async function saveNino() {
    const v = nino.replace(/\s/g, '').toUpperCase();
    if (!NINO_RE.test(v)) { setMsg({ tone: 'error', text: 'That doesn\'t look like a National Insurance number (e.g. QQ123456C).' }); return; }
    setSaving(true); setMsg(null);
    try { await api('/tax-ids', { method: 'PUT', body: { nino: v } }); setNino(v); setMsg({ tone: 'success', text: 'Saved.' }); }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save.' }); }
    finally { setSaving(false); }
  }

  async function deleteAccount() {
    setDeleting(true);
    try {
      await api('/me', { method: 'DELETE', body: { confirm: 'DELETE' } });
      Alert.alert('Request received', 'We have disconnected HMRC and will delete your account and records within 30 days. We\'ll email you when it\'s done.');
      await signOut();
    } catch (e) { Alert.alert('Could not send', e instanceof Error ? e.message : ''); }
    finally { setDeleting(false); }
  }

  const link = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="link" onPress={onPress} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: colors.accent, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen>
      <Card>
        <H2>{me?.user?.name || 'Your account'}</H2>
        <P muted>{me?.user?.email}</P>
        <P muted style={{ marginTop: space(2) }}>HMRC: {me?.hmrc.connected ? 'connected' : 'not connected'}</P>
      </Card>

      <Card>
        <H2>National Insurance number</H2>
        <P muted style={{ marginBottom: space(3) }}>HMRC uses this to find your self-employment business.</P>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        <Field label="NI number" value={nino} onChangeText={setNino} autoCapitalize="characters" autoCorrect={false} placeholder="QQ123456C" />
        <Button title="Save" onPress={saveNino} loading={saving} disabled={!nino} />
      </Card>

      <Card>
        <H2>Help and legal</H2>
        {link('Privacy policy', () => WebBrowser.openBrowserAsync(`${WEB_BASE}/privacy`))}
        {link('Terms', () => WebBrowser.openBrowserAsync(`${WEB_BASE}/terms`))}
        {link('Email support', () => Linking.openURL('mailto:support@mtdbuddy.com'))}
        {link('Open MTD Buddy on the web', () => WebBrowser.openBrowserAsync(WEB_BASE))}
      </Card>

      <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />

      <Card style={{ marginTop: space(8), borderColor: colors.redSoft }}>
        <H2>Delete account</H2>
        <P muted style={{ marginBottom: space(3) }}>
          This disconnects HMRC now and deletes your account and records within 30 days. Updates you have already sent stay with HMRC, and some data is kept for a set time as our privacy policy explains. Type DELETE to confirm.
        </P>
        <TextInput value={deleteText} onChangeText={setDeleteText} autoCapitalize="characters" accessibilityLabel="Type DELETE to confirm"
          style={{ minHeight: 48, borderWidth: 1.5, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, fontSize: 16, color: colors.ink, backgroundColor: colors.card }} />
        <Button title="Delete my account" variant="danger" onPress={deleteAccount} loading={deleting} disabled={deleteText !== 'DELETE'} />
      </Card>

      <View style={{ marginTop: space(6) }}>
        <P muted style={{ fontSize: 12, textAlign: 'center' }}>MTD Buddy {APP_VERSION} · Finance Panda Limited{me?.hmrcEnvironment === 'sandbox' ? ' · HMRC sandbox' : ''}</P>
      </View>
    </Screen>
  );
}
