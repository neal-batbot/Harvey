import { useState, useEffect } from "react"
import { useAtom } from "jotai"
import { Button } from "../../ui/button"
import { Switch } from "../../ui/switch"
import { trpc } from "../../../lib/trpc"
import { toast } from "sonner"
import { Copy, FolderOpen, RefreshCw, Terminal, Check, Scan, WifiOff, FileJson } from "lucide-react"
import { showMessageJsonAtom } from "../../../features/agents/atoms"
import { normalizeRemoteModelsPayload } from "../../../features/agents/lib/models"

// Hook to detect narrow screen
function useIsNarrowScreen(): boolean {
  const [isNarrow, setIsNarrow] = useState(false)

  useEffect(() => {
    const checkWidth = () => {
      setIsNarrow(window.innerWidth <= 768)
    }

    checkWidth()
    window.addEventListener("resize", checkWidth)
    return () => window.removeEventListener("resize", checkWidth)
  }, [])

  return isNarrow
}

// React Scan state management (only available in dev mode)
const REACT_SCAN_SCRIPT_ID = "react-scan-script"
const REACT_SCAN_STORAGE_KEY = "react-scan-enabled"

function loadReactScan(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.getElementById(REACT_SCAN_SCRIPT_ID)) {
      resolve()
      return
    }

    const script = document.createElement("script")
    script.id = REACT_SCAN_SCRIPT_ID
    script.src = "https://unpkg.com/react-scan/dist/auto.global.js"
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error("Failed to load React Scan"))
    document.head.appendChild(script)
  })
}

function unloadReactScan(): void {
  const script = document.getElementById(REACT_SCAN_SCRIPT_ID)
  if (script) {
    script.remove()
  }
  // React Scan adds a toolbar element, try to remove it
  const toolbar = document.querySelector("[data-react-scan]")
  if (toolbar) {
    toolbar.remove()
  }
}

export function AgentsDebugTab() {
  const [copiedPath, setCopiedPath] = useState(false)
  const [copiedInfo, setCopiedInfo] = useState(false)
  const [reactScanEnabled, setReactScanEnabled] = useState(false)
  const [reactScanLoading, setReactScanLoading] = useState(false)
  const [gatewayCheckRunning, setGatewayCheckRunning] = useState(false)
  const [gatewayCheckStatus, setGatewayCheckStatus] = useState<{
    status: "idle" | "success" | "error"
    message: string
    checkedAt?: string
    latencyMs?: number
    modelId?: string
  }>({
    status: "idle",
    message: "Not run yet",
  })
  const [showMessageJson, setShowMessageJson] = useAtom(showMessageJsonAtom)
  const isNarrowScreen = useIsNarrowScreen()

  // Check if we're in dev mode (only show React Scan in dev)
  const isDev = import.meta.env.DEV

  // Fetch system info
  const { data: systemInfo, isLoading: isLoadingSystem } =
    trpc.debug.getSystemInfo.useQuery()

  // Offline simulation state
  const { data: offlineSimulation, refetch: refetchOfflineSimulation } =
    trpc.debug.getOfflineSimulation.useQuery()
  const setOfflineSimulationMutation = trpc.debug.setOfflineSimulation.useMutation({
    onSuccess: (data) => {
      refetchOfflineSimulation()
      toast.success(data.enabled ? "Offline simulation enabled" : "Offline simulation disabled", {
        description: data.enabled
          ? "App will behave as if offline"
          : "Network detection restored to normal"
      })
    },
    onError: (error) => toast.error(error.message),
  })


  // Fetch DB stats
  const { data: dbStats, isLoading: isLoadingDb, refetch: refetchDb } =
    trpc.debug.getDbStats.useQuery()

  // Mutations
  const clearChatsMutation = trpc.debug.clearChats.useMutation({
    onSuccess: () => {
      toast.success("All chats cleared")
      refetchDb()
    },
    onError: (error) => toast.error(error.message),
  })

  const clearAllDataMutation = trpc.debug.clearAllData.useMutation({
    onSuccess: () => {
      toast.success("All data cleared. Reloading...")
      setTimeout(() => window.location.reload(), 500)
    },
    onError: (error) => toast.error(error.message),
  })

  const logoutMutation = trpc.debug.logout.useMutation({
    onSuccess: () => {
      toast.success("Logged out. Reloading...")
      setTimeout(() => window.location.reload(), 500)
    },
    onError: (error) => toast.error(error.message),
  })

  const openFolderMutation = trpc.debug.openUserDataFolder.useMutation({
    onError: (error) => toast.error(error.message),
  })

  const handleCopyPath = async () => {
    if (systemInfo?.userDataPath) {
      await navigator.clipboard.writeText(systemInfo.userDataPath)
      setCopiedPath(true)
      setTimeout(() => setCopiedPath(false), 2000)
    }
  }

  const handleCopyDebugInfo = async () => {
    const info = {
      ...systemInfo,
      dbStats,
      timestamp: new Date().toISOString(),
    }
    await navigator.clipboard.writeText(JSON.stringify(info, null, 2))
    setCopiedInfo(true)
    toast.success("Debug info copied to clipboard")
    setTimeout(() => setCopiedInfo(false), 2000)
  }

  const handleOpenDevTools = () => {
    window.desktopApi?.toggleDevTools()
  }

  const resolveApiBase = async (): Promise<string> => {
    if (window.desktopApi?.getApiBaseUrl) {
      const apiBase = await window.desktopApi.getApiBaseUrl()
      return apiBase.replace(/\/$/, "")
    }
    return (
      (import.meta.env.VITE_HARVEY_BACKEND_URL as string | undefined)?.replace(
        /\/$/,
        "",
      ) || ""
    )
  }

  const inferProvider = (modelId: string): string => {
    if (modelId.startsWith("dify/")) return "dify"
    if (modelId.includes("claude")) return "anthropic"
    if (modelId.startsWith("glm")) return "zhipu"
    if (
      modelId.startsWith("gpt-") ||
      modelId.startsWith("o1") ||
      modelId.startsWith("o3")
    ) {
      return "openai"
    }
    return "openrouter"
  }

  const runGatewaySelfCheck = async () => {
    if (gatewayCheckRunning) return

    setGatewayCheckRunning(true)
    setGatewayCheckStatus({
      status: "idle",
      message: "Running gateway self-check...",
    })

    const startedAt = Date.now()
    const startedPerf = performance.now()

    try {
      const apiBase = await resolveApiBase()
      if (!apiBase) {
        throw new Error("API base URL is not configured")
      }

      const modelsEndpoint = `${apiBase}/api/chat/models`
      let modelsPayload: unknown = null

      if (window.desktopApi?.signedFetch) {
        const result = await window.desktopApi.signedFetch(modelsEndpoint)
        if (!result.ok) {
          throw new Error(result.error || `Models request failed: ${result.status}`)
        }
        modelsPayload = result.data
      } else {
        const response = await fetch(modelsEndpoint, {
          method: "GET",
          credentials: "include",
        })
        if (!response.ok) {
          throw new Error(`Models request failed: ${response.status}`)
        }
        modelsPayload = await response.json().catch(() => null)
      }

      const models = normalizeRemoteModelsPayload(modelsPayload)
      if (models.length === 0) {
        throw new Error("No models returned from /api/chat/models")
      }
      const selectedModel = models[0].id

      const chatEndpoint = `${apiBase}/api/chat/harvey`
      const payload = {
        model: selectedModel,
        provider: inferProvider(selectedModel),
        reasoning: false,
        messages: [
          {
            id: `probe-${Date.now()}`,
            role: "user",
            parts: [{ type: "text", text: "health-check ping" }],
          },
        ],
      }

      if (window.desktopApi?.streamFetch) {
        const streamId = `gateway-check-${Date.now()}`
        const streamStart = await window.desktopApi.streamFetch(streamId, chatEndpoint, {
          method: "POST",
          body: JSON.stringify(payload),
        })
        if (!streamStart.ok) {
          throw new Error(streamStart.error || `Chat stream failed: ${streamStart.status}`)
        }

        const decoder = new TextDecoder()
        let buffer = ""
        let settled = false

        await new Promise<void>((resolve, reject) => {
          const cleanupChunk = window.desktopApi.onStreamChunk(streamId, (chunk) => {
            if (settled) return
            buffer += decoder.decode(chunk, { stream: true })
            const lines = buffer.split("\n")
            buffer = lines.pop() || ""
            for (const line of lines) {
              if (!line.startsWith("data: ")) continue
              const data = line.slice(6).trim()
              if (!data || data === "[DONE]") {
                settled = true
                cleanup()
                resolve()
                return
              }
              try {
                const parsed = JSON.parse(data) as { type?: string; message?: string }
                if (parsed?.type === "error") {
                  settled = true
                  cleanup()
                  reject(new Error(parsed.message || "Gateway stream returned error"))
                  return
                }
                if (parsed?.type === "done") {
                  settled = true
                  cleanup()
                  resolve()
                  return
                }
              } catch {
                // Ignore malformed frame in probe mode.
              }
            }
          })

          const cleanupDone = window.desktopApi.onStreamDone(streamId, () => {
            if (settled) return
            settled = true
            cleanup()
            resolve()
          })

          const cleanupError = window.desktopApi.onStreamError(streamId, (message) => {
            if (settled) return
            settled = true
            cleanup()
            reject(new Error(message))
          })

          const timeout = setTimeout(() => {
            if (settled) return
            settled = true
            cleanup()
            reject(new Error("Gateway stream timeout (30s)"))
          }, 30_000)

          const cleanup = () => {
            clearTimeout(timeout)
            cleanupChunk?.()
            cleanupDone?.()
            cleanupError?.()
          }
        })
      } else {
        const response = await fetch(chatEndpoint, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        })
        if (!response.ok || !response.body) {
          const text = await response.text().catch(() => "")
          throw new Error(text || `Chat request failed: ${response.status}`)
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ""
        let finished = false
        while (!finished) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split("\n")
          buffer = lines.pop() || ""
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue
            const data = line.slice(6).trim()
            if (!data || data === "[DONE]") {
              finished = true
              break
            }
            try {
              const parsed = JSON.parse(data) as { type?: string; message?: string }
              if (parsed?.type === "error") {
                throw new Error(parsed.message || "Gateway stream returned error")
              }
              if (parsed?.type === "done") {
                finished = true
                break
              }
            } catch (error) {
              if (error instanceof Error && error.message) {
                throw error
              }
            }
          }
        }
      }

      const latencyMs = Math.round(performance.now() - startedPerf)
      setGatewayCheckStatus({
        status: "success",
        message:
          "Models + chat gateway probe succeeded. If credit deduction is enabled, this request should be billable.",
        checkedAt: new Date(startedAt).toLocaleString(),
        latencyMs,
        modelId: selectedModel,
      })
      toast.success("Gateway self-check passed")
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown gateway check error"
      setGatewayCheckStatus({
        status: "error",
        message,
        checkedAt: new Date(startedAt).toLocaleString(),
      })
      toast.error("Gateway self-check failed", { description: message })
    } finally {
      setGatewayCheckRunning(false)
    }
  }

  const handleReactScanToggle = async (enabled: boolean) => {
    if (!isDev) return

    setReactScanLoading(true)
    try {
      if (enabled) {
        await loadReactScan()
        localStorage.setItem(REACT_SCAN_STORAGE_KEY, "true")
        setReactScanEnabled(true)
        toast.success("React Scan enabled", {
          description: "Reload the page to see re-render highlights",
        })
      } else {
        unloadReactScan()
        localStorage.removeItem(REACT_SCAN_STORAGE_KEY)
        setReactScanEnabled(false)
        toast.success("React Scan disabled", {
          description: "Reload the page to fully remove it",
        })
      }
    } catch (error) {
      toast.error("Failed to toggle React Scan")
      console.error(error)
    } finally {
      setReactScanLoading(false)
    }
  }

  // Initialize React Scan state from localStorage (dev only)
  useEffect(() => {
    if (isDev && localStorage.getItem(REACT_SCAN_STORAGE_KEY) === "true") {
      loadReactScan()
        .then(() => setReactScanEnabled(true))
        .catch(console.error)
    }
  }, [isDev])

  const isLoading = isLoadingSystem || isLoadingDb

  return (
    <div className="p-6 space-y-6">
      {/* Header - hidden on narrow screens since it's in the navigation bar */}
      {!isNarrowScreen && (
        <div>
          <h3 className="text-lg font-semibold mb-1">Debug</h3>
          <p className="text-sm text-muted-foreground">
            System information and developer tools
          </p>
        </div>
      )}

      {/* System Info */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          System Info
        </h4>
        <div className="rounded-lg border bg-muted/30 divide-y">
          <InfoRow label="Version" value={systemInfo?.version} isLoading={isLoading} />
          <InfoRow
            label="Platform"
            value={systemInfo ? `${systemInfo.platform} (${systemInfo.arch})` : undefined}
            isLoading={isLoading}
          />
          <InfoRow
            label="Dev Mode"
            value={systemInfo?.isDev ? "Yes" : "No"}
            isLoading={isLoading}
          />
          <InfoRow
            label="Protocol"
            value={systemInfo?.protocolRegistered ? "Registered" : "Not registered"}
            isLoading={isLoading}
            status={systemInfo?.protocolRegistered ? "success" : "warning"}
          />
          <div className="flex items-center justify-between p-3">
            <span className="text-sm text-muted-foreground">userData</span>
            <div className="flex items-center gap-2">
              <span className="text-sm font-mono truncate max-w-[200px]">
                {isLoading ? "..." : systemInfo?.userDataPath}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={handleCopyPath}
                disabled={!systemInfo?.userDataPath}
              >
                {copiedPath ? (
                  <Check className="h-3 w-3 text-green-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Gateway Self Check */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Gateway Self Check
        </h4>
        <div className="rounded-lg border bg-muted/30 divide-y">
          <InfoRow
            label="Status"
            value={gatewayCheckRunning ? "Running..." : gatewayCheckStatus.message}
            status={
              gatewayCheckRunning
                ? "warning"
                : gatewayCheckStatus.status === "success"
                  ? "success"
                  : gatewayCheckStatus.status === "error"
                    ? "error"
                    : undefined
            }
          />
          <InfoRow
            label="Model"
            value={gatewayCheckStatus.modelId}
            isLoading={gatewayCheckRunning}
          />
          <InfoRow
            label="Latency"
            value={
              gatewayCheckStatus.latencyMs
                ? `${gatewayCheckStatus.latencyMs} ms`
                : undefined
            }
            isLoading={gatewayCheckRunning}
          />
          <InfoRow
            label="Last Checked"
            value={gatewayCheckStatus.checkedAt}
            isLoading={gatewayCheckRunning}
          />
          <div className="p-3">
            <Button
              variant="outline"
              size="sm"
              onClick={runGatewaySelfCheck}
              disabled={gatewayCheckRunning}
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              {gatewayCheckRunning ? "Checking..." : "Run Gateway Check"}
            </Button>
          </div>
        </div>
      </div>

      {/* DB Stats */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Database
        </h4>
        <div className="rounded-lg border bg-muted/30 divide-y">
          <InfoRow label="Projects" value={dbStats?.projects?.toString()} isLoading={isLoading} />
          <InfoRow label="Chats" value={dbStats?.chats?.toString()} isLoading={isLoading} />
          <InfoRow label="Sub-chats" value={dbStats?.subChats?.toString()} isLoading={isLoading} />
        </div>
      </div>

      {/* Developer Tools (dev mode only) */}
      {isDev && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            Developer Tools
          </h4>
          <div className="rounded-lg border bg-muted/30 divide-y">
            <div className="flex items-center justify-between p-3">
              <div className="flex items-center gap-2">
                <Scan className="h-4 w-4 text-muted-foreground" />
                <div>
                  <span className="text-sm">React Scan</span>
                  <p className="text-xs text-muted-foreground">
                    Highlight component re-renders
                  </p>
                </div>
              </div>
              <Switch
                checked={reactScanEnabled}
                onCheckedChange={handleReactScanToggle}
                disabled={reactScanLoading}
              />
            </div>
            <div className="flex items-center justify-between p-3">
              <div className="flex items-center gap-2">
                <WifiOff className="h-4 w-4 text-muted-foreground" />
                <div>
                  <span className="text-sm">Simulate Offline</span>
                  <p className="text-xs text-muted-foreground">
                    Test offline mode without disconnecting
                  </p>
                </div>
              </div>
              <Switch
                checked={offlineSimulation?.enabled ?? false}
                onCheckedChange={(enabled) =>
                  setOfflineSimulationMutation.mutate({ enabled })
                }
                disabled={setOfflineSimulationMutation.isPending}
              />
            </div>
            <div className="flex items-center justify-between p-3">
              <div className="flex items-center gap-2">
                <FileJson className="h-4 w-4 text-muted-foreground" />
                <div>
                  <span className="text-sm">Show Message JSON</span>
                  <p className="text-xs text-muted-foreground">
                    Display raw JSON below each message in chat
                  </p>
                </div>
              </div>
              <Switch
                checked={showMessageJson}
                onCheckedChange={setShowMessageJson}
              />
            </div>
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Quick Actions
        </h4>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openFolderMutation.mutate()}
            disabled={openFolderMutation.isPending}
          >
            <FolderOpen className="h-4 w-4 mr-2" />
            Open userData
          </Button>
          <Button variant="outline" size="sm" onClick={handleOpenDevTools}>
            <Terminal className="h-4 w-4 mr-2" />
            DevTools
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.location.reload()}
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Reload
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyDebugInfo}
            disabled={isLoading}
          >
            {copiedInfo ? (
              <Check className="h-4 w-4 mr-2 text-green-500" />
            ) : (
              <Copy className="h-4 w-4 mr-2" />
            )}
            Copy Info
          </Button>
        </div>
      </div>

      {/* Toast Testing */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Toast Testing
        </h4>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              toast.info("Cancelation sent", {
                description: "Sent to John Smith",
                action: {
                  label: "Undo",
                  onClick: () => toast("Undone!"),
                },
              })
            }
          >
            Info + Undo
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => toast.success("Success!", { description: "Operation completed" })}
          >
            Success
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => toast.error("Error", { description: "Something went wrong" })}
          >
            Error
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => toast("Default toast", { description: "This is a description" })}
          >
            Default
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const id = toast.loading("Loading...", { description: "Please wait" })
              setTimeout(() => toast.dismiss(id), 3000)
            }}
          >
            Loading
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const id = toast.loading("Processing...")
              setTimeout(() => {
                toast.success("Done!", { id })
              }, 2000)
            }}
          >
            Promise
          </Button>
        </div>
      </div>

      {/* Data Management */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Data Management
        </h4>
        <div className="grid grid-cols-3 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (confirm("Clear all chats? Projects will be kept.")) {
                clearChatsMutation.mutate()
              }
            }}
            disabled={clearChatsMutation.isPending}
          >
            {clearChatsMutation.isPending ? "..." : "Clear Chats"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (confirm("Logout? You will need to sign in again.")) {
                logoutMutation.mutate()
              }
            }}
            disabled={logoutMutation.isPending}
          >
            {logoutMutation.isPending ? "..." : "Logout"}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              if (
                confirm(
                  "Reset everything? This will clear all data and log you out.",
                )
              ) {
                clearAllDataMutation.mutate()
              }
            }}
            disabled={clearAllDataMutation.isPending}
          >
            {clearAllDataMutation.isPending ? "..." : "Reset All"}
          </Button>
        </div>
      </div>
    </div>
  )
}

// Helper component for info rows
function InfoRow({
  label,
  value,
  isLoading,
  status,
}: {
  label: string
  value?: string
  isLoading?: boolean
  status?: "success" | "warning" | "error"
}) {
  return (
    <div className="flex items-center justify-between p-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span
        className={`text-sm font-medium ${
          status === "success"
            ? "text-green-500"
            : status === "warning"
              ? "text-yellow-500"
              : status === "error"
                ? "text-red-500"
                : ""
        }`}
      >
        {isLoading ? "..." : value ?? "-"}
      </span>
    </div>
  )
}
