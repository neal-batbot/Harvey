import { and, desc, eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { plan } from '@/config/db/schema';
import { getUuid } from '@/shared/lib/hash';

export type Plan = typeof plan.$inferSelect;

export async function getActivePlans() {
  return db()
    .select()
    .from(plan)
    .where(eq(plan.status, 'active'))
    .orderBy(desc(plan.createdAt));
}

export async function findPlanById(id: string) {
  const [result] = await db()
    .select()
    .from(plan)
    .where(eq(plan.id, id))
    .limit(1);
  return result;
}

export async function findPlanByCode(code: string) {
  const [result] = await db()
    .select()
    .from(plan)
    .where(and(eq(plan.code, code), eq(plan.status, 'active')))
    .limit(1);
  return result;
}

export async function createPlan(input: {
  code: string;
  name: string;
  description?: string | null;
  maxUsers?: number;
  includedCredits?: number;
  featureFlags?: Record<string, boolean> | null;
  status?: string;
}) {
  const [result] = await db()
    .insert(plan)
    .values({
      id: getUuid(),
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      maxUsers: input.maxUsers ?? 0,
      includedCredits: input.includedCredits ?? 0,
      featureFlags: input.featureFlags
        ? JSON.stringify(input.featureFlags)
        : null,
      status: input.status || 'active',
    })
    .returning();
  return result;
}

export async function updatePlanById(
  id: string,
  input: Partial<{
    code: string;
    name: string;
    description: string | null;
    maxUsers: number;
    includedCredits: number;
    featureFlags: Record<string, boolean> | null;
    status: string;
  }>
) {
  const [result] = await db()
    .update(plan)
    .set({
      code: input.code,
      name: input.name,
      description: input.description,
      maxUsers: input.maxUsers,
      includedCredits: input.includedCredits,
      featureFlags:
        typeof input.featureFlags === 'undefined'
          ? undefined
          : input.featureFlags
            ? JSON.stringify(input.featureFlags)
            : null,
      status: input.status,
    })
    .where(eq(plan.id, id))
    .returning();
  return result;
}

export async function ensureDefaultPlans() {
  const defaults = [
    {
      code: 'free',
      name: 'Free',
      description: 'Default free plan',
      maxUsers: 5,
      includedCredits: 5000,
      featureFlags: { adminPanel: true, audit: false, prioritySupport: false },
    },
    {
      code: 'pro',
      name: 'Pro',
      description: 'Pro plan',
      maxUsers: 25,
      includedCredits: 50000,
      featureFlags: { adminPanel: true, audit: true, prioritySupport: false },
    },
    {
      code: 'enterprise',
      name: 'Enterprise',
      description: 'Enterprise plan',
      maxUsers: 1000,
      includedCredits: 500000,
      featureFlags: { adminPanel: true, audit: true, prioritySupport: true },
    },
  ];

  for (const item of defaults) {
    const existing = await findPlanByCode(item.code);
    if (existing) continue;
    await db().insert(plan).values({
      id: getUuid(),
      code: item.code,
      name: item.name,
      description: item.description,
      maxUsers: item.maxUsers,
      includedCredits: item.includedCredits,
      featureFlags: JSON.stringify(item.featureFlags),
      status: 'active',
    });
  }
}
