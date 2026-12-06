'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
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
  /** Label: yearEnd.oi.<key>. */
  key: string;
  /** First tax year HMRC takes it for. */
  fromYear?: string;
  render: (p: { taxYear: string; qs: string; clientId?: string }) => React.ReactNode;
};

const ITEMS: Item[] = [
  { key: 'employment',
    render: ({ taxYear, clientId }) => <YourJobs taxYear={taxYear} clientId={clientId} /> },
  { key: 'uk-property',
    render: ({ taxYear, qs, clientId }) => taxYear < '2025-26'
      ? <Detailed taxYear={taxYear} clientId={clientId} only={['historic-fhl']} olderForms />
      : <PlainForm topic={UK_PROPERTY} taxYear={taxYear} qs={qs} /> },
  { key: 'foreign-property',
    render: ({ taxYear, qs, clientId }) => taxYear < '2025-26'
      ? <Detailed taxYear={taxYear} clientId={clientId} only={['foreign-property']} olderForms />
      : <ForeignProperty taxYear={taxYear} qs={qs} /> },
  { key: 'benefits',
    render: ({ taxYear, qs }) => <StateBenefits taxYear={taxYear} qs={qs} /> },
  { key: 'pensions', render: p => <PlainForm topic={FOREIGN_PENSIONS} {...p} /> },
  { key: 'expenses', render: p => <PlainForm topic={EXPENSES} {...p} /> },
  { key: 'hicbc', fromYear: '2025-26', render: p => <PlainForm topic={CHILD_BENEFIT} {...p} /> },
  { key: 'winter-fuel', fromYear: '2026-27', render: p => <PlainForm topic={WINTER_FUEL} {...p} /> },
  { key: 'pension-charges', render: p => <PlainForm topic={PENSION_CHARGES} {...p} /> },
  { key: 'losses', fromYear: '2026-27', render: p => <PlainForm topic={LOSSES} {...p} /> },
  { key: 'liability', fromYear: '2026-27', render: p => <PlainForm topic={LIABILITY} {...p} /> },
  { key: 'other-expenses', render: p => <PlainForm topic={OTHER_EXPENSES} {...p} /> },
];

// What HMRC's detailed forms cover beyond the plain screens.
const DETAILED_SECTIONS = ['uk-property', 'foreign-property', 'historic-fhl', 'employment', 'expenses', 'pensions', 'benefits', 'losses', 'charges', 'liability'];

function Detailed({ taxYear, clientId, only, olderForms }: { taxYear: string; clientId?: string; only: string[]; olderForms?: boolean }) {
  const t = useTranslations('yearEnd');
  return (
    <div>
      {olderForms && <p className="text-sm mb-3" style={{ color: '#4A4035' }}>{t('olderForms')}</p>}
      <EoyWorkspace taxYear={taxYear} clientId={clientId} only={only} />
    </div>
  );
}

export default function OtherIncome({ taxYear, clientId, sandbox }: { taxYear: string; clientId?: string; sandbox: boolean }) {
  const t = useTranslations('yearEnd');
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
        <legend className="text-sm font-semibold mb-2" style={{ color: '#1C1208' }}>{t('oiQuestion', { year: taxYear })}</legend>
        <div className="flex flex-col gap-2">
          {items.map(it => (
            <label key={it.key} className="flex items-start gap-2 text-sm" style={{ color: '#1C1208' }}>
              <input type="checkbox" className="mt-1" checked={picked.includes(it.key)} onChange={() => toggle(it.key)} />
              {t(`oi.${it.key}`)}
            </label>
          ))}
          <label className="flex items-start gap-2 text-sm font-semibold" style={{ color: '#1C1208' }}>
            <input type="checkbox" className="mt-1" checked={none} onChange={() => { setNone(n => !n); setPicked([]); }} />
            {t('oiNone')}
          </label>
        </div>
      </fieldset>

      {none && <p className="text-sm mt-3" style={{ color: '#4B6A4E' }}>{t('oiNoneNote')}</p>}

      {chosen.map(it => (
        <section key={it.key} className="mt-5 pt-5" style={{ borderTop: '1px solid #E8E2DA' }} aria-labelledby={`oi-${it.key}`}>
          {it.key !== 'employment' && <h3 id={`oi-${it.key}`} className="text-base font-semibold mb-2" style={{ color: '#1C1208' }}>{t(`oi.${it.key}`)}</h3>}
          {it.render({ taxYear, qs, clientId })}
        </section>
      ))}

      <div className="mt-6 flex flex-col gap-2 items-start">
        <button type="button" onClick={() => setDetailed(d => !d)} aria-expanded={detailed} className="text-xs font-semibold"
          style={{ color: '#6B6256', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
          {detailed ? t('hideDetailed') : t('showDetailed')}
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
