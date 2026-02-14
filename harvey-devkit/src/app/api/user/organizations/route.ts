import { eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { organization, orgMember } from '@/config/db/schema';
import { respData, respErr } from '@/shared/lib/resp';
import { findUserById } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const user = await resolveApiUser();
    if (!user) {
      return respErr('no auth, please sign in', { status: 401 });
    }
    const dbUser = await findUserById(user.id);
    const currentOrgId = dbUser?.currentOrgId || null;

    // Query org_member JOIN organization to get all orgs the user belongs to
    const memberships = await db()
      .select({
        orgId: organization.id,
        orgName: organization.name,
        orgSlug: organization.slug,
        orgLogoUrl: organization.logoUrl,
        orgPlan: organization.plan,
        orgMaxUsers: organization.maxUsers,
        orgMaxCredits: organization.maxCredits,
        role: orgMember.role,
      })
      .from(orgMember)
      .innerJoin(organization, eq(orgMember.organizationId, organization.id))
      .where(eq(orgMember.userId, user.id));

    const organizations = memberships.map((m) => ({
      id: m.orgId,
      name: m.orgName,
      slug: m.orgSlug,
      logoUrl: m.orgLogoUrl,
      plan: m.orgPlan,
      maxUsers: m.orgMaxUsers,
      maxCredits: m.orgMaxCredits,
      role: m.role,
      isCurrent: m.orgId === currentOrgId,
    }));

    return respData({ organizations });
  } catch (e) {
    console.error('get user organizations failed:', e);
    return respErr('get user organizations failed');
  }
}
