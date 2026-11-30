import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';

import { HMRC_API_BASE as BASE } from '@/lib/hmrc-env';
import { handleAgentCallback } from '@/lib/agent-callback';
import { verifyHmrcState } from '@/lib/mobile-session';

// Where the native app wants to land after HMRC sign-in. The app opens HMRC in
// the system browser (ASWebAuthenticationSession / Custom Tabs) with a signed
// `state=mobile.*` (lib/mobile-session.ts) and listens for this URL scheme.
function appRedirect(status: 'connected' | 'error', reason?: string) {
  const q = new URLSearchParams({ status, ...(reason ? { reason } : {}) });
  return NextResponse.redirect(`mtdbuddy://hmrc-callback?${q}`);
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code  = searchParams.get('code');
  const error = searchParams.get('error');

  // Agent-mode sign-in (agent Government Gateway) shares this registered
  // callback; it is told apart by `state`, set in /api/agent/hmrc/connect.
  const state = searchParams.get('state');
  if (state?.startsWith('agent.')) return handleAgentCallback(req, code, error, state);

  // Native app sign-in: the user is identified by the signed state, because
  // the system browser has no website session.
  const isMobile = !!state?.startsWith('mobile.');
  const mobileUserId = isMobile && state ? verifyHmrcState(state) : null;
  if (isMobile && !mobileUserId) return appRedirect('error', 'expired');

  if (error || !code) {
    if (isMobile) return appRedirect('error', 'access_denied');
    return NextResponse.redirect(new URL('/dashboard/individual/hmrc?error=access_denied', req.url));
  }

  const redirectUri = (process.env.HMRC_REDIRECT_URI ?? '').trim();

  const tokenRes = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type:    'authorization_code',
      client_id:     (process.env.HMRC_CLIENT_ID ?? '').trim(),
      client_secret: (process.env.HMRC_CLIENT_SECRET ?? '').trim(),
      code,
      redirect_uri:  redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    if (isMobile) return appRedirect('error', 'token_exchange');
    const body = await tokenRes.text().catch(() => '');
    const detail = encodeURIComponent(`redirect_uri sent: ${redirectUri} | HMRC: ${body.slice(0, 200)}`);
    return NextResponse.redirect(new URL(`/dashboard/individual/hmrc?error=token_exchange&detail=${detail}&status=${tokenRes.status}`, req.url));
  }

  const tokens = await tokenRes.json();

  let profileId: string;
  if (mobileUserId) {
    profileId = mobileUserId;
  } else {
    const session = await auth();
    if (!session) return NextResponse.redirect(new URL('/login', req.url));
    profileId = session.user.profileId;
  }

  // Preserve NINO/VRN the user has already entered; use maybeSingle to avoid error on missing row
  const { data: existing } = await supabase
    .from('hmrc_connections')
    .select('nino, vrn')
    .eq('user_id', profileId)
    .maybeSingle();

  // Never overwrite a real NINO/VRN with sandbox defaults
  const nino = existing?.nino && existing.nino !== 'GW460330D' ? existing.nino : (existing?.nino ?? null);
  const vrn  = existing?.vrn  && existing.vrn  !== '999999999' ? existing.vrn  : (existing?.vrn  ?? null);

  // The self-employment businessId lookup that used to sit here has moved to
  // lib/hmrc-business.ts, for the same reason as the VAT warm-up below: this
  // route cannot produce a single Gov-Client-* device header, so the request
  // reached HMRC asserting Gov-Client-Connection-Method: WEB_APP_VIA_SERVER
  // with nothing behind it — on every connect.
  //
  // Unlike the warm-up, this one could not just be deleted: its result is
  // persisted as `business_id` and /api/hmrc/submit-quarter and
  // /api/hmrc/adjustments need it. `resolveBusinessId()` now does the lookup
  // lazily from whichever of those routes needs it first. Both are reached
  // from the dashboard through hmrcFetch, so the call is made from a request
  // that carries real device data, and the answer is persisted once.

  // The VAT obligations warm-up that used to sit here has been removed.
  //
  // It existed only to put activity on the sandbox, and its result was thrown
  // away. What it actually did was send HMRC a fraud-prevention-header-less
  // GET /organisations/vat/{vrn}/obligations on every single connect — the
  // first of the four endpoints named in HMRC's FPH review of 2026-09-12.
  //
  // All three of fraudHeaders()' device-data sources are unavailable here, and
  // this is the one HMRC call in the app where that is true by construction:
  //
  //   - No x-easytax-device-data header. That is set by lib/hmrc-client.ts on
  //     a client fetch; this route is reached by a top-level 302 from HMRC, so
  //     no client code runs.
  //   - No hmrc_device cookie. device-data-client.ts writes it SameSite=Strict,
  //     and Strict withholds cookies on cross-site top-level navigations —
  //     which is exactly what a redirect back from HMRC is.
  //   - auth() supplies userId and nothing else.
  //
  // So deviceData is {}, the trailing empty-value filter in fraudHeaders()
  // drops all nine Gov-Client-* device headers, and the request goes out
  // asserting Gov-Client-Connection-Method: WEB_APP_VIA_SERVER while carrying
  // no browser data at all.
  //
  // This is the same fault, and the same remedy, as the sandbox-test cron in
  // PR #7 (2026-09-07): there is no header fix, because there is genuinely no
  // device to describe, and HMRC prohibits dummy values — which is why
  // Gov-Client-Multi-Factor and Gov-Vendor-License-IDs were removed under
  // ticket 2026-NQM717. PR #7 fixed the cron and did not reach this path.
  //
  // Nothing is lost: the dashboard fetches VAT obligations through
  // lib/hmrc-client.ts as soon as the user lands on /dashboard/individual/vat,
  // and that request carries the full header set and validates.

  const payload: Record<string, string | null> = {
    access_token:     tokens.access_token,
    refresh_token:    tokens.refresh_token ?? null,
    token_expires_at: tokens.expires_in
      ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      : null,
    nino,
    vrn,
    connected_at: new Date().toISOString(),
  };
  // business_id is no longer written here — see the note above. An existing
  // value in the row is left untouched, and a connection without one gets it
  // the first time a filing route needs it.

  const { error: dbError } = await supabase
    .from('hmrc_connections')
    .upsert({ user_id: profileId, ...payload }, { onConflict: 'user_id' });

  if (dbError) {
    if (isMobile) return appRedirect('error', 'db');
    const detail = encodeURIComponent(`DB error: ${dbError.message}`);
    return NextResponse.redirect(new URL(`/dashboard/individual/hmrc?error=db&detail=${detail}`, req.url));
  }

  if (isMobile) return appRedirect('connected');
  return NextResponse.redirect(new URL('/dashboard/individual', req.url));
}
