import type { BrowserWindow } from "electron"
import { router } from "../index"
import { chatsRouter } from "./chats"
import { projectsRouter } from "./projects"
import { harveyRouter } from "./harvey"
import { claudeRouter } from "./claude"

/**
 * Core router for Harvey API paths.
 *
 * Keep this graph intentionally small so `ts:check` can gate high-value paths
 * without being blocked by unrelated full-app router debt.
 */
export function createCoreAppRouter(_getWindow: () => BrowserWindow | null) {
  return router({
    projects: projectsRouter,
    chats: chatsRouter,
    harvey: harveyRouter,
    claude: claudeRouter,
  })
}

export type CoreAppRouter = ReturnType<typeof createCoreAppRouter>
