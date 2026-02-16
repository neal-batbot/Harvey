import { AuthStore, AuthData, AuthUser } from "./auth-store"
import { app, BrowserWindow } from "electron"
import { AUTH_SERVER_PORT } from "./constants"
import { getApiUrl } from "./lib/config"

/** Check if dev-skip-auth mode is enabled */
export function isDevSkipAuth(): boolean {
  const val =
    import.meta.env.MAIN_VITE_DEV_SKIP_AUTH ??
    process.env.MAIN_VITE_DEV_SKIP_AUTH
  return val === "true" || val === "1"
}

export function isDesktopAuthV2Enabled(): boolean {
  const val =
    import.meta.env.MAIN_VITE_HARVEY_DESKTOP_AUTH_V2 ??
    process.env.MAIN_VITE_HARVEY_DESKTOP_AUTH_V2 ??
    process.env.HARVEY_DESKTOP_AUTH_V2
  if (val == null) return true
  return val === "true" || val === "1"
}

/** Dev-mode token sentinel value */
export const DEV_SKIP_TOKEN = "dev-token-skip"

/** Mock user returned in dev-skip-auth mode */
const DEV_MOCK_USER: AuthUser = {
  id: "dev-user-001",
  email: "dev@harvey.local",
  name: "Dev User",
  imageUrl: null,
  username: "dev",
}

export class AuthManager {
  private store: AuthStore
  private refreshTimer?: NodeJS.Timeout
  private isDev: boolean
  private onTokenRefresh?: (authData: AuthData) => void
  private skipAuth: boolean

  constructor(isDev: boolean = false) {
    this.store = new AuthStore(app.getPath("userData"))
    this.isDev = isDev
    this.skipAuth = isDevSkipAuth()

    if (this.skipAuth) {
      console.log("[Auth] ⚡ Dev skip-auth mode enabled — bypassing login")
    }

    // Schedule refresh if already authenticated
    if (!this.skipAuth && this.store.isAuthenticated()) {
      console.log("[Auth] stage=desktop_session_restored")
      this.scheduleRefresh()
    }
  }

  /**
   * Set callback to be called when token is refreshed
   * This allows the main process to update cookies when tokens change
   */
  setOnTokenRefresh(callback: (authData: AuthData) => void): void {
    this.onTokenRefresh = callback
  }

  private getApiUrl(): string {
    return getApiUrl()
  }

  /**
   * Exchange auth code for session tokens
   * Called after receiving code via deep link
   */
  async exchangeCode(code: string): Promise<AuthData> {
    console.log("[Auth] stage=desktop_exchange_start")
    const response = await fetch(`${this.getApiUrl()}/api/auth/desktop/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        deviceInfo: this.getDeviceInfo(),
      }),
    })

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      const message =
        payload?.error?.message || payload?.error || `Exchange failed: ${response.status}`
      const requestId = payload?.error?.requestId
      console.warn(
        `[Auth] stage=desktop_exchange_failed status=${response.status}${requestId ? ` requestId=${requestId}` : ""}`
      )
      throw new Error(message)
    }

    const data = await response.json()

    const authData: AuthData = {
      token: data.token,
      refreshToken: data.refreshToken,
      expiresAt: data.expiresAt,
      user: data.user,
    }

    this.store.save(authData)
    console.log("[Auth] stage=desktop_session_stored")
    this.scheduleRefresh()

    console.log("[Auth] stage=desktop_exchange_success")
    return authData
  }

  /**
   * Get device info for session tracking
   */
  private getDeviceInfo(): string {
    const platform = process.platform
    const arch = process.arch
    const version = app.getVersion()
    return `Harvey Desktop ${version} (${platform} ${arch})`
  }

  /**
   * Get a valid token, refreshing if necessary
   */
  async getValidToken(): Promise<string | null> {
    if (this.skipAuth) return DEV_SKIP_TOKEN

    if (!this.store.isAuthenticated()) {
      return null
    }

    if (this.store.needsRefresh()) {
      await this.refresh()
    }

    return this.store.getToken()
  }

  /**
   * Refresh the current session
   */
  async refresh(): Promise<boolean> {
    const refreshToken = this.store.getRefreshToken()
    if (!refreshToken) {
      console.warn("No refresh token available")
      return false
    }

    try {
      const response = await fetch(`${this.getApiUrl()}/api/auth/desktop/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        const requestId = payload?.error?.requestId
        console.error(
          `Refresh failed: ${response.status}${requestId ? ` requestId=${requestId}` : ""}`
        )
        // If refresh fails, clear auth and require re-login
        if (response.status === 401) {
          this.logout()
        }
        return false
      }

      const data = await response.json()

      const authData: AuthData = {
        token: data.token,
        refreshToken: data.refreshToken,
        expiresAt: data.expiresAt,
        user: data.user,
      }

      this.store.save(authData)
      this.scheduleRefresh()

      // Notify callback about token refresh (so cookie can be updated)
      if (this.onTokenRefresh) {
        this.onTokenRefresh(authData)
      }

      return true
    } catch (error) {
      console.error("Refresh error:", error)
      return false
    }
  }

  /**
   * Schedule token refresh before expiration
   */
  private scheduleRefresh(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer)
    }

    const authData = this.store.load()
    if (!authData) return

    const expiresAt = new Date(authData.expiresAt).getTime()
    const now = Date.now()

    // Refresh 5 minutes before expiration
    const refreshIn = Math.max(0, expiresAt - now - 5 * 60 * 1000)

    this.refreshTimer = setTimeout(() => {
      this.refresh()
    }, refreshIn)

    console.log(`Scheduled token refresh in ${Math.round(refreshIn / 1000 / 60)} minutes`)
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    if (this.skipAuth) return true
    return this.store.isAuthenticated()
  }

  /**
   * Get current user
   */
  getUser(): AuthUser | null {
    if (this.skipAuth) return DEV_MOCK_USER
    return this.store.getUser()
  }

  /**
   * Get current auth data
   */
  getAuth(): AuthData | null {
    if (this.skipAuth) {
      return {
        token: DEV_SKIP_TOKEN,
        refreshToken: "dev-refresh-skip",
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        user: DEV_MOCK_USER,
      }
    }
    return this.store.load()
  }

  /**
   * Logout and clear stored credentials
   */
  logout(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer)
      this.refreshTimer = undefined
    }
    this.store.clear()
  }

  /**
   * Start auth flow by opening browser
   */
  startAuthFlow(mainWindow: BrowserWindow | null): void {
    const { shell } = require("electron")
    const apiUrl = this.getApiUrl()
    const authV2Enabled = isDesktopAuthV2Enabled()

    let authUrl = `${apiUrl}/auth/desktop?auto=true`

    // In dev mode, use localhost callback (we run HTTP server on AUTH_SERVER_PORT)
    // Also pass the protocol so web knows which deep link to use as fallback
    if (authV2Enabled && this.isDev) {
      authUrl += `&callback=${encodeURIComponent(`http://localhost:${AUTH_SERVER_PORT}/auth/callback`)}`
      // Pass dev protocol so production web can use correct deep link if callback fails
      authUrl += `&protocol=${encodeURIComponent(process.env.HARVEY_DESKTOP_PROTOCOL_DEV || "twentyfirst-agents-dev")}`
    }

    // #region agent log
    fetch("http://127.0.0.1:7245/ingest/7c130ddc-6de2-45b9-8257-0a53353be5f0", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        runId: "pre-fix",
        hypothesisId: "H1",
        location: "src/main/auth-manager.ts:startAuthFlow",
        message: "Prepared auth URL for external browser",
        data: {
          isDev: this.isDev,
          authV2Enabled,
          apiUrl,
          authUrl,
          hasMainWindow: !!mainWindow,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {})
    // #endregion

    console.log("[Auth] stage=desktop_browser_opened")
    shell.openExternal(authUrl)
  }

  /**
   * Update user profile on server and locally
   */
  async updateUser(updates: { name?: string }): Promise<AuthUser | null> {
    const token = await this.getValidToken()
    if (!token) {
      throw new Error("Not authenticated")
    }

    // Update on server using X-Desktop-Token header
    const response = await fetch(`${this.getApiUrl()}/api/user/profile`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Desktop-Token": token,
      },
      body: JSON.stringify({
        display_name: updates.name,
      }),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: "Unknown error" }))
      throw new Error(error.error || `Update failed: ${response.status}`)
    }

    // Update locally
    return this.store.updateUser({ name: updates.name ?? null })
  }

  /**
   * Fetch user's subscription plan from web backend
   * Used for PostHog analytics enrichment
   */
  async fetchUserPlan(): Promise<{ email: string; plan: string; status: string | null } | null> {
    if (this.skipAuth) {
      return { email: DEV_MOCK_USER.email, plan: "dev", status: "active" }
    }

    const token = await this.getValidToken()
    if (!token) return null

    try {
      const response = await fetch(`${this.getApiUrl()}/api/desktop/user/plan`, {
        headers: { "X-Desktop-Token": token },
      })

      if (!response.ok) {
        console.error("[AuthManager] Failed to fetch user plan:", response.status)
        return null
      }

      return response.json()
    } catch (error) {
      console.error("[AuthManager] Failed to fetch user plan:", error)
      return null
    }
  }
}

// Global singleton instance
let authManagerInstance: AuthManager | null = null

/**
 * Initialize the global auth manager instance
 * Must be called once from main process initialization
 */
export function initAuthManager(isDev: boolean = false): AuthManager {
  if (!authManagerInstance) {
    authManagerInstance = new AuthManager(isDev)
  }
  return authManagerInstance
}

/**
 * Get the global auth manager instance
 * Returns null if not initialized
 */
export function getAuthManager(): AuthManager | null {
  return authManagerInstance
}
