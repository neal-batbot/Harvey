import { NextResponse } from 'next/server';

import { PERMISSIONS } from '@/core/rbac';
import { createAuditEvent } from '@/shared/models/audit';
import {
  createPlan,
  ensureDefaultPlans,
  findPlanByCode,
  findPlanById,
  getActivePlans,
  updatePlanById,
} from '@/shared/models/plan';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

function toOptionalNonNegativeInt(value: unknown): number | undefined {
  if (typeof value !== 'number') return undefined;
  return Math.max(0, Math.floor(value));
}

function toOptionalTrimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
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

export async function GET() {
  const auth = await requirePermission(PERMISSIONS.PLANS_READ);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    await ensureDefaultPlans();
  } catch (error) {
    console.warn('ensure default plans failed (non-blocking):', error);
  }

  const plans = await getActivePlans();
  return NextResponse.json({ plans });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.PLANS_WRITE);
  if (!auth.ok) {
    return auth.response;
  }
  const user = auth.user;

  const body = await request.json().catch(() => ({}));
  const code = String(body?.code || '').trim().toLowerCase();
  const name = String(body?.name || '').trim();
  if (!code || !name) {
    return NextResponse.json({ error: 'code_and_name_required' }, { status: 400 });
  }

  const existing = await findPlanByCode(code);
  if (existing) {
    return NextResponse.json({ error: 'plan_code_exists' }, { status: 409 });
  }

  const created = await createPlan({
    code,
    name,
    description:
      typeof body?.description === 'string' || body?.description === null
        ? body.description
        : null,
    maxUsers: toOptionalNonNegativeInt(body?.maxUsers),
    includedCredits: toOptionalNonNegativeInt(body?.includedCredits),
    featureFlags:
      body?.featureFlags && typeof body.featureFlags === 'object'
        ? body.featureFlags
        : undefined,
    status: toOptionalTrimmedString(body?.status),
  });

  try {
    await createAuditEvent({
      actorUserId: user.id,
      action: 'plan.create',
      resourceType: 'plan',
      resourceId: created.id,
      metadata: {
        code: created.code,
        name: created.name,
      },
    });
  } catch (auditError) {
    console.warn('write audit event failed (non-blocking):', auditError);
  }

  return NextResponse.json({ plan: created });
}

export async function PATCH(request: Request) {
  const auth = await requirePermission(PERMISSIONS.PLANS_WRITE);
  if (!auth.ok) {
    return auth.response;
  }
  const user = auth.user;

  const body = await request.json().catch(() => ({}));
  const planId = String(body?.id || '').trim();
  if (!planId) {
    return NextResponse.json({ error: 'id_required' }, { status: 400 });
  }

  const existing = await findPlanById(planId);
  if (!existing) {
    return NextResponse.json({ error: 'plan_not_found' }, { status: 404 });
  }

  const nextCode =
    typeof body?.code === 'string' ? body.code.trim().toLowerCase() : undefined;
  if (nextCode && nextCode !== existing.code) {
    const duplicated = await findPlanByCode(nextCode);
    if (duplicated && duplicated.id !== existing.id) {
      return NextResponse.json({ error: 'plan_code_exists' }, { status: 409 });
    }
  }

  const updated = await updatePlanById(planId, {
    code: nextCode,
    name: typeof body?.name === 'string' ? body.name.trim() : undefined,
    description:
      typeof body?.description === 'string' || body?.description === null
        ? body.description
        : undefined,
    maxUsers: toOptionalNonNegativeInt(body?.maxUsers),
    includedCredits: toOptionalNonNegativeInt(body?.includedCredits),
    featureFlags:
      body?.featureFlags && typeof body.featureFlags === 'object'
        ? body.featureFlags
        : undefined,
    status: toOptionalTrimmedString(body?.status),
  });

  if (!updated) {
    return NextResponse.json({ error: 'plan_not_found' }, { status: 404 });
  }

  try {
    await createAuditEvent({
      actorUserId: user.id,
      action: 'plan.update',
      resourceType: 'plan',
      resourceId: updated.id,
      metadata: {
        code: updated.code,
        name: updated.name,
      },
    });
  } catch (auditError) {
    console.warn('write audit event failed (non-blocking):', auditError);
  }

  return NextResponse.json({ plan: updated });
}
