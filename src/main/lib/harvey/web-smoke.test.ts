import { afterAll, describe, expect, it } from "bun:test"
import { startHarveyApiServer } from "./openai-api"

describe("harvey web smoke", () => {
  const server = startHarveyApiServer(0)

  const getBaseUrl = async () => {
    for (let i = 0; i < 40; i += 1) {
      const port = server.getPort()
      if (port > 0) {
        return `http://localhost:${port}`
      }
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    throw new Error("Harvey server did not bind a port")
  }

  afterAll(async () => {
    await server.close()
  })

  it("serves /web html", async () => {
    const baseUrl = await getBaseUrl()
    const res = await fetch(`${baseUrl}/web`)
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html.toLowerCase()).toContain("<!doctype html")
  })
})
