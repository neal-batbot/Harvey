/**
 * Shared configuration for the desktop app
 */
import { app } from "electron"

const IS_DEV = !!process.env.ELECTRON_RENDERER_URL
const DEV_BACKEND_FALLBACK = "http://localhost:3000"
const PROD_BACKEND_FALLBACK = "https://api.harvey.dev"

/**
 * Get the API base URL
 * Priority:
 * 1) MAIN_VITE_HARVEY_BACKEND_URL (new)
 * 2) MAIN_VITE_API_URL (legacy)
 * 3) environment fallback by runtime
 */
export function getApiUrl(): string {
  const configured =
    import.meta.env.MAIN_VITE_HARVEY_BACKEND_URL || import.meta.env.MAIN_VITE_API_URL

  if (configured) {
    return configured
  }

  return app.isPackaged ? PROD_BACKEND_FALLBACK : DEV_BACKEND_FALLBACK
}

/**
 * Check if running in development mode
 */
export function isDev(): boolean {
  return IS_DEV
}
