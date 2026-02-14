import { NextResponse } from 'next/server';

import { findUserById } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';
import {
  readOrganizationIdFromRequest,
  resolveOrganizationContext,
} from '@/shared/services/tenant';
import { getOrganizationEntitlements } from '@/shared/services/entitlements';

export const runtime = 'nodejs';

async function resolveAuthorizedOrganizationId(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    };
  }

  const dbUser = await findUserById(user.id);
  const context = await resolveOrganizationContext({
    userId: user.id,
    fallbackOrgId: dbUser?.currentOrgId,
    requestedOrgId: readOrganizationIdFromRequest(request),
  });
  if (!context.ok) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: context.error }, { status: context.status }),
    };
  }

  return { ok: true as const, organizationId: context.organizationId };
}

export async function GET(request: Request) {
  const auth = await resolveAuthorizedOrganizationId(request);
  if (!auth.ok) {
    return auth.response;
  }

  const entitlements = await getOrganizationEntitlements(auth.organizationId);
  if (!entitlements) {
    return NextResponse.json({ error: 'organization_not_found' }, { status: 404 });
  }

  return NextResponse.json(entitlements);
}
