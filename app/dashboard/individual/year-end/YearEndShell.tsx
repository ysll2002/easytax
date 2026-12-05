'use client';
import { useState } from 'react';
import Link from 'next/link';
import YearEndClient, { lastEndedTaxYear } from './YearEndClient';
import OtherIncome from './OtherIncome';

// One flow: the guided final declaration. Other income for the year (property,
// employment, pensions, losses and so on) is entered inside it, in step 3.
// Where HMRC has not yet approved the declaration, only the year-end data can
// be entered, so that is shown on its own.
export default function YearEndShell({ clientId, initialTaxYear, sandbox, declarationAvailable, backHref }: {
  clientId?: string; initialTaxYear?: string; sandbox: boolean; declarationAvailable: boolean; backHref: string;
}) {
  const [taxYear, setTaxYear] = useState(initialTaxYear ?? lastEndedTaxYear());

  return (
    <div className="p-4 sm:p-8">
      <Link href={backHref} className="text-sm mb-6 inline-block" style={{ color: '#6B6256' }}>
        ← Back
      </Link>
      <h1 style={{ fontFamily: 'var(--font-display), Playfair Display, Georgia, serif', fontSize: '2rem', fontWeight: 700, color: '#1C1208', marginBottom: '0.5rem' }}>
        Year end
      </h1>
      {sandbox && (
        <p className="text-sm mb-4 p-3 rounded-xl max-w-2xl" style={{ backgroundColor: '#FEF3C7', color: '#713F12', border: '1px solid #E5CFA8' }}>
          <strong>HMRC sandbox.</strong> This uses HMRC&apos;s test service, so nothing here is a real tax return.
        </p>
      )}

      {declarationAvailable ? (
        <YearEndClient taxYear={taxYear} setTaxYear={setTaxYear} clientId={clientId} sandbox={sandbox} />
      ) : (
        <>
          <p className="text-sm max-w-2xl mb-5" style={{ color: '#4A4035', lineHeight: 1.6 }}>
            HMRC has not yet granted MTD Buddy access to the final declaration. You can add your other income for the year here; to submit the declaration, use{' '}
            <a href="https://www.gov.uk/guidance/find-software-thats-compatible-with-making-tax-digital-for-income-tax" target="_blank" rel="noopener noreferrer" style={{ color: '#A04E1C', textDecoration: 'underline' }}>other compatible software</a>.
          </p>
          <label className="text-sm block mb-5" style={{ color: '#4A4035' }}>
            <span className="block font-medium mb-1">Tax year</span>
            <input type="text" inputMode="numeric" value={taxYear} onChange={e => setTaxYear(e.target.value.trim())}
              style={{ border: '1px solid #8A7F72', backgroundColor: '#FFFFFF', padding: '0 0.75rem', height: '2.5rem', borderRadius: '0.5rem', fontSize: '0.875rem', width: '7rem' }} />
          </label>
          <div className="max-w-3xl">
            <OtherIncome taxYear={taxYear} clientId={clientId} sandbox={sandbox} />
          </div>
        </>
      )}
    </div>
  );
}
