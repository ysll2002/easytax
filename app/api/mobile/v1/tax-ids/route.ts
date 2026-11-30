import { NextRequest } from 'next/server';
import { GET as webGet, PUT as webPut } from '@/app/api/profile/tax-ids/route';
import { withMobileUser } from '@/lib/mobile-session';

export function GET(req: NextRequest) { return withMobileUser(req, () => webGet()); }
export function PUT(req: NextRequest) { return withMobileUser(req, () => webPut(req)); }
