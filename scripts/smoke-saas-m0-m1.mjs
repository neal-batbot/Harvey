#!/usr/bin/env node

const DEVKIT_URL = process.env.SAAS_DEVKIT_URL || 'http://localhost:3000';
const CORE_URL = process.env.SAAS_CORE_URL || 'http://localhost:8787';
const INTERNAL_KEY = process.env.HARVEY_INTERNAL_API_KEY || '';
const INTERNAL_USER_ID = process.env.HARVEY_DEVKIT_USER_ID || '';
const MEMBER_USER_ID = process.env.HARVEY_DEVKIT_MEMBER_USER_ID || 'dev-user-002';
const RUN_MUTATION = process.env.SAAS_RUN_MUTATION === 'true';

let passed = 0;
let failed = 0;
const warnings = [];

function makeInternalHeaders(userId = INTERNAL_USER_ID) {
  if (!INTERNAL_KEY || !userId) return null;
  return {
    'X-Harvey-Internal-Key': INTERNAL_KEY,
    'X-Harvey-User-Id': userId,
  };
}

const internalHeaders = makeInternalHeaders(INTERNAL_USER_ID);
const memberHeaders = makeInternalHeaders(MEMBER_USER_ID);

function jsonHeaders(headers) {
  return {
    ...headers,
    'Content-Type': 'application/json',
  };
}

function logPass(name) {
  passed += 1;
  console.log(`[PASS] ${name}`);
}

function logFail(name, detail) {
  failed += 1;
  console.error(`[FAIL] ${name}: ${detail}`);
}

function logWarn(message) {
  warnings.push(message);
  console.warn(`[WARN] ${message}`);
}

async function request(url, init = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const text = await response.text();
    let data = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    return { status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function expectStatus(name, url, expectedStatus, init = {}) {
  try {
    const result = await request(url, init);
    if (result.status !== expectedStatus) {
      logFail(
        name,
        `expected ${expectedStatus}, got ${result.status}, body=${JSON.stringify(
          result.data
        )}`
      );
      return null;
    }

    logPass(name);
    return result;
  } catch (error) {
    logFail(name, error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function runUnauthChecks() {
  await expectStatus('unauth organizations', `${DEVKIT_URL}/api/user/organizations`, 401);
  await expectStatus(
    'unauth switch organization',
    `${DEVKIT_URL}/api/user/switch-organization`,
    401,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: 'org_x' }),
    }
  );
  await expectStatus(
    'unauth credits history',
    `${DEVKIT_URL}/api/user/credits/history?page=1&limit=20`,
    401
  );
  await expectStatus(
    'unauth admin organizations',
    `${DEVKIT_URL}/api/admin/organizations`,
    401
  );
}

function validateOrganizations(organizations) {
  if (!Array.isArray(organizations) || organizations.length < 2) {
    logFail('organizations length', 'expected >= 2 organizations');
    return { current: null, other: null };
  }

  logPass('organizations length');
  const current = organizations.find((org) => org?.isCurrent);
  const other = organizations.find((org) => !org?.isCurrent);

  if (!current || !other) {
    logFail('organization current marker', 'expected one current and one other');
    return { current: null, other: null };
  }

  logPass('organization current marker');
  return { current, other };
}

async function runMemberForbiddenChecks(otherOrgId) {
  if (!memberHeaders) return;

  await expectStatus(
    'member forbidden admin organizations',
    `${DEVKIT_URL}/api/admin/organizations`,
    403,
    { headers: memberHeaders }
  );
  await expectStatus(
    'member forbidden admin credits',
    `${DEVKIT_URL}/api/admin/credits`,
    403,
    { headers: memberHeaders }
  );
  await expectStatus(
    'member forbidden admin plans',
    `${DEVKIT_URL}/api/admin/plans`,
    403,
    { headers: memberHeaders }
  );
  await expectStatus(
    'member forbidden audit read',
    `${DEVKIT_URL}/api/audit/events?organizationId=${encodeURIComponent(otherOrgId)}&page=1&limit=20`,
    403,
    { headers: memberHeaders }
  );
}

async function runMutationChecks(otherOrgId) {
  if (!RUN_MUTATION) {
    logWarn('skip consume mutation (set SAAS_RUN_MUTATION=true to enable)');
    return;
  }

  await expectStatus('grant credits before consume', `${DEVKIT_URL}/api/admin/credits`, 200, {
    method: 'POST',
    headers: jsonHeaders(internalHeaders),
    body: JSON.stringify({
      userId: INTERNAL_USER_ID,
      organizationId: otherOrgId,
      credits: 5,
      scene: 'reward',
      description: 'smoke top-up before consume',
    }),
  });

  await expectStatus('consume credits with orgId', `${DEVKIT_URL}/api/credits/consume`, 200, {
    method: 'POST',
    headers: jsonHeaders(internalHeaders),
    body: JSON.stringify({
      organizationId: otherOrgId,
      credits: 1,
      scene: 'ai_agent_session',
      description: 'smoke test consume',
    }),
  });
}

async function runInternalChecks() {
  const orgsRes = await expectStatus(
    'internal organizations',
    `${DEVKIT_URL}/api/user/organizations`,
    200,
    { headers: internalHeaders }
  );

  const organizations = orgsRes?.data?.data?.organizations || [];
  const { current, other } = validateOrganizations(organizations);
  if (!current || !other) return;

  await expectStatus(
    'switch organization (other)',
    `${DEVKIT_URL}/api/user/switch-organization`,
    200,
    {
      method: 'POST',
      headers: jsonHeaders(internalHeaders),
      body: JSON.stringify({ organizationId: other.id }),
    }
  );

  const historyOther = await expectStatus(
    'history under switched org',
    `${DEVKIT_URL}/api/user/credits/history?page=1&limit=20`,
    200,
    { headers: internalHeaders }
  );

  const records = historyOther?.data?.data?.records || [];
  if (!Array.isArray(records)) {
    logFail('history records', 'records is not an array');
  } else if (records.some((record) => !('organizationId' in (record || {})))) {
    logFail('history organizationId', 'record missing organizationId');
  } else {
    logPass('history organizationId');
  }

  const entitlementsRes = await expectStatus(
    'entitlements current org',
    `${DEVKIT_URL}/api/organization/entitlements?organizationId=${encodeURIComponent(other.id)}`,
    200,
    { headers: internalHeaders }
  );
  const entitlements = entitlementsRes?.data || {};
  if (!entitlements?.planCode || !entitlements?.source) {
    logFail(
      'entitlements fields',
      `expected planCode/source, got ${JSON.stringify(entitlements)}`
    );
  } else {
    logPass('entitlements fields');
  }

  await expectStatus(
    'admin credits read',
    `${DEVKIT_URL}/api/admin/credits?organizationId=${encodeURIComponent(other.id)}&page=1&limit=20`,
    200,
    { headers: internalHeaders }
  );

  await expectStatus('admin plans read', `${DEVKIT_URL}/api/admin/plans`, 200, {
    headers: internalHeaders,
  });

  await runMemberForbiddenChecks(other.id);

  await expectStatus('org patch invalid plan', `${DEVKIT_URL}/api/admin/organizations`, 400, {
    method: 'PATCH',
    headers: jsonHeaders(internalHeaders),
    body: JSON.stringify({
      organizationId: other.id,
      plan: 'not-a-real-plan',
    }),
  });

  await expectStatus(
    'audit events read',
    `${DEVKIT_URL}/api/audit/events?organizationId=${encodeURIComponent(other.id)}&page=1&limit=20`,
    200,
    { headers: internalHeaders }
  );

  const auditClampRes = await expectStatus(
    'audit boundary clamp',
    `${DEVKIT_URL}/api/audit/events?organizationId=${encodeURIComponent(other.id)}&page=0&limit=999`,
    200,
    { headers: internalHeaders }
  );
  if (
    auditClampRes?.data?.page !== 1 ||
    Number(auditClampRes?.data?.limit || 0) !== 100
  ) {
    logFail(
      'audit boundary values',
      `expected page=1,limit=100 got page=${auditClampRes?.data?.page} limit=${auditClampRes?.data?.limit}`
    );
  } else {
    logPass('audit boundary values');
  }

  await expectStatus(
    'switch non-member org',
    `${DEVKIT_URL}/api/user/switch-organization`,
    403,
    {
      method: 'POST',
      headers: jsonHeaders(internalHeaders),
      body: JSON.stringify({ organizationId: 'non_member_org' }),
    }
  );

  await runMutationChecks(other.id);

  await expectStatus(
    'switch organization (restore current)',
    `${DEVKIT_URL}/api/user/switch-organization`,
    200,
    {
      method: 'POST',
      headers: jsonHeaders(internalHeaders),
      body: JSON.stringify({ organizationId: current.id }),
    }
  );
}

async function main() {
  console.log(`[smoke] DEVKIT_URL=${DEVKIT_URL}`);
  console.log(`[smoke] CORE_URL=${CORE_URL}`);

  await expectStatus('devkit health', `${DEVKIT_URL}/api/health`, 200);

  try {
    const core = await request(`${CORE_URL}/health`, {}, 3000);
    if (core.status === 200) {
      logPass('core health');
    } else {
      logWarn(`core health expected 200, got ${core.status}`);
    }
  } catch {
    logWarn('core health skipped (core service not running)');
  }

  await runUnauthChecks();

  if (!internalHeaders) {
    logWarn(
      'skip internal-header checks: HARVEY_INTERNAL_API_KEY/HARVEY_DEVKIT_USER_ID not set'
    );
  } else {
    await runInternalChecks();
  }

  console.log(`\n[summary] pass=${passed} fail=${failed} warn=${warnings.length}`);
  for (const warning of warnings) {
    console.log(`[summary:warn] ${warning}`);
  }

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('[fatal]', error);
  process.exit(1);
});
