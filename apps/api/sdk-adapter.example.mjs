// Set HARVEY_SDK_MODULE to this file path (or your real SDK adapter module)
// Example:
// HARVEY_SDK_MODULE=/Users/you/Harvey/apps/api/sdk-adapter.example.mjs

export async function authorizeHarveyRequest({ headers }) {
  const tenantId = headers["x-tenant-id"]
  const userId = headers["x-user-id"] || "anonymous"

  if (!tenantId || Array.isArray(tenantId)) {
    throw new Error("Missing x-tenant-id")
  }

  // TODO: invoke your real auth/rate-limit/tenant-isolation SDK here
  // and return validated tenant/user/workspace context.
  return {
    tenantId,
    userId: Array.isArray(userId) ? userId[0] : userId,
    workspacePath: `/data/tenants/${tenantId}/workspace`,
  }
}
