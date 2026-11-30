import { quartersForTaxYear, taxYearStartFor, type QuarterDeadline } from '@shared/mtd-dates';
export { quartersForTaxYear, taxYearStartFor, nextQuarterDeadline, daysUntil } from '@shared/mtd-dates';
export type { QuarterDeadline } from '@shared/mtd-dates';

export const gbp = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function fmtDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// HMRC tax year string used by /submit-quarter, e.g. "2026-27".
export function hmrcTaxYear(q: QuarterDeadline): string {
  return `${q.taxYearStart}-${String(q.taxYearStart + 1).slice(-2)}`;
}

export function quarterByStart(start: string): QuarterDeadline | null {
  const y = Number(start.slice(0, 4));
  for (const ty of [y - 1, y]) {
    const q = quartersForTaxYear(ty).find(x => isoDate(x.periodStart) === start);
    if (q) return q;
  }
  return null;
}

// Quarters of the current tax year up to and including the current one.
export function currentYearQuarters(now = new Date()): QuarterDeadline[] {
  return quartersForTaxYear(taxYearStartFor(now)).filter(q => q.periodStart <= now);
}

export const EXPENSE_LABELS: Record<string, string> = {
  costOfGoods: 'Cost of goods',
  staffCosts: 'Staff costs',
  travelCosts: 'Travel',
  premisesRunningCosts: 'Premises',
  adminCosts: 'Admin and office',
  advertisingCosts: 'Advertising',
  professionalFees: 'Professional fees',
  otherExpenses: 'Other expenses',
};

export const CATEGORY_LABELS = {
  unreviewed: 'To sort',
  business_income: 'Business income',
  business_expense: 'Business expense',
  personal: 'Personal',
} as const;
