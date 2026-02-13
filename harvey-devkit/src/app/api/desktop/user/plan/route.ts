import { NextResponse } from 'next/server';

import { getCurrentSubscription } from '@/shared/models/subscription';
import { getRemainingCredits } from '@/shared/models/credit';
import { resolveApiUser } from '@/shared/services/auth';

export const runtime = 'nodejs';

export async function GET() {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const subscription = await getCurrentSubscription(user.id);
  const remainingCredits = await getRemainingCredits(user.id);

  return NextResponse.json({
    email: user.email ?? null,
    plan: subscription?.planName || subscription?.productName || 'free',
    status: subscription?.status ?? null,
    credits: { remainingCredits },
  });
}
