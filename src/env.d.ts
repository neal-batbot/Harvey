/// <reference types="vite/client" />

// Extend Vite's ImportMetaEnv with our custom env vars
declare global {
  interface ImportMetaEnv {
    // Main process (MAIN_VITE_ prefix)
    readonly MAIN_VITE_SENTRY_DSN?: string
    readonly MAIN_VITE_POSTHOG_KEY?: string
    readonly MAIN_VITE_POSTHOG_HOST?: string
    readonly MAIN_VITE_HARVEY_DESKTOP_AUTH_V2?: string

    // Renderer process (VITE_ prefix)
    readonly VITE_POSTHOG_KEY?: string
    readonly VITE_POSTHOG_HOST?: string
    readonly VITE_HARVEY_BACKEND_URL?: string
    readonly VITE_HARVEY_WEB_LOGIN_GATE?: string
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }
}

export {}
