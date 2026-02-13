import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import type { HostAdapter } from "./index"
import { DESKTOP_DEFAULT_CAPABILITIES } from "./index"

async function listFilesRecursive(rootPath: string, maxDepth = 4): Promise<string[]> {
  const out: string[] = []

  async function walk(current: string, depth: number) {
    if (depth > maxDepth) return
    const items = await readdir(current, { withFileTypes: true })
    for (const item of items) {
      const full = path.join(current, item.name)
      if (item.isDirectory()) {
        await walk(full, depth + 1)
      } else if (item.isFile()) {
        out.push(full)
      }
    }
  }

  await walk(rootPath, 0)
  return out
}

export class DesktopHostAdapter implements HostAdapter {
  getCapabilities() {
    return DESKTOP_DEFAULT_CAPABILITIES
  }

  async readFile(filePath: string): Promise<string> {
    return readFile(filePath, "utf8")
  }

  async listFiles(rootPath: string): Promise<string[]> {
    return listFilesRecursive(rootPath)
  }

  async openExternal(url: string): Promise<void> {
    if (typeof globalThis.window !== "undefined" && (window as any).desktopApi?.openExternal) {
      await (window as any).desktopApi.openExternal(url)
      return
    }

    const { shell } = await import("electron")
    await shell.openExternal(url)
  }
}
