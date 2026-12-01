import { NextRequest } from 'next/server';
import { POST as webRegister } from '@/app/api/register/route';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';
import { issueMobileToken, mobileError } from '@/lib/mobile-session';

// Individual sign-up from the app. Runs the website's /api/register (same
// validation, welcome email and analytics), then issues an app token.
export async function POST(req: Request) {
  let body: { name?: unknown; email?: unknown; password?: unknown };
  try { body = await req.json(); } catch { return mobileError('bad_request', 400); }
  const email = String(body.email ?? '').trim().toLowerCase();

  const forward = new NextRequest(new URL('/api/register', req.url), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: body.name, email, password: body.password, accountType: 'individual' }),
  });
  const res = await webRegister(forward);
  if (!res.ok) return res;

  const { data: profile } = await supabase.from('profiles').select('id, email, name').eq('email', email).maybeSingle();
  if (!profile) return mobileError('server_error', 500, 'Registration failed. Please try again.');
  const { token, expiresAt } = issueMobileToken(profile.id);
  return Response.json({ token, expiresAt, user: profile });
}
