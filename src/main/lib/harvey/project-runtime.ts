import { spawn } from "node:child_process"
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises"
import path from "node:path"

type ProjectPayload = {
  id: string
  organizationId: string
  name: string
  serverPath: string
  status: string
}

type MemberRolePayload = {
  organizationId: string
  userId: string
  role: string
  workspaceLimit: number | null
}

function devkitConfig() {
  const baseUrl = process.env.HARVEY_DEVKIT_BASE_URL || ""
  const internalKey = process.env.HARVEY_INTERNAL_API_KEY || ""
  if (!baseUrl || !internalKey) {
    throw new Error("DevKit internal API is not configured")
  }
  return { baseUrl: baseUrl.replace(/\/$/, ""), internalKey }
}

async function fetchDevKitInternal(input: {
  path: string
  userId?: string
}): Promise<Response> {
  const cfg = devkitConfig()
  return fetch(`${cfg.baseUrl}${input.path}`, {
    method: "GET",
    headers: {
      "x-harvey-internal-key": cfg.internalKey,
      ...(input.userId ? { "x-harvey-user-id": input.userId } : {}),
    },
  })
}

export async function resolveProjectForUser(input: {
  projectId: string
  userId: string
  expectedOrgId?: string
}) {
  const response = await fetchDevKitInternal({
    path: `/api/internal/projects/${encodeURIComponent(input.projectId)}/resolve`,
    userId: input.userId,
  })
  if (!response.ok) {
    if (response.status === 403) throw new Error("Forbidden project access")
    if (response.status === 404) throw new Error("Project not found")
    throw new Error(`Project resolve failed: ${response.status}`)
  }

  const payload = (await response.json().catch(() => ({}))) as {
    project?: ProjectPayload
  }
  const project = payload.project
  if (!project) {
    throw new Error("Project resolve returned invalid payload")
  }

  if (input.expectedOrgId && project.organizationId !== input.expectedOrgId) {
    throw new Error("Project organization mismatch")
  }

  return project
}

export async function getMemberRole(input: { organizationId: string; userId: string }) {
  const response = await fetchDevKitInternal({
    path: `/api/internal/orgs/${encodeURIComponent(input.organizationId)}/members/${encodeURIComponent(input.userId)}/role`,
  })
  if (!response.ok) {
    if (response.status === 404) throw new Error("Member not found")
    throw new Error(`Member role resolve failed: ${response.status}`)
  }

  const payload = (await response.json().catch(() => ({}))) as MemberRolePayload
  return payload.role
}

export function canWriteByRole(role: string) {
  const normalized = String(role || "").toLowerCase()
  return normalized !== "viewer"
}

export function resolveSafePath(projectRoot: string, relativePath: string | null | undefined) {
  const root = path.resolve(projectRoot)
  const rel = String(relativePath || ".")

  if (path.isAbsolute(rel)) {
    throw new Error("Absolute paths are not allowed")
  }

  const target = path.resolve(root, rel)
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`
  if (target !== root && !target.startsWith(rootWithSep)) {
    throw new Error("Path escapes project root")
  }
  return target
}

export async function listProjectDirectory(input: {
  projectRoot: string
  relativePath?: string
}) {
  const target = resolveSafePath(input.projectRoot, input.relativePath)
  const entries = await readdir(target, { withFileTypes: true })
  return Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(target, entry.name)
      const info = await stat(entryPath)
      return {
        name: entry.name,
        type: entry.isDirectory() ? "dir" : "file",
        size: info.size,
        mtimeMs: info.mtimeMs,
      }
    }),
  )
}

export async function readProjectFile(input: {
  projectRoot: string
  relativePath: string
}) {
  const target = resolveSafePath(input.projectRoot, input.relativePath)
  const content = await readFile(target, "utf8")
  return { content, path: target }
}

export async function writeProjectFile(input: {
  projectRoot: string
  relativePath: string
  content: string
}) {
  const target = resolveSafePath(input.projectRoot, input.relativePath)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, input.content, "utf8")
  return { path: target }
}

export async function execInProject(input: {
  projectRoot: string
  command: string
  args?: string[]
  cwd?: string
  timeoutMs?: number
  maxOutputBytes?: number
}) {
  const command = String(input.command || "").trim()
  if (!command) throw new Error("command is required")

  const cwd = resolveSafePath(input.projectRoot, input.cwd || ".")
  const args = Array.isArray(input.args) ? input.args.map(String) : []
  const timeoutMs = Math.max(1_000, Math.min(Number(input.timeoutMs || 60_000), 600_000))
  const maxOutputBytes = Math.max(
    4 * 1024,
    Math.min(Number(input.maxOutputBytes || 1024 * 1024), 10 * 1024 * 1024),
  )

  let stdoutBytes = 0
  let stderrBytes = 0
  let stdout = ""
  let stderr = ""
  let stdoutTruncated = false
  let stderrTruncated = false
  let timeoutHit = false
  const startedAt = Date.now()

  const appendLimited = (
    current: string,
    chunk: Buffer,
    total: number,
  ): { value: string; bytes: number; truncated: boolean } => {
    if (total >= maxOutputBytes) {
      return { value: current, bytes: total, truncated: true }
    }
    const remaining = maxOutputBytes - total
    const next = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk
    return {
      value: current + next.toString("utf8"),
      bytes: total + next.byteLength,
      truncated: chunk.byteLength > remaining,
    }
  }

  return await new Promise<{
    exitCode: number | null
    stdout: string
    stderr: string
    stdoutTruncated: boolean
    stderrTruncated: boolean
    timeoutHit: boolean
    durationMs: number
  }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      shell: false,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    })

    const timer = setTimeout(() => {
      timeoutHit = true
      child.kill("SIGKILL")
    }, timeoutMs)

    child.stdout?.on("data", (chunk: Buffer) => {
      const appended = appendLimited(stdout, chunk, stdoutBytes)
      stdout = appended.value
      stdoutBytes = appended.bytes
      stdoutTruncated = stdoutTruncated || appended.truncated
    })

    child.stderr?.on("data", (chunk: Buffer) => {
      const appended = appendLimited(stderr, chunk, stderrBytes)
      stderr = appended.value
      stderrBytes = appended.bytes
      stderrTruncated = stderrTruncated || appended.truncated
    })

    child.on("error", (error) => {
      clearTimeout(timer)
      reject(error)
    })

    child.on("close", (code) => {
      clearTimeout(timer)
      resolve({
        exitCode: code,
        stdout,
        stderr,
        stdoutTruncated,
        stderrTruncated,
        timeoutHit,
        durationMs: Date.now() - startedAt,
      })
    })
  })
}
