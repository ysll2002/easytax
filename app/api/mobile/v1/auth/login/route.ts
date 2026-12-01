import bcrypt from 'bcryptjs';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';
import { issueMobileToken, mobileError } from '@/lib/mobile-session';

// Email + password sign-in for the native app. Returns a bearer token.
// Google sign-in is web-only for now: Google blocks its consent screen in
// embedded views, and Apple requires Sign in with Apple next to any
// third-party login. Google-only accounts get `password_not_set` and are sent
// to the website's password reset.
export async function POST(req: Request) {
  let body: { email?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return mobileError('bad_request', 400); }
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!email || !password) return mobileError('missing_fields', 400, 'Enter your email and password.');

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, email, name, password_hash, account_type')
    .eq('email', email)
    .maybeSingle();

  if (!profile) return mobileError('invalid_credentials', 401, 'Wrong email or password.');
  if (profile.account_type === 'agent') {
    return mobileError('agent_account', 403, 'This is an accounting firm account. Firms use MTD Buddy on mtdbuddy.com.');
  }
  if (!profile.password_hash) {
    return mobileError('password_not_set', 409, 'This account signs in with Google. Set a password on mtdbuddy.com (Forgot password) to use the app.');
  }
  const ok = await bcrypt.compare(password, profile.password_hash);
  if (!ok) return mobileError('invalid_credentials', 401, 'Wrong email or password.');

  const { token, expiresAt } = issueMobileToken(profile.id);
  return Response.json({ token, expiresAt, user: { id: profile.id, email: profile.email, name: profile.name } });
}
