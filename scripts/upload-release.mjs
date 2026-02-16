#!/usr/bin/env node

/**
 * Upload desktop release artifacts (DMG/ZIP/YML) to Cloudflare R2 using wrangler.
 *
 * This script is intentionally contract-first and environment-driven:
 * - It does not embed credentials.
 * - It requires an authenticated `wrangler` session or API token.
 *
 * Required env:
 * - R2_BUCKET: bucket name
 *
 * Optional env:
 * - R2_PREFIX: object prefix (default: releases/desktop)
 * - RELEASE_DIR: directory containing artifacts (default: ./release)
 *
 * Usage:
 *   node scripts/upload-release.mjs
 */

import { readdirSync, statSync, existsSync } from "fs"
import { join, resolve } from "path"
import { spawnSync } from "child_process"

const bucket = process.env.R2_BUCKET || ""
if (!bucket) {
  console.error("Missing env: R2_BUCKET")
  process.exit(1)
}

const releaseDir = resolve(process.env.RELEASE_DIR || join(process.cwd(), "release"))
const prefix = (process.env.R2_PREFIX || "releases/desktop").replace(/^\/+|\/+$/g, "")

if (!existsSync(releaseDir)) {
  console.error(`Release directory not found: ${releaseDir}`)
  process.exit(1)
}

function isUploadableFile(name) {
  return (
    name.endsWith(".yml") ||
    name.endsWith(".zip") ||
    name.endsWith(".dmg") ||
    name.endsWith(".blockmap")
  )
}

const files = readdirSync(releaseDir)
  .filter((name) => isUploadableFile(name))
  .map((name) => join(releaseDir, name))
  .filter((p) => statSync(p).isFile())

if (files.length === 0) {
  console.error(`No uploadable artifacts found in: ${releaseDir}`)
  console.error("Expected: *.yml, *.zip, *.dmg, *.blockmap")
  process.exit(1)
}

console.log("Uploading release artifacts to R2")
console.log(`  bucket: ${bucket}`)
console.log(`  prefix: ${prefix}`)
console.log(`  dir:    ${releaseDir}`)
console.log("")

let failed = 0
for (const filePath of files) {
  const fileName = filePath.split("/").pop()
  const objectKey = `${prefix}/${fileName}`
  const target = `${bucket}/${objectKey}`

  const result = spawnSync(
    "npx",
    ["wrangler", "r2", "object", "put", target, `--file=${filePath}`],
    { stdio: "inherit" },
  )

  if (result.status !== 0) {
    failed += 1
    console.error(`Failed uploading: ${fileName}`)
  }
}

if (failed > 0) {
  console.error(`Upload finished with failures: ${failed}`)
  process.exit(1)
}

console.log("")
console.log("Upload complete.")

