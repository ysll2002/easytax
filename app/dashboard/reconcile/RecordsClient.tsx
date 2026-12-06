'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import ReconcileChat from '@/components/ReconcileChat';
import type { ReconcileAction, Tx } from '@/app/api/ai/reconcile/route';
import {
  EXPENSE_BUCKETS, suggestBucket, bucketOf,
  INCOME_SOURCES, PROPERTY_INCOME_BUCKETS, PROPERTY_EXPENSE_BUCKETS, propertyBucketOf,
  type BusinessRecord, type RecordCategory, type ExpenseBucket, type IncomeSource, type PropertyBucket,
} from '@/lib/records';
import { parseCsv, guessColumns, extractRows, type ColumnMap, type StatementRow } from '@/lib/csv-statement';
import { recordsUrl, aiSortIds } from '@/lib/records-client';

// The Records page: the customer's digital record for MTD. Records are added
// by hand or imported from a CSV statement the customer downloads from their
// bank, then marked as business income, business expense or personal. The
// quarterly update and the company reports are added up from these records.

// Labels come from messages: recordLabels.cat.<value>.
const CATEGORIES: { value: RecordCategory; color: string; bg: string }[] = [
  { value: 'unreviewed',       color: '#6B6256', bg: '#F0EBE1' },
  { value: 'business_income',  color: '#4B6A4E', bg: '#E2EDE2' },
  { value: 'business_expense', color: '#8A6418', bg: '#F5EDDC' },
  { value: 'personal',         color: '#6B6256', bg: '#F0EBE1' },
];

type Filter = 'all' | RecordCategory;
const MAX_UNDO = 20;
const ID_CHUNK = 200;

const card = { padding: '1.25rem', borderRadius: '1rem', backgroundColor: '#FDFCF8', border: '1px solid #DDD5C8' } as const;
const input = { width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.6rem', border: '1px solid #B8AE9F', backgroundColor: '#FDFCF8', fontSize: '0.875rem', color: '#1C1208' } as const;
const labelStyle = { display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#1C1208', marginBottom: '0.3rem' } as const;
const primaryBtn = { padding: '0.6rem 1.2rem', borderRadius: '2rem', border: 'none', backgroundColor: '#A04E1C', color: '#FDFCF8', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' } as const;
const secondaryBtn = { padding: '0.5rem 1rem', borderRadius: '2rem', border: '1px solid #DDD5C8', backgroundColor: '#F0EBE1', color: '#1C1208', fontWeight: 500, fontSize: '0.8rem', cursor: 'pointer' } as const;

const gbp = (n: number) => `£${Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);



async function send(url: string, method: 'PATCH' | 'DELETE', body: object) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
}

// PATCH in chunks, grouped by the value being set.
async function patchGroups(url: string, groups: Map<string, string[]>, field: 'category' | 'expenseBucket' | 'incomeSource' | 'propertyBucket') {
  for (const [value, ids] of groups) {
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      await send(url, 'PATCH', { ids: ids.slice(i, i + ID_CHUNK), [field]: value === '' ? null : value });
    }
  }
}

export default function RecordsClient({ title, intro, clientId, headingLevel = 1 }: { title: string; intro: string; clientId?: string; headingLevel?: 1 | 2 }) {
  const t = useTranslations('records');
  const tl = useTranslations('recordLabels');
  const locale = useLocale();
  const url = recordsUrl(clientId);
  const [records, setRecords] = useState<BusinessRecord[]>([]);
  const [history, setHistory] = useState<BusinessRecord[][]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [panel, setPanel] = useState<'none' | 'add' | 'import'>('none');
  const [sorting, setSorting] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(async (): Promise<BusinessRecord[] | null> => {
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      const list: BusinessRecord[] = data.records ?? [];
      setRecords(list);
      setError('');
      return list;
    } catch {
      setError(t('loadFailed'));
      return null;
    } finally {
      setLoading(false);
    }
  }, [url, t]);

  // Sort every unreviewed record with AI, AI_BATCH at a time. Records the AI
  // is not sure about stay unreviewed for the customer to sort.
  const sortWithAi = useCallback(async (list: BusinessRecord[]) => {
    const ids = list.filter(r => r.category === 'unreviewed').map(r => r.id);
    if (!ids.length) return;
    setHistory([]); // undo history predates the AI changes
    const { sorted, failed } = await aiSortIds(clientId, ids, (done, total) => setSorting({ done, total }));
    setSorting(null);
    await load();
    const left = ids.length - sorted;
    setStatus(t('aiSorted', { sorted, total: ids.length })
      + (left ? ' ' + t(failed ? 'aiLeftFailed' : 'aiLeft', { left }) : '')
      + ' ' + t('aiCheck'));
  }, [clientId, load, t]);

  useEffect(() => { load(); }, [load]);

  // Apply a change locally, then save it. On failure, reload from the server
  // so the screen never shows something that was not saved.
  const commit = useCallback(async (next: BusinessRecord[], save: () => Promise<void>) => {
    setHistory(h => [...h.slice(-MAX_UNDO + 1), records]);
    setRecords(next);
    try { await save(); }
    catch { setError(t('saveFailed')); load(); }
  }, [records, load, t]);

  // Records in a quarter already filed with HMRC cannot change.
  const lockedIds = useMemo(() => new Set(records.filter(r => r.locked).map(r => r.id)), [records]);
  const unlocked = (ids: string[]) => ids.filter(id => !lockedIds.has(id));

  const setCategory = (allIds: string[], category: RecordCategory) => {
    const ids = unlocked(allIds);
    if (!ids.length) return;
    const idSet = new Set(ids);
    const next = records.map(r => idSet.has(r.id) ? { ...r, category, ai_categorised: false } : r);
    commit(next, () => patchGroups(url, new Map([[category, ids]]), 'category'));
  };

  const setBucket = (id: string, bucket: ExpenseBucket) => {
    if (lockedIds.has(id)) return;
    const next = records.map(r => r.id === id ? { ...r, expense_bucket: bucket, ai_categorised: false } : r);
    commit(next, () => patchGroups(url, new Map([[bucket, [id]]]), 'expenseBucket'));
  };

  // Which income source a record counts towards, and for property records
  // the HMRC property category. Self-employment is the default.
  const setSource = (id: string, source: IncomeSource) => {
    if (lockedIds.has(id)) return;
    const next = records.map(r => r.id === id ? { ...r, income_source: source, property_bucket: source === 'self-employment' ? null : r.property_bucket, property_id: source === 'foreign-property' ? r.property_id : null } : r);
    commit(next, () => patchGroups(url, new Map([[source, [id]]]), 'incomeSource'));
  };
  const setPropertyBucket = (id: string, bucket: PropertyBucket) => {
    if (lockedIds.has(id)) return;
    const next = records.map(r => r.id === id ? { ...r, property_bucket: bucket } : r);
    commit(next, () => patchGroups(url, new Map([[bucket, [id]]]), 'propertyBucket'));
  };
  const setPropertyId = (id: string, propertyId: string) => {
    if (lockedIds.has(id)) return;
    const raw = propertyId.trim();
    const value = raw ? (/^[a-z]{3}$/i.test(raw) ? raw.toUpperCase() : raw.toLowerCase()) : null;
    if (value && !/^([0-9a-f-]{36}|[A-Z]{3})$/.test(value)) { setError(t('propertyIdInvalid')); return; }
    const next = records.map(r => r.id === id ? { ...r, property_id: value } : r);
    commit(next, () => send(url, 'PATCH', { ids: [id], propertyId: value }));
  };

  const remove = (id: string) => {
    const r = records.find(x => x.id === id);
    if (!r || r.locked || !window.confirm(t('confirmDelete', { description: r.description, amount: gbp(r.amount), date: r.txn_date }))) return;
    setRecords(prev => prev.filter(x => x.id !== id));
    setHistory([]); // undo cannot bring back a deleted record
    send(url, 'DELETE', { ids: [id] }).then(() => setStatus(t('deleted'))).catch(() => { setError(t('deleteFailed')); load(); });
  };

  const applyActions = (actions: ReconcileAction[]) => {
    let next = records;
    const groups = new Map<string, string[]>();
    for (const raw of actions) {
      const action = { ...raw, ids: unlocked(raw.ids) };
      if (!action.ids.length) continue;
      const idSet = new Set(action.ids);
      next = next.map(r => idSet.has(r.id) ? { ...r, category: action.category, ai_categorised: false } : r);
      groups.set(action.category, [...(groups.get(action.category) ?? []), ...action.ids]);
    }
    commit(next, () => patchGroups(url, groups, 'category'));
  };

  const undo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    const byId = new Map(prev.map(r => [r.id, r]));
    const cats = new Map<string, string[]>();
    const buckets = new Map<string, string[]>();
    for (const r of records) {
      const before = byId.get(r.id);
      if (!before) continue;
      if (before.category !== r.category) cats.set(before.category, [...(cats.get(before.category) ?? []), r.id]);
      if (before.expense_bucket !== r.expense_bucket) {
        const k = before.expense_bucket ?? '';
        buckets.set(k, [...(buckets.get(k) ?? []), r.id]);
      }
    }
    setHistory(h => h.slice(0, -1));
    setRecords(prev);
    patchGroups(url, cats, 'category').then(() => patchGroups(url, buckets, 'expenseBucket'))
      .catch(() => { setError(t('undoFailed')); load(); });
  };

  const filtered = useMemo(() => records.filter(r => {
    if (filter !== 'all' && r.category !== filter) return false;
    if (search && !r.description.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [records, filter, search]);

  const counts = Object.fromEntries(CATEGORIES.map(c => [c.value, records.filter(r => r.category === c.value).length])) as Record<RecordCategory, number>;
  const income = records.filter(r => r.category === 'business_income').reduce((s, r) => s + r.amount, 0);
  const spend = records.filter(r => r.category === 'business_expense').reduce((s, r) => s - r.amount, 0);

  const chatTx: Tx[] = useMemo(() => records.map(r => ({
    transaction_id: r.id, timestamp: r.txn_date, description: r.description,
    amount: r.amount, currency: 'GBP', category: r.category,
  })), [records]);

  const onAdded = (msg: string) => { setStatus(msg); setPanel('none'); load(); };
  const onImported = async (msg: string) => {
    setStatus(msg); setPanel('none');
    const list = await load();
    if (list) await sortWithAi(list);
  };
  const aiCount = records.filter(r => r.ai_categorised).length;

  return (
    <div className="flex flex-col lg:flex-row h-full" style={{ minHeight: 0 }}>
      <div className="flex-1 overflow-y-auto p-4 sm:p-8" style={{ minWidth: 0 }}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-4">
          <div style={{ maxWidth: '40rem' }}>
            {headingLevel === 1
              ? <h1 style={{ fontFamily: 'var(--font-display), Playfair Display, Georgia, serif', fontSize: '2rem', fontWeight: 700, color: '#1C1208', marginBottom: '0.4rem' }}>{title}</h1>
              : <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#1C1208', marginBottom: '0.4rem' }}>{title}</h2>}
            <p style={{ color: '#4A4035', fontSize: '0.9rem', lineHeight: 1.6 }}>{intro}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
            <button type="button" style={primaryBtn} aria-expanded={panel === 'add'} onClick={() => setPanel(p => p === 'add' ? 'none' : 'add')}>{t('addBtn')}</button>
            <button type="button" style={secondaryBtn} aria-expanded={panel === 'import'} onClick={() => setPanel(p => p === 'import' ? 'none' : 'import')}>{t('importBtn')}</button>
            {records.length > 0 && (
              <button type="button" style={{ ...secondaryBtn, backgroundColor: chatOpen ? '#1C1208' : '#F0EBE1', color: chatOpen ? '#FDFCF8' : '#1C1208' }} aria-pressed={chatOpen} onClick={() => setChatOpen(o => !o)}>{t('aiAssistant')}</button>
            )}
          </div>
        </div>

        <div aria-live="polite">
          {status && <p role="status" className="mb-4 text-sm" style={{ color: '#4B6A4E', fontWeight: 600 }}>{status}</p>}
        </div>
        {error && <div role="alert" className="p-4 rounded-xl mb-4 text-sm" style={{ backgroundColor: '#FEE2E2', color: '#991B1B' }}>{error}</div>}

        {panel === 'add' && <AddRecordForm url={url} onDone={onAdded} onCancel={() => setPanel('none')} />}
        {panel === 'import' && <CsvImport url={url} onDone={onImported} onCancel={() => setPanel('none')} />}

        {sorting && (
          <div role="status" className="p-4 rounded-xl mb-4 text-sm" style={{ backgroundColor: '#F5EDDC', color: '#1C1208' }}>
            <p className="font-semibold mb-2">{t('sortingProgress', { done: sorting.done, total: sorting.total })}</p>
            <div aria-hidden="true" style={{ height: 6, borderRadius: 3, backgroundColor: '#E8DCC4' }}>
              <div style={{ height: 6, borderRadius: 3, backgroundColor: '#A04E1C', width: `${Math.round((sorting.done / Math.max(sorting.total, 1)) * 100)}%`, transition: 'width 0.3s' }} />
            </div>
          </div>
        )}
        {!sorting && (counts.unreviewed > 0 || aiCount > 0) && records.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl mb-4 text-sm" style={{ backgroundColor: '#F0EBE1', color: '#1C1208' }}>
            {aiCount > 0 && <span>{t.rich('aiSortedNote', { count: aiCount, b: c => <strong>{c}</strong>, tag: () => <AiTag /> })}</span>}
            {counts.unreviewed > 0 && (
              <button type="button" style={primaryBtn} onClick={() => sortWithAi(records)}>{t('sortUnreviewed', { count: counts.unreviewed })}</button>
            )}
          </div>
        )}

        {loading ? (
          <p style={{ textAlign: 'center', padding: '3rem', color: '#6B6256' }}>{t('loading')}</p>
        ) : records.length === 0 ? (
          panel === 'none' && (
            <div style={{ ...card, backgroundColor: '#F0EBE1' }}>
              <p className="font-semibold mb-1" style={{ color: '#1C1208' }}>{t('emptyTitle')}</p>
              <p className="text-sm" style={{ color: '#4A4035', lineHeight: 1.6 }}>
                {t('emptyBody')}
              </p>
            </div>
          )
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
              {[
                { label: t('statIncome'), value: gbp(income), color: '#4B6A4E' },
                { label: t('statExpenses'), value: gbp(spend), color: '#8A6418' },
                { label: t('statUnreviewed'), value: String(counts.unreviewed), color: '#6B6256' },
              ].map(item => (
                <div key={item.label} style={{ padding: '1rem', borderRadius: '1rem', backgroundColor: '#F0EBE1', border: '1px solid #DDD5C8' }}>
                  <p style={{ fontSize: '0.75rem', color: '#4A4035', marginBottom: '0.3rem' }}>{item.label}</p>
                  <p style={{ fontSize: '1.25rem', fontWeight: 700, color: item.color }}>{item.value}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-4">
              <div role="group" aria-label={t('showRecords')} className="flex gap-1 overflow-x-auto max-w-full" style={{ backgroundColor: '#F0EBE1', borderRadius: '2rem', padding: '0.25rem', flexShrink: 0 }}>
                {(['all', ...CATEGORIES.map(c => c.value)] as Filter[]).map(f => (
                  <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                    style={{ padding: '0.4rem 0.9rem', borderRadius: '2rem', fontSize: '0.8rem', fontWeight: 500, border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', backgroundColor: filter === f ? '#1C1208' : 'transparent', color: filter === f ? '#FDFCF8' : '#4A4035' }}>
                    {f === 'all' ? t('all', { count: records.length }) : `${tl(`cat.${f}`)} ${counts[f as RecordCategory]}`}
                  </button>
                ))}
              </div>
              <label className="w-full sm:flex-1" style={{ minWidth: 0 }}>
                <span className="sr-only">{t('searchLabel')}</span>
                <input type="search" placeholder={t('searchPlaceholder')} value={search} onChange={e => setSearch(e.target.value)} style={{ ...input, borderRadius: '2rem' }} />
              </label>
            </div>

            {filter === 'unreviewed' && filtered.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 mb-3 text-sm" style={{ color: '#4A4035' }}>
                <span>{t('markAll', { count: filtered.length })}</span>
                {CATEGORIES.filter(c => c.value !== 'unreviewed').map(c => (
                  <button key={c.value} type="button" style={secondaryBtn} onClick={() => setCategory(filtered.map(r => r.id), c.value)}>{tl(`cat.${c.value}`)}</button>
                ))}
              </div>
            )}
            {history.length > 0 && (
              <button type="button" onClick={undo} className="mb-3" style={secondaryBtn}>{t('undo')}</button>
            )}

            <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', listStyle: 'none', padding: 0 }}>
              {filtered.map(r => (
                <li key={r.id} style={{ ...card, padding: '0.875rem 1rem' }}>
                  <div className="flex items-start gap-3">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontWeight: 500, color: '#1C1208', fontSize: '0.9rem', overflowWrap: 'anywhere' }}>{r.description}</p>
                      <p style={{ fontSize: '0.75rem', color: '#4A4035', marginTop: '0.1rem' }}>
                        {new Date(r.txn_date + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                        {' · '}{r.source === 'csv' ? t('sourceCsv') : t('sourceManual')}
                        {r.ai_categorised && <> · <AiTag /></>}
                        {r.locked && <> · <LockedTag /></>}
                      </p>
                    </div>
                    <p style={{ fontWeight: 700, color: r.amount >= 0 ? '#4B6A4E' : '#A04E1C', whiteSpace: 'nowrap' }}>
                      <span className="sr-only">{(r.amount >= 0 ? t('moneyIn') : t('moneyOut')) + ' '}</span>
                      {r.amount >= 0 ? '+' : '−'}{gbp(r.amount)}
                    </p>
                    {!r.locked && <button type="button" onClick={() => remove(r.id)} aria-label={t('deleteAria', { description: r.description })} style={{ background: 'none', border: 'none', color: '#6B6256', cursor: 'pointer', fontSize: '1rem', padding: '0 0.25rem' }}>✕</button>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <div role="group" aria-label={t('categoryFor', { description: r.description })} className="flex flex-wrap gap-1">
                      {CATEGORIES.map(c => (
                        <button key={c.value} type="button" aria-pressed={r.category === c.value} disabled={r.locked} onClick={() => r.category !== c.value && setCategory([r.id], c.value)}
                          style={{ padding: '0.2rem 0.6rem', borderRadius: '1rem', fontSize: '0.75rem', fontWeight: 500, cursor: r.locked ? 'default' : 'pointer', opacity: r.locked && r.category !== c.value ? 0.45 : 1, border: r.category === c.value ? `1.5px solid ${c.color}` : '1px solid transparent', backgroundColor: r.category === c.value ? c.bg : 'transparent', color: r.category === c.value ? c.color : '#4A4035' }}>
                          {tl(`cat.${c.value}`)}
                        </button>
                      ))}
                    </div>
                    {(r.category === 'business_income' || r.category === 'business_expense') && (
                      <label className="flex items-center gap-1 text-xs" style={{ color: '#4A4035' }}>
                        <span className="sr-only">{t('incomeSourceFor', { description: r.description })}</span>
                        <select value={r.income_source ?? 'self-employment'} disabled={r.locked} onChange={e => setSource(r.id, e.target.value as IncomeSource)} style={{ ...input, width: 'auto', padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}>
                          {INCOME_SOURCES.map(o => <option key={o.key} value={o.key}>{tl(`source.${o.key}`)}</option>)}
                        </select>
                      </label>
                    )}
                    {(r.category === 'business_income' || r.category === 'business_expense') && (r.income_source ?? 'self-employment') !== 'self-employment' && (
                      <label className="flex items-center gap-1 text-xs" style={{ color: '#4A4035' }}>
                        <span className="sr-only">{t('propertyCatFor', { description: r.description })}</span>
                        <select value={propertyBucketOf(r)} disabled={r.locked} onChange={e => setPropertyBucket(r.id, e.target.value as PropertyBucket)} style={{ ...input, width: 'auto', padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}>
                          {(r.category === 'business_income' ? PROPERTY_INCOME_BUCKETS.filter(b => !(b.ukOnly && r.income_source === 'foreign-property')) : PROPERTY_EXPENSE_BUCKETS)
                            .map(b => <option key={b.key} value={b.key}>{tl(`${r.category === 'business_income' ? 'propIn' : 'propOut'}.${b.key}`)}</option>)}
                        </select>
                      </label>
                    )}
                    {(r.category === 'business_income' || r.category === 'business_expense') && r.income_source === 'foreign-property' && (
                      <label className="flex items-center gap-1 text-xs" style={{ color: '#4A4035' }}>
                        <span>{t('propertyIdLabel')}</span>
                        <input type="text" defaultValue={r.property_id ?? ''} disabled={r.locked} placeholder={t('propertyIdPlaceholder')}
                          onBlur={e => { if ((e.target.value.trim() || null) !== (r.property_id ?? null)) setPropertyId(r.id, e.target.value); }}
                          style={{ ...input, width: '18rem', padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} />
                      </label>
                    )}
                    {r.category === 'business_expense' && (r.income_source ?? 'self-employment') === 'self-employment' && (
                      <label className="flex items-center gap-1 text-xs" style={{ color: '#4A4035' }}>
                        <span className="sr-only">{t('expenseCatFor', { description: r.description })}</span>
                        <select value={bucketOf(r)} disabled={r.locked} onChange={e => setBucket(r.id, e.target.value as ExpenseBucket)} style={{ ...input, width: 'auto', padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}>
                          {EXPENSE_BUCKETS.map(b => <option key={b.key} value={b.key}>{tl(`expense.${b.key}`)}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {filtered.length === 0 && <p style={{ color: '#6B6256', textAlign: 'center', padding: '2rem' }}>{t('noMatch')}</p>}
          </>
        )}
      </div>

      {chatOpen && records.length > 0 && (
        <>
          <div className="fixed inset-0 z-30 lg:hidden" style={{ backgroundColor: 'rgba(28,18,8,0.4)' }} onClick={() => setChatOpen(false)} />
          <div className="fixed bottom-0 left-0 right-0 z-40 lg:static lg:z-auto lg:flex-shrink-0 flex flex-col" style={{ height: '60vh', borderTop: '1px solid #DDD5C8' }}>
            <div className="flex flex-col h-full lg:w-[360px] lg:border-l lg:border-t-0" style={{ borderColor: '#DDD5C8', backgroundColor: '#FDFCF8' }}>
              <div className="flex justify-end px-3 pt-2 lg:hidden">
                <button type="button" aria-label={t('closeAi')} onClick={() => setChatOpen(false)} style={{ color: '#6B6256', fontSize: '1.25rem', background: 'none', border: 'none' }}>✕</button>
              </div>
              <div className="flex-1 min-h-0">
                <ReconcileChat transactions={chatTx} onActions={applyActions} onUndo={undo} canUndo={history.length > 0} />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function LockedTag() {
  const t = useTranslations('records');
  return (
    <span title={t('lockedTitle')} style={{ display: 'inline-block', padding: '0 0.4rem', borderRadius: '0.4rem', fontSize: '0.68rem', fontWeight: 600, color: '#2F5232', backgroundColor: '#E2EDE2' }}>
      {t('locked')}
    </span>
  );
}

function AiTag() {
  const t = useTranslations('records');
  return (
    <span title={t('aiTagTitle')} style={{ display: 'inline-block', padding: '0 0.4rem', borderRadius: '0.5rem', fontSize: '0.7rem', fontWeight: 700, color: '#7A4A1E', backgroundColor: '#F5EDDC', border: '1px solid #E8D3B0' }}>
      ✦ AI<span className="sr-only"> {t('aiTagSr')}</span>
    </span>
  );
}

function AddRecordForm({ url, onDone, onCancel }: { url: string; onDone: (msg: string) => void; onCancel: () => void }) {
  const t = useTranslations('records');
  const tl = useTranslations('recordLabels');
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<'business_income' | 'business_expense' | 'personal'>('business_expense');
  const [direction, setDirection] = useState<'in' | 'out'>('out');
  const [bucket, setBucket] = useState<ExpenseBucket | ''>('');
  const [source, setSource] = useState<IncomeSource>('self-employment');
  const [propertyBucket, setPropertyBucket] = useState<PropertyBucket | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    if (!date || !description.trim() || !Number.isFinite(value) || value <= 0) {
      setError(t('addInvalid'));
      return;
    }
    const moneyIn = kind === 'business_income' || (kind === 'personal' && direction === 'in');
    setSaving(true); setError('');
    try {
      const res = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'manual', records: [{
          date, description: description.trim(), amount: moneyIn ? value : -value, category: kind,
          expenseBucket: kind === 'business_expense' && source === 'self-employment' ? (bucket || suggestBucket(description)) : undefined,
          incomeSource: kind === 'personal' ? undefined : source,
          propertyBucket: kind !== 'personal' && source !== 'self-employment' ? (propertyBucket || (kind === 'business_income' ? 'rent' : 'other')) : undefined,
        }] }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error === 'period_filed'
          ? t('periodFiled')
          : data.error === 'future_date'
          ? t('futureDate')
          : t('saveRecordFailed'));
      }
      onDone(t('added'));
    } catch (err) {
      setError((err as Error).message || t('saveRecordFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-6" style={{ ...card, backgroundColor: '#F7F2E9' }} aria-labelledby="add-record-heading">
      <h2 id="add-record-heading" className="font-semibold mb-3" style={{ color: '#1C1208' }}>{t('addTitle')}</h2>
      {error && <p role="alert" className="mb-3 text-sm" style={{ color: '#991B1B' }}>{error}</p>}
      <fieldset className="mb-3">
        <legend style={labelStyle}>{t('type')}</legend>
        <div className="flex flex-wrap gap-3 text-sm" style={{ color: '#1C1208' }}>
          {([['business_income', t('kindIncome')], ['business_expense', t('kindExpense')], ['personal', t('kindPersonal')]] as const).map(([v, l]) => (
            <label key={v} className="flex items-center gap-1.5"><input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} /> {l}</label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
        <label><span style={labelStyle}>{t('date')}</span><input type="date" required value={date} max={today()} onChange={e => setDate(e.target.value)} style={input} /></label>
        <label className="sm:col-span-2"><span style={labelStyle}>{t('description')}</span><input type="text" required maxLength={200} value={description} onChange={e => setDescription(e.target.value)} placeholder={kind === 'business_income' ? t('descIncomeEg') : t('descExpenseEg')} style={input} /></label>
        <label><span style={labelStyle}>{t('amountGbp')}</span><input type="number" required min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} style={input} /></label>
        {kind !== 'personal' && (
          <label><span style={labelStyle}>{t('incomeSource')}</span>
            <select value={source} onChange={e => { setSource(e.target.value as IncomeSource); setPropertyBucket(''); }} style={input}>
              {INCOME_SOURCES.map(o => <option key={o.key} value={o.key}>{tl(`source.${o.key}`)}</option>)}
            </select>
          </label>
        )}
        {kind !== 'personal' && source !== 'self-employment' && (
          <label className="sm:col-span-2"><span style={labelStyle}>{t('propertyCategory')}</span>
            <select value={propertyBucket || (kind === 'business_income' ? 'rent' : 'other')} onChange={e => setPropertyBucket(e.target.value as PropertyBucket)} style={input}>
              {(kind === 'business_income' ? PROPERTY_INCOME_BUCKETS.filter(b => !(b.ukOnly && source === 'foreign-property')) : PROPERTY_EXPENSE_BUCKETS)
                .map(b => <option key={b.key} value={b.key}>{tl(`${kind === 'business_income' ? 'propIn' : 'propOut'}.${b.key}`)}</option>)}
            </select>
          </label>
        )}
        {kind === 'business_expense' && source === 'self-employment' && (
          <label className="sm:col-span-2"><span style={labelStyle}>{t('expenseCategory')}</span>
            <select value={bucket || suggestBucket(description)} onChange={e => setBucket(e.target.value as ExpenseBucket)} style={input}>
              {EXPENSE_BUCKETS.map(b => <option key={b.key} value={b.key}>{tl(`expense.${b.key}`)}</option>)}
            </select>
          </label>
        )}
        {kind === 'personal' && (
          <fieldset className="sm:col-span-2">
            <legend style={labelStyle}>{t('direction')}</legend>
            <div className="flex gap-3 text-sm" style={{ color: '#1C1208' }}>
              <label className="flex items-center gap-1.5"><input type="radio" name="dir" checked={direction === 'in'} onChange={() => setDirection('in')} /> {t('moneyIn')}</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="dir" checked={direction === 'out'} onChange={() => setDirection('out')} /> {t('moneyOut')}</label>
            </div>
          </fieldset>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} style={{ ...primaryBtn, opacity: saving ? 0.6 : 1 }}>{saving ? t('saving') : t('save')}</button>
        <button type="button" onClick={onCancel} style={secondaryBtn}>{t('cancel')}</button>
      </div>
    </form>
  );
}

const NONE = -1;

// `range`: on a quarterly update page, only the statement lines dated inside
// that quarter are imported. Lines outside it are counted and the customer is
// told, and a statement with nothing in the quarter is refused with its date
// span, so a wrong file or a misread date column is caught before anything is
// saved. Without `range` (the Records page) every line is imported.
export function CsvImport({ url, onDone, onCancel, range }: { url: string; onDone: (msg: string) => void; onCancel: () => void; range?: { start: string; end: string } }) {
  const t = useTranslations('records');
  const tl = useTranslations('recordLabels');
  const locale = useLocale();
  const fmtDay = (d: string) => new Date(d).toLocaleDateString(locale === 'en' ? 'en-GB' : locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const [fileName, setFileName] = useState('');
  const [header, setHeader] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<ColumnMap | null>(null);
  const [mode, setMode] = useState<'single' | 'split'>('single');
  const [incomeSource, setIncomeSource] = useState<IncomeSource>('self-employment');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setError(''); setMap(null);
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError(t('tooLarge')); return; }
    const all = parseCsv(await file.text());
    if (all.length < 2) { setError(t('noRows')); return; }
    // Some banks put account details above the real header row: use the
    // first row that has a date-like column name.
    const headerIdx = Math.max(0, all.findIndex(r => r.some(c => /date/i.test(c))));
    const h = all[headerIdx];
    const guess = guessColumns(h);
    setFileName(file.name);
    setHeader(h);
    setRows(all.slice(headerIdx + 1));
    setMode(guess.amount === NONE && (guess.moneyIn !== NONE || guess.moneyOut !== NONE) ? 'split' : 'single');
    setMap(guess);
  }

  const effective: ColumnMap | null = map && (mode === 'single'
    ? { ...map, moneyIn: NONE, moneyOut: NONE }
    : { ...map, amount: NONE });
  const parsed: { ok: StatementRow[]; skipped: number } = effective ? extractRows(rows, effective) : { ok: [], skipped: 0 };
  const toImport = range ? parsed.ok.filter(r => r.date >= range.start && r.date <= range.end) : parsed.ok;
  const before = range ? parsed.ok.filter(r => r.date < range.start).length : 0;
  const after = range ? parsed.ok.filter(r => r.date > range.end).length : 0;
  const outside = before + after;
  const span = parsed.ok.length ? parsed.ok.map(r => r.date).sort() : [];
  const noneInRange = !!range && parsed.ok.length > 0 && toImport.length === 0;

  async function doImport() {
    if (!toImport.length) return;
    setImporting(true); setError('');
    let added = 0, dupes = 0, filed = 0, future = 0;
    try {
      for (let i = 0; i < toImport.length; i += 2000) {
        const res = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'csv', incomeSource, records: toImport.slice(i, i + 2000) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        added += data.added; dupes += data.duplicates; filed += data.filed ?? 0; future += data.future ?? 0;
      }
      const filedNote = (filed ? ' ' + t('filedNote', { filed }) : '') + (future ? ' ' + t('futureNote', { future }) : '')
        + (outside ? ' ' + t('outsideNote', { outside }) : '');
      onDone((added === 0
        ? (dupes ? t('nothingNewDupes', { dupes }) : t('nothingNew'))
        : (dupes ? t('importedDupes', { added, dupes }) : t('imported', { added }))) + filedNote);
    } catch {
      setError(t('importStopped', { added }));
    } finally {
      setImporting(false);
    }
  }

  const colSelect = (label: string, key: keyof ColumnMap, optional = false) => (
    <label>
      <span style={labelStyle}>{label}</span>
      <select value={map?.[key] ?? NONE} onChange={e => setMap(m => m && { ...m, [key]: Number(e.target.value) })} style={input}>
        <option value={NONE}>{optional ? t('colNone') : t('chooseColumn')}</option>
        {header.map((h, i) => <option key={i} value={i}>{h || t('columnN', { n: i + 1 })}</option>)}
      </select>
    </label>
  );

  return (
    <section className="mb-6" style={{ ...card, backgroundColor: '#F7F2E9' }} aria-labelledby="csv-heading">
      <h2 id="csv-heading" className="font-semibold mb-1" style={{ color: '#1C1208' }}>{t('csvTitle')}</h2>
      <p className="text-sm mb-3" style={{ color: '#4A4035', lineHeight: 1.6 }}>
        {t('csvIntro')}
      </p>
      <label className="block mb-3">
        <span style={labelStyle}>{t('csvFile')}</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={onFile}
          className="block text-sm cursor-pointer rounded-full file:mr-3 file:px-4 file:py-2 file:rounded-full file:border file:border-solid file:border-[#A04E1C] file:bg-[#A04E1C] file:text-[#FDFCF8] file:font-semibold file:text-sm file:cursor-pointer hover:file:bg-[#8A4218] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A04E1C]"
          style={{ color: '#4A4035' }}
        />
      </label>

      {map && (
        <>
          <p className="text-sm mb-2" style={{ color: '#1C1208' }}>{t.rich('checkColumns', { file: fileName, b: c => <strong>{c}</strong> })}</p>
          <fieldset className="mb-3">
            <legend style={labelStyle}>{t('amountsHow')}</legend>
            <div className="flex flex-wrap gap-3 text-sm" style={{ color: '#1C1208' }}>
              <label className="flex items-center gap-1.5"><input type="radio" name="mode" checked={mode === 'single'} onChange={() => setMode('single')} /> {t('modeSingle')}</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="mode" checked={mode === 'split'} onChange={() => setMode('split')} /> {t('modeSplit')}</label>
            </div>
          </fieldset>
          <label className="block mb-3" style={{ maxWidth: '20rem' }}>
            <span style={labelStyle}>{t('importInto')}</span>
            <select value={incomeSource} onChange={e => setIncomeSource(e.target.value as IncomeSource)} style={input}>
              {INCOME_SOURCES.map(o => <option key={o.key} value={o.key}>{tl(`source.${o.key}`)}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            {colSelect(t('date'), 'date')}
            {colSelect(t('description'), 'description')}
            {mode === 'single' ? colSelect(t('amount'), 'amount') : <>{colSelect(t('moneyIn'), 'moneyIn', true)}{colSelect(t('moneyOut'), 'moneyOut', true)}</>}
          </div>

          {range && (
            <p className="text-sm mb-2" style={{ color: '#4A4035' }}>{t('rangeNote', { start: fmtDay(range.start), end: fmtDay(range.end) })}</p>
          )}
          {noneInRange ? (
            <p role="alert" className="text-sm mb-2 p-3 rounded-xl" style={{ backgroundColor: '#FEE2E2', color: '#991B1B', lineHeight: 1.55 }}>
              {t('noneInRange', { start: fmtDay(range!.start), end: fmtDay(range!.end), first: fmtDay(span[0]), last: fmtDay(span[span.length - 1]) })}
            </p>
          ) : (
            <p role="status" className="text-sm mb-2" style={{ color: '#1C1208' }}>
              {parsed.skipped ? t('readySkipped', { count: toImport.length, skipped: parsed.skipped }) : t('ready', { count: toImport.length })}
            </p>
          )}
          {outside > 0 && !noneInRange && (
            <p role="status" className="text-sm mb-2 p-3 rounded-xl" style={{ backgroundColor: '#FEF3C7', color: '#92400E', lineHeight: 1.55 }}>
              {t('outsideRange', { outside, before, after })}
            </p>
          )}
          {toImport.length > 0 && (
            <div className="overflow-x-auto mb-3">
              <table className="text-xs w-full" style={{ borderCollapse: 'collapse', color: '#1C1208' }}>
                <caption className="sr-only">{t('previewCaption')}</caption>
                <thead><tr>{[t('date'), t('description'), t('amount')].map(h => <th key={h} scope="col" style={{ textAlign: 'left', padding: '0.3rem', borderBottom: '1px solid #DDD5C8' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {toImport.slice(0, 5).map((r, i) => (
                    <tr key={i}>
                      <td style={{ padding: '0.3rem', whiteSpace: 'nowrap' }}>{r.date}</td>
                      <td style={{ padding: '0.3rem' }}>{r.description}</td>
                      <td style={{ padding: '0.3rem', whiteSpace: 'nowrap', color: r.amount >= 0 ? '#4B6A4E' : '#A04E1C' }}>{r.amount >= 0 ? '+' : '−'}{gbp(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs mb-3" style={{ color: '#4A4035' }}>{t('unreviewedNote')}</p>
        </>
      )}

      {error && <p role="alert" className="mb-3 text-sm font-semibold" style={{ color: '#991B1B' }}>{error}</p>}
      <div className="flex gap-2">
        {map && (
          <button type="button" disabled={importing || toImport.length === 0} onClick={doImport} style={{ ...primaryBtn, opacity: importing || toImport.length === 0 ? 0.6 : 1 }}>
            {importing ? t('importing') : t('importN', { count: toImport.length })}
          </button>
        )}
        <button type="button" onClick={onCancel} style={secondaryBtn}>{t('cancel')}</button>
      </div>
    </section>
  );
}
