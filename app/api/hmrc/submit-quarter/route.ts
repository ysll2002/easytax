import { NextRequest, NextResponse } from 'next/server';
import { currentSession } from '@/lib/mobile-session';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';
import { getValidToken, submitQuarterlyUpdate, type QuarterlyData } from '@/lib/hmrc';
import { resolveBusinessId } from '@/lib/hmrc-business';
import { clientFilingContext, AgentError } from '@/lib/agent';
import { submitAsAgent } from '@/lib/agent-filing';
import { figuresMatchRecords, quarterlyFigures } from '@/lib/records-check';

const mismatch = (reason: string) => NextResponse.json({
  error: `${reason} Reload the page to fill the figures in from your records again, then try again.`,
  code: 'figures_do_not_match_records',
}, { status: 409 });

export async function POST(req: NextRequest) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const profileId = session.user.profileId;
  const body: QuarterlyData & { taxYear: string } = await req.json();

  // ?clientId= : an agent submitting for an authorised client, with the
  // agent's own HMRC token and the client's NINO.
  const clientId = req.nextUrl.searchParams.get('clientId');
  // Individual and agent accounts are separate: an agent files only for
  // clients, an individual only for themselves.
  const accountType = session.user.accountType;
  if (clientId && accountType !== 'agent') return NextResponse.json({ error: 'Only agent accounts can file for clients.', code: 'AGENT_ACCOUNT_REQUIRED' }, { status: 403 });
  if (!clientId && accountType === 'agent') return NextResponse.json({ error: 'Agent accounts file for clients only.', code: 'INDIVIDUAL_ACCOUNT_REQUIRED' }, { status: 403 });
  if (clientId) {
    try {
      const ctx = await clientFilingContext(profileId, clientId, 'itsa');
      const check = await figuresMatchRecords(profileId, ctx.client.id, body);
      if (!check.ok) return mismatch(check.reason);
      const figures = await quarterlyFigures(profileId, ctx.client.id, body.periodStartDate, body.periodEndDate);
      if (!figures.ok) return mismatch(figures.reason);
      return NextResponse.json(await submitAsAgent(profileId, ctx, body, check.recordIds, figures));
    } catch (err) {
      if (err instanceof AgentError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
      return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
    }
  }

  const { data: hmrc } = await supabase
    .from('hmrc_connections')
    .select('nino, business_id')
    .eq('user_id', profileId)
    .single();

  if (!hmrc) return NextResponse.json({ error: 'No HMRC connection' }, { status: 404 });

  const nino = hmrc.nino ?? (process.env.HMRC_ENV !== 'production' ? 'GW460330D' : null);
  if (!nino) return NextResponse.json({ error: 'NINO missing' }, { status: 400 });

  const check = await figuresMatchRecords(profileId, null, body);
  if (!check.ok) return mismatch(check.reason);
  // What HMRC receives: from 2025-26 the year-to-date totals from the
  // records (6 April to the end of this quarter), otherwise this quarter.
  const figures = await quarterlyFigures(profileId, null, body.periodStartDate, body.periodEndDate);
  if (!figures.ok) return mismatch(figures.reason);

  try {
    const token = await getValidToken(profileId);

    // Resolved here rather than at connect time. The OAuth callback used to
    // fetch this, and it is the one route that cannot attach a single
    // Gov-Client-* device header — see lib/hmrc-business.ts. This request came
    // from the dashboard through hmrcFetch, so it carries real device data,
    // and the lookup only happens on the first filing for a connection.
    const businessId = (await resolveBusinessId(profileId, nino, token, hmrc.business_id))
      ?? (process.env.HMRC_ENV !== 'production' ? 'XAIS12345678910' : null);

    if (!businessId) {
      return NextResponse.json({ error: 'businessId missing' }, { status: 400 });
    }

    const result = await submitQuarterlyUpdate(nino, businessId, { ...figures.send, taxYear: figures.taxYear }, token);

    const totalExpenses = Object.values(body.expenses ?? {}).reduce((s, v) => s + (v ?? 0), 0);
    const { error: saveError } = await supabase.from('sa_filings').insert({
      user_id:         profileId,
      tax_year:        figures.taxYear,
      filing_type:     'quarterly',
      period_start:    body.periodStartDate,
      period_end:      body.periodEndDate,
      turnover:        body.turnover,
      total_expenses:  totalExpenses,
      net_profit:      body.turnover - totalExpenses,
      expenses_detail: body.expenses,
      hmrc_response:   { result, cumulative: figures.cumulative, sent: figures.send },
      record_ids:      check.recordIds,
    });
    // HMRC has the update, so a failed local record must not read as a failed
    // filing. A resubmission of a quarter already filed is refused by the
    // unique index (23505) and changes nothing: its records are locked.
    if (saveError && saveError.code !== '23505') console.warn('[submit-quarter] sa_filings insert failed:', saveError.message);

    return NextResponse.json({ success: true, result, cumulative: figures.cumulative, sent: figures.send });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
