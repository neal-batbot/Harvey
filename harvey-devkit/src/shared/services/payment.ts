import {
  CreemProvider,
  PaymentManager,
  PayPalProvider,
  StripeProvider,
} from '@/extensions/payment';
import {
  PaymentSession,
  PaymentStatus,
  PaymentType,
} from '@/extensions/payment/types';
import { getSnowId, getUuid } from '@/shared/lib/hash';
import { Configs, getAllConfigs } from '@/shared/models/config';

import {
  calculateCreditExpirationTime,
  CreditStatus,
  CreditTransactionScene,
  CreditTransactionType,
  NewCredit,
} from '../models/credit';
import {
  NewOrder,
  Order,
  OrderStatus,
  UpdateOrder,
  updateOrderByOrderNo,
  updateOrderInTransaction,
  updateSubscriptionInTransaction,
} from '../models/order';
import {
  NewSubscription,
  Subscription,
  SubscriptionStatus,
  UpdateSubscription,
  updateSubscriptionBySubscriptionNo,
} from '../models/subscription';

/**
 * get payment service with configs
 */
export function getPaymentServiceWithConfigs(configs: Configs) {
  const paymentManager = new PaymentManager();

  const defaultProvider = configs.default_payment_provider;

  // add stripe provider
  if (configs.stripe_enabled === 'true') {
    let allowedPaymentMethods = configs.stripe_payment_methods || [];
    if (typeof allowedPaymentMethods === 'string') {
      try {
        allowedPaymentMethods = JSON.parse(allowedPaymentMethods);
      } catch (e) {
        console.error('parse stripe payment methods error', e);
        allowedPaymentMethods = [];
      }
    }
    paymentManager.addProvider(
      new StripeProvider({
        secretKey: configs.stripe_secret_key,
        publishableKey: configs.stripe_publishable_key,
        signingSecret: configs.stripe_signing_secret,
        allowedPaymentMethods: allowedPaymentMethods as string[],
        allowPromotionCodes: configs.stripe_allow_promotion_codes === 'true',
      }),
      defaultProvider === 'stripe'
    );
  }

  // add creem provider
  if (configs.creem_enabled === 'true') {
    paymentManager.addProvider(
      new CreemProvider({
        apiKey: configs.creem_api_key,
        environment:
          configs.creem_environment === 'production' ? 'production' : 'sandbox',
        signingSecret: configs.creem_signing_secret,
      }),
      defaultProvider === 'creem'
    );
  }

  // add paypal provider
  if (configs.paypal_enabled === 'true') {
    paymentManager.addProvider(
      new PayPalProvider({
        clientId: configs.paypal_client_id,
        clientSecret: configs.paypal_client_secret,
        environment:
          configs.paypal_environment === 'production'
            ? 'production'
            : 'sandbox',
      }),
      defaultProvider === 'paypal'
    );
  }

  return paymentManager;
}

/**
 * global payment service
 */
let paymentService: PaymentManager | null = null;

/**
 * get payment service instance
 */
export async function getPaymentService(
  configs?: Configs
): Promise<PaymentManager> {
  if (!configs) {
    configs = await getAllConfigs();
  }
  paymentService = getPaymentServiceWithConfigs(configs);

  return paymentService;
}

function ensureSubscriptionSession(
  order: Order,
  session: PaymentSession
): void {
  if (order.paymentType !== PaymentType.SUBSCRIPTION) {
    return;
  }

  if (!session.subscriptionId || !session.subscriptionInfo) {
    throw new Error('subscription id or subscription info not found');
  }
}

function buildPaidOrderUpdate(
  session: PaymentSession,
  resetSubscriptionNo: boolean
): UpdateOrder {
  const updateOrder: UpdateOrder = {
    status: OrderStatus.PAID,
    paymentResult: JSON.stringify(session.paymentResult),
    paymentAmount: session.paymentInfo?.paymentAmount,
    paymentCurrency: session.paymentInfo?.paymentCurrency,
    discountAmount: session.paymentInfo?.discountAmount,
    discountCurrency: session.paymentInfo?.discountCurrency,
    discountCode: session.paymentInfo?.discountCode,
    paymentEmail: session.paymentInfo?.paymentEmail,
    paymentUserName: session.paymentInfo?.paymentUserName,
    paymentUserId: session.paymentInfo?.paymentUserId,
    paidAt: session.paymentInfo?.paidAt,
    invoiceId: session.paymentInfo?.invoiceId,
    invoiceUrl: session.paymentInfo?.invoiceUrl,
    transactionId: session.paymentInfo?.transactionId,
  };

  if (resetSubscriptionNo) {
    updateOrder.subscriptionNo = '';
  }

  return updateOrder;
}

function buildSubscriptionOnFirstPayment(
  order: Order,
  session: PaymentSession,
  useSessionStatus: boolean,
  defaultDescription: string | undefined
): NewSubscription | undefined {
  const subscriptionInfo = session.subscriptionInfo;
  if (!subscriptionInfo) {
    return undefined;
  }

  return {
    id: getUuid(),
    subscriptionNo: getSnowId(),
    userId: order.userId,
    organizationId: order.organizationId,
    userEmail: order.paymentEmail || order.userEmail,
    status: useSessionStatus
      ? subscriptionInfo.status || SubscriptionStatus.ACTIVE
      : SubscriptionStatus.ACTIVE,
    paymentProvider: order.paymentProvider,
    subscriptionId: subscriptionInfo.subscriptionId,
    subscriptionResult: JSON.stringify(session.subscriptionResult),
    productId: order.productId,
    description: subscriptionInfo.description || defaultDescription,
    amount: subscriptionInfo.amount,
    currency: subscriptionInfo.currency,
    interval: subscriptionInfo.interval,
    intervalCount: subscriptionInfo.intervalCount,
    trialPeriodDays: subscriptionInfo.trialPeriodDays,
    currentPeriodStart: subscriptionInfo.currentPeriodStart,
    currentPeriodEnd: subscriptionInfo.currentPeriodEnd,
    billingUrl: subscriptionInfo.billingUrl,
    planName: order.planName || order.productName,
    productName: order.productName,
    creditsAmount: order.creditsAmount,
    creditsValidDays: order.creditsValidDays,
    paymentProductId: order.paymentProductId,
    paymentUserId: session.paymentInfo?.paymentUserId,
  };
}

function buildOrderGrantCredit(
  order: Order,
  subscriptionNo: string | undefined,
  currentPeriodEnd?: Date
): NewCredit | undefined {
  if (!order.creditsAmount || order.creditsAmount <= 0) {
    return undefined;
  }

  const credits = order.creditsAmount;
  const expiresAt = calculateCreditExpirationTime({
    creditsValidDays: order.creditsValidDays || 0,
    currentPeriodEnd,
  });

  return {
    id: getUuid(),
    userId: order.userId,
    organizationId: order.organizationId,
    userEmail: order.userEmail,
    orderNo: order.orderNo,
    subscriptionNo,
    transactionNo: getSnowId(),
    transactionType: CreditTransactionType.GRANT,
    transactionScene:
      order.paymentType === PaymentType.SUBSCRIPTION
        ? CreditTransactionScene.SUBSCRIPTION
        : CreditTransactionScene.PAYMENT,
    credits,
    remainingCredits: credits,
    description: 'Grant credit',
    expiresAt,
    status: CreditStatus.ACTIVE,
  };
}

async function handleSuccessfulOrderPayment({
  order,
  session,
  useSessionSubscriptionStatus,
  resetSubscriptionNo,
  defaultSubscriptionDescription,
}: {
  order: Order;
  session: PaymentSession;
  useSessionSubscriptionStatus: boolean;
  resetSubscriptionNo: boolean;
  defaultSubscriptionDescription: string | undefined;
}): Promise<void> {
  const orderNo = order.orderNo;
  if (!orderNo) {
    throw new Error('invalid order');
  }

  ensureSubscriptionSession(order, session);

  if (
    order.status === OrderStatus.PAID &&
    session.paymentStatus === PaymentStatus.SUCCESS
  ) {
    return;
  }

  const updateOrder = buildPaidOrderUpdate(session, resetSubscriptionNo);
  const newSubscription = buildSubscriptionOnFirstPayment(
    order,
    session,
    useSessionSubscriptionStatus,
    defaultSubscriptionDescription
  );
  if (newSubscription) {
    updateOrder.subscriptionId = session.subscriptionId;
    updateOrder.subscriptionResult = JSON.stringify(session.subscriptionResult);
    if (resetSubscriptionNo) {
      updateOrder.subscriptionNo = newSubscription.subscriptionNo;
    }
  }

  const newCredit = buildOrderGrantCredit(
    order,
    newSubscription?.subscriptionNo,
    session.subscriptionInfo?.currentPeriodEnd
  );

  await updateOrderInTransaction({
    orderNo,
    updateOrder,
    newSubscription,
    newCredit,
  });
}

/**
 * handle checkout success
 */
export async function handleCheckoutSuccess({
  order,
  session,
}: {
  order: Order; // checkout order
  session: PaymentSession; // payment session
}) {
  if (session.paymentStatus === PaymentStatus.SUCCESS) {
    await handleSuccessfulOrderPayment({
      order,
      session,
      useSessionSubscriptionStatus: true,
      resetSubscriptionNo: true,
      defaultSubscriptionDescription: 'Subscription Created',
    });
    return;
  }

  const orderNo = order.orderNo;
  if (!orderNo) {
    throw new Error('invalid order');
  }

  if (
    session.paymentStatus === PaymentStatus.FAILED ||
    session.paymentStatus === PaymentStatus.CANCELED
  ) {
    // update order status to be failed
    await updateOrderByOrderNo(orderNo, {
      status: OrderStatus.FAILED,
      paymentResult: JSON.stringify(session.paymentResult),
    });
    return;
  }

  if (session.paymentStatus === PaymentStatus.PROCESSING) {
    // update order payment result
    await updateOrderByOrderNo(orderNo, {
      paymentResult: JSON.stringify(session.paymentResult),
    });
    return;
  }

  throw new Error('unknown payment status');
}

/**
 * handle payment success
 */
export async function handlePaymentSuccess({
  order,
  session,
}: {
  order: Order; // checkout order
  session: PaymentSession; // payment session
}) {
  if (session.paymentStatus === PaymentStatus.SUCCESS) {
    await handleSuccessfulOrderPayment({
      order,
      session,
      useSessionSubscriptionStatus: false,
      resetSubscriptionNo: false,
      defaultSubscriptionDescription: undefined,
    });
    return;
  }

  throw new Error('unknown payment status');
}

export async function handleSubscriptionRenewal({
  subscription,
  session,
}: {
  subscription: Subscription; // subscription
  session: PaymentSession; // payment session
}) {
  const subscriptionNo = subscription.subscriptionNo;
  if (!subscriptionNo || !subscription.amount || !subscription.currency) {
    throw new Error('invalid subscription');
  }

  if (!session.subscriptionId || !session.subscriptionInfo) {
    throw new Error('invalid payment session');
  }
  if (session.subscriptionId !== subscription.subscriptionId) {
    throw new Error('subscription id mismatch');
  }

  const subscriptionInfo = session.subscriptionInfo;
  if (
    !subscriptionInfo ||
    !subscriptionInfo.currentPeriodStart ||
    !subscriptionInfo.currentPeriodEnd
  ) {
    throw new Error('invalid subscription info');
  }

  // payment success
  if (session.paymentStatus === PaymentStatus.SUCCESS) {
    // update subscription period
    const updateSubscription: UpdateSubscription = {
      currentPeriodStart: subscriptionInfo.currentPeriodStart,
      currentPeriodEnd: subscriptionInfo.currentPeriodEnd,
    };

    const orderNo = getSnowId();
    const currentTime = new Date();

    // renewal order
    const order: NewOrder = {
      id: getUuid(),
      orderNo: orderNo,
      userId: subscription.userId,
      organizationId: subscription.organizationId,
      userEmail: subscription.userEmail,
      status: OrderStatus.PAID,
      amount: subscription.amount,
      currency: subscription.currency,
      productId: subscription.productId,
      paymentType: PaymentType.RENEW,
      paymentInterval: subscription.interval,
      paymentProvider: session.provider || subscription.paymentProvider,
      checkoutInfo: '',
      createdAt: currentTime,
      productName: subscription.productName,
      description: 'Subscription Renewal',
      callbackUrl: '',
      creditsAmount: subscription.creditsAmount,
      creditsValidDays: subscription.creditsValidDays,
      planName: subscription.planName || '',
      paymentProductId: subscription.paymentProductId,
      paymentResult: JSON.stringify(session.paymentResult),
      paymentAmount: session.paymentInfo?.paymentAmount,
      paymentCurrency: session.paymentInfo?.paymentCurrency,
      discountAmount: session.paymentInfo?.discountAmount,
      discountCurrency: session.paymentInfo?.discountCurrency,
      discountCode: session.paymentInfo?.discountCode,
      paymentEmail: session.paymentInfo?.paymentEmail,
      paymentUserId: session.paymentInfo?.paymentUserId,
      paidAt: session.paymentInfo?.paidAt,
      invoiceId: session.paymentInfo?.invoiceId,
      invoiceUrl: session.paymentInfo?.invoiceUrl,
      subscriptionNo: subscription.subscriptionNo,
      transactionId: session.paymentInfo?.transactionId,
      paymentUserName: session.paymentInfo?.paymentUserName,
      subscriptionId: session.subscriptionId,
      subscriptionResult: JSON.stringify(session.subscriptionResult),
    };

    // grant credit for renewal order
    let newCredit: NewCredit | undefined = undefined;
    if (order.creditsAmount && order.creditsAmount > 0) {
      const credits = order.creditsAmount;
      const expiresAt = calculateCreditExpirationTime({
        creditsValidDays: order.creditsValidDays || 0,
        currentPeriodEnd: subscriptionInfo?.currentPeriodEnd,
      });

      newCredit = {
        id: getUuid(),
        userId: order.userId,
        organizationId: order.organizationId,
        userEmail: order.userEmail,
        orderNo: order.orderNo,
        subscriptionNo: subscription.subscriptionNo,
        transactionNo: getSnowId(),
        transactionType: CreditTransactionType.GRANT,
        transactionScene:
          order.paymentType === PaymentType.SUBSCRIPTION
            ? CreditTransactionScene.SUBSCRIPTION
            : CreditTransactionScene.PAYMENT,
        credits,
        remainingCredits: credits,
        description: 'Grant credit',
        expiresAt,
        status: CreditStatus.ACTIVE,
      };
    }

    await updateSubscriptionInTransaction({
      subscriptionNo,
      updateSubscription,
      newOrder: order,
      newCredit,
    });
  } else {
    throw new Error('unknown payment status');
  }
}

export async function handleSubscriptionUpdated({
  subscription,
  session,
}: {
  subscription: Subscription; // subscription
  session: PaymentSession; // payment session
}) {
  const subscriptionNo = subscription.subscriptionNo;
  if (!subscriptionNo || !subscription.amount || !subscription.currency) {
    throw new Error('invalid subscription');
  }

  const subscriptionInfo = session.subscriptionInfo;
  if (!subscriptionInfo || !subscriptionInfo.status) {
    throw new Error('invalid subscription info');
  }

  await updateSubscriptionBySubscriptionNo(subscriptionNo, {
    status: subscriptionInfo.status,
    currentPeriodStart: subscriptionInfo.currentPeriodStart,
    currentPeriodEnd: subscriptionInfo.currentPeriodEnd,
    canceledAt: subscriptionInfo.canceledAt || null,
    canceledEndAt: subscriptionInfo.canceledEndAt || null,
    canceledReason: subscriptionInfo.canceledReason || '',
    canceledReasonType: subscriptionInfo.canceledReasonType || '',
  });

  // console.log('handle subscription updated', subscriptionInfo);
}

export async function handleSubscriptionCanceled({
  subscription,
  session,
}: {
  subscription: Subscription; // subscription
  session: PaymentSession; // payment session
}) {
  const subscriptionNo = subscription.subscriptionNo;
  if (!subscriptionNo || !subscription.amount || !subscription.currency) {
    throw new Error('invalid subscription');
  }

  const subscriptionInfo = session.subscriptionInfo;
  if (
    !subscriptionInfo ||
    !subscriptionInfo.status ||
    !subscriptionInfo.canceledAt
  ) {
    throw new Error('invalid subscription info');
  }

  await updateSubscriptionBySubscriptionNo(subscriptionNo, {
    status: SubscriptionStatus.CANCELED,
    canceledAt: subscriptionInfo.canceledAt,
    canceledEndAt: subscriptionInfo.canceledEndAt,
    canceledReason: subscriptionInfo.canceledReason,
    canceledReasonType: subscriptionInfo.canceledReasonType,
  });

  // console.log('handle subscription canceled', subscriptionInfo);
}
