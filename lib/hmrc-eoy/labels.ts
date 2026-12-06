// Translations for HMRC's detailed year-end forms (EoyWorkspace + SchemaForm):
// field names by their JSON key, and the subject of each endpoint by HMRC's
// summary with its verb taken off ("Retrieve a UK Property Business Annual
// Submission" → "UK Property Business Annual Submission"). English keeps
// HMRC's own wording; HMRC's longer descriptions are not translated.
import raw from './labels.json';

type Tr = Record<string, string>;
const DATA = raw as { labels: Record<string, Tr>; subjects: Record<string, Tr> };

export const EOY_VERBS = [
  'Create and Amend', 'Create or Amend', 'Retrieve', 'Delete', 'Amend', 'Create',
  'List', 'Update', 'Add', 'Ignore', 'Unignore',
] as const;
export type EoyVerb = typeof EOY_VERBS[number];

/** "Create or Amend Pension Charges" → { verb: 'Create or Amend', subject: 'Pension Charges' }. */
export function splitSummary(summary: string): { verb: EoyVerb | null; subject: string } {
  for (const v of EOY_VERBS) {
    if (summary.startsWith(v + ' ')) return { verb: v, subject: summary.slice(v.length + 1).replace(/^(a|an) /, '') };
  }
  return { verb: null, subject: summary };
}

/** A field name in the customer's language, or undefined to use the English label. */
export function fieldLabel(key: string, locale: string): string | undefined {
  return locale === 'en' ? undefined : DATA.labels[key]?.[locale];
}

/** An endpoint's subject in the customer's language, or undefined to keep HMRC's summary. */
export function subjectLabel(summary: string, locale: string): string | undefined {
  if (locale === 'en') return undefined;
  return DATA.subjects[splitSummary(summary).subject]?.[locale];
}

/** Message key for a verb: 'Create and Amend' → 'createAndAmend'. */
export function verbKey(v: EoyVerb): string {
  const w = v.split(' ');
  return w[0].toLowerCase() + w.slice(1).map(x => x[0].toUpperCase() + x.slice(1).toLowerCase()).join('');
}
