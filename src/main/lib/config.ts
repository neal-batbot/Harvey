/**
 * Shared configuration for the desktop app
 */
import { createRequire } from "node:module"

const IS_DEV = !!process.env.ELECTRON_RENDERER_URL
const DEV_BACKEND_FALLBACK = "http://localhost:3000"
const PROD_BACKEND_FALLBACK = "https://api.harvey.dev"
const requireElectron = createRequire(import.meta.url)
const mainEnv =
  (typeof import.meta !== "undefined" && (import.meta as any).env
    ? (import.meta as any).env
    : {}) as Record<string, string | undefined>

function isPackagedApp(): boolean {
  try {
    const electron = requireElectron("electron") as {
      app?: { isPackaged?: boolean }
    }
    return Boolean(electron.app?.isPackaged)
  } catch {
    return false
  }
}

/**
 * Get the API base URL
 * Priority:
 * 1) MAIN_VITE_HARVEY_BACKEND_URL (new)
 * 2) MAIN_VITE_API_URL (legacy)
 * 3) environment fallback by runtime
 */
export function getApiUrl(): string {
  const configured =
    mainEnv.MAIN_VITE_HARVEY_BACKEND_URL ||
    process.env.MAIN_VITE_HARVEY_BACKEND_URL ||
    mainEnv.MAIN_VITE_API_URL ||
    process.env.MAIN_VITE_API_URL

  if (configured) {
    return configured
  }

  return isPackagedApp() ? PROD_BACKEND_FALLBACK : DEV_BACKEND_FALLBACK
}

/**
 * Check if running in development mode
 */
export function isDev(): boolean {
  return IS_DEV
}
