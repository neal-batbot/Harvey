import { expect, it } from "bun:test"
import { describeWithEnv, devkitFetch } from "../helpers/devkit"

const required = ["HARVEY_DEVKIT_BASE_URL", "HARVEY_INTERNAL_API_KEY"]

describeWithEnv("credit consume", required, () => {
  it("T4.2 credits insufficient returns 402", async () => {
    const userId = String(process.env.HARVEY_TEST_NO_CREDITS_USER_ID || "")
    if (!userId) return
    const response = await devkitFetch("/api/credits/consume", {
      method: "POST",
      userId,
      body: JSON.stringify({ credits: 1 }),
    })
    expect(response.status).toBe(402)
  })

  it("T4.1 credits consume succeeds when balance is enough", async () => {
    const userId = String(process.env.HARVEY_TEST_CREDITS_USER_ID || "")
    if (!userId) return
    const organizationId = process.env.HARVEY_TEST_ORG_A_ID
    const response = await devkitFetch("/api/credits/consume", {
      method: "POST",
      userId,
      body: JSON.stringify({
        credits: 1,
        scene: "ai_agent_session",
        metadata: { chat_id: "test-chat", sub_chat_id: "test-sub" },
        organizationId,
      }),
    })
    expect(response.ok).toBe(true)
    const payload = await response.json()
    expect(typeof payload?.remainingCredits).toBe("number")
  })

  it("T4.4 consume accepts metadata and admin usage is queryable", async () => {
    const userId = String(process.env.HARVEY_TEST_CREDITS_USER_ID || "")
    const adminId = String(process.env.HARVEY_TEST_SUPER_ADMIN_USER_ID || "")
    const organizationId = String(process.env.HARVEY_TEST_ORG_A_ID || "")
    if (!userId || !adminId || !organizationId) return

    const response = await devkitFetch("/api/credits/consume", {
      method: "POST",
      userId,
      body: JSON.stringify({
        credits: 1,
        scene: "ai_agent_token",
        metadata: { chat_id: "obs-chat", sub_chat_id: "obs-sub" },
        organizationId,
      }),
    })
    expect(response.ok).toBe(true)
    const payload = await response.json()
    expect(typeof payload?.remainingCredits).toBe("number")

    const usage = await devkitFetch(`/api/admin/usage?organizationId=${organizationId}`, {
      method: "GET",
      userId: adminId,
    })
    expect(usage.ok).toBe(true)
    const usagePayload = await usage.json()
    expect(typeof usagePayload?.totalConsumed).toBe("number")
  })
})
