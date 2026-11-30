import { useState } from 'react';
import { router } from 'expo-router';
import { Banner, Button, Field, P, Screen } from '@/components/ui';
import { Chips } from '@/components/Chips';
import { api } from '@/lib/api';
import { EXPENSE_LABELS, isoDate } from '@/lib/format';
import { space } from '@/lib/theme';

type Kind = 'business_income' | 'business_expense' | 'personal';
const KINDS: { key: Kind; label: string }[] = [
  { key: 'business_income', label: 'Business income' },
  { key: 'business_expense', label: 'Business expense' },
  { key: 'personal', label: 'Personal' },
];
const BUCKETS = Object.entries(EXPENSE_LABELS).map(([key, label]) => ({ key, label }));

export default function NewRecord() {
  const [kind, setKind] = useState<Kind>('business_income');
  const [bucket, setBucket] = useState('otherExpenses');
  const [date, setDate] = useState(isoDate(new Date()));
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setError('');
    const value = Number(amount.replace(/[£,\s]/g, ''));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setError('Enter the date as YYYY-MM-DD.'); return; }
    if (!description.trim()) { setError('Add a short description.'); return; }
    if (!Number.isFinite(value) || value <= 0) { setError('Enter an amount greater than £0.'); return; }
    // Money in is positive, money out negative (same as the website).
    const signed = kind === 'business_income' ? value : -value;
    setBusy(true);
    try {
      await api('/records', {
        method: 'POST',
        body: {
          source: 'manual',
          records: [{ date, description: description.trim(), amount: signed, category: kind, ...(kind === 'business_expense' ? { expenseBucket: bucket } : {}) }],
        },
      });
      router.back();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); }
    finally { setBusy(false); }
  }

  return (
    <Screen>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Chips options={KINDS} value={kind} onChange={setKind} />
      {kind === 'business_expense' ? (<><P muted style={{ marginBottom: space(2) }}>Expense type</P><Chips options={BUCKETS} value={bucket} onChange={setBucket} /></>) : null}
      <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      <Field label="Description" value={description} onChangeText={setDescription} placeholder={kind === 'business_income' ? 'e.g. Invoice 104, Smith & Co' : 'e.g. Fuel'} />
      <Field label="Amount (£)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      <Button title="Save record" onPress={save} loading={busy} />
    </Screen>
  );
}
