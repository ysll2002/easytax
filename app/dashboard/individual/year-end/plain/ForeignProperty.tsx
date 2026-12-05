'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import PlainForm from './PlainForm';
import { FOREIGN_PROPERTY } from './topics';
import { useCall, useCatalog, errorText, isNotFound, ui, COUNTRIES } from './api';

// Rent from property abroad. Up to 2025-26 HMRC takes the yearly figures per
// country; from 2026-27 per property, so the properties are listed (and can be
// added) first.

/** Every { propertyId, propertyName, countryCode } in HMRC's answer. */
function harvest(v: unknown, out: [string, string][] = []): [string, string][] {
  if (Array.isArray(v)) v.forEach(x => harvest(x, out));
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.propertyId === 'string') {
      const country = COUNTRIES.find(([c]) => c === o.countryCode)?.[1] ?? (o.countryCode as string | undefined);
      out.push([o.propertyId, [o.propertyName, country].filter(Boolean).join(', ') || o.propertyId]);
    } else Object.values(o).forEach(x => harvest(x, out));
  }
  return out;
}

export default function ForeignProperty({ taxYear, qs }: { taxYear: string; qs: string }) {
  const byProperty = taxYear >= '2026-27';
  const topic = useMemo(() => FOREIGN_PROPERTY(byProperty), [byProperty]);
  const call = useCall(qs, taxYear);
  const { cat } = useCatalog(qs);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [props, setProps] = useState<[string, string][] | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!byProperty) return;
    call('business-details-get-list-all-businesses').then(r => {
      const b = ((r.body as { listOfBusinesses?: { businessId: string; typeOfBusiness?: string }[] } | null)?.listOfBusinesses ?? [])
        .find(x => x.typeOfBusiness === 'foreign-property');
      // The sandbox test user has no foreign property business; use a test ID there.
      setBusinessId(b?.businessId ?? (cat?.sandbox ? 'XFIS12345678901' : ''));
    });
  }, [call, byProperty, cat?.sandbox]);

  const loadProps = useCallback(async () => {
    if (!businessId) { setProps([]); return; }
    const r = await call('property-business-get-retrieve-foreign-property-details', { businessId });
    setProps(r.ok ? harvest(r.body) : []);
    if (!r.ok && !isNotFound(r)) setMsg({ ok: false, text: errorText(r) });
  }, [call, businessId]);
  useEffect(() => { if (businessId !== null) loadProps(); }, [businessId, loadProps]);

  if (!byProperty) return <PlainForm topic={topic} taxYear={taxYear} qs={qs} />;

  async function add(ev: React.FormEvent) {
    ev.preventDefault();
    if (!name.trim() || !country) { setMsg({ ok: false, text: 'Enter a name for the property and its country.' }); return; }
    setBusy(true); setMsg(null);
    const r = await call('property-business-post-create-foreign-property-details', { businessId: businessId! }, { propertyName: name.trim(), countryCode: country });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: errorText(r) }); return; }
    setMsg({ ok: true, text: `${name.trim()} added.` });
    setName(''); setCountry(''); setAdding(false);
    await loadProps();
    setVersion(v => v + 1);
  }

  return (
    <div>
      {businessId && props !== null && (
        <div className="mb-4">
          <p className="text-sm font-semibold mb-1" style={{ color: '#1C1208' }}>Your properties abroad</p>
          {props.length === 0
            ? <p className="text-sm" style={{ color: '#4A4035' }}>None yet. Add each property you let out abroad.</p>
            : <ul className="text-sm list-disc pl-5" style={{ color: '#1C1208' }}>{props.map(([id, label]) => <li key={id}>{label}</li>)}</ul>}
          {msg && <p role="status" className="text-sm mt-2" style={{ color: msg.ok ? '#2F5232' : '#991B1B' }}>{msg.text}</p>}
          {adding ? (
            <form onSubmit={add} className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 items-end" style={ui.card}>
              <label htmlFor="fp-name"><span style={ui.lbl}>Property name</span>
                <input id="fp-name" style={ui.input} maxLength={105} placeholder="Flat in Lisbon" value={name} onChange={e => setName(e.target.value)} /></label>
              <label htmlFor="fp-country"><span style={ui.lbl}>Country</span>
                <select id="fp-country" style={ui.input} value={country} onChange={e => setCountry(e.target.value)}>
                  <option value="">Choose a country…</option>
                  {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                </select></label>
              <div className="flex gap-3">
                <button type="submit" style={ui.primaryBtn} disabled={busy}>{busy ? 'Adding…' : 'Add property'}</button>
                <button type="button" style={ui.secondaryBtn} onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </form>
          ) : (
            <button type="button" className="mt-2" style={ui.secondaryBtn} onClick={() => { setAdding(true); setMsg(null); }}>+ Add a property</button>
          )}
        </div>
      )}
      <PlainForm key={version} topic={topic} taxYear={taxYear} qs={qs} propertyOptions={props ?? []} />
    </div>
  );
}
