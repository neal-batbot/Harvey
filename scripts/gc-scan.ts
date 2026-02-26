#!/usr/bin/env bun
/**
 * Garbage collection scanner: finds deviations from golden principles.
 * Run: bun scripts/gc-scan.ts [--report-only]
 * Output: JSON report of violations with severity.
 */

import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

const ROOT = join(import.meta.dir, "..")
const SRC = join(ROOT, "src")

type Finding = {
  severity: "high" | "medium" | "low"
  code: string
  file: string
  line?: number
  message: string
}

const findings: Finding[] = []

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

function rel(file: string): string {
  return file.replace(ROOT, "").replace(/^[/\\]/, "").replace(/\\/g, "/")
}

async function main() {
  const reportOnly = process.argv.includes("--report-only")
  const files = await collectTsFiles(SRC)

  for (const f of files) {
    const content = await readFile(f, "utf-8").catch(() => "")
    const lines = content.split("\n")
    const r = rel(f)

    if (lines.length > 1000) {
      findings.push({
        severity: "high",
        code: "GC-FILE-SIZE",
        file: r,
        message: `File has ${lines.length} lines (target: <1000)`,
      })
    }

    const consoleCalls = content.match(/console\.(log|warn|error)\(/g)
    if (consoleCalls && consoleCalls.length > 5 && content.includes("src/main/")) {
      const unstruct = content.match(/console\.\w+\([^[]/g)
      if (unstruct && unstruct.length > 0) {
        findings.push({
          severity: "medium",
          code: "GC-LOGGING",
          file: r,
          message: `~${consoleCalls.length} console calls, consider [TAG] format`,
        })
      }
    }

    if (content.includes("mock-api") && content.includes("from")) {
      findings.push({
        severity: "medium",
        code: "GC-MOCK-API",
        file: r,
        message: "Imports deprecated mock-api.ts",
      })
    }

    if (content.includes('"use client"') && r.includes("renderer/")) {
      findings.push({
        severity: "low",
        code: "GC-USE-CLIENT",
        file: r,
        message: "Next.js directive in Electron renderer",
      })
    }
  }

  const report = {
    timestamp: new Date().toISOString(),
    totalFindings: findings.length,
    bySeverity: {
      high: findings.filter((x) => x.severity === "high").length,
      medium: findings.filter((x) => x.severity === "medium").length,
      low: findings.filter((x) => x.severity === "low").length,
    },
    findings,
  }

  if (reportOnly) {
    console.log(JSON.stringify(report, null, 2))
    return
  }

  if (findings.length > 0) {
    console.log(`gc:scan found ${findings.length} deviations (run gc:report for JSON)`)
    for (const f of findings.slice(0, 20)) {
      console.log(`  [${f.severity}] ${f.file}: ${f.message}`)
    }
    if (findings.length > 20) {
      console.log(`  ... and ${findings.length - 20} more`)
    }
  } else {
    console.log("gc:scan OK")
  }
}

main()
