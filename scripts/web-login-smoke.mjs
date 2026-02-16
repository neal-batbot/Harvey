#!/usr/bin/env node
/* eslint-disable no-console */
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const BASE_URL = process.env.HARVEY_WEB_BASE_URL || "http://localhost:5173"
const SCREENSHOT_PATH = process.env.HARVEY_WEB_SMOKE_SCREENSHOT || "/tmp/harvey-mvp/web-login-smoke.png"
const TIMEOUT_MS = Number(process.env.HARVEY_WEB_SMOKE_TIMEOUT_MS || "20000")

const install = spawnSync(
  "npx",
  ["-y", "-p", "playwright", "playwright", "install", "chromium"],
  { stdio: "inherit", env: process.env },
)
if (install.status !== 0) {
  console.error("[web-login-smoke] FAIL playwright browser install failed")
  process.exit(install.status || 1)
}

const runnerCode = `
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const consoleErrors = [];
  const pageErrors = [];

  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error' || /ReferenceError|isWebMode is not defined|Unhandled/i.test(text)) {
      consoleErrors.push(text);
    }
  });

  page.on('pageerror', (error) => {
    pageErrors.push(String(error));
  });

  await page.goto(${JSON.stringify(BASE_URL)}, { waitUntil: 'domcontentloaded', timeout: ${TIMEOUT_MS} });
  await page.waitForTimeout(1200);

  const bodyText = await page.locator('body').innerText();
  const hasLoginView = /Sign in Required|Open Sign-in Page|Continue with Desktop OAuth/i.test(bodyText);
  const hasChatView = /New Workspace|Search workspaces|Select repo/i.test(bodyText);
  const allErrors = [...consoleErrors, ...pageErrors];
  const hasKnownRegression = allErrors.some((line) => /isWebMode is not defined/i.test(line));

  if (hasKnownRegression || (!hasLoginView && !hasChatView)) {
    await page.screenshot({ path: ${JSON.stringify(SCREENSHOT_PATH)}, fullPage: true });
  }

  if (hasKnownRegression) {
    throw new Error('Found regression: isWebMode is not defined');
  }
  if (!hasLoginView && !hasChatView) {
    throw new Error('Unexpected 5173 UI state');
  }

  if (allErrors.length > 0) {
    console.log('[web-login-smoke] console/page errors:');
    for (const line of allErrors) {
      console.log('  - ' + line);
    }
  }

  console.log('[web-login-smoke] PASS base=' + ${JSON.stringify(BASE_URL)} + ' loginView=' + hasLoginView + ' chatView=' + hasChatView);
  await browser.close();
})().catch(async (error) => {
  console.error('[web-login-smoke] FAIL ' + error.message + ' screenshot=' + ${JSON.stringify(SCREENSHOT_PATH)});
  process.exit(1);
});
`

function resolveNpxNodeModules() {
  const base = path.join(os.homedir(), ".npm", "_npx")
  if (!fs.existsSync(base)) return null
  const dirs = fs.readdirSync(base)
  const candidates = dirs
    .map((name) => {
      const nodeModules = path.join(base, name, "node_modules")
      const playwrightPkg = path.join(nodeModules, "playwright", "package.json")
      if (!fs.existsSync(playwrightPkg)) return null
      return {
        nodeModules,
        mtimeMs: fs.statSync(playwrightPkg).mtimeMs,
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  return candidates.length > 0 ? candidates[0].nodeModules : null
}

const npxNodeModules = resolveNpxNodeModules()
if (!npxNodeModules) {
  console.error("[web-login-smoke] FAIL cannot locate npx playwright runtime")
  process.exit(1)
}

const run = spawnSync("node", ["-e", runnerCode], {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_PATH: process.env.NODE_PATH
      ? `${npxNodeModules}:${process.env.NODE_PATH}`
      : npxNodeModules,
  },
})

process.exit(typeof run.status === "number" ? run.status : 1)
