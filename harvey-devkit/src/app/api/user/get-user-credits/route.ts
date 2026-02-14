import { respData, respErr } from '@/shared/lib/resp';
import { getRemainingCredits } from '@/shared/models/credit';
import { findUserById } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';
import {
  readOrganizationIdFromRequest,
  resolveOrganizationContext,
} from '@/shared/services/tenant';

export async function POST(req: Request) {
  try {
    const user = await resolveApiUser();
    if (!user) {
      return respErr('no auth, please sign in');
    }
    const dbUser = await findUserById(user.id);

    const body = await req.json().catch(() => ({}));
    const context = await resolveOrganizationContext({
      userId: user.id,
      fallbackOrgId: dbUser?.currentOrgId,
      requestedOrgId:
        (typeof body?.organizationId === 'string'
          ? body.organizationId
          : null) || readOrganizationIdFromRequest(req),
    });
    if (!context.ok) {
      return respErr(context.error, { status: context.status });
    }

    const credits = await getRemainingCredits(user.id, context.organizationId);

    return respData({
      remainingCredits: credits,
      organizationId: context.organizationId,
    });
  } catch (e) {
    console.log('get user credits failed:', e);
    return respErr('get user credits failed');
  }
}
