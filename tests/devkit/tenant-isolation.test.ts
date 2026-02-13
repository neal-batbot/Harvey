import { expect, it } from "bun:test"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { describeWithEnv, devkitFetch } from "../helpers/devkit"

const baseEnv = [
  "HARVEY_DEVKIT_BASE_URL",
  "HARVEY_INTERNAL_API_KEY",
  "HARVEY_TEST_ORG_A_ID",
  "HARVEY_TEST_ORG_B_ID",
  "HARVEY_TEST_ORG_A_USER_ID",
  "HARVEY_TEST_ORG_B_USER_ID",
  "HARVEY_TEST_SUPER_ADMIN_USER_ID",
  "HARVEY_TEST_MEMBER_USER_ID",
]

describeWithEnv("tenant isolation", baseEnv, () => {
  const orgAId = String(process.env.HARVEY_TEST_ORG_A_ID)
  const orgBId = String(process.env.HARVEY_TEST_ORG_B_ID)
  const orgAUserId = String(process.env.HARVEY_TEST_ORG_A_USER_ID)
  const superAdminId = String(process.env.HARVEY_TEST_SUPER_ADMIN_USER_ID)
  const memberId = String(process.env.HARVEY_TEST_MEMBER_USER_ID)
  const multiOrgUserId = String(process.env.HARVEY_TEST_MULTI_ORG_USER_ID || "")
  const multiOrgAId = String(process.env.HARVEY_TEST_MULTI_ORG_A_ID || "")
  const multiOrgBId = String(process.env.HARVEY_TEST_MULTI_ORG_B_ID || "")

  it("T1.1 credits only resolve for current org user", async () => {
    const response = await devkitFetch("/api/user/get-user-credits", {
      method: "POST",
      userId: orgAUserId,
    })
    expect(response.ok).toBe(true)
    const payload = await response.json()
    expect(typeof payload?.data?.remainingCredits ?? payload?.remainingCredits).toBe("number")
  })

  it("T1.2 cross-org access is forbidden", async () => {
    const response = await devkitFetch(`/api/organization/${orgBId}/skill-packs`, {
      method: "GET",
      userId: orgAUserId,
    })
    expect(response.status).toBe(403)
  })

  it("T1.3 role control blocks non-admin", async () => {
    const payload = {
      name: `tenant-test-${Date.now()}`,
      slug: `tenant-test-${Date.now()}`,
    }
    const okResponse = await devkitFetch("/api/admin/organizations", {
      method: "POST",
      userId: superAdminId,
      body: JSON.stringify(payload),
    })
    expect(okResponse.status).toBe(200)

    const memberResponse = await devkitFetch("/api/admin/organizations", {
      method: "POST",
      userId: memberId,
      body: JSON.stringify(payload),
    })
    expect(memberResponse.status).toBe(403)
  })

  it("T1.4 multi-org user can access both orgs", async () => {
    if (!multiOrgUserId || !multiOrgAId || !multiOrgBId) return
    const orgAResponse = await devkitFetch(
      `/api/organization/${multiOrgAId}/skill-packs`,
      {
        method: "GET",
        userId: multiOrgUserId,
      },
    )
    const orgBResponse = await devkitFetch(
      `/api/organization/${multiOrgBId}/skill-packs`,
      {
        method: "GET",
        userId: multiOrgUserId,
      },
    )
    expect(orgAResponse.status).toBe(200)
    expect(orgBResponse.status).toBe(200)
  })

  it("T1.5 spoofed orgId header is rejected", async () => {
    const response = await devkitFetch(`/api/organization/${orgBId}/skill-packs`, {
      method: "GET",
      userId: orgAUserId,
      headers: {
        "x-organization-id": orgAId,
      },
    })
    expect(response.status).toBe(403)
  })

  it("T1.6 API key from other org is forbidden", async () => {
    const apiKey = String(process.env.HARVEY_TEST_ORG_B_API_KEY || "")
    if (!apiKey) {
      return
    }
    const baseUrl = String(process.env.HARVEY_DEVKIT_BASE_URL || "").replace(/\/$/, "")
    const response = await fetch(`${baseUrl}/api/organization/${orgAId}/skill-packs`, {
      headers: {
        "x-api-key": apiKey,
      },
    })
    expect(response.status).toBe(403)
  })

  it("T1.7 non-admin cannot access usage endpoint", async () => {
    const response = await devkitFetch(`/api/admin/usage?organizationId=${orgAId}`, {
      method: "GET",
      userId: memberId,
    })
    expect(response.status).toBe(403)
  })

  it("DB validation: organizationId fields and indexes exist", async () => {
    const repoRoot = path.resolve(import.meta.dir, "..", "..")
    const schemaPath = path.join(
      repoRoot,
      "harvey-devkit",
      "src",
      "config",
      "db",
      "schema.postgres.ts",
    )
    const content = await readFile(schemaPath, "utf-8")
    expect(content).toContain("organizationId")
    expect(content).toContain("idx_org_member_org_user")
  })
})
