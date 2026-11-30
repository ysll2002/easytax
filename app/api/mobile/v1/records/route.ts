import { NextRequest } from 'next/server';
import * as web from '@/app/api/records/route';
import { withMobileUser } from '@/lib/mobile-session';

// Same handlers as the website's /api/records, run as the app user.
export function GET(req: NextRequest)    { return withMobileUser(req, () => web.GET(req)); }
export function POST(req: NextRequest)   { return withMobileUser(req, () => web.POST(req)); }
export function PATCH(req: NextRequest)  { return withMobileUser(req, () => web.PATCH(req)); }
export function DELETE(req: NextRequest) { return withMobileUser(req, () => web.DELETE(req)); }
