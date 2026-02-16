import path from "node:path"
import type { IncomingHttpHeaders } from "node:http"

export type HarveyAuthContext = {
  tenantId: string
  userId: string
  workspacePath: string
}

type HarveySdkAuthorizer = (input: {
  headers: IncomingHttpHeaders
}) => Promise<HarveyAuthContext> | HarveyAuthContext

function getHeader(headers: IncomingHttpHeaders, key: string): string | null {
  const value = headers[key.toLowerCase()]
  if (!value) return null
  if (Array.isArray(value)) return value[0] || null
  return value
}

function getWorkspaceRoot() {
  return process.env.HARVEY_WORKSPACE_ROOT || path.join(process.cwd(), "storage", "tenants")
}

async function resolveViaDevKit(input: {
  headers: IncomingHttpHeaders
}): Promise<HarveyAuthContext | null> {
  const baseUrl = process.env.HARVEY_DEVKIT_BASE_URL || ""
  const internalKey = process.env.HARVEY_INTERNAL_API_KEY || ""
  if (!baseUrl || !internalKey) return null

  const authorization = getHeader(input.headers, "authorization")
  const apiKey = getHeader(input.headers, "x-api-key")
  const desktopToken = getHeader(input.headers, "x-desktop-token")
  const orgId =
    getHeader(input.headers, "x-organization-id") ||
    getHeader(input.headers, "x-tenant-id")

  if (!authorization && !apiKey && !desktopToken) return null

  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/internal/auth/resolve`, {
    method: "GET",
    headers: {
      "x-harvey-internal-key": internalKey,
      ...(authorization ? { authorization } : {}),
      ...(apiKey ? { "x-api-key": apiKey } : {}),
      ...(desktopToken ? { "x-desktop-token": desktopToken } : {}),
      ...(orgId ? { "x-organization-id": orgId } : {}),
    },
  })

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Unauthorized request")
    }
    throw new Error(`DevKit auth resolve failed: ${response.status}`)
  }

  const payload = (await response.json().catch(() => ({}))) as {
    userId?: string
    organizationId?: string
  }

  if (!payload.userId || !payload.organizationId) {
    throw new Error("DevKit auth resolve returned invalid payload")
  }

  return {
    tenantId: payload.organizationId,
    userId: payload.userId,
    workspacePath: path.resolve(getWorkspaceRoot(), payload.organizationId, "workspace"),
  }
}

/**
 * SDK integration point (rate limit/auth/tenant isolation).
 *
 * Current fallback mode uses headers to resolve tenant/user/workspace when
 * an external SDK is not wired in yet.
 */
export async function applyHarveySdkGuards(input: {
  headers: IncomingHttpHeaders
}): Promise<HarveyAuthContext> {
  const customModule = process.env.HARVEY_SDK_MODULE
  if (customModule) {
    const loaded = (await import(customModule)) as {
      authorizeHarveyRequest?: HarveySdkAuthorizer
      default?: HarveySdkAuthorizer
    }
    const authorizer = loaded.authorizeHarveyRequest || loaded.default
    if (!authorizer) {
      throw new Error(
        "HARVEY_SDK_MODULE is set but no authorizer exported (authorizeHarveyRequest/default)",
      )
    }
    const result = await authorizer({ headers: input.headers })
    return {
      tenantId: result.tenantId,
      userId: result.userId,
      workspacePath: path.resolve(result.workspacePath),
    }
  }

  const resolvedFromDevKit = await resolveViaDevKit(input)
  if (resolvedFromDevKit) {
    return resolvedFromDevKit
  }

  const tenantId =
    getHeader(input.headers, "x-organization-id") ||
    getHeader(input.headers, "x-tenant-id")
  const userId = getHeader(input.headers, "x-user-id") || "anonymous"

  if (!tenantId) {
    throw new Error("Missing required header: x-organization-id (or x-tenant-id)")
  }

  const workspacePath = path.resolve(getWorkspaceRoot(), tenantId, "workspace")

  return {
    tenantId,
    userId,
    workspacePath,
  }
}
