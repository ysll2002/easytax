import { useCallback, useState } from 'react';
import { RefreshControl, Text, View, Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { api, type Me, type Filing } from '@/lib/api';
import { Banner, Button, Card, Disclaimer, H1, H2, Loading, P, Screen } from '@/components/ui';
import { currentYearQuarters, daysUntil, isoDate, nextQuarterDeadline } from '@/lib/format';
import { colors, radius, space } from '@/lib/theme';

export default function Home() {
  const [me, setMe] = useState<Me | null>(null);
  const [filings, setFilings] = useState<Filing[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [m, h] = await Promise.all([api<Me>('/me'), api<{ filings: Filing[] }>('/history')]);
      setMe(m); setFilings(h.filings);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load.'); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function connectHmrc() {
    setConnecting(true); setError('');
    try {
      const { url, returnUrl } = await api<{ url: string; returnUrl: string }>('/hmrc/connect');
      const result = await WebBrowser.openAuthSessionAsync(url, returnUrl);
      if (result.type === 'success') {
        const status = new URL(result.url).searchParams.get('status');
        if (status !== 'connected') setError('HMRC did not connect. Please try again.');
      }
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open HMRC.'); }
    finally { setConnecting(false); }
  }

  if (!me && !error) return <Loading />;

  const next = nextQuarterDeadline();
  const filedStarts = new Set(filings.filter(f => f.filing_type === 'quarterly' && (f.income_source ?? 'self-employment') === 'self-employment').map(f => f.period_start));
  const quarters = currentYearQuarters();

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <H1>{me?.user?.name ? `Hi ${me.user.name.split(' ')[0]}` : 'Your MTD'}</H1>
      {error ? <Banner tone="error">{error}</Banner> : null}

      {next ? (
        <Card style={{ backgroundColor: colors.ink, borderColor: colors.ink }}>
          <Text style={{ color: '#CFC6B8', fontSize: 13, fontWeight: '600', letterSpacing: 0.5 }}>NEXT QUARTERLY UPDATE</Text>
          <Text style={{ color: colors.bg, fontSize: 26, fontWeight: '700', marginTop: space(1), fontFamily: 'Georgia' }}>{next.deadlineLabel}</Text>
          <Text style={{ color: '#CFC6B8', fontSize: 14, marginTop: space(1) }}>
            {next.key} {next.taxYear} · {next.periodLabel} · {daysUntil(next.deadline)} days left
          </Text>
        </Card>
      ) : null}

      {me && !me.hmrc.connected ? (
        <Card>
          <H2>Connect to HMRC</H2>
          <P muted style={{ marginBottom: space(2) }}>
            Sign in with your HMRC (Government Gateway) details once, so MTD Buddy can send your quarterly updates. HMRC's sign-in opens in your browser.
          </P>
          {me.hmrcFromApp
            ? <Button title="Connect HMRC" onPress={connectHmrc} loading={connecting} />
            : <>
                <Banner>Connecting to HMRC from the app is coming soon. For now, connect on mtdbuddy.com with the same account. You can keep and sort your records here.</Banner>
                <Button title="Open mtdbuddy.com" variant="secondary" onPress={() => WebBrowser.openBrowserAsync('https://mtdbuddy.com/dashboard/individual/hmrc')} />
              </>}
        </Card>
      ) : null}

      {me?.hmrc.connected && !me.hmrc.hasNino ? (
        <Banner>Add your National Insurance number in Account so we can find your business with HMRC.</Banner>
      ) : null}

      <H2>This tax year</H2>
      {quarters.length === 0 ? <P muted>Your first quarter starts on 6 April.</P> : null}
      {quarters.slice().reverse().map(q => {
        const start = isoDate(q.periodStart);
        const filed = filedStarts.has(start);
        const ended = q.periodEnd.getTime() < Date.now();
        return (
          <Pressable key={start} accessibilityRole="button" onPress={() => router.push({ pathname: '/quarter/[start]', params: { start } })}>
            <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.ink }}>{q.key} · {q.periodLabel}</Text>
                <Text style={{ fontSize: 14, color: colors.muted, marginTop: 2 }}>Due {q.deadlineLabel}</Text>
              </View>
              <View style={{ paddingHorizontal: space(2.5), paddingVertical: space(1), borderRadius: radius.sm, backgroundColor: filed ? colors.greenSoft : ended ? colors.accentSoft : colors.line }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: filed ? colors.green : colors.ink }}>{filed ? 'Sent' : ended ? 'Ready to send' : 'In progress'}</Text>
              </View>
            </Card>
          </Pressable>
        );
      })}

      <Button title="Add a record" variant="secondary" onPress={() => router.push('/record/new')} />
      <Disclaimer />
    </Screen>
  );
}
