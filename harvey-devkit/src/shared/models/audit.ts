import { and, count, desc, eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { auditEvent } from '@/config/db/schema';
import { getUuid } from '@/shared/lib/hash';

export type AuditEvent = typeof auditEvent.$inferSelect;

export async function createAuditEvent(input: {
  organizationId?: string | null;
  actorUserId?: string | null;
  actorType?: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  const [created] = await db()
    .insert(auditEvent)
    .values({
      id: getUuid(),
      organizationId: input.organizationId ?? null,
      actorUserId: input.actorUserId ?? null,
      actorType: input.actorType || 'user',
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    })
    .returning();

  return created;
}

export async function getAuditEvents(input: {
  organizationId?: string | null;
  actorUserId?: string | null;
  action?: string | null;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, input.page || 1);
  const limit = Math.min(100, Math.max(1, input.limit || 20));

  const where = and(
    input.organizationId
      ? eq(auditEvent.organizationId, input.organizationId)
      : undefined,
    input.actorUserId ? eq(auditEvent.actorUserId, input.actorUserId) : undefined,
    input.action ? eq(auditEvent.action, input.action) : undefined
  );

  const [totalRow, records] = await Promise.all([
    db().select({ count: count() }).from(auditEvent).where(where),
    db()
      .select()
      .from(auditEvent)
      .where(where)
      .orderBy(desc(auditEvent.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
  ]);

  return {
    records,
    total: totalRow?.[0]?.count || 0,
    page,
    limit,
  };
}
