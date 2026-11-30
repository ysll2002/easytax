import { GET as webGet } from '@/app/api/hmrc/obligations/route';
import { withMobileUser, mobileHmrcAllowed, mobileError } from '@/lib/mobile-session';

export function GET(req: Request) {
  return withMobileUser(req, () => mobileHmrcAllowed() ? webGet() : Promise.resolve(notYet()));
}

function notYet() {
  return mobileError('hmrc_from_app_not_enabled', 403, 'Sending to HMRC from the app is not switched on yet. Use mtdbuddy.com for now.');
}
