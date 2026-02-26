#!/usr/bin/env bun
/**
 * Taste invariants linter: file size, naming, stale patterns.
 * Run: bun scripts/lint-taste.ts
 * Options: --fix-report to emit a report of violations (no exit 1)
 */

import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

const ROOT = join(import.meta.dir, "..")
const SRC = join(ROOT, "src")
const WARN_LINES = 500
const ERROR_LINES = 1000

type Violation = {
  file: string
  line?: number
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
    if (e.isDirectory()) {
      if (!["node_modules", ".git", "out", "dist", ".claude", "harvey-devkit"].includes(e.name)) {
        files.push(...(await collectTsFiles(full)))
      }
    } else if (e.name.endsWith(".ts") || e.name.endsWith(".tsx")) {
      files.push(full)
    }
  }
  return files
}

function pathRelativeToRoot(abs: string): string {
  const norm = abs.replace(/\\/g, "/")
  const rootNorm = ROOT.replace(/\\/g, "/")
  return norm.replace(rootNorm, "").replace(/^[/\\]/, "")
}

const allowlistPath = join(ROOT, ".lint-taste-allowlist.json")

async function loadAllowlist(): Promise<Record<string, string[]>> {
  try {
    const raw = await readFile(allowlistPath, "utf-8")
    const parsed = JSON.parse(raw) as Record<string, string[]>
    const out: Record<string, string[]> = {}
    for (const k of Object.keys(parsed)) {
      if (Array.isArray(parsed[k])) out[k] = parsed[k]
    }
    return out
  } catch {
    return {}
  }
}

async function main() {
  const fixReport = process.argv.includes("--fix-report")
  const files = await collectTsFiles(SRC)
  const allowlist = await loadAllowlist()

  for (const f of files) {
    const content = await readFile(f, "utf-8").catch(() => "")
    const rel = pathRelativeToRoot(f)
    const lines = content.split("\n")
    const lineCount = lines.length

    if (lineCount >= ERROR_LINES) {
      const key = `${rel}`
      if (!allowlist["TASTE-001"]?.includes(key)) {
        violations.push({
          file: rel,
          code: "TASTE-001",
          msg: `File has ${lineCount} lines (limit: ${ERROR_LINES})`,
          remediation:
            "Split into smaller modules. See docs/exec-plans/tech-debt-tracker.md",
        })
      }
    } else if (lineCount >= WARN_LINES && !fixReport) {
      const key = `${rel}`
      if (!allowlist["TASTE-001W"]?.includes(key)) {
        violations.push({
          file: rel,
          code: "TASTE-001W",
          msg: `File has ${lineCount} lines (warn above ${WARN_LINES})`,
          remediation: "Consider splitting. See docs/design-docs/core-beliefs.md",
        })
      }
    }

    if (content.includes('"use client"') && rel.includes("renderer/")) {
      violations.push({
        file: rel,
        code: "TASTE-002",
        msg: '"use client" is a Next.js directive; remove in Electron',
        remediation: "Remove the directive. See docs/exec-plans/tech-debt-tracker.md",
      })
    }

    if (content.includes("from") && content.includes("mock-api")) {
      violations.push({
        file: rel,
        code: "TASTE-003",
        msg: "mock-api.ts is DEPRECATED",
        remediation: "Use tRPC instead. See CLAUDE.md",
      })
    }
  }

  const filtered = violations.filter((v) => {
    const list = allowlist[v.code]
    if (!list || !Array.isArray(list)) return true
    return !list.includes(v.file)
  })

  const fatal = filtered.filter((v) => v.code === "TASTE-001")
  const warnings = filtered.filter((v) => v.code !== "TASTE-001")

  if (fixReport) {
    console.log(JSON.stringify({ violations: filtered }, null, 2))
    return
  }

  for (const v of fatal) {
    console.error(`[${v.code}] ${v.file}`)
    console.error(`  ${v.msg}`)
    console.error(`  -> ${v.remediation}`)
  }

  if (fatal.length > 0) {
    process.exit(1)
  }

  if (warnings.length > 0 && !process.env.LINT_TASTE_IGNORE_WARN) {
    for (const v of warnings) {
      console.warn(`[${v.code}] ${v.file}`)
      console.warn(`  ${v.msg}`)
    }
  }

  console.log("lint:taste OK")
}

main()
