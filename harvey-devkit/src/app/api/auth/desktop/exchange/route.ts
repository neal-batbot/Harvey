import { NextResponse } from 'next/server';

import { consumeDesktopAuthCode, createDesktopSession } from '@/shared/models/desktop-auth';
import { findUserById } from '@/shared/models/user';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const code = String(body?.code || '').trim();
  const deviceInfo = body?.deviceInfo ? String(body.deviceInfo) : null;

  if (!code) {
    return NextResponse.json({ error: 'code_required' }, { status: 400 });
  }

  const userId = await consumeDesktopAuthCode(code);
  if (!userId) {
    return NextResponse.json({ error: 'invalid_or_expired_code' }, { status: 401 });
  }

  const session = await createDesktopSession({ userId, deviceInfo });
  const user = await findUserById(userId);

  return NextResponse.json({
    token: session.token,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt.toISOString(),
    user: user
      ? { id: user.id, email: user.email ?? null, name: user.name ?? null }
      : null,
  });
}
