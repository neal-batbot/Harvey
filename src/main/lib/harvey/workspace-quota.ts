import { createHash } from "node:crypto"
import { realpath } from "node:fs/promises"
import path from "node:path"
import { createRequire } from "node:module"

import { getApiUrl } from "../config"

const ENFORCE_WORKSPACE_QUOTA = process.env.HARVEY_WORKSPACE_QUOTA_ENFORCED !== "false"
const requireMain = createRequire(import.meta.url)

function isDevSkipAuthSafe(): boolean {
  try {
    const authModule = requireMain("../../auth-manager") as {
      isDevSkipAuth?: () => boolean
    }
    return Boolean(authModule.isDevSkipAuth?.())
  } catch {
    return false
  }
}

function getAuthManagerSafe():
  | { getValidToken: () => Promise<string | null> }
  | null {
  try {
    const authModule = requireMain("../../auth-manager") as {
      getAuthManager?: () => { getValidToken: () => Promise<string | null> } | null
    }
    return authModule.getAuthManager?.() ?? null
  } catch {
    return null
  }
}

export class WorkspaceQuotaApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message?: string) {
    super(message || code)
    this.name = "WorkspaceQuotaApiError"
    this.status = status
    this.code = code
  }
}

type WorkspaceSummary = {
  organizationId: string
  policy: "unlimited" | "fixed_pool"
  orgPoolLimit: number | null
  memberLimit: number | null
  orgUsed: number
  memberUsed: number
  remaining: number | null
  canCreate: boolean
}

function getInternalAuthHeaders() {
  const internalKey = process.env.HARVEY_INTERNAL_API_KEY
  const internalUserId = process.env.HARVEY_DEVKIT_USER_ID
  if (!internalKey || !internalUserId) return null
  return {
    "x-harvey-internal-key": internalKey,
    "x-harvey-user-id": internalUserId,
  }
}

async function getAuthHeaders(): Promise<Record<string, string> | null> {
  const internal = getInternalAuthHeaders()
  if (internal) return internal

  if (isDevSkipAuthSafe()) {
    return null
  }

  const authManager = getAuthManagerSafe()
  const token = await authManager?.getValidToken()
  if (!token) return null

  return {
    "x-desktop-token": token,
  }
}

function normalizeWorkspacePath(inputPath: string): string {
  const normalized = path.normalize(path.resolve(inputPath)).replace(/\\/g, "/")
  return process.platform === "win32" ? normalized.toLowerCase() : normalized
}

export async function toWorkspaceKey(inputPath: string): Promise<string> {
  const canonical = await realpath(inputPath).catch(() => inputPath)
  const normalized = normalizeWorkspacePath(canonical)
  return createHash("sha256").update(normalized).digest("hex")
}

async function quotaFetch(pathname: string, init: RequestInit = {}) {
  if (!ENFORCE_WORKSPACE_QUOTA) return null

  const headers = await getAuthHeaders()
  if (!headers) {
    return null
  }

  const apiUrl = getApiUrl().replace(/\/$/, "")
  const response = await fetch(`${apiUrl}${pathname}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...headers,
      ...(init.headers || {}),
    },
  })

  return response
}

async function parseApiError(response: Response): Promise<WorkspaceQuotaApiError> {
  const payload = await response.json().catch(() => ({} as any))
  const code = String(payload?.error || `workspace_quota_${response.status}`)
  const message = payload?.message || code
  return new WorkspaceQuotaApiError(response.status, code, message)
}

export async function getWorkspaceQuotaSummary(): Promise<WorkspaceSummary | null> {
  const response = await quotaFetch("/api/organization/workspaces/summary", {
    method: "GET",
  })

  if (!response) return null
  if (!response.ok) {
    throw await parseApiError(response)
  }

  return (await response.json()) as WorkspaceSummary
}

export async function claimWorkspaceQuota(input: {
  workspacePath: string
  workspaceName?: string | null
}) {
  const response = await quotaFetch("/api/organization/workspaces/claim", {
    method: "POST",
    body: JSON.stringify({
      workspaceKey: await toWorkspaceKey(input.workspacePath),
      workspaceName: input.workspaceName || path.basename(input.workspacePath),
    }),
  })

  if (!response) {
    return { enforced: false as const, alreadyClaimed: false }
  }

  if (!response.ok) {
    throw await parseApiError(response)
  }

  const payload = (await response.json().catch(() => ({} as any))) || {}
  return {
    enforced: true as const,
    alreadyClaimed: Boolean(payload?.alreadyClaimed),
  }
}

export async function releaseWorkspaceQuota(input: { workspacePath: string }) {
  const response = await quotaFetch("/api/organization/workspaces/release", {
    method: "POST",
    body: JSON.stringify({
      workspaceKey: await toWorkspaceKey(input.workspacePath),
    }),
  })

  if (!response) {
    return { enforced: false as const, released: false }
  }

  if (!response.ok) {
    throw await parseApiError(response)
  }

  const payload = (await response.json().catch(() => ({} as any))) || {}
  return {
    enforced: true as const,
    released: Boolean(payload?.released),
  }
}

export function isWorkspaceQuotaError(error: unknown): error is WorkspaceQuotaApiError {
  return error instanceof WorkspaceQuotaApiError
}
