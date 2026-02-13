import { describe, expect, it } from "bun:test"

const baseUrl = String(process.env.HARVEY_DEVKIT_BASE_URL || "").replace(/\/$/, "")

describe("desktop auth", () => {
  it("T2.8 empty code returns 400", async () => {
    if (!baseUrl) return
    const response = await fetch(`${baseUrl}/api/auth/desktop/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "" }),
    })
    expect(response.status).toBe(400)
  })

  it("T2.3 invalid code returns 401", async () => {
    if (!baseUrl) return
    const response = await fetch(`${baseUrl}/api/auth/desktop/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "invalid_code" }),
    })
    expect(response.status).toBe(401)
  })

  it("T2.9 empty refreshToken returns 400", async () => {
    if (!baseUrl) return
    const response = await fetch(`${baseUrl}/api/auth/desktop/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: "" }),
    })
    expect(response.status).toBe(400)
  })

  it("T2.6 invalid refreshToken returns 401", async () => {
    if (!baseUrl) return
    const response = await fetch(`${baseUrl}/api/auth/desktop/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: "invalid_refresh_token" }),
    })
    expect(response.status).toBe(401)
  })

  it("T2.2 exchange succeeds when auth code provided", async () => {
    if (!baseUrl) return
    const code = String(process.env.HARVEY_TEST_DESKTOP_AUTH_CODE || "")
    if (!code) return

    const response = await fetch(`${baseUrl}/api/auth/desktop/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, deviceInfo: "bun-test" }),
    })
    expect(response.ok).toBe(true)
    const payload = await response.json()
    expect(typeof payload?.token).toBe("string")
    expect(typeof payload?.refreshToken).toBe("string")
    expect(typeof payload?.expiresAt).toBe("string")
  })

  it("T2.5 refresh succeeds and T2.7 plan returns credits", async () => {
    if (!baseUrl) return
    const code = String(process.env.HARVEY_TEST_DESKTOP_AUTH_CODE_REFRESH || "")
    if (!code) return

    const exchange = await fetch(`${baseUrl}/api/auth/desktop/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, deviceInfo: "bun-test" }),
    })
    expect(exchange.ok).toBe(true)
    const exchangePayload = await exchange.json()
    const refreshToken = String(exchangePayload?.refreshToken || "")
    const token = String(exchangePayload?.token || "")
    expect(refreshToken.length).toBeGreaterThan(10)
    expect(token.length).toBeGreaterThan(10)

    const refresh = await fetch(`${baseUrl}/api/auth/desktop/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    })
    expect(refresh.ok).toBe(true)
    const refreshPayload = await refresh.json()
    expect(typeof refreshPayload?.token).toBe("string")
    expect(typeof refreshPayload?.refreshToken).toBe("string")

    const plan = await fetch(`${baseUrl}/api/desktop/user/plan`, {
      method: "GET",
      headers: {
        "x-desktop-token": token,
      },
    })
    expect(plan.ok).toBe(true)
    const planPayload = await plan.json()
    expect(typeof planPayload?.email).toBe("string")
    expect(typeof planPayload?.plan).toBe("string")
    expect(planPayload?.credits?.remainingCredits).not.toBeUndefined()
  })

  it("T2.10 invalid token returns 401", async () => {
    if (!baseUrl) return
    const response = await fetch(`${baseUrl}/api/desktop/user/plan`, {
      method: "GET",
      headers: {
        "x-desktop-token": "garbage",
      },
    })
    expect(response.status).toBe(401)
  })
})
