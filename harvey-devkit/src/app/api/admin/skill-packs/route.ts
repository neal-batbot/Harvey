import { NextResponse } from 'next/server';

import { PERMISSIONS } from '@/core/rbac';
import {
  createSkillPack,
  createSkillPackItem,
  getSkillPacksByOrganization,
} from '@/shared/models/skill-pack';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const allowed = await hasPermission(user.id, PERMISSIONS.SKILL_PACKS_READ);
  if (!allowed) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const url = new URL(request.url);
  const organizationId = url.searchParams.get('organizationId');
  if (!organizationId) {
    return NextResponse.json({ error: 'organization_id_required' }, { status: 400 });
  }

  const packs = await getSkillPacksByOrganization(organizationId);
  return NextResponse.json({ packs });
}

export async function POST(request: Request) {
  const user = await resolveApiUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const allowed = await hasPermission(user.id, PERMISSIONS.SKILL_PACKS_WRITE);
  if (!allowed) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const organizationId = String(body?.organizationId || '').trim();
  const name = String(body?.name || '').trim();
  if (!organizationId || !name) {
    return NextResponse.json({ error: 'organization_and_name_required' }, { status: 400 });
  }

  const pack = await createSkillPack({
    organizationId,
    name,
    description: body?.description ?? null,
  });

  const items = Array.isArray(body?.items) ? body.items : [];
  const createdItems = [];
  for (const item of items) {
    if (!item?.type || !item?.name || !item?.content) {
      continue;
    }
    createdItems.push(
      await createSkillPackItem({
        skillPackId: pack.id,
        type: String(item.type),
        name: String(item.name),
        content: String(item.content),
        sortOrder: Number(item.sortOrder) || 0,
      })
    );
  }

  return NextResponse.json({ pack, items: createdItems });
}
