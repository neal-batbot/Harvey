#!/usr/bin/env bun
/**
 * Architecture linter: enforces dependency direction.
 * Run: bun scripts/lint-architecture.ts
 */

import { readdir, readFile } from "node:fs/promises"
import { join, resolve, dirname } from "node:path"

const ROOT = join(import.meta.dir, "..")
const SRC = join(ROOT, "src")
const PACKAGES = join(ROOT, "packages")

type Violation = {
  file: string
  line: number
  code: string
  msg: string
  remediation: string
}

const violations: Violation[] = []

function addViolation(
  file: string,
  line: number,
  code: string,
  msg: string,
  remediation: string
) {
  violations.push({ file, line, code, msg, remediation })
}

async function collectTsFiles(dir: string, base = dir): Promise<string[]> {
  const files: string[] = []
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const e of entries) {
    const full = join(dir, e.name)
    if (e.isDirectory()) {
      if (!["node_modules", ".git", "out", "dist", ".claude"].includes(e.name)) {
        files.push(...(await collectTsFiles(full, base)))
      }
    } else if (e.name.endsWith(".ts") || e.name.endsWith(".tsx")) {
      files.push(full)
    }
  }
  return files
}

function extractImports(content: string): { line: number; spec: string; isType: boolean }[] {
  const results: { line: number; spec: string; isType: boolean }[] = []
  const lines = content.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const typeMatch = line.match(/import\s+type\s+.*\s+from\s+["']([^"']+)["']/)
    const normalMatch = line.match(/import\s+.*\s+from\s+["']([^"']+)["']/)
    if (typeMatch) {
      results.push({ line: i + 1, spec: typeMatch[1], isType: true })
    } else if (normalMatch) {
      results.push({ line: i + 1, spec: normalMatch[1], isType: false })
    }
  }
  return results
}

function resolveImport(spec: string, fromFile: string): string | null {
  if (spec.startsWith(".")) {
    const fromDir = dirname(fromFile)
    return resolve(fromDir, spec)
  }
  if (spec.startsWith("@/")) {
    return join(SRC, "renderer", spec.slice(2))
  }
  return null
}

function pathRelativeToRoot(abs: string): string {
  const p = abs.replace(ROOT, "").replace(/^[/\\]/, "")
  return p
}

function isInRenderer(file: string): boolean {
  const rel = pathRelativeToRoot(file)
  return rel.startsWith("src/renderer/")
}

function isInMainDb(file: string): boolean {
  const rel = pathRelativeToRoot(file)
  return rel.startsWith("src/main/lib/db/")
}

function isInPackages(file: string): boolean {
  const rel = pathRelativeToRoot(file)
  return rel.startsWith("packages/")
}

function pointsToMain(spec: string): boolean {
  return (
    spec.includes("/main/") ||
    spec.includes("\\main\\") ||
    spec.match(/\.\.\/.*main\//) ||
    spec.match(/\.\.\\.*main\\./)
  )
}

function pointsToHarvey(spec: string): boolean {
  return spec.includes("/harvey/") || spec.includes("\\harvey\\")
}

function pointsToTrpc(spec: string): boolean {
  return spec.includes("/trpc/") || spec.includes("\\trpc\\")
}

function pointsToSrc(spec: string): boolean {
  return spec.includes("/src/") || spec.includes("\\src\\") || spec.startsWith("src/")
}

async function lintFile(file: string, content: string) {
  const rel = pathRelativeToRoot(file)
  const imports = extractImports(content)

  for (const { line, spec, isType } of imports) {
    if (spec.startsWith(".") || spec.startsWith("@/")) {
      const resolved = resolveImport(spec, file)
      if (!resolved) continue
      const resolvedNorm = resolved.replace(/\\/g, "/")
      const rootNorm = ROOT.replace(/\\/g, "/")
      const inMain = resolvedNorm.includes("/src/main/")
      const inHarvey = resolvedNorm.includes("/lib/harvey/")
      const inTrpc = resolvedNorm.includes("/lib/trpc/")
      const inSrc = resolvedNorm.includes(rootNorm + "/src/")

      if (isInRenderer(file)) {
        if (inMain && !isType) {
          addViolation(
            rel,
            line,
            "ARCH-001",
            `Renderer must not import from main (non-type): ${spec}`,
            "Move shared types to src/shared/ or access via tRPC Provider. See docs/architecture/ARCHITECTURE.md#boundary-rules"
          )
        }
      }

      if (isInMainDb(file)) {
        if (inHarvey || inTrpc) {
          addViolation(
            rel,
            line,
            "ARCH-002",
            `db/ must not import from harvey or trpc: ${spec}`,
            "Keep Repo layer independent. See docs/architecture/ARCHITECTURE.md"
          )
        }
      }
    }
  }

  if (isInPackages(file)) {
    for (const { line, spec } of imports) {
      if (pointsToSrc(spec) || spec.startsWith(".")) {
        const resolved = resolveImport(spec, file)
        if (resolved && pathRelativeToRoot(resolved).startsWith("src/")) {
          addViolation(
            rel,
            line,
            "ARCH-003",
            `packages/ must not import from src/: ${spec}`,
            "Keep packages self-contained. See docs/architecture/ARCHITECTURE.md"
          )
        }
      }
    }
  }
}

async function main() {
  const files = [
    ...(await collectTsFiles(join(SRC, "renderer"))),
    ...(await collectTsFiles(join(SRC, "main", "lib", "db"))),
    ...(await collectTsFiles(PACKAGES)),
  ]

  for (const f of files) {
    const content = await readFile(f, "utf-8").catch(() => "")
    await lintFile(f, content)
  }

  const allowlistPath = join(ROOT, ".lint-arch-allowlist.json")
  let allowlist: Record<string, string[]> = {}
  try {
    const raw = await readFile(allowlistPath, "utf-8")
    const parsed = JSON.parse(raw) as Record<string, string[]>
    for (const code of ["ARCH-001", "ARCH-002", "ARCH-003"]) {
      if (Array.isArray(parsed[code])) allowlist[code] = parsed[code]
    }
  } catch {
    /* no allowlist */
  }

  const filtered = violations.filter((v) => {
    const list = allowlist[v.code]
    if (!list) return true
    const key = `${v.file}:${v.line}`
    return !list.some((a) => a === key || a === v.file)
  })

  if (filtered.length > 0) {
    for (const v of filtered) {
      console.error(`[${v.code}] ${v.file}:${v.line}`)
      console.error(`  ${v.msg}`)
      console.error(`  -> ${v.remediation}`)
    }
    process.exit(1)
  }

  const allowedCount = violations.length - filtered.length
  if (allowedCount > 0) {
    console.log(`lint:arch OK (${allowedCount} grandfathered)`)
  } else {
    console.log("lint:arch OK")
  }
}

main()
