import { NextResponse } from 'next/server';

import { updateUser } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const displayName = body?.display_name ? String(body.display_name) : null;

  if (!displayName) {
    return NextResponse.json({ error: 'display_name_required' }, { status: 400 });
  }

  const updated = await updateUser(user.id, { name: displayName });
  return NextResponse.json({ user: updated });
}
