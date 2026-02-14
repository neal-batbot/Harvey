import { NextResponse } from 'next/server';

import { PERMISSIONS } from '@/core/rbac';
import { getAuditEvents } from '@/shared/models/audit';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

async function requireAuditReadPermission() {
  const user = await resolveApiUser();
  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    };
  }

  const allowed = await hasPermission(user.id, PERMISSIONS.AUDIT_READ);
  if (!allowed) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'forbidden' }, { status: 403 }),
    };
  }

  return { ok: true as const };
}

function parseBoundedNumber(value: string | null, fallback: number): number {
  const parsed = parseInt(value || String(fallback), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

export async function GET(request: Request) {
  const auth = await requireAuditReadPermission();
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const organizationId = (url.searchParams.get('organizationId') || '').trim();
  const actorUserId = (url.searchParams.get('actorUserId') || '').trim();
  const action = (url.searchParams.get('action') || '').trim();
  const page = Math.max(1, parseBoundedNumber(url.searchParams.get('page'), 1));
  const limit = Math.min(
    100,
    Math.max(1, parseBoundedNumber(url.searchParams.get('limit'), 20))
  );

  try {
    const result = await getAuditEvents({
      organizationId: organizationId || undefined,
      actorUserId: actorUserId || undefined,
      action: action || undefined,
      page,
      limit,
    });

    return NextResponse.json(result);
  } catch (error) {
    // Keep read path non-blocking before DB migration is applied.
    console.warn('read audit events failed (non-blocking):', error);
    return NextResponse.json({
      records: [],
      total: 0,
      page,
      limit,
    });
  }
}
