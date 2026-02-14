import { NextResponse } from 'next/server';

import { PERMISSIONS } from '@/core/rbac';
import { createAuditEvent } from '@/shared/models/audit';
import {
  createCredit,
  CreditStatus,
  CreditTransactionScene,
  CreditTransactionType,
  getCredits,
  getCreditsCount,
} from '@/shared/models/credit';
import { isOrgMember } from '@/shared/models/org-member';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';
import { getSnowId, getUuid } from '@/shared/lib/hash';

export const runtime = 'nodejs';

function parseBoundedNumber(value: string | null, fallback: number): number {
  const parsed = parseInt(value || String(fallback), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

async function requirePermission(permissionCode: string) {
  const user = await resolveApiUser();
  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    };
  }

  const allowed = await hasPermission(user.id, permissionCode);
  if (!allowed) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'forbidden' }, { status: 403 }),
    };
  }

  return { ok: true as const, user };
}

export async function GET(request: Request) {
  const auth = await requirePermission(PERMISSIONS.CREDITS_READ);
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const organizationId = (url.searchParams.get('organizationId') || '').trim();
  const userId = (url.searchParams.get('userId') || '').trim();
  const page = Math.max(1, parseBoundedNumber(url.searchParams.get('page'), 1));
  const limit = Math.min(
    100,
    Math.max(1, parseBoundedNumber(url.searchParams.get('limit'), 20))
  );

  const [records, total] = await Promise.all([
    getCredits({
      userId: userId || undefined,
      organizationId: organizationId || undefined,
      page,
      limit,
    }),
    getCreditsCount({
      userId: userId || undefined,
      organizationId: organizationId || undefined,
    }),
  ]);

  return NextResponse.json({ records, total, page, limit });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.CREDITS_WRITE);
  if (!auth.ok) {
    return auth.response;
  }
  const user = auth.user;

  const body = await request.json().catch(() => ({}));
  const targetUserId = String(body?.userId || '').trim();
  const organizationId = String(body?.organizationId || '').trim();
  const credits = Number(body?.credits || 0);
  const scene = String(body?.scene || CreditTransactionScene.REWARD).trim();
  const description = String(body?.description || 'admin grant credits').trim();

  if (!targetUserId || !organizationId || !Number.isFinite(credits) || credits <= 0) {
    return NextResponse.json(
      { error: 'userId_organizationId_credits_required' },
      { status: 400 }
    );
  }

  const member = await isOrgMember(targetUserId, organizationId);
  if (!member) {
    return NextResponse.json(
      { error: 'target user is not member of organization' },
      { status: 403 }
    );
  }

  const created = await createCredit({
    id: getUuid(),
    userId: targetUserId,
    organizationId,
    transactionNo: getSnowId(),
    transactionType: CreditTransactionType.GRANT,
    transactionScene: scene,
    credits,
    remainingCredits: credits,
    description,
    status: CreditStatus.ACTIVE,
    metadata: body?.metadata ? JSON.stringify(body.metadata) : null,
  });

  try {
    await createAuditEvent({
      organizationId,
      actorUserId: user.id,
      action: 'credits.grant',
      resourceType: 'credit',
      resourceId: created.id,
      metadata: {
        targetUserId,
        credits,
        scene,
      },
    });
  } catch (auditError) {
    console.warn('write audit event failed (non-blocking):', auditError);
  }

  return NextResponse.json({ record: created });
}
