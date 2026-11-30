import { HMRC_API_BASE } from '@/lib/hmrc-env';
import { withMobileUser, signHmrcState, mobileHmrcAllowed, mobileError } from '@/lib/mobile-session';

// The HMRC authorisation URL for the app to open in the system browser.
// Same client id, scopes and registered redirect URI as the website; the
// signed state tells the callback which app user this is and to send the
// browser back to mtdbuddy://hmrc-callback.
const SCOPES = [
  'hello', 'read:self-assessment', 'write:self-assessment', 'read:vat', 'write:vat',
  'read:self-assessment-assist', 'write:self-assessment-assist',
].join('+');

export function GET(req: Request) {
  return withMobileUser(req, async ({ userId }) => {
    if (!mobileHmrcAllowed()) {
      return mobileError('hmrc_from_app_not_enabled', 403, 'Connecting to HMRC from the app is not switched on yet. Use mtdbuddy.com for now.');
    }
    const clientId = (process.env.HMRC_CLIENT_ID ?? '').trim();
    const redirectUri = (process.env.HMRC_REDIRECT_URI ?? '').trim();
    const state = signHmrcState(userId);
    const url = `${HMRC_API_BASE}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&scope=${SCOPES}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
    return Response.json({ url, returnUrl: 'mtdbuddy://hmrc-callback' });
  });
}
