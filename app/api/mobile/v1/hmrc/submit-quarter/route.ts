import { NextRequest } from 'next/server';
import { POST as webPost } from '@/app/api/hmrc/submit-quarter/route';
import { withMobileUser, mobileHmrcAllowed, mobileError } from '@/lib/mobile-session';

export function POST(req: NextRequest) {
  return withMobileUser(req, async () => {
    if (!mobileHmrcAllowed()) {
      return mobileError('hmrc_from_app_not_enabled', 403, 'Sending to HMRC from the app is not switched on yet. Use mtdbuddy.com for now.');
    }
    return webPost(req);
  });
}
