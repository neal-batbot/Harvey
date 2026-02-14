import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import postgres from "postgres";

function loadLocalEnv() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function nowIso() {
  return new Date().toISOString();
}

async function ensureUser(sql, user) {
  const existing = await sql`
    select id from "user" where id = ${user.id} or email = ${user.email} limit 1
  `;

  if (existing.length > 0) {
    const id = existing[0].id;
    await sql`
      update "user"
      set
        name = ${user.name},
        email = ${user.email},
        email_verified = true,
        updated_at = ${nowIso()}
      where id = ${id}
    `;
    if (id !== user.id) {
      await sql`update "user" set id = ${user.id} where id = ${id}`;
    }
    return;
  }

  await sql`
    insert into "user" (id, name, email, email_verified, image, created_at, updated_at)
    values (
      ${user.id},
      ${user.name},
      ${user.email},
      true,
      null,
      ${nowIso()},
      ${nowIso()}
    )
  `;
}

async function ensureOrg(sql, org) {
  const existing = await sql`
    select id from organization where id = ${org.id} or slug = ${org.slug} limit 1
  `;
  if (existing.length > 0) {
    await sql`
      update organization
      set
        name = ${org.name},
        slug = ${org.slug},
        plan = ${org.plan},
        max_users = ${org.maxUsers},
        max_credits = ${org.maxCredits},
        updated_at = ${nowIso()}
      where id = ${existing[0].id}
    `;
    if (existing[0].id !== org.id) {
      await sql`update organization set id = ${org.id} where id = ${existing[0].id}`;
    }
    return;
  }

  await sql`
    insert into organization (
      id, name, slug, logo_url, plan, max_users, max_credits, created_at, updated_at
    ) values (
      ${org.id},
      ${org.name},
      ${org.slug},
      null,
      ${org.plan},
      ${org.maxUsers},
      ${org.maxCredits},
      ${nowIso()},
      ${nowIso()}
    )
  `;
}

async function ensureMembership(sql, userId, orgId, role) {
  const existing = await sql`
    select id from org_member where user_id = ${userId} and organization_id = ${orgId} limit 1
  `;
  if (existing.length > 0) {
    await sql`
      update org_member set role = ${role} where id = ${existing[0].id}
    `;
    return;
  }

  await sql`
    insert into org_member (id, organization_id, user_id, role, joined_at)
    values (${`dev-member-${orgId}`}, ${orgId}, ${userId}, ${role}, ${nowIso()})
  `;
}

async function ensureCredit(sql, input) {
  const existing = await sql`
    select id from credit where transaction_no = ${input.transactionNo} limit 1
  `;
  if (existing.length > 0) return;

  await sql`
    insert into credit (
      id,
      user_id,
      organization_id,
      user_email,
      order_no,
      subscription_no,
      transaction_no,
      transaction_type,
      transaction_scene,
      credits,
      remaining_credits,
      description,
      expires_at,
      status,
      created_at,
      updated_at,
      deleted_at,
      consumed_detail,
      metadata
    ) values (
      ${input.id},
      ${input.userId},
      ${input.organizationId},
      ${input.userEmail},
      null,
      null,
      ${input.transactionNo},
      ${input.transactionType},
      ${input.transactionScene},
      ${input.credits},
      ${input.remainingCredits},
      ${input.description},
      ${input.expiresAt},
      'active',
      ${nowIso()},
      ${nowIso()},
      null,
      null,
      ${input.metadata}
    )
  `;
}

async function ensureRole(sql, input) {
  const existing = await sql`
    select id from role where id = ${input.id} or name = ${input.name} limit 1
  `;
  if (existing.length > 0) {
    await sql`
      update role
      set
        name = ${input.name},
        title = ${input.title},
        description = ${input.description},
        status = ${input.status},
        sort = ${input.sort},
        updated_at = ${nowIso()}
      where id = ${existing[0].id}
    `;
    if (existing[0].id !== input.id) {
      await sql`update role set id = ${input.id} where id = ${existing[0].id}`;
    }
    return;
  }

  await sql`
    insert into role (id, name, title, description, status, sort, created_at, updated_at)
    values (
      ${input.id},
      ${input.name},
      ${input.title},
      ${input.description},
      ${input.status},
      ${input.sort},
      ${nowIso()},
      ${nowIso()}
    )
  `;
}

async function ensurePermission(sql, input) {
  const existing = await sql`
    select id from permission where id = ${input.id} or code = ${input.code} limit 1
  `;
  if (existing.length > 0) {
    await sql`
      update permission
      set
        code = ${input.code},
        resource = ${input.resource},
        action = ${input.action},
        title = ${input.title},
        description = ${input.description},
        updated_at = ${nowIso()}
      where id = ${existing[0].id}
    `;
    if (existing[0].id !== input.id) {
      await sql`update permission set id = ${input.id} where id = ${existing[0].id}`;
    }
    return;
  }

  await sql`
    insert into permission (id, code, resource, action, title, description, created_at, updated_at)
    values (
      ${input.id},
      ${input.code},
      ${input.resource},
      ${input.action},
      ${input.title},
      ${input.description},
      ${nowIso()},
      ${nowIso()}
    )
  `;
}

async function ensureRolePermission(sql, roleId, permissionId) {
  const existing = await sql`
    select id from role_permission where role_id = ${roleId} and permission_id = ${permissionId} limit 1
  `;
  if (existing.length > 0) return;

  await sql`
    insert into role_permission (id, role_id, permission_id, created_at, updated_at, deleted_at)
    values (${`dev-role-perm-${roleId}-${permissionId}`}, ${roleId}, ${permissionId}, ${nowIso()}, ${nowIso()}, null)
  `;
}

async function ensureUserRole(sql, userId, roleId) {
  const existing = await sql`
    select id from user_role where user_id = ${userId} and role_id = ${roleId} limit 1
  `;
  if (existing.length > 0) return;

  await sql`
    insert into user_role (id, user_id, role_id, created_at, updated_at, expires_at)
    values (${`dev-user-role-${userId}-${roleId}`}, ${userId}, ${roleId}, ${nowIso()}, ${nowIso()}, null)
  `;
}

async function main() {
  loadLocalEnv();

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required in harvey-devkit/.env");
  }

  const sql = postgres(databaseUrl, { prepare: false });

  const user = {
    id: "dev-user-001",
    name: "Harvey Dev User",
    email: "dev@harvey.local",
  };

  const orgA = {
    id: "dev-org-001",
    name: "Harvey Alpha Org",
    slug: "harvey-alpha",
    plan: "enterprise",
    maxUsers: 200,
    maxCredits: 200000,
  };

  const orgB = {
    id: "dev-org-002",
    name: "Harvey Beta Org",
    slug: "harvey-beta",
    plan: "pro",
    maxUsers: 50,
    maxCredits: 50000,
  };

  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  try {
    await ensureUser(sql, user);
    await ensureOrg(sql, orgA);
    await ensureOrg(sql, orgB);
    await ensureMembership(sql, user.id, orgA.id, "super_admin");
    await ensureMembership(sql, user.id, orgB.id, "admin");

    await ensureRole(sql, {
      id: "dev-role-super-admin",
      name: "super_admin",
      title: "Super Admin",
      description: "Development super admin role",
      status: "active",
      sort: 1,
    });
    await ensurePermission(sql, {
      id: "dev-perm-admin-access",
      code: "admin.access",
      resource: "admin",
      action: "access",
      title: "Admin Access",
      description: "Allow access to admin panel",
    });
    await ensureRolePermission(sql, "dev-role-super-admin", "dev-perm-admin-access");
    await ensureUserRole(sql, user.id, "dev-role-super-admin");

    await sql`
      update "user"
      set current_org_id = ${orgA.id}, updated_at = ${nowIso()}
      where id = ${user.id}
    `;

    await ensureCredit(sql, {
      id: "dev-credit-001",
      userId: user.id,
      organizationId: orgA.id,
      userEmail: user.email,
      transactionNo: "dev-tx-grant-001",
      transactionType: "grant",
      transactionScene: "gift",
      credits: 10000,
      remainingCredits: 9850,
      description: "Dev seed initial credits",
      expiresAt,
      metadata: JSON.stringify({ source: "seed-dev" }),
    });

    await ensureCredit(sql, {
      id: "dev-credit-002",
      userId: user.id,
      organizationId: orgA.id,
      userEmail: user.email,
      transactionNo: "dev-tx-consume-001",
      transactionType: "consume",
      transactionScene: "ai_agent_session",
      credits: -100,
      remainingCredits: 0,
      description: "Dev seed consumed credits",
      expiresAt: null,
      metadata: JSON.stringify({ source: "seed-dev" }),
    });

    await ensureCredit(sql, {
      id: "dev-credit-003",
      userId: user.id,
      organizationId: orgA.id,
      userEmail: user.email,
      transactionNo: "dev-tx-consume-002",
      transactionType: "consume",
      transactionScene: "ai_agent_token",
      credits: -50,
      remainingCredits: 0,
      description: "Dev seed token usage",
      expiresAt: null,
      metadata: JSON.stringify({ source: "seed-dev" }),
    });

    console.log("Seed complete");
    console.log(`User: ${user.id} (${user.email})`);
    console.log(`Organizations: ${orgA.id}, ${orgB.id}`);
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error("Seed failed:", error.message);
  process.exit(1);
});
