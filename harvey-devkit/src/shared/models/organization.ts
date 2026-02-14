import { desc, eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { organization } from '@/config/db/schema';
import { getUuid } from '@/shared/lib/hash';

export type Organization = typeof organization.$inferSelect;
export type NewOrganization = typeof organization.$inferInsert;

export async function createOrganization(input: {
  name: string;
  slug: string;
  logoUrl?: string | null;
  plan?: string | null;
  maxUsers?: number | null;
  maxCredits?: number | null;
}) {
  const [result] = await db()
    .insert(organization)
    .values({
      id: getUuid(),
      name: input.name,
      slug: input.slug,
      logoUrl: input.logoUrl ?? null,
      plan: input.plan ?? null,
      maxUsers: input.maxUsers ?? null,
      maxCredits: input.maxCredits ?? null,
    })
    .returning();
  return result;
}

export async function getOrganizations() {
  return db().select().from(organization).orderBy(desc(organization.createdAt));
}

export async function findOrganizationById(id: string) {
  const [result] = await db()
    .select()
    .from(organization)
    .where(eq(organization.id, id));
  return result;
}

export async function updateOrganizationById(
  id: string,
  input: Partial<{
    name: string;
    slug: string;
    logoUrl: string | null;
    plan: string | null;
    maxUsers: number | null;
    maxCredits: number | null;
  }>
) {
  const [result] = await db()
    .update(organization)
    .set({
      name: input.name,
      slug: input.slug,
      logoUrl: input.logoUrl,
      plan: input.plan,
      maxUsers: input.maxUsers,
      maxCredits: input.maxCredits,
    })
    .where(eq(organization.id, id))
    .returning();

  return result;
}
