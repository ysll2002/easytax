'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { hmrcFetch } from '@/lib/hmrc-client';

function currentTaxYear() {
  const now = new Date();
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${year}-${String(year + 1).slice(2)}`;
}

const inputStyle = {
  width: '100%', padding: '0.6rem 0.875rem', borderRadius: '0.75rem',
  border: '1px solid #DDD5C8', backgroundColor: '#FDFCF8',
  fontSize: '0.9rem', color: '#1C1208', outline: 'none',
};

const amountInput = {
  ...inputStyle, width: '10rem', paddingLeft: '1.75rem',
};

function AmountField({ label, hint, value, onChange }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1">
        <p className="text-sm font-medium" style={{ color: '#1C1208' }}>{label}</p>
        {hint && <p className="text-xs mt-0.5" style={{ color: '#6B6256' }}>{hint}</p>}
      </div>
      <div className="relative flex-shrink-0">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={{ color: '#6B6256' }}>£</span>
        <input
          type="number" min="0" step="0.01"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="0.00"
          style={amountStyle}
        />
      </div>
    </div>
  );
}

const amountStyle = { ...inputStyle, width: '10rem', paddingLeft: '1.75rem' };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="p-6 rounded-2xl mb-4" style={{ backgroundColor: '#FDFCF8', border: '1px solid #DDD5C8' }}>
      <h2 style={{ fontFamily: 'var(--font-display), Playfair Display, Georgia, serif', fontWeight: 700, color: '#1C1208', marginBottom: '1.25rem' }}>
        {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export default function AdjustmentsPage() {
  const t = useTranslations('adjustmentsPage');
  const router    = useRouter();
  // The year-end page links here with ?taxYear=2025-26&from=year-end, because
  // year-end figures belong to the year being finalised, not the current one.
  const params    = useSearchParams();
  const yearParam = params.get('taxYear');
  const taxYear   = yearParam && /^\d{4}-\d{2}$/.test(yearParam) ? yearParam : currentTaxYear();
  const fromYearEnd = params.get('from') === 'year-end';
  const backHref  = fromYearEnd ? '/dashboard/individual/year-end' : '/dashboard/individual';
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState('');

  // Business adjustments
  const [overlapRelief,   setOverlapRelief]   = useState('');
  const [acctAdjustment, setAcctAdjustment]   = useState('');
  const [balancingCharge, setBalancingCharge] = useState('');
  const [goodsOwnUse,     setGoodsOwnUse]     = useState('');

  // Other income
  const [savingsInterest,  setSavingsInterest]  = useState('');
  const [foreignCountry,   setForeignCountry]   = useState('');
  const [foreignAmount,    setForeignAmount]    = useState('');
  const [foreignTax,       setForeignTax]       = useState('');
  const [stockDividend,    setStockDividend]    = useState('');

  // Allowances & reliefs
  const [giftAid,          setGiftAid]         = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const payload = {
      taxYear,
      businessAdjustments: {
        overlapReliefUsed:    parseFloat(overlapRelief   || '0') || undefined,
        accountingAdjustment: parseFloat(acctAdjustment  || '0') || undefined,
        balancingCharge:      parseFloat(balancingCharge || '0') || undefined,
        goodsAndServicesOwnUse: parseFloat(goodsOwnUse  || '0') || undefined,
      },
      // One figure, entered gross, is how UK banks pay interest — so it goes to
      // HMRC as untaxed interest on a single account registered as "Savings".
      savingsAccounts: savingsInterest ? [{ accountName: 'Savings', untaxedInterest: parseFloat(savingsInterest) }] : [],
      dividends: (() => {
        const fAmt   = parseFloat(foreignAmount || '0') || 0;
        const fTax   = parseFloat(foreignTax    || '0') || 0;
        const stock  = parseFloat(stockDividend || '0') || 0;
        const out: {
          foreignDividend?: { countryCode: string; amountBeforeTax: number; taxTakenOff?: number; foreignTaxCreditRelief?: boolean; taxableAmount: number }[];
          stockDividend?: { customerReference: string; grossAmount: number };
        } = {};
        if (fAmt > 0 && foreignCountry.trim()) {
          out.foreignDividend = [{
            countryCode:            foreignCountry.trim().toUpperCase(),
            amountBeforeTax:        fAmt,
            taxTakenOff:            fTax > 0 ? fTax : undefined,
            foreignTaxCreditRelief: fTax > 0 ? true : undefined,
            taxableAmount:          fAmt,
          }];
        }
        if (stock > 0) {
          out.stockDividend = { customerReference: `MTD Buddy-${taxYear}`, grossAmount: stock };
        }
        return out;
      })(),
      giftAid: { totalAmount: parseFloat(giftAid || '0') || undefined },
    };

    try {
      const res = await hmrcFetch('/api/hmrc/adjustments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (d.error) { setError(d.error); return; }
      router.push(backHref);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="p-4 sm:p-8 max-w-2xl">
      <Link href={backHref} className="text-sm mb-6 inline-block" style={{ color: '#6B6256' }}>{t('back')}</Link>

      <h1 style={{ fontFamily: 'var(--font-display), Playfair Display, Georgia, serif', fontSize: '2rem', fontWeight: 700, color: '#1C1208', marginBottom: '0.25rem' }}>
        {t('title')}
      </h1>
      <p className="text-sm mb-6" style={{ color: '#6B6256' }}>
        {t('intro', { year: taxYear })}
      </p>

      {error && (
        <div className="p-4 rounded-xl mb-5 text-sm" style={{ backgroundColor: '#FEE2E2', color: '#991B1B' }}>{error}</div>
      )}

      <form onSubmit={handleSubmit}>
        <Section title={t('business')}>
          <AmountField
            label={t('overlap')}
            hint={t('overlapHint')}
            value={overlapRelief} onChange={setOverlapRelief}
          />
          <AmountField
            label={t('accounting')}
            hint={t('accountingHint')}
            value={acctAdjustment} onChange={setAcctAdjustment}
          />
          <AmountField
            label={t('balancing')}
            hint={t('balancingHint')}
            value={balancingCharge} onChange={setBalancingCharge}
          />
          <AmountField
            label={t('ownUse')}
            hint={t('ownUseHint')}
            value={goodsOwnUse} onChange={setGoodsOwnUse}
          />
        </Section>

        <Section title={t('otherIncome')}>
          <AmountField
            label={t('savings')}
            hint={t('savingsHint')}
            value={savingsInterest} onChange={setSavingsInterest}
          />
          <div className="rounded-xl p-4" style={{ backgroundColor: '#F5F0E6', border: '1px solid #E5DDD0' }}>
            <p className="text-sm font-medium mb-1" style={{ color: '#1C1208' }}>{t('foreignDiv')}</p>
            <p className="text-xs mb-3" style={{ color: '#6B6256' }}>
              {t('foreignDivHint')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text" maxLength={3}
                value={foreignCountry}
                onChange={e => setForeignCountry(e.target.value)}
                placeholder={t('countryPh')}
                style={inputStyle}
              />
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={{ color: '#6B6256' }}>£</span>
                <input
                  type="number" min="0" step="0.01"
                  value={foreignAmount}
                  onChange={e => setForeignAmount(e.target.value)}
                  placeholder={t('grossPh')}
                  style={{ ...inputStyle, paddingLeft: '1.75rem' }}
                />
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={{ color: '#6B6256' }}>£</span>
                <input
                  type="number" min="0" step="0.01"
                  value={foreignTax}
                  onChange={e => setForeignTax(e.target.value)}
                  placeholder={t('foreignTaxPh')}
                  style={{ ...inputStyle, paddingLeft: '1.75rem' }}
                />
              </div>
            </div>
          </div>
          <AmountField
            label={t('stock')}
            hint={t('stockHint')}
            value={stockDividend} onChange={setStockDividend}
          />
        </Section>

        <Section title={t('reliefs')}>
          <AmountField
            label={t('giftAid')}
            hint={t('giftAidHint')}
            value={giftAid} onChange={setGiftAid}
          />
          <div className="pt-2 text-sm" style={{ color: '#6B6256', borderTop: '1px solid #DDD5C8' }}>
            <p className="font-medium mb-1" style={{ color: '#4A4035' }}>{t('pa')}</p>
            {t('paHint')}
          </div>
        </Section>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-xl font-medium text-sm"
          style={{ backgroundColor: '#A04E1C', color: '#FDFCF8', opacity: submitting ? 0.6 : 1, cursor: submitting ? 'wait' : 'pointer' }}
        >
          {submitting ? t('submitting') : t('submit')}
        </button>

        <p className="text-xs text-center mt-3" style={{ color: '#6B6256' }}>
          {t('skipNote')}{' '}
          <Link href="/dashboard/individual" style={{ color: '#A04E1C' }}>{t('skip')}</Link>
        </p>
      </form>
    </div>
  );
}
