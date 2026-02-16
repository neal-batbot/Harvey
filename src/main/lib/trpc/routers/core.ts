import type { BrowserWindow } from "electron"
import { createRequire } from "node:module"
import { router } from "../index"
import { chatsRouter } from "./chats"
import { projectsRouter } from "./projects"
import { harveyRouter } from "./harvey"

const requireMainModule = createRequire(import.meta.url)

function getClaudeRouterSafe(): unknown | null {
  try {
    const module = requireMainModule("./claude") as { claudeRouter?: unknown }
    return module.claudeRouter ?? null
  } catch {
    return null
  }
}

/**
 * Core router for Harvey API paths.
 *
 * Keep this graph intentionally small so `ts:check` can gate high-value paths
 * without being blocked by unrelated full-app router debt.
 */
export function createCoreAppRouter(_getWindow: () => BrowserWindow | null) {
  const claudeRouter = getClaudeRouterSafe()
  return router({
    projects: projectsRouter,
    chats: chatsRouter,
    harvey: harveyRouter,
    ...(claudeRouter ? { claude: claudeRouter as any } : {}),
  })
}

export type CoreAppRouter = ReturnType<typeof createCoreAppRouter>
