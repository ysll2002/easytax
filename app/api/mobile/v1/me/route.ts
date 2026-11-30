import { supabaseAdmin as supabase } from '@/lib/supabase-admin';
import { sendInternalNotice, escapeHtml } from '@/lib/email';
import { withMobileUser, mobileHmrcAllowed, mobileError } from '@/lib/mobile-session';
import { IS_HMRC_PRODUCTION } from '@/lib/hmrc-env';

// Profile and HMRC connection status for the app's home screen.
export async function GET(req: Request) {
  return withMobileUser(req, async ({ userId }) => {
    const [{ data: profile }, { data: hmrc }, { count }] = await Promise.all([
      supabase.from('profiles').select('id, email, name, created_at').eq('id', userId).maybeSingle(),
      supabase.from('hmrc_connections').select('nino, vrn, access_token, connected_at').eq('user_id', userId).maybeSingle(),
      supabase.from('business_records').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('client_id', null),
    ]);
    return Response.json({
      user: profile,
      hmrc: {
        connected: !!hmrc?.access_token,
        connectedAt: hmrc?.connected_at ?? null,
        hasNino: !!hmrc?.nino,
        hasVrn: !!hmrc?.vrn,
      },
      records: count ?? 0,
      // Whether the app may talk to HMRC yet (see mobileHmrcAllowed).
      hmrcFromApp: mobileHmrcAllowed(),
      hmrcEnvironment: IS_HMRC_PRODUCTION ? 'production' : 'sandbox',
    });
  });
}

// Account deletion request (App Store guideline 5.1.1(v), Google Play
// account deletion policy). Records in quarters already filed with HMRC are
// locked by a database trigger, so deletion can't be a single cascade: this
// disconnects HMRC straight away and sends the request to support, who
// complete it within 30 days. The app tells the user exactly that.
export async function DELETE(req: Request) {
  return withMobileUser(req, async ({ userId, email }) => {
    let body: { confirm?: unknown };
    try { body = await req.json(); } catch { body = {}; }
    if (body.confirm !== 'DELETE') return mobileError('confirmation_required', 400, 'Type DELETE to confirm.');

    await supabase.from('hmrc_connections').delete().eq('user_id', userId);
    const sent = await sendInternalNotice(
      'Account deletion request (app)',
      `<p>A user asked to delete their MTD Buddy account from the app.</p>
       <p>Profile id: <code>${escapeHtml(userId)}</code><br>Email: ${escapeHtml(email)}<br>Requested: ${new Date().toISOString()}</p>
       <p>HMRC connection already removed. Complete the deletion within 30 days and confirm to the user by email.</p>`,
    );
    if (!sent) return mobileError('server_error', 500, 'We could not send your request. Please email support@mtdbuddy.com.');
    return Response.json({ ok: true });
  });
}
