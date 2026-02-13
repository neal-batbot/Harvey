import { NextResponse } from 'next/server';
import { and, eq, sum } from 'drizzle-orm';

import { PERMISSIONS } from '@/core/rbac';
import { db } from '@/core/db';
import { credit } from '@/config/db/schema';
import { CreditTransactionType } from '@/shared/models/credit';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const allowed = await hasPermission(user.id, PERMISSIONS.ADMIN_ACCESS);
  if (!allowed) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const url = new URL(request.url);
  const organizationId = url.searchParams.get('organizationId');

  const whereClause = and(
    eq(credit.transactionType, CreditTransactionType.CONSUME),
    organizationId ? eq(credit.organizationId, organizationId) : undefined
  );

  const [result] = await db()
    .select({ totalConsumed: sum(credit.credits) })
    .from(credit)
    .where(whereClause);

  return NextResponse.json({
    totalConsumed: Math.abs(Number(result?.totalConsumed || 0)),
  });
}
