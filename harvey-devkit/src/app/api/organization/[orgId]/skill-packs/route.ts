import { NextResponse } from 'next/server';

import { getSkillPacksByOrganization } from '@/shared/models/skill-pack';
import { resolveApiUser } from '@/shared/services/auth';
import { hasOrgAccess } from '@/shared/services/tenant';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  { params }: { params: { orgId: string } }
) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const orgId = params.orgId;
  if (!orgId) {
    return NextResponse.json({ error: 'org_id_required' }, { status: 400 });
  }

  const allowed = await hasOrgAccess(user.id, orgId);
  if (!allowed) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const packs = await getSkillPacksByOrganization(orgId);
  return NextResponse.json({ packs });
}
