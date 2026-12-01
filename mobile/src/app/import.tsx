import { useState } from 'react';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { parseCsv, guessColumns, extractRows, type StatementRow } from '@shared/csv-statement';
import { api } from '@/lib/api';
import { Banner, Button, Card, H2, P, Row, Screen } from '@/components/ui';
import { fmtDate, gbp } from '@/lib/format';
import { space } from '@/lib/theme';

// Bank statement import: the same CSV parser as the website (lib/csv-statement.ts).
// Imported lines arrive as "To sort"; the user marks each one on Records.
export default function ImportCsv() {
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ added: number; duplicates: number; filed: number } | null>(null);
  const [busy, setBusy] = useState(false);

  async function pick() {
    setError(''); setResult(null);
    const res = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    try {
      const text = new File(asset.uri).textSync();
      const all = parseCsv(text);
      if (all.length < 2) { setError('That file has no rows we can read.'); return; }
      const map = guessColumns(all[0]);
      if (map.date < 0 || map.description < 0 || (map.amount < 0 && map.moneyIn < 0 && map.moneyOut < 0)) {
        setError('We could not find the date, description and amount columns. Export a CSV from your bank\'s website and try again.');
        return;
      }
      const { ok, skipped: sk } = extractRows(all.slice(1), map);
      setRows(ok); setSkipped(sk); setFileName(asset.name);
    } catch { setError('Could not read that file.'); }
  }

  async function upload() {
    if (!rows?.length) return;
    setBusy(true); setError('');
    try {
      let added = 0, duplicates = 0, filed = 0;
      for (let i = 0; i < rows.length; i += 2000) {
        const r = await api<{ added: number; duplicates: number; filed: number }>('/records', { method: 'POST', body: { source: 'csv', records: rows.slice(i, i + 2000) } });
        added += r.added; duplicates += r.duplicates; filed += r.filed ?? 0;
      }
      setResult({ added, duplicates, filed });
      setRows(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Import failed.'); }
    finally { setBusy(false); }
  }

  const income = rows?.filter(r => r.amount > 0).reduce((a, r) => a + r.amount, 0) ?? 0;
  const out = rows?.filter(r => r.amount < 0).reduce((a, r) => a + r.amount, 0) ?? 0;

  return (
    <Screen>
      <P muted style={{ marginBottom: space(4) }}>
        Download a CSV statement from your bank's website or app, then choose it here. MTD Buddy does not connect to your bank.
      </P>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {result ? (
        <Banner tone="success">
          Added {result.added} record{result.added === 1 ? '' : 's'}.{result.duplicates ? ` ${result.duplicates} were already imported.` : ''}{result.filed ? ` ${result.filed} were in a quarter already sent to HMRC and were skipped.` : ''} Mark each one on Records.
        </Banner>
      ) : null}
      {rows ? (
        <Card>
          <H2>{fileName}</H2>
          <Row label="Lines found" value={String(rows.length)} />
          {skipped ? <Row label="Lines skipped" value={String(skipped)} /> : null}
          <Row label="Money in" value={gbp(income)} />
          <Row label="Money out" value={gbp(out)} />
          {rows[0] ? <P muted style={{ fontSize: 13, marginTop: space(2) }}>First line: {fmtDate(rows[0].date)} · {rows[0].description} · {gbp(rows[0].amount)}</P> : null}
          <Button title={`Import ${rows.length} lines`} onPress={upload} loading={busy} disabled={!rows.length} />
        </Card>
      ) : null}
      <Button title={rows ? 'Choose a different file' : 'Choose CSV file'} variant={rows ? 'secondary' : 'primary'} onPress={pick} />
      {result ? <Button title="Done" variant="secondary" onPress={() => router.back()} /> : null}
    </Screen>
  );
}
