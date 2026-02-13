import { describe, expect, it } from "bun:test"
import { readFile, readdir } from "node:fs/promises"
import path from "node:path"

const repoRoot = path.resolve(import.meta.dir, "..", "..")
const srcRoot = path.join(repoRoot, "src")

async function listSourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const results: string[] = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...(await listSourceFiles(fullPath)))
      continue
    }
    if (!entry.isFile()) continue
    if (entry.name.includes(".test.") || entry.name.includes(".spec.")) continue
    results.push(fullPath)
  }
  return results
}

describe("no 21st.dev dependency", () => {
  it("has no runtime 21st.dev references in src/", async () => {
    const files = await listSourceFiles(srcRoot)
    const allowed = new Set(["src/main/index.ts"])
    const violations: string[] = []

    for (const filePath of files) {
      let content = ""
      try {
        content = await readFile(filePath, "utf-8")
      } catch {
        continue
      }
      if (!content.includes("21st.dev")) continue
      const relative = path.relative(repoRoot, filePath)
      if (!allowed.has(relative)) {
        violations.push(relative)
      }
    }

    expect(violations).toEqual([])
  })

  it("CSP connect-src includes harvey.dev only", async () => {
    const htmlPath = path.join(repoRoot, "src/renderer/index.html")
    const html = await readFile(htmlPath, "utf-8")
    const cspMatch =
      html.match(/http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/i) ||
      html.match(/content="([^"]+)"[^>]*http-equiv="Content-Security-Policy"/i)

    expect(cspMatch).toBeTruthy()
    const csp = cspMatch?.[1] ?? ""
    const connectSrc = csp
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("connect-src"))

    expect(connectSrc).toBeTruthy()
    expect(connectSrc).toContain("https://harvey.dev")
    expect(connectSrc).toContain("https://*.harvey.dev")
    expect(connectSrc).not.toContain("21st.dev")
  })

  it("uses harvey.dev defaults in main config", async () => {
    const configPath = path.join(repoRoot, "src/main/lib/config.ts")
    const content = await readFile(configPath, "utf-8")
    expect(content).toContain("https://api.harvey.dev")
    expect(content).toContain("DEV_BACKEND_FALLBACK")
    expect(content).toContain("PROD_BACKEND_FALLBACK")
  })

  it("uses harvey.dev for auto-updater CDN base", async () => {
    const updaterPath = path.join(repoRoot, "src/main/lib/auto-updater.ts")
    const content = await readFile(updaterPath, "utf-8")
    expect(content).toContain("https://cdn.harvey.dev/releases/desktop")
    expect(content).toContain("MAIN_VITE_HARVEY_UPDATE_CDN")
  })

  it("trusts harvey.dev in window sender validation", async () => {
    const mainWindowPath = path.join(repoRoot, "src/main/windows/main.ts")
    const content = await readFile(mainWindowPath, "utf-8")
    expect(content).toContain('"harvey.dev"')
    expect(content).toContain("trusted")
  })
})
