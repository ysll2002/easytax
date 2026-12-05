'use client';
import { useCallback, useEffect, useState } from 'react';
import { hmrcFetch } from '@/lib/hmrc-client';

// "Pay from a job" in the declaration's step 3, in plain terms. Most people's
// pay and tax already reach HMRC from their employer through PAYE, so this
// shows the jobs HMRC holds with their pay and tax, and lets the customer:
//   - add a job HMRC does not have (Add a Custom Employment)
//   - fill in or correct a job's pay and tax (Create and Amend Employment
//     Financial Details)
//   - hide a job that is not theirs (Ignore / Unignore Employment)
//   - remove a job they added (Delete a Custom Employment)
// Every call goes through /api/hmrc/eoy, like the full workspace, which keeps
// each HMRC endpoint available for sandbox testing.

const EP = {
  list:     'individuals-employments-income-get-list-employments',
  details:  'individuals-employments-income-get-retrieve-an-employment-and-its-financial-details',
  add:      'individuals-employments-income-post-add-a-custom-employment',
  remove:   'individuals-employments-income-delete-delete-a-custom-employment',
  figures:  'individuals-employments-income-put-create-and-amend-employment-financial-details',
  ignore:   'individuals-employments-income-post-ignore-employment',
  unignore: 'individuals-employments-income-post-unignore-employment',
};

type Job = {
  employmentId: string;
  employerName: string;
  custom: boolean;
  ignored: boolean;
  pay?: number;
  tax?: number;
  offPayroll?: boolean;
  detailsLoaded: boolean;
};
type CallOut = { ok: boolean; status: number; body: unknown; error?: string };

const card = { padding: '1rem', borderRadius: '1rem', backgroundColor: '#FDFCF8', border: '1px solid #DDD5C8' } as const;
const input = { width: '100%', height: '2.5rem', padding: '0.45rem 0.65rem', borderRadius: '0.5rem', border: '1px solid #B8AE9F', backgroundColor: '#FDFCF8', fontSize: '0.875rem', color: '#1C1208' } as const;
const lbl = { display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#1C1208', marginBottom: '0.25rem' } as const;
const primaryBtn = { padding: '0.5rem 1.1rem', borderRadius: '2rem', border: 'none', backgroundColor: '#A04E1C', color: '#FDFCF8', fontWeight: 600, fontSize: '0.825rem', cursor: 'pointer' } as const;
const secondaryBtn = { padding: '0.45rem 0.95rem', borderRadius: '2rem', border: '1px solid #DDD5C8', backgroundColor: '#F0EBE1', color: '#1C1208', fontWeight: 500, fontSize: '0.78rem', cursor: 'pointer' } as const;
const linkBtn = { background: 'none', border: 'none', padding: 0, fontSize: '0.78rem', fontWeight: 600, color: '#6B6256', textDecoration: 'underline', cursor: 'pointer' } as const;

const gbp = (n: number) => n.toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });

/** HMRC's error answer as one readable line. */
function errorText(r: CallOut): string {
  if (r.error) return r.error;
  const b = r.body as { message?: string; errors?: { message?: string }[] } | null;
  const msgs = b?.errors?.length ? b.errors.map(e => e.message).filter(Boolean) : b?.message ? [b.message] : [];
  return msgs.length ? `HMRC said: ${msgs.join(' ')}` : `HMRC did not accept this (status ${r.status}).`;
}

export default function YourJobs({ taxYear, clientId }: { taxYear: string; clientId?: string }) {
  const qs = clientId ? `?clientId=${encodeURIComponent(clientId)}` : '';
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  // HMRC only accepts changes to employments once the tax year has ended.
  const endYear = Number(taxYear.slice(0, 4)) + 1;
  const yearEnded = new Date() >= new Date(`${endYear}-04-06T00:00:00Z`);

  const call = useCallback(async (endpoint: string, params: Record<string, string> = {}, body?: unknown, query?: Record<string, string>): Promise<CallOut> => {
    try {
      const r = await hmrcFetch(`/api/hmrc/eoy${qs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint, params: { taxYear, ...params }, body, query }),
      });
      const d = await r.json().catch(() => ({ error: `Unexpected response (${r.status})` }));
      if (d.error && d.status === undefined) return { ok: false, status: r.status, body: null, error: d.error };
      return { ok: !!d.ok, status: d.status, body: d.body };
    } catch (err) {
      return { ok: false, status: 0, body: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [qs, taxYear]);

  const load = useCallback(async () => {
    setLoadErr('');
    const r = await call(EP.list);
    if (!r.ok) {
      // 404: HMRC holds no employments for the year.
      if (r.status === 404) { setJobs([]); return; }
      setJobs([]); setLoadErr(errorText(r)); return;
    }
    const b = (r.body ?? {}) as {
      employments?: { employmentId: string; employerName?: string; dateIgnored?: string }[];
      customEmployments?: { employmentId: string; employerName?: string }[];
    };
    const list: Job[] = [
      ...(b.employments ?? []).map(e => ({ employmentId: e.employmentId, employerName: e.employerName ?? 'Employer', custom: false, ignored: !!e.dateIgnored, detailsLoaded: false })),
      ...(b.customEmployments ?? []).map(e => ({ employmentId: e.employmentId, employerName: e.employerName ?? 'Employer', custom: true, ignored: false, detailsLoaded: false })),
    ];
    setJobs(list);
    // Pay and tax for each job, as HMRC currently holds them.
    const withFigures = await Promise.all(list.map(async j => {
      if (j.ignored) return { ...j, detailsLoaded: true };
      const d = await call(EP.details, { employmentId: j.employmentId }, undefined, { source: 'latest' });
      const emp = (d.ok ? (d.body as { employment?: { pay?: { taxablePayToDate?: number; totalTaxToDate?: number }; offPayrollWorker?: boolean } })?.employment : undefined);
      return { ...j, pay: emp?.pay?.taxablePayToDate, tax: emp?.pay?.totalTaxToDate, offPayroll: emp?.offPayrollWorker, detailsLoaded: true };
    }));
    setJobs(withFigures);
  }, [call]);

  useEffect(() => { setJobs(null); setEditing(null); setAdding(false); setMsg(null); load(); }, [load]);

  async function act(fn: () => Promise<CallOut>, done: string) {
    setBusy(true); setMsg(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: errorText(r) }); return false; }
    setMsg({ ok: true, text: done });
    await load();
    return true;
  }

  const shown = jobs?.filter(j => !j.ignored) ?? [];
  const hidden = jobs?.filter(j => j.ignored) ?? [];

  return (
    <div>
      <h3 className="text-base font-semibold" style={{ color: '#1C1208' }}>Your jobs in {taxYear}</h3>
      <p className="text-sm mt-1 mb-4" style={{ color: '#4A4035' }}>
        Your employer normally sends your pay and tax to HMRC. Check the jobs below are right.
      </p>

      {!yearEnded && (
        <p className="text-sm mb-4 p-3 rounded-lg" style={{ backgroundColor: '#F5EDDC', color: '#7A4A1E' }}>
          HMRC lets you change jobs only after the tax year ends on 5 April {endYear}. Until then you can only look.
        </p>
      )}

      {msg && (
        <p role="status" className="text-sm mb-4 p-3 rounded-lg" style={{ backgroundColor: msg.ok ? '#E2EDE2' : '#FEE2E2', color: msg.ok ? '#2F5232' : '#991B1B' }}>{msg.text}</p>
      )}

      {jobs === null && <p className="text-sm" style={{ color: '#6B6256' }}>Getting your jobs from HMRC…</p>}
      {loadErr && <p className="text-sm mb-3" style={{ color: '#991B1B' }}>{loadErr}</p>}

      {jobs !== null && !loadErr && shown.length === 0 && (
        <p className="text-sm mb-3" style={{ color: '#4A4035' }}>HMRC has no jobs for you in {taxYear}.</p>
      )}

      <div className="flex flex-col gap-3">
        {shown.map(j => (
          <div key={j.employmentId} style={card}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-sm" style={{ color: '#1C1208' }}>{j.employerName}</p>
                <p className="text-xs" style={{ color: '#6B6256' }}>{j.custom ? 'Added by you' : 'From your employer'}</p>
              </div>
              <div className="text-sm text-right" style={{ color: '#1C1208' }}>
                {!j.detailsLoaded ? <span style={{ color: '#6B6256' }}>Loading…</span>
                  : j.pay === undefined ? <span style={{ color: '#7A4A1E' }}>No pay figures yet</span>
                  : <>
                      <div>Pay <strong>{gbp(j.pay)}</strong></div>
                      <div>Tax paid <strong>{gbp(j.tax ?? 0)}</strong></div>
                    </>}
              </div>
            </div>

            {yearEnded && editing !== j.employmentId && (
              <div className="flex flex-wrap items-center gap-4 mt-3">
                <button type="button" style={secondaryBtn} disabled={busy} onClick={() => { setEditing(j.employmentId); setMsg(null); }}>
                  {j.pay === undefined ? 'Add pay and tax' : 'Change pay or tax'}
                </button>
                {j.custom ? (
                  <button type="button" style={linkBtn} disabled={busy}
                    onClick={() => window.confirm(`Remove ${j.employerName}?`) && act(() => call(EP.remove, { employmentId: j.employmentId }), `${j.employerName} removed.`)}>
                    Remove this job
                  </button>
                ) : (
                  <button type="button" style={linkBtn} disabled={busy}
                    onClick={() => act(() => call(EP.ignore, { employmentId: j.employmentId }), `${j.employerName} is hidden and won't count towards your tax.`)}>
                    This isn&apos;t my job
                  </button>
                )}
              </div>
            )}

            {editing === j.employmentId && (
              <FiguresForm job={j} taxYear={taxYear} busy={busy} onCancel={() => setEditing(null)}
                onSave={async (pay, tax, offPayroll) => {
                  const employment: Record<string, unknown> = { pay: { taxablePayToDate: pay, totalTaxToDate: tax } };
                  if (Number(taxYear.slice(0, 4)) >= 2023) employment.offPayrollWorker = offPayroll;
                  const ok = await act(() => call(EP.figures, { employmentId: j.employmentId }, { employment }), `Pay and tax for ${j.employerName} saved.`);
                  if (ok) setEditing(null);
                }} />
            )}
          </div>
        ))}
      </div>

      {yearEnded && jobs !== null && (
        adding ? (
          <AddJobForm taxYear={taxYear} busy={busy} onCancel={() => setAdding(false)}
            onSave={async body => {
              const ok = await act(() => call(EP.add, {}, body), `${body.employerName} added. Now add its pay and tax.`);
              if (ok) setAdding(false);
            }} />
        ) : (
          <button type="button" className="mt-4" style={primaryBtn} disabled={busy} onClick={() => { setAdding(true); setMsg(null); }}>
            + Add a job HMRC doesn&apos;t have
          </button>
        )
      )}

      {hidden.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-semibold mb-2" style={{ color: '#6B6256' }}>Hidden jobs (not counted)</p>
          {hidden.map(j => (
            <div key={j.employmentId} className="flex items-center justify-between gap-3 text-sm py-1" style={{ color: '#6B6256' }}>
              <span>{j.employerName}</span>
              {yearEnded && (
                <button type="button" style={linkBtn} disabled={busy}
                  onClick={() => act(() => call(EP.unignore, { employmentId: j.employmentId }), `${j.employerName} is back on your list.`)}>
                  Bring it back
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function money(v: string): number | null {
  const n = Number(v.replace(/[£,\s]/g, ''));
  return v.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function FiguresForm({ job, taxYear, busy, onSave, onCancel }: {
  job: Job; taxYear: string; busy: boolean;
  onSave: (pay: number, tax: number, offPayroll: boolean) => void; onCancel: () => void;
}) {
  const [pay, setPay] = useState(job.pay !== undefined ? String(job.pay) : '');
  const [tax, setTax] = useState(job.tax !== undefined ? String(job.tax) : '');
  const [off, setOff] = useState(!!job.offPayroll);
  const [err, setErr] = useState('');
  const id = job.employmentId;
  return (
    <form className="mt-3 pt-3" style={{ borderTop: '1px solid #E8E2DA' }}
      onSubmit={ev => {
        ev.preventDefault();
        const p = money(pay), t = money(tax);
        if (p === null || t === null) { setErr('Enter both amounts in pounds, for example 24500.00.'); return; }
        setErr(''); onSave(p, t, off);
      }}>
      <p className="text-xs mb-3" style={{ color: '#4A4035' }}>Use the figures on your P60 or P45 from {job.employerName}.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <label htmlFor={`${id}-pay`}>
          <span style={lbl}>Pay before tax (£)</span>
          <input id={`${id}-pay`} inputMode="decimal" style={input} value={pay} onChange={e => setPay(e.target.value)} />
        </label>
        <label htmlFor={`${id}-tax`}>
          <span style={lbl}>Tax taken off (£)</span>
          <input id={`${id}-tax`} inputMode="decimal" style={input} value={tax} onChange={e => setTax(e.target.value)} />
        </label>
      </div>
      {Number(taxYear.slice(0, 4)) >= 2023 && (
        <label className="flex items-start gap-2 text-sm mt-3" style={{ color: '#1C1208' }}>
          <input type="checkbox" className="mt-1" checked={off} onChange={e => setOff(e.target.checked)} />
          I worked through my own company and this employer treated me as an off-payroll worker (IR35)
        </label>
      )}
      {err && <p className="text-sm mt-2" style={{ color: '#991B1B' }}>{err}</p>}
      <div className="flex gap-3 mt-3">
        <button type="submit" style={primaryBtn} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" style={secondaryBtn} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

type AddBody = { employerName: string; employerRef?: string; startDate: string; cessationDate?: string; occupationalPension: boolean };

function AddJobForm({ taxYear, busy, onSave, onCancel }: {
  taxYear: string; busy: boolean; onSave: (b: AddBody) => void; onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [ref, setRef] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [pension, setPension] = useState(false);
  const [err, setErr] = useState('');
  const y = Number(taxYear.slice(0, 4));
  return (
    <form className="mt-4" style={card}
      onSubmit={ev => {
        ev.preventDefault();
        if (!name.trim() || !start) { setErr('Enter the employer’s name and the date you started.'); return; }
        if (ref.trim() && !/^\d{3}\/[^ ].{0,9}$/.test(ref.trim())) { setErr('The PAYE reference looks like 123/AB456. Leave it empty if you don’t have it.'); return; }
        if (end && end < start) { setErr('The end date is before the start date.'); return; }
        setErr('');
        onSave({
          employerName: name.trim(), startDate: start, occupationalPension: pension,
          ...(ref.trim() ? { employerRef: ref.trim().toUpperCase() } : {}),
          ...(end ? { cessationDate: end } : {}),
        });
      }}>
      <p className="font-semibold text-sm mb-3" style={{ color: '#1C1208' }}>Add a job HMRC doesn&apos;t have</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <label htmlFor="job-name">
          <span style={lbl}>Employer&apos;s name</span>
          <input id="job-name" style={input} maxLength={74} value={name} onChange={e => setName(e.target.value)} />
        </label>
        <label htmlFor="job-ref">
          <span style={lbl}>Employer PAYE reference (optional)</span>
          <input id="job-ref" style={input} placeholder="123/AB456" value={ref} onChange={e => setRef(e.target.value)} />
        </label>
        <label htmlFor="job-start">
          <span style={lbl}>Date you started</span>
          <input id="job-start" type="date" style={input} max={`${y + 1}-04-05`} value={start} onChange={e => setStart(e.target.value)} />
        </label>
        <label htmlFor="job-end">
          <span style={lbl}>Date you left (if you left)</span>
          <input id="job-end" type="date" style={input} max={`${y + 1}-04-05`} value={end} onChange={e => setEnd(e.target.value)} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm mt-3" style={{ color: '#1C1208' }}>
        <input type="checkbox" className="mt-1" checked={pension} onChange={e => setPension(e.target.checked)} />
        This is a work pension, not a job
      </label>
      {err && <p className="text-sm mt-2" style={{ color: '#991B1B' }}>{err}</p>}
      <div className="flex gap-3 mt-3">
        <button type="submit" style={primaryBtn} disabled={busy}>{busy ? 'Adding…' : 'Add job'}</button>
        <button type="button" style={secondaryBtn} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
