import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { api, ApiError, type Filing, type Me, type QuarterTotals } from '@/lib/api';
import { Banner, Button, Card, Disclaimer, H2, Loading, P, Row, Screen } from '@/components/ui';
import { EXPENSE_LABELS, gbp, hmrcTaxYear, isoDate, quarterByStart } from '@/lib/format';
import { space } from '@/lib/theme';

export default function Quarter() {
  const { start } = useLocalSearchParams<{ start: string }>();
  const q = quarterByStart(String(start));
  const [totals, setTotals] = useState<QuarterTotals | null>(null);
  const [empty, setEmpty] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [filing, setFiling] = useState<Filing | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!q) return;
    setError(''); setEmpty(false);
    const s = isoDate(q.periodStart), e = isoDate(q.periodEnd);
    try {
      const [m, h] = await Promise.all([api<Me>('/me'), api<{ filings: Filing[] }>('/history')]);
      setMe(m);
      setFiling(h.filings.find(f => f.filing_type === 'quarterly' && f.period_start === s && (f.income_source ?? 'self-employment') === 'self-employment') ?? null);
      try { setTotals(await api<QuarterTotals>('/quarter-totals', { query: { start: s, end: e } })); }
      catch (err) { if (err instanceof ApiError && err.status === 404) { setTotals(null); setEmpty(true); } else throw err; }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load.'); }
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (!q) return <Screen><Banner tone="error">Unknown quarter.</Banner></Screen>;

  const ended = q.periodEnd.getTime() < Date.now();
  const totalExpenses = totals ? Object.values(totals.expenses).reduce((a, b) => a + b, 0) : 0;
  const canSend = !!(me?.hmrcFromApp && me.hmrc.connected && totals && !filing && totals.unreviewed === 0);

  async function send() {
    if (!q || !totals) return;
    setBusy(true); setError('');
    try {
      await api('/hmrc/submit-quarter', {
        method: 'POST',
        body: { taxYear: hmrcTaxYear(q), periodStartDate: isoDate(q.periodStart), periodEndDate: isoDate(q.periodEnd), turnover: totals.turnover, expenses: totals.expenses },
      });
      Alert.alert('Sent to HMRC', 'Your quarterly update was accepted. You can see the receipt under "Sent to HMRC".');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Sending failed.'); }
    finally { setBusy(false); }
  }

  function confirm() {
    Alert.alert(
      'Send to HMRC?',
      `${q!.key} ${q!.taxYear}: income ${gbp(totals!.turnover)}, expenses ${gbp(totalExpenses)}.${totals!.yearToDate ? ' HMRC receives your year-to-date totals from 6 April.' : ''} Once sent, records in this quarter are locked.`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Send', onPress: () => void send() }],
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: `${q.key} ${q.taxYear}` }} />
      <P muted style={{ marginBottom: space(4) }}>{q.periodLabel} · due {q.deadlineLabel}</P>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {filing ? <Banner tone="success">Sent to HMRC{filing.submitted_at ? ` on ${new Date(filing.submitted_at).toLocaleDateString('en-GB')}` : ''}.</Banner> : null}

      {!totals && !empty && !error ? <Loading /> : null}
      {empty ? (
        <Card>
          <H2>No records yet</H2>
          <P muted>Add your income and expenses for this quarter, or import a bank statement.</P>
          <Button title="Add a record" onPress={() => router.push('/record/new')} />
          <Button title="Import CSV" variant="secondary" onPress={() => router.push('/import')} />
        </Card>
      ) : null}

      {totals ? (
        <>
          <Card>
            <H2>This quarter</H2>
            <Row label="Income (turnover)" value={gbp(totals.turnover)} strong />
            {Object.entries(totals.expenses).filter(([, v]) => v !== 0).map(([k, v]) => <Row key={k} label={EXPENSE_LABELS[k] ?? k} value={gbp(v)} />)}
            <Row label="Total expenses" value={gbp(totalExpenses)} strong />
          </Card>
          {totals.yearToDate ? (
            <Card>
              <H2>What HMRC receives</H2>
              <P muted style={{ marginBottom: space(2) }}>From 2025–26, each update sends your totals from 6 April to the end of this quarter.</P>
              <Row label="Income since 6 April" value={gbp(totals.yearToDate.turnover)} strong />
              <Row label="Expenses since 6 April" value={gbp(Object.values(totals.yearToDate.expenses).reduce((a, b) => a + b, 0))} strong />
            </Card>
          ) : null}
          {totals.unreviewed > 0 ? <Banner>{totals.unreviewed} record{totals.unreviewed === 1 ? ' is' : 's are'} still to sort. Sort them on Records before you send.</Banner> : null}
          {!filing && me && !me.hmrcFromApp ? <Banner>Sending to HMRC from the app is coming soon. Your records are saved, so you can send this update on mtdbuddy.com today.</Banner> : null}
          {!filing && me?.hmrcFromApp && !me.hmrc.connected ? <Banner>Connect to HMRC on the Home tab first.</Banner> : null}
          {!filing && !ended ? <P muted style={{ marginBottom: space(2) }}>This quarter ends on {q.periodLabel.split(' – ')[1]}. You can send it after that.</P> : null}
          {!filing ? <Button title="Send to HMRC" onPress={confirm} loading={busy} disabled={!canSend || !ended} /> : null}
        </>
      ) : null}
      <Disclaimer />
    </Screen>
  );
}
