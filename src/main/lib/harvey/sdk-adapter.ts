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

  const tenantId =
    getHeader(input.headers, "x-organization-id") ||
    getHeader(input.headers, "x-tenant-id")
  const userId = getHeader(input.headers, "x-user-id") || "anonymous"

  if (!tenantId) {
    throw new Error("Missing required header: x-organization-id (or x-tenant-id)")
  }

  const workspaceRoot =
    process.env.HARVEY_WORKSPACE_ROOT || path.join(process.cwd(), "storage", "tenants")

  const workspacePath = path.resolve(workspaceRoot, tenantId, "workspace")

  return {
    tenantId,
    userId,
    workspacePath,
  }
}
