import { NextResponse } from 'next/server';

import { joinCookie } from '~/lib/invitation-path';

// Forget this browser's navigation hint without modifying the organization's link.
export function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(joinCookie);
  return response;
}
