'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import type { AgentClientView } from '@/lib/agent-types';
import { card, input, labelStyle, primaryBtn, secondaryBtn, h1Style, h2Style, StatusBadge, api } from './ui';

type Setup = { available: boolean; firmName: string | null; arn: string | null; connected: boolean; connectedAt: string | null };
type TestUser = { kind: string; userId: string; password: string; name: string | null; arn: string | null; nino: string | null; postcode: string | null; vrn: string | null; vatRegDate: string | null };

// Messages: agentHome.cb.<code>.
const CALLBACK_ERRORS = ['state_mismatch', 'access_denied', 'token_exchange', 'arn_missing', 'db'];

export default function AgentHome({ sandbox = false }: { sandbox?: boolean }) {
  const t = useTranslations('agentHome');
  const sp = useSearchParams();
  const cbErr = sp.get('error') ?? '';
  const [setup, setSetup] = useState<Setup | null>(null);
  const [clients, setClients] = useState<AgentClientView[]>([]);
  const [arn, setArn] = useState('');
  const [firm, setFirm] = useState('');
  const [error, setError] = useState(CALLBACK_ERRORS.includes(cbErr) ? t(`cb.${cbErr}`) : '');
  const [status, setStatus] = useState(sp.get('connected') ? t('signedIn') : '');
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testUsers, setTestUsers] = useState<TestUser[]>([]);
  const [prefill, setPrefill] = useState<Partial<TestUser> | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await api<Setup>('/api/agent/setup');
      setSetup(s); setArn(a => a || s.arn || '');
      if (s.arn) setClients((await api<{ clients: AgentClientView[] }>('/api/agent/clients')).clients);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Agents who signed up with Google were not asked for their firm's name.
  async function saveFirm(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api('/api/agent/setup', { method: 'POST', body: JSON.stringify({ firmName: firm }) }); setStatus(t('firmSaved')); await load(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function saveArn(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api('/api/agent/setup', { method: 'POST', body: JSON.stringify({ arn }) }); setStatus(t('arnSaved')); await load(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function refreshAll() {
    setBusy(true); setError('');
    try {
      // One call for every request sent in the last 30 days, then each client
      // is confirmed (accepted requests and live relationships).
      await api('/api/agent/invitations');
      for (const c of clients) await api(`/api/agent/clients/${c.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'refresh' }) });
      await load(); setStatus(t('authChecked'));
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function makeTestUser(kind: string) {
    setBusy(true); setError('');
    try {
      const u = await api<TestUser>('/api/agent/sandbox-users', { method: 'POST', body: JSON.stringify({ kind }) });
      setTestUsers(t => [u, ...t]);
      if (kind === 'agent' && u.arn) setArn(u.arn);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (!setup) return <div className="p-4 sm:p-8" style={{ color: '#6B6256' }}>{t('loading')}</div>;
  const step = !setup.arn ? 1 : !setup.connected ? 2 : 3;

  return (
    <div className="p-4 sm:p-8 max-w-4xl">
      <h1 style={h1Style}>{t('title')}</h1>
      {setup.firmName && <p className="mb-2 text-sm font-semibold" style={{ color: '#6B6256' }}>{setup.firmName}</p>}
      <p className="mb-5" style={{ color: '#4A4035', lineHeight: 1.6, maxWidth: '42rem' }}>
        {t('intro')}
      </p>

      <div aria-live="polite">{status && <p role="status" className="mb-4 text-sm" style={{ color: '#2F5232', fontWeight: 600 }}>{status}</p>}</div>
      {error && <div role="alert" className="p-4 rounded-xl mb-4 text-sm" style={{ backgroundColor: '#FEE2E2', color: '#991B1B' }}>{error}</div>}

      {sandbox && <p className="mb-4 text-xs font-semibold" style={{ color: '#7A4A1E' }}>{t('sandboxNote')}</p>}

      {!setup.firmName && (
        <section style={card} className="mb-6" aria-labelledby="firm-h">
          <h2 id="firm-h" style={h2Style}>{t('firmTitle')}</h2>
          <form onSubmit={saveFirm} className="flex flex-wrap gap-2 items-end">
            <label style={{ flex: '1 1 16rem' }}>
              <span style={labelStyle}>{t('firmName')}</span>
              <input value={firm} onChange={e => setFirm(e.target.value)} placeholder={t('firmPlaceholder')} required minLength={2} maxLength={120} style={input} autoComplete="organization" />
            </label>
            <button type="submit" disabled={busy} style={primaryBtn}>{t('save')}</button>
          </form>
        </section>
      )}

      {step < 3 && (
        <section style={card} className="mb-6" aria-labelledby="setup-h">
          <h2 id="setup-h" style={h2Style}>{t('setupTitle')}</h2>
          <ol className="space-y-4" style={{ listStyle: 'none', padding: 0 }}>
            <li>
              <p className="text-sm font-semibold mb-2" style={{ color: '#1C1208' }}>{t('step1')} {setup.arn && <span style={{ color: '#2F5232' }}>✓ {setup.arn}</span>}</p>
              <form onSubmit={saveArn} className="flex flex-wrap gap-2 items-end">
                <label style={{ flex: '1 1 14rem' }}>
                  <span style={labelStyle}>{t('arnLabel')}</span>
                  <input value={arn} onChange={e => setArn(e.target.value)} placeholder="XARN1234567" required style={input} autoComplete="off" />
                </label>
                <button type="submit" disabled={busy} style={primaryBtn}>{setup.arn ? t('update') : t('save')}</button>
              </form>
            </li>
            <li>
              <p className="text-sm font-semibold mb-2" style={{ color: step >= 2 ? '#1C1208' : '#6B6256' }}>{t('step2')}</p>
              <p className="text-sm mb-2" style={{ color: '#4A4035' }}>{t('step2Hint')}</p>
              {step >= 2 ? <a href="/api/agent/hmrc/connect" style={primaryBtn}>{t('signInBtn')}</a>
                : <span className="text-sm" style={{ color: '#6B6256' }}>{t('saveArnFirst')}</span>}
            </li>
          </ol>
        </section>
      )}

      {sandbox && <SandboxHelper busy={busy} users={testUsers} onCreate={makeTestUser} onUse={u => { setPrefill(u); setShowAdd(true); }} />}

      {setup.arn && (
        <section aria-labelledby="clients-h">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 id="clients-h" style={{ ...h2Style, marginBottom: 0 }}>{t('yourClients', { count: clients.length })}</h2>
            <div className="flex flex-wrap gap-2">
              {setup.connected && clients.length > 0 && <button type="button" onClick={refreshAll} disabled={busy} style={secondaryBtn}>{busy ? t('checking') : t('checkAuth')}</button>}
              {setup.connected && <button type="button" aria-expanded={showAdd} onClick={() => setShowAdd(s => !s)} style={primaryBtn}>{t('addClientBtn')}</button>}
            </div>
          </div>
          {setup.connected
            ? <p className="text-xs mb-3" style={{ color: '#4A4035' }}>{t('signedInAs', { arn: setup.arn })} <a href="/api/agent/hmrc/connect" style={{ color: '#A04E1C' }}>{t('signInAgain')}</a></p>
            : <p className="text-xs mb-3" style={{ color: '#7A4A1E' }}>{t('signInToAdd')}</p>}

          {showAdd && <AddClient key={prefill?.userId ?? 'blank'} prefill={prefill} onDone={async (msg) => { setShowAdd(false); setPrefill(null); setStatus(msg); await load(); }} onCancel={() => { setShowAdd(false); setPrefill(null); }} />}

          {clients.length === 0 ? (
            <div style={{ ...card, backgroundColor: '#F0EBE1' }}>
              <p className="text-sm" style={{ color: '#4A4035' }}>{t('noClients')}{setup.connected ? ' ' + t('noClientsHint') : ''}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" style={{ borderCollapse: 'collapse', color: '#1C1208' }}>
                <caption className="sr-only">{t('tableCaption')}</caption>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid #DDD5C8' }}>
                    <th scope="col" style={{ padding: '0.5rem' }}>{t('colClient')}</th>
                    <th scope="col" style={{ padding: '0.5rem' }}>{t('colItsa')}</th>
                    <th scope="col" style={{ padding: '0.5rem' }}>VAT</th>
                    <th scope="col" style={{ padding: '0.5rem' }}>{t('colNext')}</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map(c => (
                    <tr key={c.id} style={{ borderBottom: '1px solid #F0EBE1' }}>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <Link href={`/dashboard/agent/clients/${c.id}`} style={{ color: '#A04E1C', fontWeight: 600 }}>{c.display_name}</Link>
                        <div className="text-xs" style={{ color: '#4A4035' }}>{[c.nino, c.vrn && `VRN ${c.vrn}`].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>{c.nino ? <StatusBadge status={c.itsa_status} /> : '—'}</td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>{c.vrn ? <StatusBadge status={c.vat_status} /> : '—'}</td>
                      <td style={{ padding: '0.6rem 0.5rem' }}><NextStep client={c} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function SandboxHelper({ busy, users, onCreate, onUse }: { busy: boolean; users: TestUser[]; onCreate: (k: string) => void; onUse: (u: TestUser) => void }) {
  return (
    <details className="mb-6" style={{ ...card, backgroundColor: '#F7F2E9' }}>
      <summary className="text-sm font-semibold" style={{ color: '#1C1208', cursor: 'pointer' }}>Sandbox test users</summary>
      <p className="text-sm mt-2 mb-3" style={{ color: '#4A4035', lineHeight: 1.6 }}>
        Create HMRC sandbox users to try the whole flow: an agent (gives you an ARN and the sign-in for step 2), then an individual or VAT business to add as a client. Keep the user ID and password: the client needs them to accept your request on HMRC&apos;s sandbox site.
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        <button type="button" disabled={busy} onClick={() => onCreate('agent')} style={secondaryBtn}>Create test agent</button>
        <button type="button" disabled={busy} onClick={() => onCreate('individual')} style={secondaryBtn}>Create test individual client</button>
        <button type="button" disabled={busy} onClick={() => onCreate('organisation')} style={secondaryBtn}>Create test VAT business client</button>
      </div>
      {users.map(u => (
        <div key={u.userId} className="text-xs mb-2 p-3 rounded-lg" style={{ backgroundColor: '#FDFCF8', border: '1px solid #DDD5C8', color: '#1C1208', fontFamily: 'ui-monospace, monospace', overflowWrap: 'anywhere' }}>
          <strong>{u.kind}</strong>{u.name ? ` — ${u.name}` : ''}<br />
          user ID {u.userId} · password {u.password}
          {u.arn && <><br />ARN {u.arn}</>}
          {u.nino && <><br />NINO {u.nino} · postcode {u.postcode ?? '?'}</>}
          {u.vrn && <><br />VRN {u.vrn} · VAT registered {u.vatRegDate ?? '?'}</>}
          {u.kind !== 'agent' && <div className="mt-1"><button type="button" onClick={() => onUse(u)} style={{ ...secondaryBtn, fontSize: '0.7rem', padding: '0.2rem 0.6rem' }}>Add as client</button></div>}
        </div>
      ))}
    </details>
  );
}

function AddClient({ prefill, onDone, onCancel }: { prefill: Partial<TestUser> | null; onDone: (msg: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(prefill?.name ?? '');
  const [clientType, setClientType] = useState<'personal' | 'business'>(prefill?.kind === 'organisation' ? 'business' : 'personal');
  const [itsa, setItsa] = useState(prefill ? !!prefill.nino : true);
  const [vat, setVat] = useState(prefill ? !!prefill.vrn : false);
  const [nino, setNino] = useState(prefill?.nino ?? '');
  const [postcode, setPostcode] = useState(prefill?.postcode ?? '');
  const [agentType, setAgentType] = useState<'main' | 'supporting'>('main');
  const [vrn, setVrn] = useState(prefill?.vrn ?? '');
  const [vatRegDate, setVatRegDate] = useState(prefill?.vatRegDate ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const t = useTranslations('agentHome');

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await api<{ id: string; results: Record<string, string> }>('/api/agent/clients', {
        method: 'POST',
        body: JSON.stringify({ displayName: name, clientType, services: [itsa && 'itsa', vat && 'vat'].filter(Boolean), nino, postcode, agentType, vrn, vatRegDate }),
      });
      const failed = Object.entries(r.results).filter(([, v]) => v !== 'sent');
      onDone(failed.length
        ? t('addedRefused', { detail: failed.map(([k, v]) => `${k === 'itsa' ? t('colItsa') : 'VAT'}: ${v}`).join('; ') })
        : t('addedSent'));
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="mb-6" style={{ ...card, backgroundColor: '#F7F2E9' }} aria-labelledby="add-client-h">
      <h3 id="add-client-h" className="font-semibold mb-3" style={{ color: '#1C1208' }}>{t('addTitle')}</h3>
      {error && <p role="alert" className="mb-3 text-sm" style={{ color: '#991B1B' }}>{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <label><span style={labelStyle}>{t('clientName')}</span><input required value={name} onChange={e => setName(e.target.value)} style={input} /></label>
        <fieldset>
          <legend style={labelStyle}>{t('clientIs')}</legend>
          <div className="flex gap-3 text-sm" style={{ color: '#1C1208' }}>
            <label className="flex items-center gap-1.5"><input type="radio" name="ctype" checked={clientType === 'personal'} onChange={() => setClientType('personal')} /> {t('individual')}</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="ctype" checked={clientType === 'business'} onChange={() => { setClientType('business'); setItsa(false); setVat(true); }} /> {t('company')}</label>
          </div>
        </fieldset>
      </div>

      <fieldset className="mb-3">
        <legend style={labelStyle}>{t('actFor')}</legend>
        <div className="flex flex-wrap gap-4 text-sm" style={{ color: '#1C1208' }}>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={itsa} disabled={clientType === 'business'} onChange={e => setItsa(e.target.checked)} /> {t('itsaMtd')}</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={vat} onChange={e => setVat(e.target.checked)} /> VAT</label>
        </div>
      </fieldset>

      {itsa && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <label><span style={labelStyle}>{t('nino')}</span><input required value={nino} onChange={e => setNino(e.target.value)} placeholder="QQ123456C" style={input} autoComplete="off" /></label>
          <label><span style={labelStyle}>{t('postcode')}</span><input required value={postcode} onChange={e => setPostcode(e.target.value)} placeholder="SW1A 1AA" style={input} autoComplete="off" /></label>
          <label><span style={labelStyle}>{t('role')}</span>
            <select value={agentType} onChange={e => setAgentType(e.target.value as 'main' | 'supporting')} style={input}>
              <option value="main">{t('mainAgent')}</option>
              <option value="supporting">{t('supportingAgent')}</option>
            </select>
          </label>
        </div>
      )}
      {vat && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <label><span style={labelStyle}>{t('vrn')}</span><input required value={vrn} onChange={e => setVrn(e.target.value)} inputMode="numeric" placeholder="123456789" style={input} autoComplete="off" /></label>
          <label><span style={labelStyle}>{t('vatRegDate')}</span><input required type="date" value={vatRegDate} onChange={e => setVatRegDate(e.target.value)} style={input} /></label>
        </div>
      )}
      <p className="text-xs mb-3" style={{ color: '#4A4035' }}>{t('hmrcChecks')}</p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || (!itsa && !vat)} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>{busy ? t('sending') : t('addAndSend')}</button>
        <button type="button" onClick={onCancel} style={secondaryBtn}>{t('cancel')}</button>
      </div>
    </form>
  );
}

// What the agent should do next for a client, as a link straight to the
// part of the client page where they do it.
const NEEDS_REQUEST = ['none', 'rejected', 'expired', 'cancelled', 'deauthorised'];
function nextStep(c: AgentClientView): { label: string; hint: string; anchor: string; primary: boolean } {
  const statuses = [c.nino ? c.itsa_status : null, c.vrn ? c.vat_status : null].filter(Boolean) as string[];
  if (statuses.includes('pending'))
    return { label: 'sendLink', hint: 'sendLinkHint', anchor: 'auth-h', primary: true };
  if (statuses.some(s => NEEDS_REQUEST.includes(s)))
    return { label: 'requestAuth', hint: 'requestAuthHint', anchor: 'auth-h', primary: true };
  if (statuses.includes('authorised'))
    return { label: 'fileUpdates', hint: 'fileUpdatesHint', anchor: 'due-h', primary: false };
  return { label: 'open', hint: '', anchor: '', primary: false };
}

function NextStep({ client }: { client: AgentClientView }) {
  const t = useTranslations('agentHome.next');
  const n = nextStep(client);
  return (
    <div>
      <Link
        href={`/dashboard/agent/clients/${client.id}${n.anchor ? `#${n.anchor}` : ''}`}
        style={{ ...(n.primary ? primaryBtn : secondaryBtn), padding: '0.4rem 0.9rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
        aria-label={t('aria', { action: t(n.label), name: client.display_name })}
      >
        {t(n.label)}
      </Link>
      {n.hint && <div className="text-xs mt-1" style={{ color: '#4A4035' }}>{t(n.hint)}</div>}
    </div>
  );
}
