import { findOrganizationById } from '@/shared/models/organization';
import { ensureDefaultPlans, findPlanByCode } from '@/shared/models/plan';
import { getCurrentOrganizationSubscription } from '@/shared/models/subscription';

function normalizePlanCode(input?: string | null): string {
  if (!input) return 'free';
  const normalized = input.toLowerCase().trim().replace(/\s+/g, '-');
  return normalized || 'free';
}

function parseFlags(value?: string | null): Record<string, boolean> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object') {
      const out: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed)) {
        out[k] = Boolean(v);
      }
      return out;
    }
  } catch {
    return {};
  }
  return {};
}

export async function getOrganizationEntitlements(organizationId: string) {
  const organization = await findOrganizationById(organizationId);
  if (!organization) return null;

  const subscription = await getCurrentOrganizationSubscription(organization.id);

  // Bootstrap default plans if empty (non-blocking when table not migrated yet)
  try {
    await ensureDefaultPlans();
  } catch (error) {
    console.warn('ensure default plans failed (non-blocking):', error);
  }

  let planEntity = null as Awaited<ReturnType<typeof findPlanByCode>> | null;
  let planSource: 'subscription' | 'organization' | 'default' | 'legacy' = 'legacy';
  const subscriptionPlanCode = normalizePlanCode(subscription?.planName);
  const organizationPlanCode = normalizePlanCode(organization.plan);

  try {
    if (subscriptionPlanCode) {
      planEntity = await findPlanByCode(subscriptionPlanCode);
      if (planEntity) {
        planSource = 'subscription';
      }
    }

    if (!planEntity && organizationPlanCode) {
      planEntity = await findPlanByCode(organizationPlanCode);
      if (planEntity) {
        planSource = 'organization';
      }
    }

    if (!planEntity) {
      planEntity = await findPlanByCode('free');
      if (planEntity) {
        planSource = 'default';
      }
    }
  } catch (error) {
    console.warn('load plan entity failed (non-blocking):', error);
  }

  const planCode = planEntity?.code || subscriptionPlanCode || organizationPlanCode || 'free';
  const maxUsers = organization.maxUsers ?? planEntity?.maxUsers ?? 0;
  const includedCredits =
    organization.maxCredits ?? planEntity?.includedCredits ?? 0;
  const featureFlags = parseFlags(planEntity?.featureFlags);
  const consumeEnabled = featureFlags.consumeEnabled ?? true;

  return {
    organizationId: organization.id,
    planCode,
    source: planSource,
    maxUsers,
    includedCredits,
    creditPolicy: {
      consumeEnabled,
      hardLimit: includedCredits,
    },
    featureFlags,
    subscription: subscription
      ? {
          id: subscription.id,
          status: subscription.status,
          planName: subscription.planName,
          currentPeriodEnd: subscription.currentPeriodEnd,
        }
      : null,
  };
}
