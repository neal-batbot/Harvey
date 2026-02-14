import { respData, respErr } from '@/shared/lib/resp';
import { getCredits, getCreditsCount } from '@/shared/models/credit';
import { resolveApiUser } from '@/shared/services/auth';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const user = await resolveApiUser();
    if (!user) {
      return respErr('no auth, please sign in', { status: 401 });
    }

    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '20')));

    // Use existing getCredits function with pagination
    const records = await getCredits({
      userId: user.id,
      page,
      limit,
    });

    const total = await getCreditsCount({
      userId: user.id,
    });

    return respData({
      records: records.map((r) => ({
        id: r.id,
        transactionType: r.transactionType,
        transactionScene: r.transactionScene,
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
    });
  } catch (e) {
    console.error('get credits history failed:', e);
    return respErr('get credits history failed');
  }
}
