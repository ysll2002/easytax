'use client';
import { useCallback, useEffect, useState } from 'react';
import { useCatalog, useCall, errorText, isNotFound, money, gbp, ui, type CallOut } from './api';

// Taxable state benefits, in plain terms: the ones HMRC holds (from DWP) with
// their amounts, plus any the customer adds. Mirrors YourJobs.

const EP = {
  list:     'individuals-state-benefits-get-list-state-benefits',
  create:   'individuals-state-benefits-post-create-state-benefit',
  remove:   'individuals-state-benefits-delete-delete-state-benefit',
  amounts:  'individuals-state-benefits-put-amend-state-benefit-amounts',
  ignore:   'individuals-state-benefits-post-ignore-state-benefit',
  unignore: 'individuals-state-benefits-post-unignore-state-benefit',
};

const TYPES: [string, string][] = [
  ['statePension', 'State Pension'],
  ['statePensionLumpSum', 'State Pension lump sum'],
  ['jobSeekersAllowance', 'Jobseeker’s Allowance'],
  ['employmentSupportAllowance', 'Employment and Support Allowance'],
  ['incapacityBenefit', 'Incapacity Benefit'],
  ['bereavementAllowance', 'Bereavement Allowance'],
  ['otherStateBenefits', 'Other taxable state benefit'],
];
// HMRC's list answer groups benefits under these keys.
const GROUP_TYPE: Record<string, string> = {
  statePension: 'statePension', statePensionLumpSum: 'statePensionLumpSum',
  jobSeekersAllowances: 'jobSeekersAllowance', employmentSupportAllowances: 'employmentSupportAllowance',
  incapacityBenefits: 'incapacityBenefit', bereavementAllowance: 'bereavementAllowance', other: 'otherStateBenefits',
};
const typeName = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? 'State benefit';

type Benefit = { benefitId: string; type: string; custom: boolean; ignored: boolean; startDate?: string; endDate?: string; amount?: number; taxPaid?: number };

function flatten(body: unknown): Benefit[] {
  const out: Benefit[] = [];
  const b = (body ?? {}) as Record<string, Record<string, unknown>>;
  for (const [groupKey, custom] of [['stateBenefits', false], ['customerAddedStateBenefits', true]] as const) {
    for (const [k, v] of Object.entries(b[groupKey] ?? {})) {
      for (const x of (Array.isArray(v) ? v : [v]) as Record<string, unknown>[]) {
        if (!x || typeof x.benefitId !== 'string') continue;
        out.push({
          benefitId: x.benefitId, type: (x.benefitType as string | undefined) ?? GROUP_TYPE[k] ?? k, custom, ignored: !!x.dateIgnored,
          startDate: x.startDate as string | undefined, endDate: x.endDate as string | undefined,
          amount: x.amount as number | undefined, taxPaid: x.taxPaid as number | undefined,
        });
      }
    }
  }
  return out;
}

export default function StateBenefits({ taxYear, qs }: { taxYear: string; qs: string }) {
  const { cat } = useCatalog(qs);
  const call = useCall(qs, taxYear);
  const [list, setList] = useState<Benefit[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const allowed = !!cat?.endpoints.find(e => e.id === EP.amounts)?.allowed;

  const load = useCallback(async () => {
    const r = await call(EP.list);
    if (r.ok) setList(flatten(r.body));
    else { setList([]); if (!isNotFound(r)) setMsg({ ok: false, text: errorText(r) }); }
  }, [call]);
  useEffect(() => { setList(null); setMsg(null); setEditing(null); setAdding(false); load(); }, [load]);

  async function act(fn: () => Promise<CallOut>, done: string) {
    setBusy(true); setMsg(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: errorText(r) }); return null; }
    setMsg({ ok: true, text: done });
    await load();
    return r;
  }

  const shown = list?.filter(b => !b.ignored) ?? [];
  const hidden = list?.filter(b => b.ignored) ?? [];

  return (
    <div>
      <p className="text-sm mb-3" style={{ color: '#4A4035' }}>
        HMRC gets most taxable benefits from the Department for Work and Pensions. Check the amounts below.
      </p>
      {cat && !allowed && <p className="text-sm mb-3 p-3 rounded-lg" style={ui.note}>HMRC hasn&apos;t switched this on for MTD Buddy yet.</p>}
      {msg && <p role="status" className="text-sm mb-3 p-3 rounded-lg" style={{ backgroundColor: msg.ok ? '#E2EDE2' : '#FEE2E2', color: msg.ok ? '#2F5232' : '#991B1B' }}>{msg.text}</p>}
      {list === null && <p className="text-sm" style={{ color: '#6B6256' }}>Getting your benefits from HMRC…</p>}
      {list !== null && shown.length === 0 && <p className="text-sm mb-3" style={{ color: '#4A4035' }}>HMRC has no taxable state benefits for you in {taxYear}.</p>}

      <div className="flex flex-col gap-3">
        {shown.map(b => (
          <div key={b.benefitId} style={ui.card}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-sm" style={{ color: '#1C1208' }}>{typeName(b.type)}</p>
                <p className="text-xs" style={{ color: '#6B6256' }}>
                  {b.custom ? 'Added by you' : 'From DWP'}{b.startDate ? ` · from ${b.startDate}` : ''}{b.endDate ? ` to ${b.endDate}` : ''}
                </p>
              </div>
              <div className="text-sm text-right" style={{ color: '#1C1208' }}>
                {b.amount === undefined ? <span style={{ color: '#7A4A1E' }}>No amount yet</span> : <>
                  <div>Amount <strong>{gbp(b.amount)}</strong></div>
                  {b.taxPaid !== undefined && <div>Tax paid <strong>{gbp(b.taxPaid)}</strong></div>}
                </>}
              </div>
            </div>
            {allowed && editing !== b.benefitId && (
              <div className="flex flex-wrap items-center gap-4 mt-3">
                <button type="button" style={ui.secondaryBtn} disabled={busy} onClick={() => { setEditing(b.benefitId); setMsg(null); }}>
                  {b.amount === undefined ? 'Add the amount' : 'Change the amount'}
                </button>
                {b.custom ? (
                  <button type="button" style={ui.linkBtn} disabled={busy}
                    onClick={() => window.confirm(`Remove ${typeName(b.type)}?`) && act(() => call(EP.remove, { benefitId: b.benefitId }), `${typeName(b.type)} removed.`)}>
                    Remove
                  </button>
                ) : (
                  <button type="button" style={ui.linkBtn} disabled={busy}
                    onClick={() => act(() => call(EP.ignore, { benefitId: b.benefitId }), `${typeName(b.type)} is hidden and won't count towards your tax.`)}>
                    I didn&apos;t get this
                  </button>
                )}
              </div>
            )}
            {editing === b.benefitId && (
              <AmountsForm b={b} busy={busy} onCancel={() => setEditing(null)}
                onSave={async (amount, taxPaid) => {
                  const ok = await act(() => call(EP.amounts, { benefitId: b.benefitId }, taxPaid === null ? { amount } : { amount, taxPaid }), 'Amount saved.');
                  if (ok) setEditing(null);
                }} />
            )}
          </div>
        ))}
      </div>

      {allowed && list !== null && (adding ? (
        <AddForm busy={busy} onCancel={() => setAdding(false)}
          onSave={async (body, amount, taxPaid) => {
            const r = await act(() => call(EP.create, {}, body), `${typeName(body.benefitType)} added.`);
            const id = (r?.body as { benefitId?: string } | null)?.benefitId;
            if (r && id && amount !== null) {
              await act(() => call(EP.amounts, { benefitId: id }, taxPaid === null ? { amount } : { amount, taxPaid }), `${typeName(body.benefitType)} added with its amount.`);
            }
            if (r) setAdding(false);
          }} />
      ) : (
        <button type="button" className="mt-4" style={ui.primaryBtn} disabled={busy} onClick={() => { setAdding(true); setMsg(null); }}>
          + Add a benefit HMRC doesn&apos;t have
        </button>
      ))}

      {hidden.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-semibold mb-2" style={{ color: '#6B6256' }}>Hidden benefits (not counted)</p>
          {hidden.map(b => (
            <div key={b.benefitId} className="flex items-center justify-between gap-3 text-sm py-1" style={{ color: '#6B6256' }}>
              <span>{typeName(b.type)}{b.amount !== undefined ? ` · ${gbp(b.amount)}` : ''}</span>
              {allowed && <button type="button" style={ui.linkBtn} disabled={busy}
                onClick={() => act(() => call(EP.unignore, { benefitId: b.benefitId }), `${typeName(b.type)} is back on your list.`)}>Bring it back</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AmountsForm({ b, busy, onSave, onCancel }: { b: Benefit; busy: boolean; onSave: (a: number, t: number | null) => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(b.amount !== undefined ? String(b.amount) : '');
  const [tax, setTax] = useState(b.taxPaid !== undefined ? String(b.taxPaid) : '');
  const [err, setErr] = useState('');
  return (
    <form className="mt-3 pt-3" style={{ borderTop: '1px solid #E8E2DA' }} onSubmit={ev => {
      ev.preventDefault();
      const a = money(amount), t = tax.trim() ? money(tax) : null;
      if (a === null || a < 0 || (tax.trim() && t === null)) { setErr('Enter the amounts in pounds, for example 4200.00.'); return; }
      setErr(''); onSave(a, t);
    }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <label htmlFor={`${b.benefitId}-amt`}><span style={ui.lbl}>Total received (£)</span>
          <input id={`${b.benefitId}-amt`} inputMode="decimal" style={ui.input} value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label htmlFor={`${b.benefitId}-tax`}><span style={ui.lbl}>Tax taken off (£, optional)</span>
          <input id={`${b.benefitId}-tax`} inputMode="decimal" style={ui.input} value={tax} onChange={e => setTax(e.target.value)} /></label>
      </div>
      {err && <p className="text-sm mt-2" style={{ color: '#991B1B' }}>{err}</p>}
      <div className="flex gap-3 mt-3">
        <button type="submit" style={ui.primaryBtn} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" style={ui.secondaryBtn} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function AddForm({ busy, onSave, onCancel }: {
  busy: boolean; onCancel: () => void;
  onSave: (b: { benefitType: string; startDate: string; endDate?: string }, amount: number | null, taxPaid: number | null) => void;
}) {
  const [type, setType] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [amount, setAmount] = useState('');
  const [tax, setTax] = useState('');
  const [err, setErr] = useState('');
  return (
    <form className="mt-4" style={ui.card} onSubmit={ev => {
      ev.preventDefault();
      if (!type || !start) { setErr('Choose the benefit and the date it started.'); return; }
      if (end && end < start) { setErr('The end date is before the start date.'); return; }
      const a = amount.trim() ? money(amount) : null, t = tax.trim() ? money(tax) : null;
      if ((amount.trim() && (a === null || a < 0)) || (tax.trim() && t === null)) { setErr('Enter the amounts in pounds.'); return; }
      setErr(''); onSave({ benefitType: type, startDate: start, ...(end ? { endDate: end } : {}) }, a, t);
    }}>
      <p className="font-semibold text-sm mb-3" style={{ color: '#1C1208' }}>Add a benefit HMRC doesn&apos;t have</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <label htmlFor="sb-type" className="sm:col-span-2"><span style={ui.lbl}>Benefit</span>
          <select id="sb-type" style={ui.input} value={type} onChange={e => setType(e.target.value)}>
            <option value="">Choose…</option>
            {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        <label htmlFor="sb-start"><span style={ui.lbl}>Date it started</span>
          <input id="sb-start" type="date" style={ui.input} value={start} onChange={e => setStart(e.target.value)} /></label>
        <label htmlFor="sb-end"><span style={ui.lbl}>Date it ended (if it ended)</span>
          <input id="sb-end" type="date" style={ui.input} value={end} onChange={e => setEnd(e.target.value)} /></label>
        <label htmlFor="sb-amt"><span style={ui.lbl}>Total received in the year (£)</span>
          <input id="sb-amt" inputMode="decimal" style={ui.input} value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label htmlFor="sb-tax"><span style={ui.lbl}>Tax taken off (£, optional)</span>
          <input id="sb-tax" inputMode="decimal" style={ui.input} value={tax} onChange={e => setTax(e.target.value)} /></label>
      </div>
      {err && <p className="text-sm mt-2" style={{ color: '#991B1B' }}>{err}</p>}
      <div className="flex gap-3 mt-3">
        <button type="submit" style={ui.primaryBtn} disabled={busy}>{busy ? 'Adding…' : 'Add benefit'}</button>
        <button type="button" style={ui.secondaryBtn} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
