import { eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { user } from '@/config/db/schema';
import { respData, respErr } from '@/shared/lib/resp';
import { createAuditEvent } from '@/shared/models/audit';
import { resolveApiUser } from '@/shared/services/auth';
import { isOrgMember } from '@/shared/models/org-member';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const currentUser = await resolveApiUser();
    if (!currentUser) {
      return respErr('no auth, please sign in', { status: 401 });
    }

    const body = await req.json();
    const { organizationId } = body;

    if (!organizationId || typeof organizationId !== 'string') {
      return respErr('organizationId is required');
    }

    // Verify user is a member of this organization
    const isMember = await isOrgMember(currentUser.id, organizationId);
    if (!isMember) {
      return respErr('you are not a member of this organization', {
        status: 403,
      });
    }

    // Update user's currentOrgId
    const [updated] = await db()
      .update(user)
      .set({ currentOrgId: organizationId })
      .where(eq(user.id, currentUser.id))
      .returning();

    try {
      await createAuditEvent({
        organizationId,
        actorUserId: currentUser.id,
        action: 'organization.switch',
        resourceType: 'organization',
        resourceId: organizationId,
        metadata: { currentOrgId: updated.currentOrgId },
      });
    } catch (auditError) {
      console.warn('write audit event failed (non-blocking):', auditError);
    }

    return respData({
      currentOrgId: updated.currentOrgId,
    });
  } catch (e) {
    console.error('switch organization failed:', e);
    return respErr('switch organization failed');
  }
}
