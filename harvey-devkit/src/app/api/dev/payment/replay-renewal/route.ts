import { and, count, eq, inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';

import { db } from '@/core/db';
import { credit, order } from '@/config/db/schema';
import { PERMISSIONS } from '@/core/rbac';
import { PaymentStatus } from '@/extensions/payment/types';
import { getSnowId, getUuid } from '@/shared/lib/hash';
import {
  SubscriptionStatus,
  createSubscription,
  findSubscriptionByProviderSubscriptionId,
} from '@/shared/models/subscription';
import { findUserById } from '@/shared/models/user';
import { resolveApiUser } from '@/shared/services/auth';
import { handleSubscriptionRenewal } from '@/shared/services/payment';
import { hasPermission } from '@/shared/services/rbac';

export const runtime = 'nodejs';

async function countOrdersByTransaction(
  provider: string,
  transactionId: string
): Promise<number> {
  const [row] = await db()
    .select({ count: count() })
    .from(order)
    .where(
      and(eq(order.transactionId, transactionId), eq(order.paymentProvider, provider))
    );
  return Number(row?.count || 0);
}

async function listOrderNosByTransaction(
  provider: string,
  transactionId: string
): Promise<string[]> {
  const rows = await db()
    .select({ orderNo: order.orderNo })
    .from(order)
    .where(
      and(eq(order.transactionId, transactionId), eq(order.paymentProvider, provider))
    );
  return rows.map((item) => item.orderNo);
}

async function countCreditsByOrderNos(orderNos: string[]): Promise<number> {
  if (orderNos.length === 0) {
    return 0;
  }
  const [row] = await db()
    .select({ count: count() })
    .from(credit)
    .where(inArray(credit.orderNo, orderNos));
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
  const provider = String(body?.provider || 'stripe').trim().toLowerCase();
  const providerSubscriptionId = String(
    body?.providerSubscriptionId || `dev-sub-${userId}`
  ).trim();
  const transactionId = String(
    body?.transactionId || `dev-renew-txn-${Date.now()}`
  ).trim();
  const organizationId =
    typeof body?.organizationId === 'string' ? body.organizationId.trim() : null;
  const amount =
    typeof body?.amount === 'number' && body.amount > 0
      ? Math.floor(body.amount)
      : 100;
  const creditsAmount =
    typeof body?.creditsAmount === 'number' && body.creditsAmount > 0
      ? Math.floor(body.creditsAmount)
      : 11;

  const user = await findUserById(userId);
  if (!user) {
    return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
  }

  let subscription = await findSubscriptionByProviderSubscriptionId({
    provider,
    subscriptionId: providerSubscriptionId,
  });

  if (!subscription) {
    subscription = await createSubscription({
      id: getUuid(),
      subscriptionNo: getSnowId(),
      userId: user.id,
      organizationId,
      userEmail: user.email,
      status: SubscriptionStatus.ACTIVE,
      paymentProvider: provider,
      subscriptionId: providerSubscriptionId,
      productId: 'dev-subscription-plan',
      description: 'Dev subscription for replay renewal',
      amount,
      currency: 'usd',
      interval: 'month',
      intervalCount: 1,
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
      planName: 'pro',
      productName: 'Pro Monthly',
      creditsAmount,
      creditsValidDays: 30,
      paymentProductId: 'dev-product-pro-monthly',
    });
  }

  const orderCountBefore = await countOrdersByTransaction(provider, transactionId);
  const beforeOrderNos = await listOrderNosByTransaction(provider, transactionId);
  const creditCountBefore = await countCreditsByOrderNos(beforeOrderNos);

  const now = new Date();
  const periodStart = new Date(now);
  const periodEnd = new Date(now.getTime() + 30 * 24 * 3600 * 1000);
  const session = {
    provider,
    paymentStatus: PaymentStatus.SUCCESS,
    subscriptionId: subscription.subscriptionId,
    subscriptionInfo: {
      subscriptionId: subscription.subscriptionId,
      amount: subscription.amount || amount,
      currency: subscription.currency || 'usd',
      interval: 'month',
      intervalCount: 1,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
    },
    paymentInfo: {
      paymentAmount: amount,
      paymentCurrency: 'usd',
      paymentEmail: user.email,
      transactionId,
      paidAt: now,
    },
    paymentResult: {
      provider,
      event: 'payment.success',
      replay: true,
      transactionId,
    },
    subscriptionResult: {
      replay: true,
    },
  };

  await handleSubscriptionRenewal({ subscription, session });
  const subscriptionAfterFirst =
    (await findSubscriptionByProviderSubscriptionId({
      provider,
      subscriptionId: providerSubscriptionId,
    })) || subscription;
  await handleSubscriptionRenewal({ subscription: subscriptionAfterFirst, session });

  const orderCountAfter = await countOrdersByTransaction(provider, transactionId);
  const afterOrderNos = await listOrderNosByTransaction(provider, transactionId);
  const creditCountAfter = await countCreditsByOrderNos(afterOrderNos);

  const deltaOrders = orderCountAfter - orderCountBefore;
  const deltaCredits = creditCountAfter - creditCountBefore;

  return NextResponse.json({
    provider,
    providerSubscriptionId,
    transactionId,
    orderCountBefore,
    orderCountAfter,
    creditCountBefore,
    creditCountAfter,
    deltaOrders,
    deltaCredits,
    idempotent: deltaOrders === 1 && deltaCredits === 1,
  });
}
