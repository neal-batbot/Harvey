import { and, count, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';

import { db } from '@/core/db';
import { credit } from '@/config/db/schema';
import { PERMISSIONS } from '@/core/rbac';
import { getUuid, getSnowId } from '@/shared/lib/hash';
import { CreditStatus, CreditTransactionScene, CreditTransactionType } from '@/shared/models/credit';
import {
  createOrder,
  findOrderByOrderNo,
  OrderStatus,
  updateOrderInTransaction,
} from '@/shared/models/order';
import { findUserById } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

function buildReplayUpdateOrder(input: {
  provider: string;
  event: string;
  orderNo: string;
  amount: number;
  currency: string;
  email: string;
}) {
  return {
    status: OrderStatus.PAID,
    paymentResult: JSON.stringify({
      provider: input.provider,
      event: input.event,
      simulated: true,
      orderNo: input.orderNo,
    }),
    paymentAmount: input.amount,
    paymentCurrency: input.currency,
    paymentEmail: input.email,
    paidAt: new Date(),
    transactionId: `dev-txn-${getSnowId()}`,
  };
}

function buildReplayGrantCredit(input: {
  userId: string;
  organizationId: string | null;
  email: string;
  orderNo: string;
  creditsAmount: number;
  description: string;
}) {
  return {
    id: getUuid(),
    userId: input.userId,
    organizationId: input.organizationId,
    userEmail: input.email,
    orderNo: input.orderNo,
    transactionNo: getSnowId(),
    transactionType: CreditTransactionType.GRANT,
    transactionScene: CreditTransactionScene.PAYMENT,
    credits: input.creditsAmount,
    remainingCredits: input.creditsAmount,
    description: input.description,
    status: CreditStatus.ACTIVE,
    expiresAt: null,
  };
}

async function countGrantCreditsByOrderNo(orderNo: string): Promise<number> {
  const [row] = await db()
    .select({ count: count() })
    .from(credit)
    .where(and(eq(credit.orderNo, orderNo), eq(credit.transactionType, 'grant')));
  return Number(row?.count || 0);
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'forbidden_in_production' }, { status: 403 });
  }

  const actor = await resolveApiUser();
  if (!actor) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const allowed = await hasPermission(actor.id, PERMISSIONS.CREDITS_WRITE);
  if (!allowed) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const userId = String(body?.userId || actor.id).trim();
  const organizationId =
    typeof body?.organizationId === 'string' ? body.organizationId.trim() : null;
  const provider = String(body?.provider || 'stripe').trim().toLowerCase();
  const orderNo = String(body?.orderNo || `dev-order-${Date.now()}`).trim();
  const creditsAmount =
    typeof body?.creditsAmount === 'number' && body.creditsAmount > 0
      ? Math.floor(body.creditsAmount)
      : 7;
  const amount =
    typeof body?.amount === 'number' && body.amount > 0
      ? Math.floor(body.amount)
      : 100;
  const currency = String(body?.currency || 'usd').trim().toLowerCase();

  const user = await findUserById(userId);
  if (!user) {
    return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
  }

  let order = await findOrderByOrderNo(orderNo);
  if (!order) {
    order = await createOrder({
      id: getUuid(),
      orderNo,
      userId: user.id,
      organizationId: organizationId || null,
      userEmail: user.email,
      status: OrderStatus.CREATED,
      amount,
      currency,
      paymentProvider: provider,
      paymentType: 'one-time',
      paymentInterval: 'one-time',
      checkoutInfo: JSON.stringify({
        source: 'dev-replay',
        orderNo,
      }),
      creditsAmount,
      creditsValidDays: 30,
      productId: 'dev-credits-pack',
      productName: 'Dev Credits Pack',
      description: 'Dev replay checkout order',
    });
  }

  const beforeGrantCount = await countGrantCreditsByOrderNo(orderNo);
  const updateOrder = buildReplayUpdateOrder({
    provider,
    event: 'checkout.success',
    orderNo,
    amount,
    currency,
    email: user.email,
  });

  await updateOrderInTransaction({
    orderNo,
    updateOrder,
    newCredit: buildReplayGrantCredit({
      userId: user.id,
      organizationId: organizationId || null,
      email: user.email,
      orderNo,
      creditsAmount,
      description: 'dev replay grant credit',
    }),
  });

  await updateOrderInTransaction({
    orderNo,
    updateOrder: {
      ...updateOrder,
      paymentResult: JSON.stringify({
        provider,
        event: 'checkout.success.replay',
        simulated: true,
        orderNo,
      }),
    },
    newCredit: buildReplayGrantCredit({
      userId: user.id,
      organizationId: organizationId || null,
      email: user.email,
      orderNo,
      creditsAmount,
      description: 'dev replay grant credit duplicate',
    }),
  });
  const afterGrantCount = await countGrantCreditsByOrderNo(orderNo);
  const deltaGrantCount = afterGrantCount - beforeGrantCount;

  return NextResponse.json({
    orderNo,
    provider,
    userId: user.id,
    organizationId: organizationId || null,
    beforeGrantCount,
    afterGrantCount,
    deltaGrantCount,
    expectedDelta: 1,
    idempotent: deltaGrantCount === 1,
  });
}
