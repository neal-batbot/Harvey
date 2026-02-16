import { useMemo, useState } from "react"
import { getDesktopApi } from "@/lib/host-capabilities"
import { AuthStage } from "@/lib/auth-stage"
import { type AuthEvent } from "@/lib/auth-state-machine"

function getBackendUrl() {
  const fromEnv = import.meta.env.VITE_HARVEY_BACKEND_URL
  return (fromEnv && String(fromEnv).trim()) || ""
}

type WebLoginPageProps = {
  onAuthEvent?: (event: AuthEvent) => void
}

export function WebLoginPage({ onAuthEvent }: WebLoginPageProps) {
  const backendUrl = useMemo(() => getBackendUrl().replace(/\/$/, ""), [])
  const backendLabel = backendUrl || "(via Vite proxy -> localhost:3000)"
  const [stage, setStage] = useState<AuthStage>("unauthenticated")

  const openDesktopOAuth = () => {
    const returnTo = window.location.origin
    onAuthEvent?.({ type: "OPEN_AUTH", returnTo })
    onAuthEvent?.({ type: "CHOOSE_PROVIDER", provider: "desktop_oauth" })
    setStage("opening_browser")
    const desktopApi = getDesktopApi()
    if (desktopApi?.startAuthFlow) {
      desktopApi.startAuthFlow()
      setStage("callback_received")
      return
    }
    const callback = encodeURIComponent("http://localhost:21322/auth/callback")
    const url = `${backendUrl}/auth/desktop?auto=true&callback=${callback}&protocol=twentyfirst-agents-dev`
    window.open(url, "_self")
  }

  const openSignIn = () => {
    const returnTo = window.location.origin
    onAuthEvent?.({ type: "OPEN_AUTH", returnTo })
    onAuthEvent?.({ type: "SUBMIT_IDENTIFIER", identifier: "email" })
    const callbackUrl = encodeURIComponent(returnTo)
    window.open(`${backendUrl}/sign-in?callbackUrl=${callbackUrl}`, "_self")
  }

  const openSignUp = () => {
    const returnTo = window.location.origin
    onAuthEvent?.({ type: "OPEN_AUTH", returnTo })
    onAuthEvent?.({ type: "SUBMIT_IDENTIFIER", identifier: "email" })
    const callbackUrl = encodeURIComponent(returnTo)
    window.open(`${backendUrl}/sign-up?callbackUrl=${callbackUrl}`, "_self")
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 space-y-4">
        <h1 className="text-xl font-semibold">Web Login Debug Tools</h1>
        <p className="text-sm text-muted-foreground leading-6">
          This page is a debug utility for auth flows in renderer web mode (`5173`).
          Normal web debug entry should go directly to the chat UI.
        </p>
        <div className="text-xs text-muted-foreground">Auth stage: {stage}</div>
        <div className="text-xs text-muted-foreground">Backend: {backendLabel}</div>
        <div className="flex gap-3 pt-2">
          <button
            onClick={openDesktopOAuth}
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm"
          >
            Continue with Desktop OAuth
          </button>
          <button
            onClick={openSignIn}
            className="px-4 py-2 rounded-md border border-border text-sm"
          >
            Open Sign-in Page
          </button>
          <button
            onClick={openSignUp}
            className="px-4 py-2 rounded-md border border-border text-sm"
          >
            Open Sign-up Page
          </button>
        </div>
      </div>
    </div>
  )
}
