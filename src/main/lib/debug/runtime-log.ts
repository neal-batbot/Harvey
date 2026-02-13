import { existsSync } from "node:fs"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"

type RuntimeLogOptions = {
  baseDir?: string
  fileName?: string
  maxBytes?: number
}

const DEFAULT_FILE_NAME = "harvey-runtime.log"
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024 // 2MB
const require = createRequire(import.meta.url)

function resolveBaseDir(baseDir?: string): string {
  if (baseDir) return baseDir
  try {
    const electron = require("electron")
    const app = electron?.app
    if (app?.isReady?.()) {
      return app.getPath("userData")
    }
  } catch {
    // Ignore in non-electron test/runtime environments.
  }
  return process.cwd()
}

export function getRuntimeLogPath(options?: RuntimeLogOptions): string {
  const baseDir = resolveBaseDir(options?.baseDir)
  const logsDir = join(baseDir, "logs")
  return join(logsDir, options?.fileName || DEFAULT_FILE_NAME)
}

async function rotateIfNeeded(
  filePath: string,
  maxBytes: number,
): Promise<void> {
  if (!existsSync(filePath)) return

  const content = await readFile(filePath)
  if (content.byteLength < maxBytes) return

  const backupPath = `${filePath}.1`
  await rename(filePath, backupPath).catch(() => {
    // Ignore rotate failures; we still want to append current logs.
  })
}

export async function appendRuntimeLog(
  message: string,
  options?: RuntimeLogOptions,
): Promise<void> {
  const filePath = getRuntimeLogPath(options)
  const logsDir = dirname(filePath)
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES
  const line = `[${new Date().toISOString()}] ${message}\n`

  await mkdir(logsDir, { recursive: true })
  await rotateIfNeeded(filePath, maxBytes)

  const existing = existsSync(filePath) ? await readFile(filePath, "utf8") : ""
  await writeFile(filePath, existing + line, "utf8")
}

export function logRuntime(message: string): void {
  appendRuntimeLog(message).catch((error) => {
    console.warn("[runtime-log] append failed:", error)
  })
}
