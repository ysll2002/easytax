import { NextRequest } from 'next/server';
import { GET as webGet } from '@/app/api/individual/quarter-totals/route';
import { withMobileUser } from '@/lib/mobile-session';

export function GET(req: NextRequest) { return withMobileUser(req, () => webGet(req)); }
