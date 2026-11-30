import * as SecureStore from 'expo-secure-store';
import { API_BASE } from './config';
import { collectDevice } from './device';

const TOKEN_KEY = 'mtdbuddy.token';
let token: string | null = null;
let onUnauthorised: (() => void) | null = null;

export async function loadToken() {
  token = await SecureStore.getItemAsync(TOKEN_KEY);
  return token;
}
export async function saveToken(t: string | null) {
  token = t;
  if (t) await SecureStore.setItemAsync(TOKEN_KEY, t);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}
export function setUnauthorisedHandler(fn: () => void) { onUnauthorised = fn; }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

// Every call carries the bearer token and fresh device data (for HMRC's
// fraud prevention headers when the server calls HMRC on the user's behalf).
export async function api<T>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
  const qs = init.query ? `?${new URLSearchParams(init.query)}` : '';
  const device = await collectDevice();
  const res = await fetch(`${API_BASE}/api/mobile/v1${path}${qs}`, {
    method: init.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'x-mtdbuddy-device': encodeURIComponent(JSON.stringify(device)),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  let data: any = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorised?.();
    const code = data?.code ?? data?.error ?? `http_${res.status}`;
    throw new ApiError(res.status, String(code), friendly(String(code), data?.detail ?? data?.error));
  }
  return data as T;
}

const MESSAGES: Record<string, string> = {
  period_filed: 'That date is in a quarter you have already sent to HMRC, so it can\'t be changed.',
  records_locked: 'Some of these records are in a quarter already sent to HMRC, so they can\'t be changed.',
  no_records: 'There are no records for this quarter yet.',
  figures_do_not_match_records: 'Your records changed while you were reviewing. Please check the totals again.',
  unauthorised: 'Please sign in again.',
};

function friendly(code: string, fallback?: string): string {
  return MESSAGES[code] ?? (typeof fallback === 'string' && fallback ? fallback : 'Something went wrong. Please try again.');
}

// ─── Types returned by the server ────────────────────────────────────────────
export type User = { id: string; email: string; name: string | null };
export type Me = {
  user: User & { created_at: string };
  hmrc: { connected: boolean; connectedAt: string | null; hasNino: boolean; hasVrn: boolean };
  records: number;
  hmrcFromApp: boolean;
  hmrcEnvironment: 'production' | 'sandbox';
};
export type RecordCategory = 'unreviewed' | 'business_income' | 'business_expense' | 'personal';
export type BusinessRecord = {
  id: string; txn_date: string; description: string; amount: number;
  category: RecordCategory; expense_bucket: string | null; source: 'manual' | 'csv';
  income_source?: string | null; locked?: boolean;
};
export type QuarterTotals = {
  period: { start: string; end: string };
  turnover: number;
  expenses: Record<string, number>;
  unreviewed: number;
  yearToDate: { turnover: number; expenses: Record<string, number> } | null;
};
export type Filing = {
  id?: string; tax_year: string; filing_type: string; income_source: string | null;
  period_start: string | null; period_end: string | null; turnover: number | null;
  total_expenses: number | null; submitted_at: string | null;
  hmrc_response: { result?: { submissionId?: string; [k: string]: unknown } } | null;
};
