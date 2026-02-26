#!/usr/bin/env bun
/**
 * Boundary parsing linter: enforces parse-at-boundary.
 * Run: bun scripts/lint-boundaries.ts
 */

import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

const ROOT = join(import.meta.dir, "..")
const SRC = join(ROOT, "src")
const ROUTERS = join(SRC, "main", "lib", "trpc", "routers")

type Violation = {
  file: string
  line: number
  code: string
  msg: string
  remediation: string
}

const violations: Violation[] = []

async function collectTsFiles(dir: string): Promise<string[]> {
  const files: string[] = []
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const e of entries) {
    const full = join(dir, e.name)
    if (e.isDirectory() && e.name !== "node_modules") {
      files.push(...(await collectTsFiles(full)))
    } else if (e.name.endsWith(".ts")) {
      files.push(full)
    }
  }
  return files
}

function pathRelativeToRoot(abs: string): string {
  return abs.replace(ROOT, "").replace(/^[/\\]/, "").replace(/\\/g, "/")
}

async function lintTrpcFile(file: string, content: string) {
  const rel = pathRelativeToRoot(file)
  const lines = content.split("\n")

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.includes("as any")) {
      violations.push({
        file: rel,
        line: i + 1,
        code: "BND-001",
        msg: "Use of 'as any' at boundary",
        remediation:
          "Parse with Zod schema instead. See docs/design-docs/core-beliefs.md#parse-at-boundary",
      })
    }
  }
}

async function main() {
  const files = await collectTsFiles(ROUTERS)

  for (const f of files) {
    const content = await readFile(f, "utf-8").catch(() => "")
    await lintTrpcFile(f, content)
  }

  const allowlistPath = join(ROOT, ".lint-boundaries-allowlist.json")
  let allowlist: Record<string, string[]> = {}
  try {
    const raw = await readFile(allowlistPath, "utf-8")
    const parsed = JSON.parse(raw) as Record<string, unknown>
    for (const code of Object.keys(parsed)) {
      const val = parsed[code]
      if (Array.isArray(val) && val.every((x) => typeof x === "string")) {
        allowlist[code] = val as string[]
      }
    }
  } catch (e) {
    if (process.env.DEBUG) console.error("[lint-boundaries] allowlist load failed:", e)
  }

  const filtered = violations.filter((v) => {
    const list = allowlist[v.code]
    if (!list) return true
    const key = `${v.file}:${v.line}`
    const allowed = list.some((a) => a === key || a === `${v.file}`)
    return !allowed
  })

  if (filtered.length > 0) {
    for (const v of filtered) {
      console.error(`[${v.code}] ${v.file}:${v.line}`)
      console.error(`  ${v.msg}`)
      console.error(`  -> ${v.remediation}`)
    }
    process.exit(1)
  }

  const allowed = violations.length - filtered.length
  if (allowed > 0) console.log(`lint:boundaries OK (${allowed} grandfathered)`)
  else console.log("lint:boundaries OK")
}

main()
