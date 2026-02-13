import { expect, it } from "bun:test"
import { describeWithEnv, devkitFetch } from "../helpers/devkit"

describeWithEnv(
  "admin api",
  [
    "HARVEY_DEVKIT_BASE_URL",
    "HARVEY_INTERNAL_API_KEY",
    "HARVEY_TEST_ORG_A_ID",
    "HARVEY_TEST_SUPER_ADMIN_USER_ID",
    "HARVEY_TEST_ORG_ADMIN_USER_ID",
    "HARVEY_TEST_MEMBER_USER_ID",
  ],
  () => {
    const orgId = String(process.env.HARVEY_TEST_ORG_A_ID)
    const superAdminId = String(process.env.HARVEY_TEST_SUPER_ADMIN_USER_ID)
    const orgAdminId = String(process.env.HARVEY_TEST_ORG_ADMIN_USER_ID)
    const memberId = String(process.env.HARVEY_TEST_MEMBER_USER_ID)

    it("RBAC matrix for admin endpoints", async () => {
      const payload = { organizationId: orgId, name: `org-test-${Date.now()}` }

      const okResponse = await devkitFetch("/api/admin/organizations", {
        method: "POST",
        userId: superAdminId,
        body: JSON.stringify(payload),
      })
      expect(okResponse.status).toBe(200)

      const orgAdminResponse = await devkitFetch("/api/admin/organizations", {
        method: "POST",
        userId: orgAdminId,
        body: JSON.stringify(payload),
      })
      expect(orgAdminResponse.status).toBe(403)

      const memberResponse = await devkitFetch("/api/admin/organizations", {
        method: "POST",
        userId: memberId,
        body: JSON.stringify(payload),
      })
      expect(memberResponse.status).toBe(403)
    })

    it("usage aggregation returns totalConsumed", async () => {
      const response = await devkitFetch(`/api/admin/usage?organizationId=${orgId}`, {
        method: "GET",
        userId: superAdminId,
      })
      expect(response.ok).toBe(true)
      const payload = await response.json()
      expect(typeof payload?.totalConsumed).toBe("number")
    })

    it("usage aggregation supports global totals", async () => {
      const orgResponse = await devkitFetch(`/api/admin/usage?organizationId=${orgId}`, {
        method: "GET",
        userId: superAdminId,
      })
      expect(orgResponse.ok).toBe(true)
      const orgPayload = await orgResponse.json()

      const globalResponse = await devkitFetch("/api/admin/usage", {
        method: "GET",
        userId: superAdminId,
      })
      expect(globalResponse.ok).toBe(true)
      const globalPayload = await globalResponse.json()

      expect(typeof orgPayload?.totalConsumed).toBe("number")
      expect(typeof globalPayload?.totalConsumed).toBe("number")
      expect(globalPayload.totalConsumed).toBeGreaterThanOrEqual(orgPayload.totalConsumed)
    })

    it("organization creation rejects missing fields", async () => {
      const response = await devkitFetch("/api/admin/organizations", {
        method: "POST",
        userId: superAdminId,
        body: JSON.stringify({ name: "" }),
      })
      expect(response.status).toBe(400)
    })

    it("organization creation enforces unique slug", async () => {
      const slug = `slug-test-${Date.now()}`
      const payload = { name: `org-test-${Date.now()}`, slug }

      const okResponse = await devkitFetch("/api/admin/organizations", {
        method: "POST",
        userId: superAdminId,
        body: JSON.stringify(payload),
      })
      expect(okResponse.status).toBe(200)

      const duplicateResponse = await devkitFetch("/api/admin/organizations", {
        method: "POST",
        userId: superAdminId,
        body: JSON.stringify(payload),
      })
      expect(duplicateResponse.status).toBeGreaterThanOrEqual(400)
    })

    it("unauthenticated requests are rejected", async () => {
      const response = await devkitFetch("/api/admin/organizations", {
        method: "POST",
        body: JSON.stringify({ name: "unauth-org", slug: `unauth-${Date.now()}` }),
      })
      expect(response.status).toBe(401)
    })
  },
)
