'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { hmrcFetch } from '@/lib/hmrc-client';
import OtherIncome from './OtherIncome';

// Year-end final declaration for MTD Income Tax, for an individual or, with
// clientId, an agent's authorised client (main agents only — HMRC does not
// let supporting agents submit a tax return).
//
// The steps follow HMRC's end-of-year journey:
//   1. See what HMRC holds: final declaration obligation, business totals
//      (BISS), losses brought forward and loss claims.
//   2. Optional accounting adjustments to the business figures (BSAS).
//   3. Annual allowances and other income (the existing adjustments page).
//   4. The final calculation (intent-to-finalise), shown in full with HMRC's
//      errors, warnings and information messages.
//   5. The declaration, then Submit Final Declaration against that calculation.
//
// After the return is filed, the same steps amend it: change the figures,
// then an intent-to-amend calculation and confirm-amendment.

/** The last tax year that has ended. Final declarations can only be made after 5 April. */
export function lastEndedTaxYear(now = new Date()) {
  const y = now.getFullYear();
  const afterYearEnd = now.getMonth() > 3 || (now.getMonth() === 3 && now.getDate() >= 6);
  const start = afterYearEnd ? y - 1 : y - 2;
  return `${start}-${String(start + 1).slice(2)}`;
}

/** Tax years to choose from: this tax year and the four before it, newest first. */
export function taxYearOptions(now = new Date()): string[] {
  const ended = Number(lastEndedTaxYear(now).slice(0, 4));
  return [0, 1, 2, 3, 4].map(n => { const s = ended + 1 - n; return `${s}-${String(s + 1).slice(2)}`; });
}

export function TaxYearSelect({ id, value, onChange }: { id: string; value: string; onChange: (y: string) => void }) {
  const t = useTranslations('yearEnd');
  const opts = taxYearOptions();
  const all = opts.includes(value) ? opts : [value, ...opts];
  return (
    <select id={id} value={value} onChange={e => onChange(e.target.value)}
      style={{ border: '1px solid #8A7F72', backgroundColor: '#FFFFFF', padding: '0 0.5rem', height: '2.5rem', borderRadius: '0.5rem', fontSize: '0.875rem' }}>
      {all.map(y => <option key={y} value={y}>{y}{y === opts[0] ? ` (${t('thisTaxYear')})` : ''}</option>)}
    </select>
  );
}

// Gov-Test-Scenario values from HMRC's API documentation, for exercising error
// handling in the sandbox. The server drops the header in production.
const SCENARIOS = [
  '', 'NO_INCOME_SUBMISSIONS_EXIST', 'FINAL_DECLARATION_RECEIVED', 'INCOME_SOURCES_CHANGED',
  'RECENT_SUBMISSIONS_EXIST', 'RESIDENCY_CHANGED', 'CALCULATION_IN_PROGRESS', 'TAX_YEAR_NOT_ENDED',
  'BUSINESS_VALIDATION_FAILURE', 'SUBMISSION_FAILED', 'NOT_FOUND',
];

// The declarations exactly as HMRC's MTD Income Tax end-to-end service guide
// gives them ("Agreeing to the declaration"): the individual's, with its
// introduction, and the agent's.
const DECLARATION_INTRO =
  'Before you can submit the information displayed here in response to your notice to file from HM Revenue & Customs, you must read and agree to the following statement by ticking the box.';
const DECLARATION =
  'I declare that the information and tax return I have submitted are (taken together) correct and complete to the best of my knowledge. ' +
  'I understand that I may have to pay financial penalties and face prosecution if I give false information.';
const AGENT_DECLARATION =
  'I confirm that my client has received a copy of all the information being filed and approved the information as being correct and complete to the best of their knowledge and belief. ' +
  'My client understands that they may have to pay financial penalties and face prosecution if they give false information.';

type Json = Record<string, unknown>;
type Settled<T> = { data?: T; error?: string };
type Overview = {
  businessId:   string;
  who:          string;
  isAgent:      boolean;
  obligations:  Settled<{ periodStartDate: string; periodEndDate: string; dueDate: string; status: string; receivedDate?: string }[]>;
  biss:         Settled<Json>;
  losses:       Settled<Json | null> & { notCovered?: boolean };
};

/** Every number in an HMRC response, by its path: { losses: { broughtForwardLosses: 50 } } → ["Losses › brought forward losses", 50]. */
function numbersIn(obj: unknown, prefix: string[] = []): [string, number][] {
  if (typeof obj === 'number') return [[prefix.map(p => p.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()).join(' › '), obj]];
  if (Array.isArray(obj)) return obj.flatMap((x, i) => numbersIn(x, [...prefix, String(i + 1)]));
  if (obj && typeof obj === 'object') return Object.entries(obj).flatMap(([k, v]) => numbersIn(v, [...prefix, k]));
  return [];
}
type Message = { id: string; text: string };

/** Read a number at a dotted path out of an HMRC response. */
function num(obj: unknown, path: string): number | undefined {
  let cur: unknown = obj;
  for (const key of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Json)[key];
  }
  return typeof cur === 'number' ? cur : undefined;
}

const gbp = (n: number | undefined) =>
  n === undefined ? '—' : n.toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });

// Labels: yearEnd.adj.<key>.
const ADJUSTABLE_FIELDS: { group: 'income' | 'expenses'; key: string }[] = [
  { group: 'income',   key: 'turnover' },
  { group: 'income',   key: 'other' },
  { group: 'expenses', key: 'costOfGoods' },
  { group: 'expenses', key: 'wagesAndStaffCosts' },
  { group: 'expenses', key: 'carVanTravelExpenses' },
  { group: 'expenses', key: 'premisesRunningCosts' },
  { group: 'expenses', key: 'adminCosts' },
  { group: 'expenses', key: 'advertisingCosts' },
  { group: 'expenses', key: 'professionalFees' },
  { group: 'expenses', key: 'otherExpenses' },
];

export default function YearEndClient({ taxYear, setTaxYear, clientId, sandbox }: {
  taxYear: string; setTaxYear: (y: string) => void; clientId?: string; sandbox: boolean;
}) {
  const t = useTranslations('yearEnd');
  const locale = useLocale();
  const qs = clientId ? `?clientId=${encodeURIComponent(clientId)}` : '';
  const [mode,     setMode]     = useState<'finalise' | 'amend'>('finalise');
  const [scenario, setScenario] = useState('');
  const [busy,     setBusy]     = useState<string | null>(null);

  const [overview,    setOverview]    = useState<Overview | null>(null);
  const [overviewErr, setOverviewErr] = useState('');

  const [bsasId,      setBsasId]      = useState('');
  const [bsas,        setBsas]        = useState<Json | null>(null);
  const [bsasErr,     setBsasErr]     = useState('');
  const [adjust,      setAdjust]      = useState<Record<string, string>>({});
  const [adjustDone,  setAdjustDone]  = useState('');

  const [calcId,      setCalcId]      = useState('');
  const [calc,        setCalc]        = useState<Json | null>(null);
  const [calcErr,     setCalcErr]     = useState('');

  const [agreed,      setAgreed]      = useState(false);
  const [declareErr,  setDeclareErr]  = useState('');
  const [declared,    setDeclared]    = useState<{ submittedAt: string; calculationId: string } | null>(null);
  // Sandbox only (this page never runs in production): HMRC's default test
  // calculation always reports error C95005, so allow declaring anyway to
  // exercise the final declaration endpoint.
  const [ignoreErrors, setIgnoreErrors] = useState(false);

  async function call(action: string, extra: Json = {}): Promise<Json> {
    const r = await hmrcFetch(`/api/hmrc/year-end${qs}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ action, taxYear, mode, scenario: scenario || undefined, ...extra }),
    });
    const d = await r.json().catch(() => ({ error: `Unexpected response (${r.status})` }));
    if (!r.ok || d.error) throw new Error(d.message ?? d.error ?? `Request failed (${r.status})`);
    return d;
  }

  /** HMRC computes summaries and calculations asynchronously; retrieve answers 404 until they are ready. */
  async function poll(action: string, calculationId: string, extra: Json = {}): Promise<Json> {
    let lastError = '';
    for (let i = 0; i < 8; i++) {
      await new Promise(res => setTimeout(res, i === 0 ? 3000 : 2000));
      try {
        return await call(action, { calculationId, ...extra });
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (!lastError.includes('HMRC 404')) throw err;
      }
    }
    throw new Error(`${t('stillWorking')} (${lastError})`);
  }

  function resetFrom(step: 'year' | 'bsas' | 'calc') {
    if (step === 'year') { setOverview(null); setOverviewErr(''); setBsasId(''); setBsas(null); setBsasErr(''); setAdjust({}); setAdjustDone(''); }
    if (step === 'year' || step === 'bsas' || step === 'calc') { setCalcId(''); setCalc(null); setCalcErr(''); setAgreed(false); setIgnoreErrors(false); setDeclareErr(''); setDeclared(null); }
  }

  async function loadOverview() {
    setBusy('overview'); setOverviewErr('');
    try { setOverview(await call('overview') as unknown as Overview); }
    catch (err) { setOverviewErr(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(null); }
  }

  async function loadBsas() {
    setBusy('bsas'); setBsasErr(''); setBsas(null); setAdjustDone(''); resetFrom('bsas');
    try {
      const { calculationId } = await call('bsas-trigger') as { calculationId: string };
      setBsasId(calculationId);
      setBsas(await poll('bsas-get', calculationId));
    } catch (err) { setBsasErr(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(null); }
  }

  async function submitAdjustments(zero: boolean) {
    setBusy('adjust'); setBsasErr('');
    try {
      let adjustments: Json;
      if (zero) {
        adjustments = { zeroAdjustments: true };
      } else {
        const income: Record<string, number> = {};
        const expenses: Record<string, number> = {};
        for (const f of ADJUSTABLE_FIELDS) {
          const raw = adjust[f.key]?.trim();
          if (!raw) continue;
          const value = Number(raw);
          if (!Number.isFinite(value)) throw new Error(t('enterNumber', { field: t(`adj.${f.key}`) }));
          if (value !== 0) (f.group === 'income' ? income : expenses)[f.key] = Math.round(value * 100) / 100;
        }
        if (!Object.keys(income).length && !Object.keys(expenses).length) {
          throw new Error(t('enterOne'));
        }
        adjustments = {
          ...(Object.keys(income).length ? { income } : {}),
          ...(Object.keys(expenses).length ? { expenses } : {}),
        };
      }
      await call('bsas-adjust', { calculationId: bsasId, adjustments });
      setAdjustDone(zero ? t('noAdjRecorded') : t('adjSent'));
      resetFrom('calc');
      // Re-read so the adjusted figures are what the customer sees.
      setBsas(await poll('bsas-get', bsasId, { afterAdjust: true }));
    } catch (err) { setBsasErr(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(null); }
  }

  async function runCalculation() {
    setBusy('calc'); setCalcErr(''); resetFrom('calc');
    try {
      const { calculationId } = await call('calc-trigger') as { calculationId: string };
      setCalcId(calculationId);
      setCalc(await poll('calc-get', calculationId));
    } catch (err) { setCalcErr(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(null); }
  }

  async function declare() {
    setBusy('declare'); setDeclareErr('');
    try {
      const d = await call('declare', { calculationId: calcId, confirmed: true, sandboxIgnoreErrors: ignoreErrors }) as { submittedAt: string; calculationId: string };
      setDeclared(d);
    } catch (err) { setDeclareErr(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(null); }
  }

  const messages = (calc?.messages ?? {}) as { errors?: Message[]; warnings?: Message[]; info?: Message[] };
  const calcErrors = messages.errors ?? [];
  const calcMeta = (calc?.metadata ?? {}) as Json;
  const isFinalCalc = !!calc && (mode === 'amend'
    ? calcMeta.calculationType === 'intent-to-amend'
    : calcMeta.intentToSubmitFinalDeclaration === true || calcMeta.calculationType === 'intent-to-finalise');
  // HMRC's sandbox test calculation is canned: it carries error C95005 and
  // does not always mark itself as a final calculation, even when triggered
  // as intent-to-finalise. The sandbox-only override covers both.
  const canDeclare = (isFinalCalc && calcErrors.length === 0) || (sandbox && !!calc && ignoreErrors);
  const isAgent = !!clientId;
  const bsasSummary = (bsas?.adjustedSummaryCalculation ?? bsas?.adjustableSummaryCalculation) as Json | undefined;
  // HMRC's sandbox examples include an adjusted summary even before anything
  // is adjusted, so on this sandbox-only page "adjusted" means the customer
  // sent adjustments here. Revisit when year-end is approved for production:
  // there adjustedSummaryCalculation is the reliable signal.
  const bsasAdjusted = !!adjustDone;

  return (
    <div className="max-w-2xl" id="year-end">
      <p className="text-sm mb-4" style={{ color: '#4A4035', lineHeight: 1.6 }}>
        {mode === 'amend' ? t('introAmend') : t('introFinalise')}
      </p>

      <Card>
        <fieldset className="mb-4">
          <legend className="text-sm font-medium mb-2" style={{ color: '#4A4035' }}>{t('whatToDo')}</legend>
          <div className="flex flex-wrap gap-4 text-sm" style={{ color: '#1C1208' }}>
            <label className="flex items-center gap-2"><input type="radio" name="ye-mode" checked={mode === 'finalise'} onChange={() => { setMode('finalise'); resetFrom('calc'); }} /> {t('modeFinalise')}</label>
            <label className="flex items-center gap-2"><input type="radio" name="ye-mode" checked={mode === 'amend'} onChange={() => { setMode('amend'); resetFrom('calc'); }} /> {t('modeAmend')}</label>
          </div>
        </fieldset>
        <div className="flex flex-wrap items-start gap-4">
          <div>
            <label htmlFor="ye-tax-year" className="block text-sm font-medium mb-1" style={{ color: '#4A4035' }}>{t('taxYear')}</label>
            <TaxYearSelect id="ye-tax-year" value={taxYear} onChange={y => { setTaxYear(y); resetFrom('year'); }} />
          </div>
          {sandbox && <div>
            <label htmlFor="ye-scenario" className="block text-sm font-medium mb-1" style={{ color: '#4A4035' }}>Sandbox test scenario</label>
            <select id="ye-scenario" value={scenario} onChange={e => setScenario(e.target.value)}
              style={{ border: '1px solid #8A7F72', backgroundColor: '#FFFFFF', padding: '0 0.5rem', height: '2.5rem', borderRadius: '0.5rem', fontSize: '0.875rem' }}>
              {SCENARIOS.map(s => <option key={s} value={s}>{s || 'Default (success)'}</option>)}
            </select>
          </div>}
        </div>
      </Card>

      {/* 1 — What HMRC holds */}
      <Card>
        <StepHeading n={1} title={t('step1')} />
        <Button onClick={loadOverview} busy={busy === 'overview'} disabled={!!busy}>{t('loadHmrc')}</Button>
        <ErrorBox text={overviewErr} />
        {overview && (
          <div className="mt-5 space-y-5">
            <Part title={t('fdDue')} error={overview.obligations.error}>
              {overview.obligations.data?.length
                ? overview.obligations.data.map(o => (
                    <Row key={o.periodStartDate} label={t('range', { from: o.periodStartDate, to: o.periodEndDate })}
                      value={o.status === 'fulfilled' ? t('submittedOn', { date: o.receivedDate ?? '' }) : t('dueOn', { date: o.dueDate })} />
                  ))
                : <Note>{t('noObligation', { year: taxYear })}</Note>}
            </Part>
            <Part title={t('yourBusiness')} error={overview.biss.error}>
              {overview.biss.data && (
                <>
                  <Row label={t('income')} value={gbp(num(overview.biss.data, 'total.income'))} />
                  <Row label={t('expenses')} value={gbp(num(overview.biss.data, 'total.expenses'))} />
                  <Row label={t('netProfit')} value={gbp(num(overview.biss.data, 'profit.net'))} />
                  <Row label={t('netLoss')} value={gbp(num(overview.biss.data, 'loss.net'))} />
                  <Row label={t('taxableProfit')} value={gbp(num(overview.biss.data, 'profit.taxable'))} strong />
                </>
              )}
            </Part>
            <Part title={t('lossesClaims')} error={overview.losses.error}>
              {overview.losses.notCovered
                ? <Note>{t('lossesNotCovered', { year: taxYear })}</Note>
                : overview.losses.data
                ? numbersIn({ losses: (overview.losses.data as Json).losses, claims: (overview.losses.data as Json).claims })
                    .map(([label, value]) => <Row key={label} label={label.charAt(0).toUpperCase() + label.slice(1)} value={gbp(value)} />)
                : <Note>{t('lossesNone')}</Note>}
            </Part>
          </div>
        )}
      </Card>

      {/* 2 — Accounting adjustments */}
      <Card>
        <StepHeading n={2} title={t('step2')} />
        <p className="text-sm mb-4" style={{ color: '#4A4035', lineHeight: 1.6 }}>
          {t('step2Body')}
        </p>
        <Button onClick={loadBsas} busy={busy === 'bsas'} disabled={!!busy}>{t('getSummary')}</Button>
        <ErrorBox text={bsasErr} />
        {bsasSummary && (
          <div className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: '#6B6256' }}>
              {bsasAdjusted ? t('afterAdj') : t('hmrcSummary')}
            </p>
            <Row label={t('totalIncome')} value={gbp(num(bsasSummary, 'totalIncome'))} />
            <Row label={t('totalExpenses')} value={gbp(num(bsasSummary, 'totalExpenses'))} />
            <Row label={t('netProfit')} value={gbp(num(bsasSummary, 'netProfit'))} />
            <Row label={t('netLoss')} value={gbp(num(bsasSummary, 'netLoss'))} />
            <Row label={t('taxableProfit')} value={gbp(num(bsasSummary, 'taxableProfit'))} strong />

            {adjustDone
              ? <p role="status" className="text-sm mt-4 p-3 rounded-xl" style={{ backgroundColor: '#E7F0E8', color: '#2F4A31' }}>{adjustDone}</p>
              : !bsasAdjusted && (
                <fieldset className="mt-5">
                  <legend className="text-sm font-semibold mb-1" style={{ color: '#1C1208' }}>{t('adjustments')}</legend>
                  <p id="ye-adjust-hint" className="text-xs mb-3" style={{ color: '#6B6256' }}>
                    {t('adjHint')}
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {ADJUSTABLE_FIELDS.map(f => (
                      <div key={f.key}>
                        <label htmlFor={`ye-adj-${f.key}`} className="block text-xs mb-1" style={{ color: '#4A4035' }}>{t(`adj.${f.key}`)}</label>
                        <input id={`ye-adj-${f.key}`} type="text" inputMode="decimal" aria-describedby="ye-adjust-hint"
                          value={adjust[f.key] ?? ''} onChange={e => setAdjust(a => ({ ...a, [f.key]: e.target.value }))}
                          style={{ border: '1px solid #8A7F72', backgroundColor: '#FFFFFF', padding: '0.4rem 0.6rem', borderRadius: '0.5rem', fontSize: '0.875rem', width: '100%' }} />
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3 mt-4">
                    <Button onClick={() => submitAdjustments(false)} busy={busy === 'adjust'} disabled={!!busy}>{t('sendAdj')}</Button>
                    <Button onClick={() => submitAdjustments(true)} disabled={!!busy} secondary>{t('noAdj')}</Button>
                  </div>
                </fieldset>
              )}
          </div>
        )}
      </Card>

      {/* 3 — Allowances and other income */}
      <Card>
        <StepHeading n={3} title={t('step3')} />
        <p className="text-sm mb-3" style={{ color: '#4A4035', lineHeight: 1.6 }}>
          {t('step3Body')}
        </p>
        <div className="flex flex-wrap gap-4">
          {!isAgent && (
            <Link href={`/dashboard/individual/adjustments?taxYear=${encodeURIComponent(taxYear)}&from=year-end`} className="text-sm font-semibold" style={{ color: '#A04E1C', textDecoration: 'underline' }}>
              {t('goAdjustments')}
            </Link>
          )}
        </div>
        <div className="mt-5">
          <OtherIncome taxYear={taxYear} clientId={clientId} sandbox={sandbox} />
        </div>
        <p className="text-xs mt-3" style={{ color: '#6B6256', lineHeight: 1.55 }}>
          {t.rich('notCovered', {
            hmrc: c => <a href="https://www.gov.uk/log-in-file-self-assessment-tax-return" target="_blank" rel="noopener noreferrer" style={{ color: '#A04E1C', textDecoration: 'underline' }}>{c}</a>,
            sw: c => <a href="https://www.gov.uk/guidance/find-software-thats-compatible-with-making-tax-digital-for-income-tax" target="_blank" rel="noopener noreferrer" style={{ color: '#A04E1C', textDecoration: 'underline' }}>{c}</a>,
          })}
        </p>
      </Card>

      {/* 4 — Final calculation */}
      <Card>
        <StepHeading n={4} title={t('step4')} />
        <p className="text-xs mb-3" style={{ color: '#6B6256', lineHeight: 1.55 }}>
          {isAgent ? t('calcNoteAgent', { year: taxYear }) : t('calcNote', { year: taxYear })}
        </p>
        <Button onClick={runCalculation} busy={busy === 'calc'} disabled={!!busy}>{mode === 'amend' ? t('calcAmend') : t('calcYear', { year: taxYear })}</Button>
        <ErrorBox text={calcErr} />
        {calc && (
          <div className="mt-5">
            <Row label={t('totalIncome')} value={gbp(num(calc, 'calculation.taxCalculation.incomeTax.totalIncomeReceivedFromAllSources'))} />
            <Row label={t('allowances')} value={gbp(num(calc, 'calculation.taxCalculation.incomeTax.totalAllowancesAndDeductions'))} />
            <Row label={t('taxableIncome')} value={gbp(num(calc, 'calculation.taxCalculation.incomeTax.totalTaxableIncome'))} />
            <Row label={t('incomeTax')} value={gbp(num(calc, 'calculation.taxCalculation.incomeTax.totalIncomeTaxDue'))} />
            <Row label={t('class2')} value={gbp(num(calc, 'calculation.taxCalculation.nics.class2Nics.amount'))} />
            <Row label={t('class4')} value={gbp(num(calc, 'calculation.taxCalculation.nics.class4Nics.totalAmount'))} />
            <Row label={t('totalDue')} value={gbp(num(calc, 'calculation.taxCalculation.totalIncomeTaxAndNicsDue'))} strong />

            <MessageList title={t('msgErrors')} items={calcErrors} tone="error" />
            <MessageList title={t('msgWarnings')} items={messages.warnings ?? []} tone="warning" />
            <MessageList title={t('msgInfo')} items={messages.info ?? []} tone="info" />
          </div>
        )}
      </Card>

      {/* 5 — Declaration */}
      <Card>
        <StepHeading n={5} title={mode === 'amend' ? t('step5Amend') : t('step5')} />
        {declared ? (
          <div role="status" className="p-4 rounded-xl text-sm" style={{ backgroundColor: '#E7F0E8', color: '#2F4A31', lineHeight: 1.6 }}>
            <p className="font-semibold mb-1">{mode === 'amend' ? t('amendDone') : t('fdDone')}{sandbox ? ' (sandbox)' : ''}.</p>
            <p>{t('declaredMeta', { when: new Date(declared.submittedAt).toLocaleString(locale), id: declared.calculationId })}</p>
          </div>
        ) : !calc ? (
          <Note>{t('runCalcFirst')}</Note>
        ) : !canDeclare ? (
          <>
            <Note>{t('cannotDeclare')}</Note>
            {sandbox && !!calc && (
              <div className="flex gap-3 items-start p-4 rounded-xl mt-3" style={{ backgroundColor: '#FFF4D6', border: '1px solid #E8D29A' }}>
                <input id="ye-ignore" type="checkbox" checked={ignoreErrors} onChange={e => setIgnoreErrors(e.target.checked)}
                  style={{ width: '1.1rem', height: '1.1rem', marginTop: '0.2rem', flexShrink: 0 }} />
                <label htmlFor="ye-ignore" className="text-sm" style={{ color: '#5C4210', lineHeight: 1.6 }}>
                  <strong>Sandbox test only:</strong> declare anyway. HMRC&apos;s test calculation is fixed sample data (it always includes these errors), so this lets you test the final declaration call. Real customers will never see this option.
                </label>
              </div>
            )}
          </>
        ) : (
          <>
            {!isAgent && <p className="text-sm mb-3" style={{ color: '#4A4035', lineHeight: 1.6 }}>{DECLARATION_INTRO}</p>}
            <div className="flex gap-3 items-start p-4 rounded-xl mb-4" style={{ backgroundColor: '#F7F2E8', border: '1px solid #DDD5C8' }}>
              <input id="ye-declare" type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}
                style={{ width: '1.25rem', height: '1.25rem', marginTop: '0.15rem', flexShrink: 0 }} />
              <label htmlFor="ye-declare" className="text-sm" style={{ color: '#1C1208', lineHeight: 1.6 }}>{isAgent ? AGENT_DECLARATION : DECLARATION}</label>
            </div>
            <Button onClick={declare} busy={busy === 'declare'} disabled={!!busy || !agreed}>{mode === 'amend' ? t('confirmAmend') : t('submitFd')}</Button>
          </>
        )}
        <ErrorBox text={declareErr} />
      </Card>
    </div>
  );
}

// ─── Small presentational pieces ─────────────────────────────────────────────

function Card({ children }: { children: React.ReactNode }) {
  return <section className="p-5 sm:p-6 rounded-2xl mb-5" style={{ backgroundColor: '#FDFCF8', border: '1px solid #DDD5C8' }}>{children}</section>;
}

function StepHeading({ n, title }: { n: number; title: string }) {
  const t = useTranslations('yearEnd');
  return (
    <h2 className="flex items-center gap-3 mb-3" style={{ fontSize: '1.05rem', fontWeight: 700, color: '#1C1208' }}>
      <span aria-hidden="true" className="inline-flex items-center justify-center rounded-full text-xs"
        style={{ width: '1.6rem', height: '1.6rem', backgroundColor: '#1C1208', color: '#FDFCF8', flexShrink: 0 }}>{n}</span>
      <span><span className="sr-only">{t('stepN', { n })} </span>{title}</span>
    </h2>
  );
}

function Button({ children, onClick, busy, disabled, secondary }: {
  children: React.ReactNode; onClick: () => void; busy?: boolean; disabled?: boolean; secondary?: boolean;
}) {
  const t = useTranslations('yearEnd');
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-busy={busy || undefined}
      className="inline-flex items-center gap-2 text-sm font-semibold px-5 py-2.5 rounded-full"
      style={{
        backgroundColor: secondary ? 'transparent' : '#1C1208',
        color: secondary ? '#1C1208' : '#FDFCF8',
        border: secondary ? '1px solid #1C1208' : 'none',
        opacity: disabled && !busy ? 0.55 : 1,
        cursor: busy ? 'wait' : disabled ? 'not-allowed' : 'pointer',
      }}>
      {busy && <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />}
      {busy ? t('working') : children}
    </button>
  );
}

function ErrorBox({ text }: { text: string }) {
  if (!text) return null;
  return <div role="alert" className="mt-4 p-3 rounded-xl text-sm" style={{ backgroundColor: '#FEE2E2', color: '#7F1D1D', wordBreak: 'break-word' }}>{text}</div>;
}

function Part({ title, error, children }: { title: string; error?: string; children: React.ReactNode }) {
  const t = useTranslations('yearEnd');
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: '#6B6256' }}>{title}</h3>
      {error ? <p className="text-sm" style={{ color: '#B3261E', wordBreak: 'break-word' }}>{t('couldNotLoad', { error })}</p> : children}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 text-sm py-1.5" style={{ color: '#1C1208', borderBottom: '1px solid #F0EBE1', fontWeight: strong ? 700 : 400 }}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-sm" style={{ color: '#4A4035', lineHeight: 1.6 }}>{children}</p>;
}

function MessageList({ title, items, tone }: { title: string; items: Message[]; tone: 'error' | 'warning' | 'info' }) {
  if (!items.length) return null;
  const colours = {
    error:   { bg: '#FEE2E2', fg: '#7F1D1D' },
    warning: { bg: '#FEF3C7', fg: '#713F12' },
    info:    { bg: '#EEF2F7', fg: '#1E3A5F' },
  }[tone];
  return (
    <div className="mt-4 p-3 rounded-xl text-sm" role={tone === 'error' ? 'alert' : undefined} style={{ backgroundColor: colours.bg, color: colours.fg }}>
      <p className="font-semibold mb-1">{title}</p>
      <ul className="list-disc pl-5 space-y-1">
        {items.map(m => <li key={m.id}>{m.text} <span className="text-xs">({m.id})</span></li>)}
      </ul>
    </div>
  );
}
