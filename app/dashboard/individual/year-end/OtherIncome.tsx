'use client';
import { useState } from 'react';
import EoyWorkspace from './EoyWorkspace';
import YourJobs from './YourJobs';

// Step 3 of the declaration: other income for the year, asked as plain
// questions. Each ticked item opens just the HMRC forms it needs. Sections the
// guided steps already cover (business details, accounting adjustments,
// business income summary, tax calculations) are not offered here.
const ITEMS: { key: string; label: string }[] = [
  { key: 'uk-property',      label: 'Rent from property in the UK' },
  { key: 'foreign-property', label: 'Rent from property outside the UK' },
  { key: 'employment',       label: 'Pay from a job (PAYE)' },
  { key: 'expenses',         label: 'Work expenses your employer did not pay back' },
  { key: 'pensions',         label: 'Pension income' },
  { key: 'benefits',         label: 'Taxable state benefits, for example Jobseeker\u2019s Allowance or Carer\u2019s Allowance' },
  { key: 'losses',           label: 'Business losses from earlier years, or a loss you want to claim' },
  { key: 'charges',          label: 'Pension savings tax charges or other charges' },
  { key: 'liability',        label: 'Other adjustments to your tax bill' },
];

export default function OtherIncome({ taxYear, clientId, sandbox }: { taxYear: string; clientId?: string; sandbox: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [all, setAll] = useState(false);
  const toggle = (k: string) => { setNone(false); setPicked(p => p.includes(k) ? p.filter(x => x !== k) : [...p, k]); };

  return (
    <div>
      <fieldset>
        <legend className="text-sm font-semibold mb-2" style={{ color: '#1C1208' }}>In {taxYear}, did you have any of these?</legend>
        <div className="flex flex-col gap-2">
          {ITEMS.map(it => (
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

      {none && (
        <p className="text-sm mt-3" style={{ color: '#4B6A4E' }}>Nothing else to add. Go on to step 4.</p>
      )}

      {picked.length > 0 && (
        <div className="mt-5 pt-5" style={{ borderTop: '1px solid #E8E2DA' }}>
          {picked.includes('employment') && <YourJobs taxYear={taxYear} clientId={clientId} />}
          {picked.some(k => k !== 'employment') && (
            <div className={picked.includes('employment') ? 'mt-6' : ''}>
              <EoyWorkspace taxYear={taxYear} clientId={clientId} only={ITEMS.map(i => i.key).filter(k => k !== 'employment' && picked.includes(k))} />
            </div>
          )}
        </div>
      )}

      {/* Every HMRC year-end endpoint, kept for HMRC's sandbox testing. */}
      {sandbox && (
        <div className="mt-5">
          <button type="button" onClick={() => setAll(a => !a)} aria-expanded={all} className="text-xs font-semibold"
            style={{ color: '#6B6256', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
            {all ? 'Hide all HMRC endpoints' : 'All HMRC endpoints (sandbox testing)'}
          </button>
          {all && <div className="mt-4"><EoyWorkspace taxYear={taxYear} clientId={clientId} /></div>}
        </div>
      )}
    </div>
  );
}
