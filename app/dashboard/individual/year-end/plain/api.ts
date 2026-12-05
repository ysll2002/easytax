'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { hmrcFetch } from '@/lib/hmrc-client';
import type { Endpoint } from '@/lib/hmrc-eoy/catalog';
import type { Field, Topic } from './topics';

// Shared plumbing for the plain year-end screens. Every call goes through
// /api/hmrc/eoy, the same route as the full workspace, so the NINO, agent
// access and production approvals are checked in one place.

export type CallOut = { ok: boolean; status: number; body: unknown; error?: string };
export type CatEndpoint = Endpoint & { allowed: boolean };
type Catalog = { who: { businessId: string | null }; sandbox: boolean; endpoints: CatEndpoint[] };

const catalogs = new Map<string, Promise<Catalog>>();

/** The endpoint catalog (with request schemas and whether each is allowed here), fetched once per page. */
export function useCatalog(qs: string) {
  const [cat, setCat] = useState<Catalog | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let p = catalogs.get(qs);
    if (!p) {
      p = hmrcFetch(`/api/hmrc/eoy${qs}`).then(async r => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? `Request failed (${r.status})`);
        return d as Catalog;
      });
      catalogs.set(qs, p);
      p.catch(() => catalogs.delete(qs));
    }
    p.then(setCat).catch(e => setErr(e instanceof Error ? e.message : String(e)));
  }, [qs]);
  return { cat, err };
}

export function useCall(qs: string, taxYear: string) {
  return useCallback(async (endpoint: string, params: Record<string, string> = {}, body?: unknown, query?: Record<string, string>): Promise<CallOut> => {
    try {
      // HMRC limits how fast software may call it (429): wait and try again.
      for (let attempt = 0; ; attempt++) {
        const r = await hmrcFetch(`/api/hmrc/eoy${qs}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint, params: { taxYear, ...params }, body, query }),
        });
        const d = await r.json().catch(() => ({ error: `Unexpected response (${r.status})` }));
        if (d.status === 429 && attempt < 4) { await new Promise(res => setTimeout(res, 800 * (attempt + 1) + Math.random() * 600)); continue; }
        if (d.error && d.status === undefined) return { ok: false, status: r.status, body: null, error: d.error };
        return { ok: !!d.ok, status: d.status, body: d.body };
      }
    } catch (err) {
      return { ok: false, status: 0, body: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [qs, taxYear]);
}

/** HMRC's error answer as one readable line. */
export function errorText(r: CallOut): string {
  if (r.error) return r.error;
  const b = r.body as { message?: string; errors?: { message?: string }[] } | null;
  const msgs = b?.errors?.length ? b.errors.map(e => e.message).filter(Boolean) : b?.message ? [b.message] : [];
  return msgs.length ? `HMRC said: ${msgs.join(' ')}` : `HMRC did not accept this (status ${r.status}).`;
}

/** HMRC answers "nothing held" as 404 (MATTER_NOT_FOUND / NOT_FOUND). */
export const isNotFound = (r: CallOut) => r.status === 404;

/** The tax year has ended (HMRC only takes most year-end data after 5 April). */
export function yearEnded(taxYear: string) {
  return new Date() >= new Date(`${Number(taxYear.slice(0, 4)) + 1}-04-06T00:00:00Z`);
}

export const gbp = (n: number) => n.toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });

export const ui = {
  card: { padding: '1rem', borderRadius: '1rem', backgroundColor: '#FDFCF8', border: '1px solid #DDD5C8' },
  input: { width: '100%', height: '2.5rem', padding: '0.45rem 0.65rem', borderRadius: '0.5rem', border: '1px solid #B8AE9F', backgroundColor: '#FDFCF8', fontSize: '0.875rem', color: '#1C1208' },
  lbl: { display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#1C1208', marginBottom: '0.25rem' },
  hint: { display: 'block', fontSize: '0.72rem', color: '#6B6256', marginBottom: '0.3rem', lineHeight: 1.4 },
  primaryBtn: { padding: '0.5rem 1.1rem', borderRadius: '2rem', border: 'none', backgroundColor: '#A04E1C', color: '#FDFCF8', fontWeight: 600, fontSize: '0.825rem', cursor: 'pointer' },
  secondaryBtn: { padding: '0.45rem 0.95rem', borderRadius: '2rem', border: '1px solid #DDD5C8', backgroundColor: '#F0EBE1', color: '#1C1208', fontWeight: 500, fontSize: '0.78rem', cursor: 'pointer' },
  linkBtn: { background: 'none', border: 'none', padding: 0, fontSize: '0.78rem', fontWeight: 600, color: '#6B6256', textDecoration: 'underline', cursor: 'pointer' },
  note: { backgroundColor: '#F5EDDC', color: '#7A4A1E' },
} as const;

export function money(v: string): number | null {
  const n = Number(v.replace(/[£,\s]/g, ''));
  return v.trim() !== '' && Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

// ISO 3166-1 alpha-3, as HMRC wants, with the English name and the alpha-2
// code used to show the name in the page language (useCountryName). The most common countries for UK
// taxpayers; anything else can be typed as a code.
export const COUNTRIES: [string, string, string][] = [
  ['AUS', 'Australia', 'AU'], ['AUT', 'Austria', 'AT'], ['BEL', 'Belgium', 'BE'], ['BGD', 'Bangladesh', 'BD'], ['BGR', 'Bulgaria', 'BG'],
  ['BRA', 'Brazil', 'BR'], ['CAN', 'Canada', 'CA'], ['CHE', 'Switzerland', 'CH'], ['CHN', 'China', 'CN'], ['CYP', 'Cyprus', 'CY'],
  ['CZE', 'Czechia', 'CZ'], ['DEU', 'Germany', 'DE'], ['DNK', 'Denmark', 'DK'], ['ESP', 'Spain', 'ES'], ['EST', 'Estonia', 'EE'],
  ['FIN', 'Finland', 'FI'], ['FRA', 'France', 'FR'], ['GHA', 'Ghana', 'GH'], ['GRC', 'Greece', 'GR'], ['HKG', 'Hong Kong', 'HK'],
  ['HRV', 'Croatia', 'HR'], ['HUN', 'Hungary', 'HU'], ['IND', 'India', 'IN'], ['IRL', 'Ireland', 'IE'], ['ISR', 'Israel', 'IL'],
  ['ITA', 'Italy', 'IT'], ['JAM', 'Jamaica', 'JM'], ['JPN', 'Japan', 'JP'], ['KEN', 'Kenya', 'KE'], ['LKA', 'Sri Lanka', 'LK'],
  ['LTU', 'Lithuania', 'LT'], ['LVA', 'Latvia', 'LV'], ['MLT', 'Malta', 'MT'], ['MYS', 'Malaysia', 'MY'], ['NGA', 'Nigeria', 'NG'],
  ['NLD', 'Netherlands', 'NL'], ['NOR', 'Norway', 'NO'], ['NZL', 'New Zealand', 'NZ'], ['PAK', 'Pakistan', 'PK'], ['PHL', 'Philippines', 'PH'],
  ['POL', 'Poland', 'PL'], ['PRT', 'Portugal', 'PT'], ['ROU', 'Romania', 'RO'], ['SGP', 'Singapore', 'SG'], ['SVK', 'Slovakia', 'SK'],
  ['SVN', 'Slovenia', 'SI'], ['SWE', 'Sweden', 'SE'], ['THA', 'Thailand', 'TH'], ['TUR', 'Türkiye', 'TR'], ['UKR', 'Ukraine', 'UA'],
  ['USA', 'United States', 'US'], ['ZAF', 'South Africa', 'ZA'], ['ZWE', 'Zimbabwe', 'ZW'],
];

/** A country's name in the page language, from its alpha-3 code. */
export function useCountryName() {
  const locale = useLocale();
  return useMemo(() => {
    let dn: Intl.DisplayNames | undefined;
    try { dn = new Intl.DisplayNames([locale], { type: 'region' }); } catch { /* old browser: English names */ }
    return (code: string) => {
      const row = COUNTRIES.find(([c]) => c === code);
      if (!row) return code;
      return (locale !== 'en' && dn?.of(row[2])) || row[1];
    };
  }, [locale]);
}

// A field's message key: its path without the UK property prefix (so UK and
// foreign property share wording), with dots as underscores.
const fieldKey = (path: string) => path.replace(/^ukProperty\./, '').replace(/\./g, '_');

/** A plain topic's words in the page language (messages yePlain.<topic>.*), English from topics.ts as the fallback. */
export function useTopicText(topic: Topic) {
  const t = useTranslations('yePlain');
  return useMemo(() => {
    const get = (k: string, en: string) => (t.has(`${topic.key}.${k}`) ? t(`${topic.key}.${k}`) : en);
    return {
      intro: topic.intro && get('intro', topic.intro),
      noBusiness: topic.noBusiness && get('noBusiness', topic.noBusiness),
      item: topic.list ? get(`item_${topic.list.item}`, topic.list.item) : '',
      add: topic.list ? get(`add_${topic.list.item}`, topic.list.add) : '',
      label: (f: Field) => get(fieldKey(f.path), f.label),
      hint: (f: Field) => f.hint && get(`${fieldKey(f.path)}_hint`, f.hint),
      option: (f: Field, v: string, en: string) => get(`${fieldKey(f.path)}_opt_${v}`, en),
    };
  }, [t, topic]);
}
