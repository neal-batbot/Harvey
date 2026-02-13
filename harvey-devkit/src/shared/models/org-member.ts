import { and, eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { orgMember } from '@/config/db/schema';

export async function isOrgMember(userId: string, organizationId: string) {
  const [result] = await db()
    .select()
    .from(orgMember)
    .where(
      and(
        eq(orgMember.userId, userId),
        eq(orgMember.organizationId, organizationId)
      )
    )
    .limit(1);
  return !!result;
}
