#!/usr/bin/env node

const requiredVars = [
  "HARVEY_DEVKIT_BASE_URL",
  "HARVEY_INTERNAL_API_KEY",
  "HARVEY_API_PORT",
]

const optionalVars = [
  "HARVEY_CREDIT_CHECK",
  "HARVEY_WORKSPACE_QUOTA_ENFORCED",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_AUTH_TOKEN",
]

const placeholderPatterns = [
  /your[_-]?key/i,
  /replace[_-]?me/i,
  /example/i,
  /changeme/i,
  /^test$/i,
]

const errors = []
const warnings = []

for (const name of requiredVars) {
  const value = process.env[name]
  if (!value) {
    errors.push(`${name} is required`)
    continue
  }
  if (placeholderPatterns.some((pattern) => pattern.test(value))) {
    errors.push(`${name} contains placeholder-like value`)
  }
}

for (const name of optionalVars) {
  const value = process.env[name]
  if (!value) continue
  if (placeholderPatterns.some((pattern) => pattern.test(value))) {
    warnings.push(`${name} looks like placeholder`)
  }
}

const port = Number.parseInt(process.env.HARVEY_API_PORT || "", 10)
if (!Number.isFinite(port) || port <= 0) {
  errors.push("HARVEY_API_PORT must be a positive integer")
}

const baseUrl = process.env.HARVEY_DEVKIT_BASE_URL || ""
if (baseUrl && !/^https?:\/\//.test(baseUrl)) {
  errors.push("HARVEY_DEVKIT_BASE_URL must start with http:// or https://")
}

if (errors.length > 0) {
  console.error("[gateway-env] invalid configuration:")
  for (const error of errors) {
    console.error(` - ${error}`)
  }
  process.exit(1)
}

console.log("[gateway-env] required environment variables are set")
if (warnings.length > 0) {
  console.warn("[gateway-env] warnings:")
  for (const warning of warnings) {
    console.warn(` - ${warning}`)
  }
}
