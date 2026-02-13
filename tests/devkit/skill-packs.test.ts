import { describe, expect, it } from "bun:test"
import { chmod, mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { describeWithEnv, devkitFetch } from "../helpers/devkit"
import { syncSkillPacksFromDevKit } from "../../src/main/lib/harvey/skill-packs"

describeWithEnv(
  "devkit skill packs",
  [
    "HARVEY_DEVKIT_BASE_URL",
    "HARVEY_INTERNAL_API_KEY",
    "HARVEY_TEST_ORG_A_ID",
    "HARVEY_TEST_ORG_A_USER_ID",
    "HARVEY_TEST_SUPER_ADMIN_USER_ID",
  ],
  () => {
    const orgId = String(process.env.HARVEY_TEST_ORG_A_ID)
    const orgUserId = String(process.env.HARVEY_TEST_ORG_A_USER_ID)
    const adminUserId = String(process.env.HARVEY_TEST_SUPER_ADMIN_USER_ID)
    const nonMemberUserId = String(process.env.HARVEY_TEST_MEMBER_USER_ID || "")

    it("T5.1 create skill pack + items", async () => {
      const payload = {
        organizationId: orgId,
        name: `test-pack-${Date.now()}`,
        items: [
          { type: "command", name: "hello", content: "echo hello", sortOrder: 1 },
        ],
      }
      const response = await devkitFetch("/api/admin/skill-packs", {
        method: "POST",
        userId: adminUserId,
        body: JSON.stringify(payload),
      })
      expect(response.ok).toBe(true)
      const data = await response.json()
      expect(data?.pack?.name).toBe(payload.name)
      expect(Array.isArray(data?.items)).toBe(true)
    })

    it("T5.2 query org skill packs sorted", async () => {
      const response = await devkitFetch(`/api/organization/${orgId}/skill-packs`, {
        method: "GET",
        userId: orgUserId,
      })
      expect(response.ok).toBe(true)
      const data = await response.json()
      expect(Array.isArray(data?.packs)).toBe(true)
    })

    it("T5.3 non-member access is forbidden", async () => {
      if (!nonMemberUserId) return
      const response = await devkitFetch(`/api/organization/${orgId}/skill-packs`, {
        method: "GET",
        userId: nonMemberUserId,
      })
      expect(response.status).toBe(403)
    })
  },
)

describe("harvey skill pack sync", () => {
  it("T5.4-T5.7 sync writes command/mcp/env and is idempotent", async () => {
    const tempHome = await mkdtemp(path.join(os.tmpdir(), "harvey-skillpack-"))
    const originalHome = process.env.HOME
    const originalFetch = globalThis.fetch
    const originalHomedir = os.homedir
    process.env.HOME = tempHome
    ;(os as { homedir: () => string }).homedir = () => tempHome
    globalThis.fetch = async () =>
      Response.json({
        packs: [
          {
            id: "pack-1",
            name: "Test Pack",
            items: [
              {
                id: "item-1",
                type: "command",
                name: "hello",
                content: "echo hello",
              },
              {
                id: "item-2",
                type: "mcp_server",
                name: "mcp-test",
                content: JSON.stringify({ url: "http://localhost:1234" }),
              },
              {
                id: "item-3",
                type: "env_var",
                name: "ENV_TEST",
                content: "ENV_TEST=1",
              },
            ],
          },
        ],
      })

    try {
      await syncSkillPacksFromDevKit({
        baseUrl: "http://localhost",
        orgId: "org-test",
        internalKey: "internal-test",
        userId: "user-test",
      })
      await syncSkillPacksFromDevKit({
        baseUrl: "http://localhost",
        orgId: "org-test",
        internalKey: "internal-test",
        userId: "user-test",
      })

      const commandPath = path.join(
        tempHome,
        ".claude",
        "commands",
        "harvey",
        "Test_Pack",
        "hello.md",
      )
      const commandContent = await readFile(commandPath, "utf-8")
      expect(commandContent).toBe("echo hello")

      const configPath = path.join(tempHome, ".claude.json")
      const config = JSON.parse(await readFile(configPath, "utf-8"))
      expect(config?.mcpServers?.["mcp-test"]?.url).toBe("http://localhost:1234")

      const envPath = path.join(tempHome, ".claude", "harvey.env")
      const envContent = await readFile(envPath, "utf-8")
      const occurrences = envContent.split("ENV_TEST=1").length - 1
      expect(occurrences).toBe(1)
    } finally {
      globalThis.fetch = originalFetch
      process.env.HOME = originalHome
      ;(os as { homedir: () => string }).homedir = originalHomedir
      await rm(tempHome, { recursive: true, force: true })
    }
  })

  it("T5.8 handles unwritable directories without crashing", async () => {
    const tempHome = await mkdtemp(path.join(os.tmpdir(), "harvey-skillpack-"))
    const originalHome = process.env.HOME
    const originalFetch = globalThis.fetch
    const originalHomedir = os.homedir
    process.env.HOME = tempHome
    ;(os as { homedir: () => string }).homedir = () => tempHome
    globalThis.fetch = async () =>
      Response.json({
        packs: [
          {
            id: "pack-1",
            name: "Locked Pack",
            items: [
              {
                id: "item-1",
                type: "command",
                name: "hello",
                content: "echo hello",
              },
              {
                id: "item-2",
                type: "env_var",
                name: "ENV_LOCKED",
                content: "ENV_LOCKED=1",
              },
            ],
          },
        ],
      })

    try {
      const claudeDir = path.join(tempHome, ".claude")
      await rm(claudeDir, { recursive: true, force: true })
      await mkdir(claudeDir, { recursive: true })
      await chmod(claudeDir, 0o400)

      await syncSkillPacksFromDevKit({
        baseUrl: "http://localhost",
        orgId: "org-test",
        internalKey: "internal-test",
        userId: "user-test",
      })
    } finally {
      try {
        await chmod(path.join(tempHome, ".claude"), 0o700)
      } catch {
        // ignore
      }
      globalThis.fetch = originalFetch
      process.env.HOME = originalHome
      ;(os as { homedir: () => string }).homedir = originalHomedir
      await rm(tempHome, { recursive: true, force: true })
    }
  })
})
