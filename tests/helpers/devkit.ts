import { describe } from "bun:test"

type DevkitEnv = {
  baseUrl: string
  internalKey: string
}

export function getRequiredEnv(keys: string[]) {
  return keys.filter((key) => !process.env[key])
}

export function describeWithEnv(
  name: string,
  requiredKeys: string[],
  fn: () => void,
) {
  const missing = getRequiredEnv(requiredKeys)
  if (missing.length > 0) {
    return describe.skip(`${name} (missing ${missing.join(", ")})`, () => {})
  }
  return describe(name, fn)
}

export function getDevkitEnv(): DevkitEnv {
  const baseUrl = String(process.env.HARVEY_DEVKIT_BASE_URL || "").replace(/\/$/, "")
  const internalKey = String(process.env.HARVEY_INTERNAL_API_KEY || "")
  if (!baseUrl || !internalKey) {
    throw new Error("Missing HARVEY_DEVKIT_BASE_URL or HARVEY_INTERNAL_API_KEY")
  }
  return { baseUrl, internalKey }
}

export async function devkitFetch(
  path: string,
  options: RequestInit & { userId?: string } = {},
) {
  const env = getDevkitEnv()
  const headers = new Headers(options.headers || {})
  headers.set("x-harvey-internal-key", env.internalKey)
  if (options.userId) {
    headers.set("x-harvey-user-id", options.userId)
  }
  if (options.body && !headers.get("content-type")) {
    headers.set("content-type", "application/json")
  }
  return fetch(`${env.baseUrl}${path}`, { ...options, headers })
}
