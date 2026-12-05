'use client';
import { useState } from 'react';
import EoyWorkspace from './EoyWorkspace';
import YourJobs from './YourJobs';
import PlainForm from './plain/PlainForm';
import StateBenefits from './plain/StateBenefits';
import ForeignProperty from './plain/ForeignProperty';
import {
  UK_PROPERTY, EXPENSES, OTHER_EXPENSES, FOREIGN_PENSIONS, CHILD_BENEFIT, WINTER_FUEL,
  PENSION_CHARGES, LOSSES, LIABILITY,
} from './plain/topics';

// Step 3 of the declaration: other income for the year, asked as plain
// questions. Each ticked item opens a short plain screen. HMRC's detailed
// forms (one card per endpoint) are still there for the rare cases these
// screens don't cover, and in the sandbox every endpoint stays reachable for
// HMRC's testing.

type Item = {
  key: string;
  label: string;
  /** First tax year HMRC takes it for. */
  fromYear?: string;
  render: (p: { taxYear: string; qs: string; clientId?: string }) => React.ReactNode;
};

const ITEMS: Item[] = [
  { key: 'employment', label: 'Pay from a job, or a workplace pension paid through PAYE',
    render: ({ taxYear, clientId }) => <YourJobs taxYear={taxYear} clientId={clientId} /> },
  { key: 'uk-property', label: 'Rent from property in the UK',
    render: ({ taxYear, qs, clientId }) => taxYear < '2025-26'
      ? <Detailed taxYear={taxYear} clientId={clientId} only={['historic-fhl']} note="For years before 2025-26 HMRC uses older forms." />
      : <PlainForm topic={UK_PROPERTY} taxYear={taxYear} qs={qs} /> },
  { key: 'foreign-property', label: 'Rent from property outside the UK',
    render: ({ taxYear, qs, clientId }) => taxYear < '2025-26'
      ? <Detailed taxYear={taxYear} clientId={clientId} only={['foreign-property']} note="For years before 2025-26 HMRC uses older forms." />
      : <ForeignProperty taxYear={taxYear} qs={qs} /> },
  { key: 'benefits', label: 'State Pension or other taxable state benefits, such as Jobseeker’s Allowance',
    render: ({ taxYear, qs }) => <StateBenefits taxYear={taxYear} qs={qs} /> },
  { key: 'pensions', label: 'A pension from abroad', render: p => <PlainForm topic={FOREIGN_PENSIONS} {...p} /> },
  { key: 'expenses', label: 'Work expenses your employer did not pay back', render: p => <PlainForm topic={EXPENSES} {...p} /> },
  { key: 'hicbc', label: 'Child Benefit, when you or your partner had income over £60,000', render: p => <PlainForm topic={CHILD_BENEFIT} {...p} /> },
  { key: 'winter-fuel', label: 'Winter Fuel Payment, when your income was over £35,000', fromYear: '2025-26', render: p => <PlainForm topic={WINTER_FUEL} {...p} /> },
  { key: 'pension-charges', label: 'Pension savings over your annual allowance', render: p => <PlainForm topic={PENSION_CHARGES} {...p} /> },
  { key: 'losses', label: 'A business loss, or losses from earlier years', fromYear: '2026-27', render: p => <PlainForm topic={LOSSES} {...p} /> },
  { key: 'liability', label: 'A loss from the next tax year carried back to this one', fromYear: '2026-27', render: p => <PlainForm topic={LIABILITY} {...p} /> },
  { key: 'other-expenses', label: 'Trade union payments for death benefits, or patent royalties you paid', render: p => <PlainForm topic={OTHER_EXPENSES} {...p} /> },
];

// What HMRC's detailed forms cover beyond the plain screens.
const DETAILED_SECTIONS = ['uk-property', 'foreign-property', 'historic-fhl', 'employment', 'expenses', 'pensions', 'benefits', 'losses', 'charges', 'liability'];

function Detailed({ taxYear, clientId, only, note }: { taxYear: string; clientId?: string; only: string[]; note?: string }) {
  return (
    <div>
      {note && <p className="text-sm mb-3" style={{ color: '#4A4035' }}>{note}</p>}
      <EoyWorkspace taxYear={taxYear} clientId={clientId} only={only} />
    </div>
  );
}

export default function OtherIncome({ taxYear, clientId, sandbox }: { taxYear: string; clientId?: string; sandbox: boolean }) {
  const qs = clientId ? `?clientId=${encodeURIComponent(clientId)}` : '';
  const [picked, setPicked] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [detailed, setDetailed] = useState(false);
  const [all, setAll] = useState(false);
  const items = ITEMS.filter(i => !i.fromYear || taxYear >= i.fromYear);
  const chosen = items.filter(i => picked.includes(i.key));
  const toggle = (k: string) => { setNone(false); setPicked(p => p.includes(k) ? p.filter(x => x !== k) : [...p, k]); };

  return (
    <div>
      <fieldset>
        <legend className="text-sm font-semibold mb-2" style={{ color: '#1C1208' }}>In {taxYear}, did you have any of these?</legend>
        <div className="flex flex-col gap-2">
          {items.map(it => (
            <label key={it.key} className="flex items-start gap-2 text-sm" style={{ color: '#1C1208' }}>
              <input type="checkbox" className="mt-1" checked={picked.includes(it.key)} onChange={() => toggle(it.key)} />
              {it.label}
            </label>
          ))}
          <label className="flex items-start gap-2 text-sm font-semibold" style={{ color: '#1C1208' }}>
            <input type="checkbox" className="mt-1" checked={none} onChange={() => { setNone(n => !n); setPicked([]); }} />
            None of these
          </label>
        </div>
      </fieldset>

      {none && <p className="text-sm mt-3" style={{ color: '#4B6A4E' }}>Nothing else to add. Go on to step 4.</p>}

      {chosen.map(it => (
        <section key={it.key} className="mt-5 pt-5" style={{ borderTop: '1px solid #E8E2DA' }} aria-labelledby={`oi-${it.key}`}>
          {it.key !== 'employment' && <h3 id={`oi-${it.key}`} className="text-base font-semibold mb-2" style={{ color: '#1C1208' }}>{it.label}</h3>}
          {it.render({ taxYear, qs, clientId })}
        </section>
      ))}

      <div className="mt-6 flex flex-col gap-2 items-start">
        <button type="button" onClick={() => setDetailed(d => !d)} aria-expanded={detailed} className="text-xs font-semibold"
          style={{ color: '#6B6256', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
          {detailed ? 'Hide HMRC’s detailed forms' : 'Something not covered here? Use HMRC’s detailed forms'}
        </button>
        {detailed && <div className="mt-2 w-full"><EoyWorkspace taxYear={taxYear} clientId={clientId} only={DETAILED_SECTIONS} /></div>}

        {/* Every HMRC year-end endpoint, kept for HMRC's sandbox testing. */}
        {sandbox && (
          <>
            <button type="button" onClick={() => setAll(a => !a)} aria-expanded={all} className="text-xs font-semibold"
              style={{ color: '#6B6256', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
              {all ? 'Hide all HMRC endpoints' : 'All HMRC endpoints (sandbox testing)'}
            </button>
            {all && <div className="mt-2 w-full"><EoyWorkspace taxYear={taxYear} clientId={clientId} /></div>}
          </>
        )}
      </div>
    </div>
  );
}
