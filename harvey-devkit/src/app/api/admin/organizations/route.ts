import { NextResponse } from 'next/server';

import { PERMISSIONS } from '@/core/rbac';
import { createOrganization, getOrganizations } from '@/shared/models/organization';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

export async function GET() {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const allowed = await hasPermission(user.id, PERMISSIONS.ADMIN_ACCESS);
  if (!allowed) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const organizations = await getOrganizations();
  return NextResponse.json({ organizations });
}

export async function POST(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const allowed = await hasPermission(user.id, PERMISSIONS.ADMIN_ACCESS);
  if (!allowed) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const name = String(body?.name || '').trim();
  const slug = String(body?.slug || '').trim();
  if (!name || !slug) {
    return NextResponse.json({ error: 'name_and_slug_required' }, { status: 400 });
  }

  const organization = await createOrganization({
    name,
    slug,
    logoUrl: body?.logoUrl ?? null,
    plan: body?.plan ?? null,
    maxUsers: body?.maxUsers ?? null,
    maxCredits: body?.maxCredits ?? null,
  });

  return NextResponse.json({ organization });
}
