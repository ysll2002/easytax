import { NextRequest } from 'next/server';
import { GET as webGet } from '@/app/api/hmrc/history/route';
import { withMobileUser } from '@/lib/mobile-session';

export function GET(req: NextRequest) { return withMobileUser(req, () => webGet(req)); }
