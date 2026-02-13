import { NextResponse } from 'next/server';

import { consumeCredits, getRemainingCredits } from '@/shared/models/credit';
import { resolveApiUser } from '@/shared/services/auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const credits = Number(body?.credits || 0);
  if (!Number.isFinite(credits) || credits <= 0) {
    return NextResponse.json({ error: 'credits_required' }, { status: 400 });
  }

  try {
    await consumeCredits({
      userId: user.id,
      credits,
      scene: body?.scene,
      description: body?.description,
      metadata: body?.metadata ? JSON.stringify(body.metadata) : undefined,
      organizationId: body?.organizationId ?? user.currentOrgId ?? null,
    });
    const remainingCredits = await getRemainingCredits(user.id);
    return NextResponse.json({ remainingCredits });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'consume_failed' },
      { status: 402 }
    );
  }
}
