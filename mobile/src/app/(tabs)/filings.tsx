import { useCallback, useState } from 'react';
import { RefreshControl, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api, type Filing } from '@/lib/api';
import { Banner, Card, Loading, P, Row, Screen } from '@/components/ui';
import { fmtDate, gbp } from '@/lib/format';
import { colors } from '@/lib/theme';

export default function Filings() {
  const [filings, setFilings] = useState<Filing[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    try { setFilings((await api<{ filings: Filing[] }>('/history')).filings); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load.'); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {filings === null && !error ? <Loading /> : null}
      {filings?.length === 0 ? <P muted>Nothing sent to HMRC yet. Your quarterly updates will appear here with HMRC's receipt.</P> : null}
      {filings?.map((f, i) => {
        const receipt = f.hmrc_response?.result?.submissionId ?? (f.hmrc_response?.result as { id?: string } | undefined)?.id;
        return (
          <Card key={f.id ?? i}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 4 }}>
              {f.filing_type === 'quarterly' ? 'Quarterly update' : f.filing_type} · {f.tax_year}
            </Text>
            {f.period_start && f.period_end ? <P muted>{fmtDate(f.period_start)} – {fmtDate(f.period_end)}</P> : null}
            {f.turnover != null ? <Row label="Income" value={gbp(Number(f.turnover))} /> : null}
            {f.total_expenses != null ? <Row label="Expenses" value={gbp(Number(f.total_expenses))} /> : null}
            {f.submitted_at ? <Row label="Sent" value={new Date(f.submitted_at).toLocaleString('en-GB')} /> : null}
            {receipt ? <Row label="HMRC reference" value={String(receipt)} /> : null}
          </Card>
        );
      })}
    </Screen>
  );
}
