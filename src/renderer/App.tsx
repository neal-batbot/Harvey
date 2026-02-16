import { Provider as JotaiProvider, useAtomValue, useSetAtom } from "jotai"
import { ThemeProvider, useTheme } from "next-themes"
import { useEffect, useMemo, useReducer } from "react"
import { Toaster } from "sonner"
import { TooltipProvider } from "./components/ui/tooltip"
import { TRPCProvider } from "./contexts/TRPCProvider"
import { WindowProvider, getInitialWindowParams } from "./contexts/WindowContext"
import { selectedProjectAtom, selectedAgentChatIdAtom } from "./features/agents/atoms"
import { useAgentSubChatStore } from "./features/agents/stores/sub-chat-store"
import { AgentsLayout } from "./features/layout/agents-layout"
import {
  AnthropicOnboardingPage,
  ApiKeyOnboardingPage,
  BillingMethodPage,
  SelectRepoPage,
  WebLoginPage,
} from "./features/onboarding"
import { identify, initAnalytics, shutdown } from "./lib/analytics"
import {
  anthropicOnboardingCompletedAtom, apiKeyOnboardingCompletedAtom,
  billingMethodAtom
} from "./lib/atoms"
import { appStore } from "./lib/jotai-store"
import { getDesktopApi } from "./lib/host-capabilities"
import { VSCodeThemeProvider } from "./lib/themes/theme-provider"
import { resolveAppView } from "./lib/app-view"
import {
  authStateReducer,
  createInitialAuthMachine,
} from "./lib/auth-state-machine"
import { trpc } from "./lib/trpc"
import { isDesktopApp } from "./lib/utils/platform"

/**
 * Custom Toaster that adapts to theme
 */
function ThemedToaster() {
  const { resolvedTheme } = useTheme()

  return (
    <Toaster
      position="bottom-right"
      theme={resolvedTheme as "light" | "dark" | "system"}
      closeButton
    />
  )
}

/**
 * Main content router - decides which page to show based on onboarding state
 */
function AppContent() {
  const isWebMode = !isDesktopApp()
  const webLoginGateEnabled =
    (import.meta.env.VITE_HARVEY_WEB_LOGIN_GATE ?? "true") !== "false"
  const [authMachine, dispatchAuth] = useReducer(
    authStateReducer,
    createInitialAuthMachine({
      isWebMode,
      webLoginGateEnabled,
    })
  )
  const webAuthenticated = authMachine.state === "AUTHENTICATED"
  const billingMethod = useAtomValue(billingMethodAtom)
  const setBillingMethod = useSetAtom(billingMethodAtom)
  const anthropicOnboardingCompleted = useAtomValue(
    anthropicOnboardingCompletedAtom
  )
  const setAnthropicOnboardingCompleted = useSetAtom(anthropicOnboardingCompletedAtom)
  const apiKeyOnboardingCompleted = useAtomValue(apiKeyOnboardingCompletedAtom)
  const setApiKeyOnboardingCompleted = useSetAtom(apiKeyOnboardingCompletedAtom)
  const selectedProject = useAtomValue(selectedProjectAtom)
  const setSelectedProject = useSetAtom(selectedProjectAtom)
  const setSelectedChatId = useSetAtom(selectedAgentChatIdAtom)
  const { setActiveSubChat, addToOpenSubChats, setChatId } = useAgentSubChatStore()

  // Apply initial window params (chatId/subChatId/splitPaneIds) when opening via "Open in new window"
  useEffect(() => {
    const params = getInitialWindowParams()
    if (params.chatId) {
      console.log("[App] Opening chat from window params:", params.chatId, params.subChatId, params.splitPaneIds)
      setSelectedChatId(params.chatId)
      setChatId(params.chatId)
      if (params.splitPaneIds && params.splitPaneIds.length >= 2) {
        // Open all split panes in the new window
        useAgentSubChatStore.getState().initSplitFromWindow(params.splitPaneIds)
      } else if (params.subChatId) {
        addToOpenSubChats(params.subChatId)
        setActiveSubChat(params.subChatId)
      }
    }
  }, [setSelectedChatId, setChatId, addToOpenSubChats, setActiveSubChat])

  // Check if user has existing CLI config (API key or proxy)
  // Based on PR #29 by @sa4hnd
  const { data: cliConfig } = trpc.claudeCode.hasExistingCliConfig.useQuery()

  // Migration: If user already completed Anthropic onboarding but has no billing method set,
  // automatically set it to "claude-subscription" (legacy users before billing method was added)
  useEffect(() => {
    if (!billingMethod && anthropicOnboardingCompleted) {
      setBillingMethod("claude-subscription")
    }
  }, [billingMethod, anthropicOnboardingCompleted, setBillingMethod])

  // Auto-skip onboarding if user has existing CLI config (API key or proxy)
  // This allows users with ANTHROPIC_API_KEY to use the app without OAuth
  useEffect(() => {
    if (cliConfig?.hasConfig && !billingMethod) {
      console.log("[App] Detected existing CLI config, auto-completing onboarding")
      setBillingMethod("api-key")
      setApiKeyOnboardingCompleted(true)
    }
  }, [cliConfig?.hasConfig, billingMethod, setBillingMethod, setApiKeyOnboardingCompleted])

  useEffect(() => {
    if (!isWebMode || !webLoginGateEnabled) return

    const backendUrl =
      (import.meta.env.VITE_HARVEY_BACKEND_URL as string | undefined)?.replace(/\/$/, "") ||
      ""
    let cancelled = false

    const checkWebAuth = async (source: "initial" | "focus") => {
      const method = "POST"
      console.log(`[WebAuth] check start source=${source} method=${method}`)
      try {
        const res = await fetch(`${backendUrl}/api/user/get-user-info`, {
          method,
          credentials: "include",
        })
        if (!cancelled && res.ok) {
          dispatchAuth({ type: "SESSION_OK" })
        }
        if (!cancelled && !res.ok) {
          dispatchAuth({
            type: "SESSION_FAIL",
            error: {
              code: "session_missing",
              message: `Web session check failed with status ${res.status}`,
            },
          })
        }
        console.log(
          `[WebAuth] check ok source=${source} method=${method} status=${res.status}`
        )
      } catch (error) {
        if (!cancelled) {
          dispatchAuth({
            type: "SESSION_FAIL",
            error: {
              code: "session_check_failed",
              message: "Web session check request failed",
            },
          })
        }
        console.warn(`[WebAuth] check failed source=${source} method=${method}`, error)
      }
    }

    void checkWebAuth("initial")
    const onFocus = () => {
      console.log("[WebAuth] focus recheck")
      void checkWebAuth("focus")
    }
    window.addEventListener("focus", onFocus)
    return () => {
      cancelled = true
      window.removeEventListener("focus", onFocus)
    }
  }, [isWebMode, webLoginGateEnabled])

  // Fetch projects to validate selectedProject exists
  const { data: projects, isLoading: isLoadingProjects } =
    trpc.projects.list.useQuery()
  // Validated project - only valid if exists in DB
  const validatedProject = useMemo(() => {
    if (!selectedProject) return null
    // While loading, trust localStorage value to prevent flicker
    if (isLoadingProjects) return selectedProject
    // After loading, validate against DB
    if (!projects) return null
    const exists = projects.some((p) => p.id === selectedProject.id)
    return exists ? selectedProject : null
  }, [selectedProject, projects, isLoadingProjects])

  useEffect(() => {
    if (!isWebMode || !webAuthenticated || isLoadingProjects) return
    if (selectedProject || !projects || projects.length === 0) return
    const firstProject = projects[0]
    if (!firstProject) return
    setSelectedProject({
      id: firstProject.id,
      name: firstProject.name,
      path: firstProject.path,
      gitRemoteUrl: firstProject.gitRemoteUrl,
      gitProvider: firstProject.gitProvider as
        | "github"
        | "gitlab"
        | "bitbucket"
        | null,
      gitOwner: firstProject.gitOwner,
      gitRepo: firstProject.gitRepo,
    })
  }, [isWebMode, webAuthenticated, isLoadingProjects, selectedProject, projects, setSelectedProject])

  const view = resolveAppView({
    isWebMode,
    webLoginGateEnabled,
    webAuthenticated,
    billingMethod,
    anthropicOnboardingCompleted,
    apiKeyOnboardingCompleted,
    hasValidatedProject: !!validatedProject,
    isLoadingProjects,
  })

  if (view === "web-login") {
    return <WebLoginPage onAuthEvent={dispatchAuth} />
  }

  if (view === "billing") {
    return <BillingMethodPage />
  }

  if (view === "anthropic-onboarding") {
    return <AnthropicOnboardingPage />
  }

  if (view === "api-key-onboarding") {
    return <ApiKeyOnboardingPage />
  }

  if (view === "select-repo") {
    return <SelectRepoPage />
  }

  return <AgentsLayout />
}

export function App() {
  // Initialize analytics on mount
  useEffect(() => {
    initAnalytics()

    // Sync analytics opt-out status to main process
    const syncOptOutStatus = async () => {
      try {
        const optOut =
          localStorage.getItem("preferences:analytics-opt-out") === "true"
        await getDesktopApi()?.setAnalyticsOptOut(optOut)
      } catch (error) {
        console.warn("[Analytics] Failed to sync opt-out status:", error)
      }
    }
    syncOptOutStatus()

    // Identify user if already authenticated
    const identifyUser = async () => {
      try {
        const user = await getDesktopApi()?.getUser()
        if (user?.id) {
          identify(user.id, { email: user.email, name: user.name })
        }
      } catch (error) {
        console.warn("[Analytics] Failed to identify user:", error)
      }
    }
    identifyUser()

    // Cleanup on unmount
    return () => {
      shutdown()
    }
  }, [])

  return (
    <WindowProvider>
      <JotaiProvider store={appStore}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <VSCodeThemeProvider>
            <TooltipProvider delayDuration={100}>
              <TRPCProvider>
                <div
                  data-agents-page
                  className="h-screen w-screen bg-background text-foreground overflow-hidden"
                >
                  <AppContent />
                </div>
                <ThemedToaster />
              </TRPCProvider>
            </TooltipProvider>
          </VSCodeThemeProvider>
        </ThemeProvider>
      </JotaiProvider>
    </WindowProvider>
  )
}
