'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { pruneValue, fitToSchema } from '@/components/hmrc/SchemaForm';
import { variantFor } from '../EoyWorkspace';
import { useTranslations } from 'next-intl';
import { useCatalog, useCall, useCountryName, useTopicText, errorText, isNotFound, yearEnded, money, ui, COUNTRIES, type CallOut } from './api';
import type { Topic, Field } from './topics';

// One plain year-end form: a few questions in everyday words, mapped onto one
// HMRC "create or amend" call. What HMRC already holds is loaded first and
// filled in. On save, the parts of HMRC's data this form does not show are
// kept (HMRC's amend calls replace the whole submission), the answers are put
// on top, and empty answers are dropped. Clearing every answer deletes the
// submission, where HMRC has a delete call.

type Json = unknown;
type Business = { businessId: string; typeOfBusiness?: string; tradingName?: string };
type Row = { base: Record<string, Json>; values: Record<string, string> };

function getPath(o: Json, path: string): Json {
  return path.split('.').reduce<Json>((v, k) => (v && typeof v === 'object' ? (v as Record<string, Json>)[k] : undefined), o);
}
function setPath(o: Record<string, Json>, path: string, v: Json) {
  const keys = path.split('.');
  let cur = o;
  for (const k of keys.slice(0, -1)) {
    if (!cur[k] || typeof cur[k] !== 'object' || Array.isArray(cur[k])) cur[k] = {};
    cur = cur[k] as Record<string, Json>;
  }
  if (v === undefined) delete cur[keys[keys.length - 1]];
  else cur[keys[keys.length - 1]] = v;
}

/** A field's stored value as the text the form shows. */
function toText(f: Field, v: Json): string {
  if (f.kind === 'bool') return v === true ? 'true' : '';
  if (f.kind === 'presence') return v !== undefined && v !== null ? 'true' : '';
  if (f.kind === 'refs') return Array.isArray(v) ? v.join(', ') : '';
  return v === undefined || v === null ? '' : String(v);
}

/** The text as HMRC's value; undefined drops it; an error string when it can't be read. */
type Words = { label: string; amount: string; whole: string };
function fromText(f: Field, t: string, w?: Words): { v: Json } | { err: string } {
  const label = w?.label ?? f.label;
  const s = t.trim();
  switch (f.kind) {
    case 'money': {
      if (!s) return { v: undefined };
      const n = money(s);
      return n === null || (n < 0 && !f.negative) ? { err: `${label}: ${w?.amount ?? 'enter an amount in pounds.'}` } : { v: n };
    }
    case 'int': {
      if (!s) return { v: undefined };
      const n = Number(s);
      return Number.isInteger(n) && n >= 0 ? { v: n } : { err: `${label}: ${w?.whole ?? 'enter a whole number.'}` };
    }
    case 'bool': return { v: s === 'true' ? true : (f.always ? false : undefined) };
    case 'refs': return { v: s ? s.split(/[,\s]+/).filter(Boolean).map(x => x.toUpperCase()) : undefined };
    case 'country': return { v: s ? s.toUpperCase() : undefined };
    default: return { v: s || undefined };
  }
}

const shown = (f: Field, values: Record<string, string>) => !f.showIf || values[f.showIf] === 'true';

export default function PlainForm({ topic, taxYear, qs, propertyOptions }: {
  topic: Topic; taxYear: string; qs: string;
  /** Foreign properties (2026-27 onwards), for a 'property' field. */
  propertyOptions?: [string, string][];
}) {
  const { cat, err: catErr } = useCatalog(qs);
  const t = useTranslations('yePlainUi');
  const tx = useTopicText(topic);
  const words = (f: Field): Words => ({ label: tx.label(f), amount: t('errAmount'), whole: t('errWhole') });
  const call = useCall(qs, taxYear);
  const putEp = cat?.endpoints.find(e => e.id === topic.put);
  const allowed = !!putEp?.allowed;
  const locked = topic.needsYearEnd && !yearEnded(taxYear);

  const [businesses, setBusinesses] = useState<Business[] | null>(topic.business ? null : []);
  const [businessId, setBusinessId] = useState('');
  const [held, setHeld] = useState<Json>(undefined);
  const [values, setValues] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const schema = useMemo(() => {
    if (!putEp) return undefined;
    return putEp.bodies[variantFor(putEp.bodies.map(b => b.title), taxYear)]?.schema;
  }, [putEp, taxYear]);

  // Which business this is for (property and losses are per business).
  useEffect(() => {
    if (!topic.business) return;
    let live = true;
    call('business-details-get-list-all-businesses').then(r => {
      if (!live) return;
      const all = ((r.body as { listOfBusinesses?: Business[] } | null)?.listOfBusinesses ?? []);
      const mine = topic.business === 'any' ? all : all.filter(b => b.typeOfBusiness === topic.business);
      setBusinesses(mine);
      setBusinessId(mine[0]?.businessId ?? '');
      if (!r.ok && !isNotFound(r)) setMsg({ ok: false, text: errorText(r) });
    });
    return () => { live = false; };
  }, [call, topic.business]);

  const params = useMemo(() => (businessId ? { businessId } : {}) as Record<string, string>, [businessId]);

  const fill = useCallback((body: Json) => {
    setHeld(body);
    const v: Record<string, string> = {};
    for (const f of topic.fields ?? []) v[f.path] = toText(f, getPath(body, f.path));
    setValues(v);
    if (topic.list) {
      const arr = getPath(body, topic.list.path);
      setRows(Array.isArray(arr) && arr.length
        ? arr.map(r => ({ base: r as Record<string, Json>, values: Object.fromEntries(topic.list!.fields.map(f => [f.path, toText(f, getPath(r, f.path))])) }))
        : [{ base: {}, values: {} }]);
    }
  }, [topic]);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await call(topic.get, params, undefined, topic.getQuery);
    setLoading(false);
    if (r.ok) fill(r.body);
    else {
      fill(undefined);
      if (!isNotFound(r)) setMsg({ ok: false, text: errorText(r) });
    }
  }, [call, topic.get, topic.getQuery, params, fill]);

  useEffect(() => {
    setMsg(null);
    if (topic.business && (businesses === null || !businessId)) { if (businesses) setLoading(false); return; }
    load();
  }, [load, topic.business, businesses, businessId]);

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setMsg(null);
    if (!schema) return;
    // Start from what HMRC holds, keeping only what this call accepts.
    const body = ((fitToSchema(held as never, schema) as Record<string, Json> | undefined) ?? {}) as Record<string, Json>;
    const problems: string[] = [];

    for (const f of topic.fields ?? []) {
      const text = values[f.path] ?? '';
      if (f.kind === 'presence') { if (text !== 'true') setPath(body, f.path, undefined); else if (getPath(body, f.path) === undefined) setPath(body, f.path, {}); continue; }
      if (!shown(f, values)) continue;
      const out = fromText(f, text, words(f));
      if ('err' in out) { problems.push(out.err); continue; }
      setPath(body, f.path, out.v);
    }
    if (topic.list) {
      const out: Record<string, Json>[] = [];
      rows.forEach((row, i) => {
        const r = JSON.parse(JSON.stringify(row.base ?? {})) as Record<string, Json>;
        for (const f of topic.list!.fields) {
          const o = fromText(f, row.values[f.path] ?? '', words(f));
          if ('err' in o) { problems.push(`${tx.item} ${i + 1}: ${o.err}`); continue; }
          setPath(r, f.path, o.v);
        }
        const hasAmount = topic.list!.fields.some(f => f.kind === 'money' && getPath(r, f.path) !== undefined);
        if (!hasAmount) return; // an untouched row
        for (const f of topic.list!.fields) {
          if (f.required && getPath(r, f.path) === undefined) problems.push(`${tx.item} ${i + 1}: ${t('fillIn', { field: tx.label(f) })}`);
        }
        out.push(r);
      });
      setPath(body, topic.list.path, out.length ? out : undefined);
    }
    // Groups only sent when they hold an amount (their yes/no questions alone mean nothing).
    for (const g of topic.groups ?? []) {
      const v = getPath(body, g);
      const leaves = JSON.stringify(v ?? {}).match(/:-?\d/g);
      if (!leaves) setPath(body, g, undefined);
    }
    for (const f of topic.fields ?? []) {
      if (f.required && shown(f, values) && getPath(body, f.path) === undefined && JSON.stringify(pruneValue(body as never) ?? {}) !== '{}') {
        problems.push(t('fillIn', { field: tx.label(f) }));
      }
    }
    if (problems.length) { setMsg({ ok: false, text: problems.join(' ') }); return; }

    const final = pruneValue(body as never) as Record<string, Json> | undefined;
    // Every box empty and nothing ticked: the customer is clearing it.
    const allEmpty = (topic.fields ?? []).every(f => !(values[f.path] ?? '').trim())
      && rows.every(row => Object.values(row.values).every(v => !v.trim()));
    setBusy(true);
    let r: CallOut;
    if (!final || allEmpty) {
      if (!topic.del || held === undefined) { setBusy(false); setMsg({ ok: false, text: t('fillOne') }); return; }
      r = await call(topic.del, params);
      setBusy(false);
      if (r.ok) { setMsg({ ok: true, text: t('cleared') }); fill(undefined); }
      else setMsg({ ok: false, text: errorText(r) });
      return;
    }
    r = await call(topic.put, params, final);
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: errorText(r) }); return; }
    setMsg({ ok: true, text: t('saved') });
    await load();
  }

  if (catErr) return <p className="text-sm" style={{ color: '#991B1B' }}>{catErr}</p>;
  if (!cat) return <p className="text-sm" style={{ color: '#6B6256' }}>{t('loading')}</p>;

  const disabled = !allowed || locked || busy;

  return (
    <form onSubmit={save} noValidate>
      {tx.intro && <p className="text-sm mb-3" style={{ color: '#4A4035' }}>{tx.intro}</p>}
      {!allowed && <p className="text-sm mb-3 p-3 rounded-lg" style={ui.note}>{t('notOn')}</p>}
      {allowed && locked && <p className="text-sm mb-3 p-3 rounded-lg" style={ui.note}>{t('afterYearEnd', { year: Number(taxYear.slice(0, 4)) + 1 })}</p>}

      {topic.business && businesses !== null && businesses.length === 0 && (
        <p className="text-sm mb-3" style={{ color: '#4A4035' }}>{tx.noBusiness ?? t('noBusiness')}</p>
      )}
      {/* The sandbox test user has no property business: let testers name one. */}
      {cat.sandbox && topic.business && businesses !== null && businesses.length === 0 && (
        <SandboxBusiness onUse={id => setBusinesses([{ businessId: id, tradingName: 'Sandbox test business' }])}
          onPick={setBusinessId} placeholder={topic.business === 'foreign-property' ? 'XFIS12345678901' : 'XPIS12345678901'} />
      )}
      {topic.business && businesses && businesses.length > 1 && (
        <label className="block mb-3" style={{ maxWidth: '22rem' }}>
          <span style={ui.lbl}>{t('whichBusiness')}</span>
          <select style={ui.input} value={businessId} onChange={e => setBusinessId(e.target.value)}>
            {businesses.map(b => <option key={b.businessId} value={b.businessId}>{b.tradingName || b.typeOfBusiness} ({b.businessId})</option>)}
          </select>
        </label>
      )}

      {loading && (!topic.business || (businesses?.length ?? 0) > 0) && <p className="text-sm" style={{ color: '#6B6256' }}>{t('checking')}</p>}

      {!loading && (!topic.business || (businesses?.length ?? 0) > 0) && (
        <>
          {held !== undefined && <p className="text-xs mb-3" style={{ color: '#2F5232' }}>{t('filledIn')}</p>}
          {topic.fields && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 items-start">
              {topic.fields.filter(f => shown(f, values)).map(f => (
                <FieldInput key={f.path} f={f} tx={tx} value={values[f.path] ?? ''} disabled={disabled} idBase={`${topic.key}-${f.path}`}
                  onChange={v => setValues(s => ({ ...s, [f.path]: v }))} propertyOptions={propertyOptions} />
              ))}
            </div>
          )}

          {topic.list && (
            <div className="flex flex-col gap-3 mt-1">
              {rows.map((row, i) => (
                <div key={i} style={ui.card}>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-semibold" style={{ color: '#1C1208' }}>{tx.item} {rows.length > 1 ? i + 1 : ''}</p>
                    {rows.length > 1 && !disabled && (
                      <button type="button" style={ui.linkBtn} onClick={() => setRows(rs => rs.filter((_, j) => j !== i))}>{t('remove')}</button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 items-start">
                    {topic.list!.fields.map(f => (
                      <FieldInput key={f.path} f={f} tx={tx} value={row.values[f.path] ?? ''} disabled={disabled} idBase={`${topic.key}-${i}-${f.path}`}
                        propertyOptions={propertyOptions}
                        onChange={v => setRows(rs => rs.map((x, j) => j === i ? { ...x, values: { ...x.values, [f.path]: v } } : x))} />
                    ))}
                  </div>
                </div>
              ))}
              {!disabled && (
                <button type="button" style={{ ...ui.secondaryBtn, alignSelf: 'flex-start' }} onClick={() => setRows(rs => [...rs, { base: {}, values: {} }])}>
                  + {tx.add}
                </button>
              )}
            </div>
          )}

          {msg && (
            <p role="status" className="text-sm mt-3 p-3 rounded-lg" style={{ backgroundColor: msg.ok ? '#E2EDE2' : '#FEE2E2', color: msg.ok ? '#2F5232' : '#991B1B' }}>{msg.text}</p>
          )}
          {!disabled || busy ? (
            <div className="flex items-center gap-4 mt-4">
              <button type="submit" style={ui.primaryBtn} disabled={busy}>{busy ? t('saving') : t('save')}</button>
              {topic.del && held !== undefined && (
                <span className="text-xs" style={{ color: '#6B6256' }}>{t('toRemove')}</span>
              )}
            </div>
          ) : null}
        </>
      )}
      {msg && !(!loading && (!topic.business || (businesses?.length ?? 0) > 0)) && (
        <p role="status" className="text-sm mt-3" style={{ color: msg.ok ? '#2F5232' : '#991B1B' }}>{msg.text}</p>
      )}
    </form>
  );
}

function FieldInput({ f, tx, value, onChange, disabled, idBase, propertyOptions }: {
  f: Field; tx: ReturnType<typeof useTopicText>; value: string; onChange: (v: string) => void; disabled: boolean; idBase: string; propertyOptions?: [string, string][];
}) {
  const id = idBase.replace(/[^A-Za-z0-9-]/g, '-');
  const t = useTranslations('yePlainUi');
  const countryName = useCountryName();
  const label = tx.label(f), hint = tx.hint(f);
  if (f.kind === 'bool' || f.kind === 'presence') {
    return (
      <label className="flex items-start gap-2 text-sm sm:col-span-2" style={{ color: '#1C1208' }}>
        <input type="checkbox" className="mt-1" checked={value === 'true'} disabled={disabled} onChange={e => onChange(e.target.checked ? 'true' : '')} />
        <span>{label}{hint && <span style={{ ...ui.hint, marginBottom: 0 }}>{hint}</span>}</span>
      </label>
    );
  }
  const common = { id, value, disabled, style: ui.input, 'aria-describedby': hint ? `${id}-hint` : undefined, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange(e.target.value) };
  let control: React.ReactNode;
  if (f.kind === 'select') {
    control = <select {...common}><option value="">{t('choose')}</option>{f.options?.map(([v, l]) => <option key={v} value={v}>{tx.option(f, v, l)}</option>)}</select>;
  } else if (f.kind === 'country') {
    const known = COUNTRIES.some(([c]) => c === value);
    control = (
      <select {...common}>
        <option value="">{t('chooseCountry')}</option>
        {!known && value && <option value={value}>{value}</option>}
        {COUNTRIES.map(([c]) => <option key={c} value={c}>{countryName(c)}</option>)}
      </select>
    );
  } else if (f.kind === 'property') {
    control = <select {...common}><option value="">{t('chooseProperty')}</option>{(propertyOptions ?? []).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  } else {
    control = <input {...common} type={f.kind === 'date' ? 'date' : 'text'} inputMode={f.kind === 'money' ? 'decimal' : f.kind === 'int' ? 'numeric' : undefined}
      placeholder={f.placeholder} />;
  }
  return (
    <div>
      <label htmlFor={id} style={ui.lbl}>{label}{f.kind === 'money' ? ' (£)' : ''}{!f.required && f.kind !== 'money' ? ` (${t('optional')})` : ''}</label>
      {control}
      {hint && <span id={`${id}-hint`} style={{ ...ui.hint, marginTop: '0.3rem', marginBottom: 0 }}>{hint}</span>}
    </div>
  );
}

function SandboxBusiness({ onUse, onPick, placeholder }: { onUse: (id: string) => void; onPick: (id: string) => void; placeholder: string }) {
  const [id, setId] = useState(placeholder);
  return (
    <div className="flex items-end gap-3 mb-3">
      <label htmlFor="sbx-business" style={{ flex: 1, maxWidth: '18rem' }}>
        <span style={ui.lbl}>Business ID (sandbox testing)</span>
        <input id="sbx-business" style={ui.input} value={id} onChange={e => setId(e.target.value.trim())} />
      </label>
      <button type="button" style={ui.secondaryBtn} onClick={() => { if (/^[A-Z0-9]{15}$/i.test(id)) { onUse(id); onPick(id); } }}>Use it</button>
    </div>
  );
}
