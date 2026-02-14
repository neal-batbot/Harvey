import { respData, respErr } from '@/shared/lib/resp';
import { getCredits, getCreditsCount } from '@/shared/models/credit';
import { findUserById } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';
import {
  readOrganizationIdFromRequest,
  resolveOrganizationContext,
} from '@/shared/services/tenant';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const user = await resolveApiUser();
    if (!user) {
      return respErr('no auth, please sign in', { status: 401 });
    }
    const dbUser = await findUserById(user.id);

    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '20')));
    const context = await resolveOrganizationContext({
      userId: user.id,
      fallbackOrgId: dbUser?.currentOrgId,
      requestedOrgId: readOrganizationIdFromRequest(req),
    });
    if (!context.ok) {
      return respErr(context.error, { status: context.status });
    }

    // Use existing getCredits function with pagination
    const records = await getCredits({
      userId: user.id,
      organizationId: context.organizationId,
      page,
      limit,
    });

    const total = await getCreditsCount({
      userId: user.id,
      organizationId: context.organizationId,
    });

    return respData({
      records: records.map((r) => ({
        id: r.id,
        transactionType: r.transactionType,
        transactionScene: r.transactionScene,
        organizationId: r.organizationId,
        credits: r.credits,
        remainingCredits: r.remainingCredits,
        description: r.description,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        metadata: r.metadata,
      })),
      total,
      page,
      limit,
      organizationId: context.organizationId,
    });
  } catch (e) {
    console.error('get credits history failed:', e);
    return respErr('get credits history failed');
  }
}
