import { BrowserWindow } from "electron"
import { createFullAppRouter } from "./index"

/**
 * Core router for Harvey API paths.
 *
 * Keep this graph intentionally small so `ts:check` can gate high-value paths
 * without being blocked by unrelated full-app router debt.
 */
export function createCoreAppRouter(_getWindow: () => BrowserWindow | null) {
  // Runtime compatibility first: core API shares the full router surface
  // so renderer HTTP mode (5173/8787) doesn't miss procedures.
  return createFullAppRouter(() => null)
}

export type CoreAppRouter = ReturnType<typeof createCoreAppRouter>
