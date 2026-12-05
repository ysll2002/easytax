'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type VatObligation } from '@/lib/hmrc';
import { hmrcFetch } from '@/lib/hmrc-client';

type VatBoxes = {
  vatDueSales: number;
  vatDueAcquisitions: number;
  vatReclaimedCurrPeriod: number;
  totalValueSalesExVAT: number;
  totalValuePurchasesExVAT: number;
  totalValueGoodsSuppliedExVAT: number;
  totalAcquisitionsExVAT: number;
};

const EMPTY: VatBoxes = {
  vatDueSales: 0, vatDueAcquisitions: 0, vatReclaimedCurrPeriod: 0,
  totalValueSalesExVAT: 0, totalValuePurchasesExVAT: 0,
  totalValueGoodsSuppliedExVAT: 0, totalAcquisitionsExVAT: 0,
};

export default function VatPage() {
  return <Suspense><VatReturn /></Suspense>;
}

function VatReturn() {
  const t = useTranslations('vatPage');
  // ?clientId= : an agent filing a VAT return for an authorised client.
  const clientId = useSearchParams().get('clientId');
  const clientQs = clientId ? `?clientId=${encodeURIComponent(clientId)}` : '';
  const backHref = clientId ? `/dashboard/agent/clients/${clientId}` : '/dashboard/individual';
  const [obligations, setObligations] = useState<VatObligation[]>([]);
  const [selected, setSelected] = useState<VatObligation | null>(null);
  const [boxes, setBoxes] = useState<VatBoxes>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [alreadyFiled, setAlreadyFiled] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    hmrcFetch(`/api/hmrc/vat/obligations${clientQs}`)
      .then(r => r.json())
      .then(d => {
        if (d.error) { setError(d.error); return; }
        const open = (d.obligations as VatObligation[]).filter(o => o.status === 'O');
        setObligations(d.obligations);
        if (open.length > 0) setSelected(open[0]);
      })
      .catch(() => setError(t('loadFailed')))
      .finally(() => setLoading(false));
  }, []);

  const totalVatDue = +(boxes.vatDueSales + boxes.vatDueAcquisitions).toFixed(2);
  // HMRC requires netVatDue = |totalVatDue - vatReclaimedCurrPeriod| (absolute
  // difference). When reclaimed exceeds due the user is owed a refund — but
  // netVatDue is still the magnitude, not a negative number.
  const netVatDue   = +Math.abs(totalVatDue - boxes.vatReclaimedCurrPeriod).toFixed(2);

  const handleSubmit = async () => {
    if (!selected) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await hmrcFetch(`/api/hmrc/vat/submit${clientQs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          periodKey:                    selected.periodKey,
          vatDueSales:                  boxes.vatDueSales,
          vatDueAcquisitions:           boxes.vatDueAcquisitions,
          totalVatDue,
          vatReclaimedCurrPeriod:       boxes.vatReclaimedCurrPeriod,
          netVatDue,
          totalValueSalesExVAT:         Math.round(boxes.totalValueSalesExVAT),
          totalValuePurchasesExVAT:     Math.round(boxes.totalValuePurchasesExVAT),
          totalValueGoodsSuppliedExVAT: Math.round(boxes.totalValueGoodsSuppliedExVAT),
          totalAcquisitionsExVAT:       Math.round(boxes.totalAcquisitionsExVAT),
          finalised: true,
        }),
      });
      const data = await res.json();
      // HMRC returns 403 with DUPLICATE_SUBMISSION when this period was
      // already filed successfully — treat that as a non-failure so the
      // user sees "already submitted" rather than a red error.
      const errorBody = data?.error ?? '';
      const isDuplicate = res.status === 502 && errorBody.includes('DUPLICATE_SUBMISSION');
      if (!res.ok && !isDuplicate) throw new Error(errorBody || t('submitFailed'));
      setAlreadyFiled(isDuplicate);
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('submitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const field = (key: keyof VatBoxes, label: string, desc: string) => (
    <div key={key} className="flex justify-between items-start py-3" style={{ borderBottom: '1px solid #DDD5C8' }}>
      <div className="pr-4">
        <p className="text-sm font-semibold" style={{ color: '#1C1208' }}>{label}</p>
        <p className="text-xs mt-0.5" style={{ color: '#6B6256' }}>{desc}</p>
      </div>
      <input
        type="number" min="0" step="0.01"
        value={boxes[key]}
        onChange={e => setBoxes(prev => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }))}
        style={{
          width: '120px', padding: '0.4rem 0.75rem', borderRadius: '0.5rem',
          border: '1.5px solid #DDD5C8', backgroundColor: '#FDFCF8',
          color: '#1C1208', fontSize: '0.875rem', textAlign: 'right', outline: 'none',
        }}
      />
    </div>
  );

  if (submitted) return (
    <div className="p-4 sm:p-8 max-w-lg flex flex-col items-center text-center">
      <div className="w-16 h-16 rounded-full flex items-center justify-center text-3xl mb-6" style={{ backgroundColor: '#E2EDE2' }}>✓</div>
      <h1 style={{ fontFamily: 'var(--font-display), Playfair Display, Georgia, serif', fontSize: '1.75rem', fontWeight: 700, color: '#1C1208', marginBottom: '0.5rem' }}>
        {alreadyFiled ? t('alreadyFiled') : t('submitted')}
      </h1>
      <p style={{ color: '#6B6256', marginBottom: '2rem' }}>
        {alreadyFiled
          ? t('alreadyFiledBody', { from: selected?.start ?? '', to: selected?.end ?? '' })
          : t('submittedBody', { from: selected?.start ?? '', to: selected?.end ?? '' })}
      </p>
      <Link href={backHref} className="px-6 py-2.5 rounded-full text-sm font-medium" style={{ backgroundColor: '#1C1208', color: '#FDFCF8', textDecoration: 'none' }}>
        {t('backToFiling')}
      </Link>
    </div>
  );

  return (
    <div className="p-4 sm:p-8 max-w-2xl">
      <Link href={backHref} className="text-sm mb-6 inline-block" style={{ color: '#6B6256' }}>{t('back')}</Link>
      {clientId && (
        <p className="text-sm mb-4 font-semibold" style={{ color: '#7A4A1E' }}>{t('asAgent')}</p>
      )}
      <h1 style={{ fontFamily: 'var(--font-display), Playfair Display, Georgia, serif', fontSize: '2rem', fontWeight: 700, color: '#1C1208', marginBottom: '0.25rem' }}>
        {t('title')}
      </h1>
      <p style={{ color: '#6B6256', marginBottom: '2rem', fontSize: '0.9rem' }}>{t('subtitle')}</p>

      {loading && <p style={{ color: '#6B6256' }}>{t('loading')}</p>}
      {error && <div className="p-4 rounded-xl mb-6" style={{ backgroundColor: '#F5E4D8', color: '#A04E1C', fontSize: '0.9rem' }}>{error}</div>}

      {!loading && !error && (
        <>
          {/* Obligation selector */}
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: '#6B6256' }}>{t('selectPeriod')}</p>
            <div className="space-y-2">
              {obligations.map(o => (
                <button
                  key={o.periodKey}
                  onClick={() => { setSelected(o); setBoxes(EMPTY); setSubmitted(false); }}
                  className="w-full text-left p-4 rounded-xl flex justify-between items-center"
                  style={{
                    backgroundColor: selected?.periodKey === o.periodKey ? '#F0EBE1' : '#FDFCF8',
                    border: `1.5px solid ${selected?.periodKey === o.periodKey ? '#A04E1C40' : '#DDD5C8'}`,
                    borderLeft: `4px solid ${o.status === 'F' ? '#4B6A4E' : '#A04E1C'}`,
                  }}
                >
                  <div>
                    <p className="text-sm font-semibold" style={{ color: '#1C1208' }}>{o.start} – {o.end}</p>
                    <p className="text-xs mt-0.5" style={{ color: '#6B6256' }}>{t('due', { date: o.due })}</p>
                  </div>
                  <span className="text-xs font-semibold px-2 py-1 rounded-full" style={{
                    backgroundColor: o.status === 'F' ? '#E2EDE2' : '#F5E4D8',
                    color: o.status === 'F' ? '#4B6A4E' : '#A04E1C',
                  }}>
                    {o.status === 'F' ? t('filed') : t('open')}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {selected && selected.status === 'O' && (
            <div className="rounded-2xl overflow-hidden" style={{ border: '1px solid #DDD5C8' }}>
              <div className="px-6 py-4" style={{ backgroundColor: '#F0EBE1', borderBottom: '1px solid #DDD5C8' }}>
                <p className="font-semibold text-sm" style={{ color: '#1C1208' }}>{t('nineBox', { from: selected.start, to: selected.end })}</p>
              </div>
              <div className="px-6 py-2">
                {field('vatDueSales',                  t('box', { n: 1 }), t('box1'))}
                {field('vatDueAcquisitions',            t('box', { n: 2 }), t('box2'))}
                <div className="flex justify-between items-center py-3" style={{ borderBottom: '1px solid #DDD5C8' }}>
                  <div>
                    <p className="text-sm font-semibold" style={{ color: '#1C1208' }}>{t('box', { n: 3 })}</p>
                    <p className="text-xs mt-0.5" style={{ color: '#6B6256' }}>{t('box3')}</p>
                  </div>
                  <p className="text-sm font-semibold" style={{ color: '#1C1208' }}>£{totalVatDue.toFixed(2)}</p>
                </div>
                {field('vatReclaimedCurrPeriod',        t('box', { n: 4 }), t('box4'))}
                <div className="flex justify-between items-center py-4" style={{ backgroundColor: '#1C1208', margin: '0 -1.5rem', padding: '1rem 1.5rem' }}>
                  <div>
                    <p className="text-sm font-semibold" style={{ color: '#FDFCF8' }}>{t('box5')}</p>
                    <p className="text-xs mt-0.5" style={{ color: '#A89D90' }}>{t('box5Hint')}</p>
                  </div>
                  <p className="font-semibold" style={{ color: '#FDFCF8' }}>£{netVatDue.toFixed(2)}</p>
                </div>
                {field('totalValueSalesExVAT',          t('box', { n: 6 }), t('box6'))}
                {field('totalValuePurchasesExVAT',      t('box', { n: 7 }), t('box7'))}
                {field('totalValueGoodsSuppliedExVAT',  t('box', { n: 8 }), t('box8'))}
                {field('totalAcquisitionsExVAT',        t('box', { n: 9 }), t('box9'))}
              </div>
              <div className="px-6 py-5" style={{ backgroundColor: '#F0EBE1', borderTop: '1px solid #DDD5C8' }}>
                <p className="text-xs mb-4" style={{ color: '#6B6256', lineHeight: 1.6 }}>
                  By submitting this return you are making a legal declaration that the information is true and complete. A false declaration can result in prosecution.
                </p>
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl text-sm font-semibold"
                  style={{ backgroundColor: '#A04E1C', color: '#FDFCF8', opacity: submitting ? 0.6 : 1 }}
                >
                  {submitting ? t('submitting') : t('submit')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
