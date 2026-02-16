import { z } from "zod"
import { getAuthManager, isDevSkipAuth } from "../../../auth-manager"
import { getApiUrl } from "../../config"
import { publicProcedure, router } from "../index"

/**
 * Get desktop auth token for Harvey DevKit API calls
 */
async function getDesktopToken(): Promise<string | null> {
  const authManager = getAuthManager()
  if (!authManager) return null
  return authManager.getValidToken()
}

function hasDevkitInternalAuth(): boolean {
  return Boolean(process.env.HARVEY_INTERNAL_API_KEY && process.env.HARVEY_DEVKIT_USER_ID)
}

// ── Dev-skip mock data ─────────────────────────────────────────────────
const DEV_MOCK_OVERVIEW = {
  email: "dev@harvey.local",
  plan: "dev",
  status: "active",
  remainingCredits: 99999,
  currentOrganization: {
    id: "dev-org-001",
    name: "Harvey Dev Org",
    slug: "harvey-dev",
    role: "super_admin",
    plan: "enterprise",
    logoUrl: null,
    maxCredits: 100000,
    isCurrent: true,
  },
  organizations: [
    {
      id: "dev-org-001",
      name: "Harvey Dev Org",
      slug: "harvey-dev",
      role: "super_admin",
      plan: "enterprise",
      logoUrl: null,
      maxCredits: 100000,
      isCurrent: true,
    },
  ],
}

const DEV_MOCK_CREDIT_HISTORY = {
  records: [
    {
      id: "cr-001",
      type: "grant",
      scene: "new_user",
      credits: 10000,
      createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
    },
    {
      id: "cr-002",
      type: "consume",
      scene: "ai_chat",
      credits: -50,
      createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
    {
      id: "cr-003",
      type: "consume",
      scene: "ai_chat",
      credits: -120,
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    },
  ],
  total: 3,
  page: 1,
  limit: 20,
}

/**
 * Helper to make authenticated requests to Harvey DevKit
 */
async function devkitFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const token = await getDesktopToken()
  const baseUrl = getApiUrl()
  const internalKey = process.env.HARVEY_INTERNAL_API_KEY
  const internalUserId = process.env.HARVEY_DEVKIT_USER_ID

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  }

  if (token) {
    headers["X-Desktop-Token"] = token
  } else if (internalKey && internalUserId) {
    headers["X-Harvey-Internal-Key"] = internalKey
    headers["X-Harvey-User-Id"] = internalUserId
  }

  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  })
}

export const harveyRouter = router({
  /**
   * Combined overview: plan + credits + organizations
   */
  getOverview: publicProcedure.query(async () => {
    if (isDevSkipAuth()) return DEV_MOCK_OVERVIEW

    const token = await getDesktopToken()
    if (!token && !hasDevkitInternalAuth()) {
      return null
    }

    try {
      // Fetch plan + credits and organizations in parallel
      const [planRes, orgsRes] = await Promise.all([
        devkitFetch("/api/desktop/user/plan"),
        devkitFetch("/api/user/organizations"),
      ])

      let plan = null
      if (planRes.ok) {
        plan = await planRes.json()
      }

      let organizations: any[] = []
      if (orgsRes.ok) {
        const orgsData = await orgsRes.json()
        organizations =
          orgsData?.data?.organizations ||
          (orgsData?.success ? orgsData?.data?.organizations : null) ||
          []
      }

      const currentOrg = organizations.find((o: any) => o.isCurrent) || null

      return {
        email: plan?.email ?? null,
        plan: plan?.plan ?? "free",
        status: plan?.status ?? null,
        remainingCredits: plan?.credits?.remainingCredits ?? 0,
        currentOrganization: currentOrg,
        organizations,
      }
    } catch (error) {
      console.error("[Harvey] Failed to fetch overview:", error)
      return null
    }
  }),

  /**
   * List organizations the user belongs to
   */
  listOrganizations: publicProcedure.query(async () => {
    if (isDevSkipAuth()) return { organizations: DEV_MOCK_OVERVIEW.organizations }

    const token = await getDesktopToken()
    if (!token && !hasDevkitInternalAuth()) return { organizations: [] }

    try {
      const res = await devkitFetch("/api/user/organizations")
      if (!res.ok) {
        console.error("[Harvey] Failed to list organizations:", res.status)
        return { organizations: [] }
      }

      const data = await res.json()
      return {
        organizations:
          data?.data?.organizations ||
          (data?.success ? data?.data?.organizations : null) ||
          [],
      }
    } catch (error) {
      console.error("[Harvey] Failed to list organizations:", error)
      return { organizations: [] }
    }
  }),

  /**
   * Switch current organization
   */
  switchOrganization: publicProcedure
    .input(z.object({ organizationId: z.string() }))
    .mutation(async ({ input }) => {
      if (isDevSkipAuth()) return { currentOrgId: input.organizationId }

      const token = await getDesktopToken()
      if (!token && !hasDevkitInternalAuth()) {
        throw new Error("Not authenticated with Harvey backend")
      }

      const res = await devkitFetch("/api/user/switch-organization", {
        method: "POST",
        body: JSON.stringify({ organizationId: input.organizationId }),
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: "Unknown error" }))
        throw new Error(
          errorData?.error || errorData?.message || `Switch organization failed: ${res.status}`
        )
      }

      const data = await res.json()
      return {
        currentOrgId: data?.data?.currentOrgId ?? input.organizationId,
      }
    }),

  /**
   * Get credit transaction history with pagination
   */
  getCreditHistory: publicProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
      })
    )
    .query(async ({ input }) => {
      if (isDevSkipAuth()) return DEV_MOCK_CREDIT_HISTORY

      const token = await getDesktopToken()
      if (!token && !hasDevkitInternalAuth()) {
        return { records: [], total: 0, page: 1, limit: 20 }
      }

      try {
        const res = await devkitFetch(
          `/api/user/credits/history?page=${input.page}&limit=${input.limit}`
        )

        if (!res.ok) {
          console.error("[Harvey] Failed to fetch credit history:", res.status)
          return { records: [], total: 0, page: input.page, limit: input.limit }
        }

        const data = await res.json()
        return {
          records:
            data?.data?.records ||
            (data?.success ? data?.data?.records : null) ||
            [],
          total:
            data?.data?.total ??
            (data?.success ? data?.data?.total : null) ??
            0,
          page:
            data?.data?.page ??
            (data?.success ? data?.data?.page : null) ??
            input.page,
          limit:
            data?.data?.limit ??
            (data?.success ? data?.data?.limit : null) ??
            input.limit,
        }
      } catch (error) {
        console.error("[Harvey] Failed to fetch credit history:", error)
        return { records: [], total: 0, page: input.page, limit: input.limit }
      }
    }),

  /**
   * Get workspace quota summary for current organization
   */
  getWorkspaceSummary: publicProcedure.query(async () => {
    if (isDevSkipAuth()) {
      return {
        organizationId: DEV_MOCK_OVERVIEW.currentOrganization.id,
        policy: "fixed_pool",
        orgPoolLimit: 5,
        memberLimit: 3,
        orgUsed: 1,
        memberUsed: 1,
        remaining: 2,
        canCreate: true,
      }
    }

    const token = await getDesktopToken()
    if (!token && !hasDevkitInternalAuth()) return null

    try {
      const res = await devkitFetch("/api/organization/workspaces/summary")
      if (!res.ok) {
        console.error("[Harvey] Failed to fetch workspace summary:", res.status)
        return null
      }
      const data = await res.json()
      return data || null
    } catch (error) {
      console.error("[Harvey] Failed to fetch workspace summary:", error)
      return null
    }
  }),
})
