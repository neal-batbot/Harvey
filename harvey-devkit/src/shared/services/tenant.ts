import { findUserById } from '@/shared/models/user';
import { isOrgMember } from '@/shared/models/org-member';

export async function hasOrgAccess(userId: string, organizationId: string) {
  const user = await findUserById(userId);
  if (!user) return false;
  if (user.currentOrgId && user.currentOrgId === organizationId) return true;
  return await isOrgMember(userId, organizationId);
}
