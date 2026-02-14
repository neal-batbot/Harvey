import { findUserById } from '@/shared/models/user';
import { isOrgMember } from '@/shared/models/org-member';

export async function hasOrgAccess(userId: string, organizationId: string) {
  const user = await findUserById(userId);
  if (!user) return false;
  if (user.currentOrgId && user.currentOrgId === organizationId) return true;
  return await isOrgMember(userId, organizationId);
}

export function readOrganizationIdFromRequest(req: Request): string | null {
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get('organizationId');
  if (fromQuery && fromQuery.trim()) return fromQuery.trim();
  return null;
}

export async function resolveOrganizationContext({
  userId,
  fallbackOrgId,
  requestedOrgId,
}: {
  userId: string;
  fallbackOrgId?: string | null;
  requestedOrgId?: string | null;
}) {
  const organizationId =
    requestedOrgId?.trim() || fallbackOrgId?.trim() || null;

  if (!organizationId) {
    return {
      ok: false as const,
      status: 400,
      error: 'organizationId is required',
    };
  }

  const allowed = await hasOrgAccess(userId, organizationId);
  if (!allowed) {
    return {
      ok: false as const,
      status: 403,
      error: 'you are not a member of this organization',
    };
  }

  return {
    ok: true as const,
    organizationId,
  };
}
