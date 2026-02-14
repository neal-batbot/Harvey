#!/usr/bin/env node

const DEVKIT_URL = process.env.SAAS_DEVKIT_URL || 'http://localhost:3000';
const INTERNAL_KEY = process.env.HARVEY_INTERNAL_API_KEY || '';
const INTERNAL_USER_ID = process.env.HARVEY_DEVKIT_USER_ID || '';
const ORG_ID = process.env.SAAS_PAYMENT_TEST_ORG_ID || 'dev-org-001';

if (!INTERNAL_KEY || !INTERNAL_USER_ID) {
  console.error(
    '[FAIL] missing HARVEY_INTERNAL_API_KEY or HARVEY_DEVKIT_USER_ID environment variable'
  );
  process.exit(1);
}

function internalHeaders() {
  return {
    'Content-Type': 'application/json',
    'X-Harvey-Internal-Key': INTERNAL_KEY,
    'X-Harvey-User-Id': INTERNAL_USER_ID,
  };
}

async function postJson(path, body) {
  const response = await fetch(`${DEVKIT_URL}${path}`, {
    method: 'POST',
    headers: internalHeaders(),
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
}

function fail(message) {
  console.error(`[FAIL] ${message}`);
  process.exit(1);
}

function pass(message) {
  console.log(`[PASS] ${message}`);
}

async function verifyCheckoutProbe() {
  const probe = await postJson('/api/payment/checkout', {
    product_id: 'basic-monthly',
    locale: 'en',
    organizationId: ORG_ID,
  });

  if (probe.status >= 500) {
    fail(
      `checkout probe should not be 5xx, got ${probe.status}, body=${JSON.stringify(
        probe.payload
      )}`
    );
  }
  pass('checkout probe non-5xx');

  const forbidden = await postJson('/api/payment/checkout', {
    product_id: 'basic-monthly',
    locale: 'en',
    organizationId: 'non_member_org',
  });

  if (forbidden.status !== 403) {
    fail(
      `checkout should reject non-member org with 403, got ${forbidden.status}, body=${JSON.stringify(
        forbidden.payload
      )}`
    );
  }
  pass('checkout org membership guard');
}

async function verifyReplayCheckout() {
  const orderNo = `smoke-m5-${Date.now()}`;
  const replay = await postJson('/api/dev/payment/replay-checkout', {
    provider: 'stripe',
    organizationId: ORG_ID,
    userId: INTERNAL_USER_ID,
    orderNo,
    amount: 100,
    currency: 'usd',
    creditsAmount: 9,
  });

  if (replay.status !== 200) {
    fail(
      `replay endpoint expected 200, got ${replay.status}, body=${JSON.stringify(
        replay.payload
      )}`
    );
  }

  if (!replay.payload.idempotent || replay.payload.deltaGrantCount !== 1) {
    fail(`idempotency check failed: ${JSON.stringify(replay.payload)}`);
  }

  pass('payment replay idempotency');
  console.log(JSON.stringify(replay.payload, null, 2));
}

async function verifyReplayRenewal() {
  const renewalTxn = `smoke-m5-renew-${Date.now()}`;
  const renewal = await postJson('/api/dev/payment/replay-renewal', {
    provider: 'stripe',
    organizationId: ORG_ID,
    userId: INTERNAL_USER_ID,
    providerSubscriptionId: `smoke-sub-${INTERNAL_USER_ID}`,
    transactionId: renewalTxn,
    amount: 100,
    creditsAmount: 5,
  });

  if (renewal.status !== 200) {
    fail(
      `renewal replay expected 200, got ${renewal.status}, body=${JSON.stringify(
        renewal.payload
      )}`
    );
  }

  if (!renewal.payload.idempotent) {
    fail(`renewal idempotency check failed: ${JSON.stringify(renewal.payload)}`);
  }

  pass('renewal replay idempotency');
  console.log(JSON.stringify(renewal.payload, null, 2));
}

async function main() {
  await verifyCheckoutProbe();
  await verifyReplayCheckout();
  await verifyReplayRenewal();
}

main().catch((error) => {
  console.error('[FATAL]', error);
  process.exit(1);
});
