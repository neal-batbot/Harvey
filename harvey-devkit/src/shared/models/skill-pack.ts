import { asc, eq, inArray } from 'drizzle-orm';

import { db } from '@/core/db';
import { skillPack, skillPackItem } from '@/config/db/schema';
import { getUuid } from '@/shared/lib/hash';

export type SkillPack = typeof skillPack.$inferSelect;
export type SkillPackItem = typeof skillPackItem.$inferSelect;

export async function getSkillPacksByOrganization(organizationId: string) {
  const packs = await db()
    .select()
    .from(skillPack)
    .where(eq(skillPack.organizationId, organizationId))
    .orderBy(asc(skillPack.createdAt));

  if (!packs.length) return [];

  const packIds = packs.map((p) => p.id);
  const items = await db()
    .select()
    .from(skillPackItem)
    .where(inArray(skillPackItem.skillPackId, packIds));

  return packs.map((pack) => ({
    ...pack,
    items: items
      .filter((item) => item.skillPackId === pack.id)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
  }));
}

export async function createSkillPack(input: {
  organizationId: string;
  name: string;
  description?: string | null;
}) {
  const [result] = await db()
    .insert(skillPack)
    .values({
      id: getUuid(),
      organizationId: input.organizationId,
      name: input.name,
      description: input.description ?? null,
    })
    .returning();
  return result;
}

export async function createSkillPackItem(input: {
  skillPackId: string;
  type: string;
  name: string;
  content: string;
  sortOrder?: number;
}) {
  const [result] = await db()
    .insert(skillPackItem)
    .values({
      id: getUuid(),
      skillPackId: input.skillPackId,
      type: input.type,
      name: input.name,
      content: input.content,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning();
  return result;
}
