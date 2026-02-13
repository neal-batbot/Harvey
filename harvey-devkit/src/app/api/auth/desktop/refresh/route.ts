import { NextResponse } from 'next/server';

import { refreshDesktopSession } from '@/shared/models/desktop-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const refreshToken = String(body?.refreshToken || '').trim();

  if (!refreshToken) {
    return NextResponse.json({ error: 'refresh_token_required' }, { status: 400 });
  }

  const session = await refreshDesktopSession(refreshToken);
  if (!session) {
    return NextResponse.json({ error: 'invalid_refresh_token' }, { status: 401 });
  }

  return NextResponse.json({
    token: session.token,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt.toISOString(),
    user: session.user
      ? { id: session.user.id, email: session.user.email ?? null, name: session.user.name ?? null }
      : null,
  });
}
