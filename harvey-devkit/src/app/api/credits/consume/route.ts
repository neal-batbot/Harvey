import { NextResponse } from 'next/server';

import { createAuditEvent } from '@/shared/models/audit';
import { consumeCredits, getRemainingCredits } from '@/shared/models/credit';
import { findUserById } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';
import { getOrganizationEntitlements } from '@/shared/services/entitlements';
import { resolveOrganizationContext } from '@/shared/services/tenant';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const dbUser = await findUserById(user.id);

  const body = await request.json().catch(() => ({}));
  const credits = Number(body?.credits || 0);
  if (!Number.isFinite(credits) || credits <= 0) {
    return NextResponse.json({ error: 'credits_required' }, { status: 400 });
  }
  const context = await resolveOrganizationContext({
    userId: user.id,
    fallbackOrgId: dbUser?.currentOrgId,
    requestedOrgId:
      typeof body?.organizationId === 'string' ? body.organizationId : null,
  });
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status });
  }

  try {
    const entitlements = await getOrganizationEntitlements(context.organizationId);
    if (!entitlements) {
      return NextResponse.json(
        { error: 'organization_entitlements_not_found' },
        { status: 404 }
      );
    }
    if (!entitlements.creditPolicy.consumeEnabled) {
      return NextResponse.json(
        { error: 'consume_not_allowed_by_plan' },
        { status: 403 }
      );
    }
    const availableCredits = await getRemainingCredits(
      user.id,
      context.organizationId
    );
    const allowedCredits = Math.min(
      availableCredits,
      Math.max(0, entitlements.creditPolicy.hardLimit)
    );
    if (credits > allowedCredits) {
      return NextResponse.json(
        {
          error: `Insufficient credits under entitlement limit, ${allowedCredits} < ${credits}`,
        },
        { status: 402 }
      );
    }

    await consumeCredits({
      userId: user.id,
      credits,
      scene: body?.scene,
      description: body?.description,
      metadata: body?.metadata ? JSON.stringify(body.metadata) : undefined,
      organizationId: context.organizationId,
    });
    const remainingCredits = await getRemainingCredits(
      user.id,
      context.organizationId
    );
    try {
      await createAuditEvent({
        organizationId: context.organizationId,
        actorUserId: user.id,
        action: 'credits.consume',
        resourceType: 'credit',
        metadata: {
          credits,
          scene: body?.scene || null,
          remainingCredits,
        },
      });
    } catch (auditError) {
      console.warn('write audit event failed (non-blocking):', auditError);
    }
    return NextResponse.json({
      remainingCredits,
      organizationId: context.organizationId,
    });
  } catch (error: any) {
    const status =
      typeof error?.message === 'string' &&
      error.message.toLowerCase().includes('insufficient credits')
        ? 402
        : 400;
    return NextResponse.json(
      { error: error?.message || 'consume_failed' },
      { status }
    );
  }
}
