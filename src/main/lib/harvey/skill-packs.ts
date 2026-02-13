import fs from "node:fs/promises"
import path from "node:path"
import os from "node:os"

type SkillPackItem = {
  id: string
  type: string
  name: string
  content: string
  sortOrder?: number | null
}

type SkillPack = {
  id: string
  name: string
  description?: string | null
  items?: SkillPackItem[]
}

function getClaudeConfigPath() {
  return path.join(os.homedir(), ".claude.json")
}

function getCommandsRoot() {
  return path.join(os.homedir(), ".claude", "commands", "harvey")
}

function sanitizeName(name: string) {
  return name.replace(/[^\w\-]+/g, "_").slice(0, 80)
}

async function readClaudeConfig(): Promise<Record<string, any>> {
  try {
    const raw = await fs.readFile(getClaudeConfigPath(), "utf-8")
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

async function writeClaudeConfig(config: Record<string, any>) {
  await fs.writeFile(getClaudeConfigPath(), JSON.stringify(config, null, 2))
}

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true })
}

async function installCommand(packName: string, item: SkillPackItem) {
  try {
    const packDir = path.join(getCommandsRoot(), sanitizeName(packName))
    await ensureDir(packDir)
    const filePath = path.join(packDir, `${sanitizeName(item.name)}.md`)
    await fs.writeFile(filePath, item.content || "")
  } catch (error) {
    console.warn("[SkillPack] Failed to install command", item.name, error)
  }
}

async function installMcpServer(item: SkillPackItem) {
  try {
    const config = await readClaudeConfig()
    const servers = config.mcpServers || {}
    const payload = JSON.parse(item.content || "{}")
    servers[item.name] = payload
    config.mcpServers = servers
    await writeClaudeConfig(config)
  } catch (error) {
    console.warn("[SkillPack] Failed to install MCP server for", item.name, error)
  }
}

async function installEnvVar(item: SkillPackItem) {
  try {
    const envPath = path.join(os.homedir(), ".claude", "harvey.env")
    await ensureDir(path.dirname(envPath))
    const content = String(item.content || "").trim()
    if (!content) return
    let existing = ""
    try {
      existing = await fs.readFile(envPath, "utf-8")
    } catch {
      existing = ""
    }
    const lines = existing
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean)
    if (lines.includes(content)) return
    const normalized =
      existing.length > 0 && !existing.endsWith("\n") ? `${existing}\n` : existing
    await fs.writeFile(envPath, `${normalized}${content}\n`)
  } catch (error) {
    console.warn("[SkillPack] Failed to install env var for", item.name, error)
  }
}

export async function syncSkillPacksFromDevKit(input: {
  baseUrl: string
  orgId: string
  internalKey: string
  userId: string
}) {
  if (!input.baseUrl || !input.orgId || !input.internalKey || !input.userId) return

  const url = `${input.baseUrl.replace(/\/$/, "")}/api/organization/${input.orgId}/skill-packs`
  const response = await fetch(url, {
    headers: {
      "x-harvey-internal-key": input.internalKey,
      "x-harvey-user-id": input.userId,
    },
  })
  if (!response.ok) {
    console.warn("[SkillPack] Failed to fetch packs:", response.status)
    return
  }
  const data = await response.json().catch(() => ({}))
  const packs: SkillPack[] = data?.packs || []
  for (const pack of packs) {
    const items = pack.items || []
    for (const item of items) {
      if (item.type === "command") {
        await installCommand(pack.name, item)
      } else if (item.type === "mcp_server") {
        await installMcpServer(item)
      } else if (item.type === "env_var") {
        await installEnvVar(item)
      }
    }
  }
}
