import { NextResponse } from 'next/server';

import { PERMISSIONS } from '@/core/rbac';
import {
  createOrganization,
  getOrganizations,
  updateOrganizationById,
} from '@/shared/models/organization';
import { createAuditEvent } from '@/shared/models/audit';
import { findPlanByCode } from '@/shared/models/plan';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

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

function parsePlanCode(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().toLowerCase();
  return trimmed || null;
}

export async function GET() {
  const auth = await requirePermission(PERMISSIONS.ORGANIZATIONS_READ);
  if (!auth.ok) {
    return auth.response;
  }
  const organizations = await getOrganizations();
  return NextResponse.json({ organizations });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.ORGANIZATIONS_WRITE);
  if (!auth.ok) {
    return auth.response;
  }
  const user = auth.user;

  const body = await request.json().catch(() => ({}));
  const name = String(body?.name || '').trim();
  const slug = String(body?.slug || '').trim();
  const planCode = parsePlanCode(body?.plan);
  if (!name || !slug) {
    return NextResponse.json({ error: 'name_and_slug_required' }, { status: 400 });
  }
  if (planCode) {
    const plan = await findPlanByCode(planCode);
    if (!plan) {
      return NextResponse.json({ error: 'invalid_plan_code' }, { status: 400 });
    }
  }

  const organization = await createOrganization({
    name,
    slug,
    logoUrl: body?.logoUrl ?? null,
    plan: planCode,
    maxUsers: body?.maxUsers ?? null,
    maxCredits: body?.maxCredits ?? null,
  });

  try {
    await createAuditEvent({
      organizationId: organization.id,
      actorUserId: user.id,
      action: 'organization.create',
      resourceType: 'organization',
      resourceId: organization.id,
      metadata: {
        name: organization.name,
        slug: organization.slug,
      },
    });
  } catch (auditError) {
    console.warn('write audit event failed (non-blocking):', auditError);
  }

  return NextResponse.json({ organization });
}

export async function PATCH(request: Request) {
  const auth = await requirePermission(PERMISSIONS.ORGANIZATIONS_WRITE);
  if (!auth.ok) {
    return auth.response;
  }
  const user = auth.user;

  const body = await request.json().catch(() => ({}));
  const organizationId = String(body?.organizationId || '').trim();
  if (!organizationId) {
    return NextResponse.json({ error: 'organizationId_required' }, { status: 400 });
  }
  const wantPlanMutation =
    typeof body?.plan === 'string' ||
    body?.plan === null ||
    typeof body?.maxUsers === 'number' ||
    body?.maxUsers === null ||
    typeof body?.maxCredits === 'number' ||
    body?.maxCredits === null;
  if (wantPlanMutation) {
    const canWritePlans = await hasPermission(user.id, PERMISSIONS.PLANS_WRITE);
    if (!canWritePlans) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }
  }

  const nextPlanCode = parsePlanCode(body?.plan);
  if (typeof nextPlanCode === 'string' && nextPlanCode) {
    const plan = await findPlanByCode(nextPlanCode);
    if (!plan) {
      return NextResponse.json({ error: 'invalid_plan_code' }, { status: 400 });
    }
  }

  const updated = await updateOrganizationById(organizationId, {
    name: typeof body?.name === 'string' ? body.name.trim() : undefined,
    slug: typeof body?.slug === 'string' ? body.slug.trim() : undefined,
    logoUrl:
      typeof body?.logoUrl === 'string' || body?.logoUrl === null
        ? body.logoUrl
        : undefined,
    plan:
      typeof nextPlanCode === 'string' || nextPlanCode === null
        ? nextPlanCode
        : undefined,
    maxUsers:
      typeof body?.maxUsers === 'number' || body?.maxUsers === null
        ? body.maxUsers
        : undefined,
    maxCredits:
      typeof body?.maxCredits === 'number' || body?.maxCredits === null
        ? body.maxCredits
        : undefined,
  });

  if (!updated) {
    return NextResponse.json({ error: 'organization_not_found' }, { status: 404 });
  }

  try {
    await createAuditEvent({
      organizationId: updated.id,
      actorUserId: user.id,
      action: 'org.plan.updated',
      resourceType: 'organization',
      resourceId: updated.id,
      metadata: {
        plan: updated.plan,
        maxUsers: updated.maxUsers,
        maxCredits: updated.maxCredits,
      },
    });
  } catch (auditError) {
    console.warn('write audit event failed (non-blocking):', auditError);
  }

  return NextResponse.json({ organization: updated });
}
