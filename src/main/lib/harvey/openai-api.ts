import http from "node:http"
import { URL } from "node:url"
import crypto from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { createHTTPHandler } from "@trpc/server/adapters/standalone"
import superjson from "superjson"
import { getCoreService } from "../../../../packages/core-service/src"
import { mapClaudeChunkToStreamEvent } from "../../../../packages/protocol/src"
import {
  buildChatChunk,
  buildChatCompletion,
  buildResponseEvent,
  buildResponseObject,
  parseChatCompletionsInput,
} from "./openai-compat"
import {
  cancelSession,
  ensureSessionForWorkspace,
  getSessionMessages,
  startClaudeStream,
} from "./engine-adapter"
import { applyHarveySdkGuards } from "./sdk-adapter"
import { createAppRouter } from "../trpc/routers"
import { getWebAppHtml, getWebAppJs } from "./web-playground"

const DEVKIT_BASE_URL = process.env.HARVEY_DEVKIT_BASE_URL || ""
const DEVKIT_INTERNAL_KEY = process.env.HARVEY_INTERNAL_API_KEY || ""
const CREDIT_CHECK_ENABLED = process.env.HARVEY_CREDIT_CHECK !== "false"

async function fetchDevKit(
  path: string,
  options: RequestInit & { userId?: string } = {},
): Promise<Response | null> {
  if (!DEVKIT_BASE_URL || !DEVKIT_INTERNAL_KEY) return null
  const url = `${DEVKIT_BASE_URL.replace(/\/$/, "")}${path}`
  const headers = {
    ...(options.headers || {}),
    "x-harvey-internal-key": DEVKIT_INTERNAL_KEY,
    ...(options.userId ? { "x-harvey-user-id": options.userId } : {}),
  }
  return fetch(url, { ...options, headers })
}

async function ensureCredits(userId: string): Promise<number | null> {
  if (!CREDIT_CHECK_ENABLED) return null
  const response = await fetchDevKit("/api/user/get-user-credits", {
    method: "POST",
    userId,
  })
  if (!response) return null
  if (!response.ok) {
    throw new Error(`Harvey DevKit credit check failed: ${response.status}`)
  }
  const data: any = await response.json().catch(() => ({}))
  const remaining = Number(data?.data?.remainingCredits ?? data?.remainingCredits ?? 0)
  if (!Number.isFinite(remaining) || remaining <= 0) {
    const error = new Error("Insufficient credits")
    ;(error as any).code = 402
    throw error
  }
  return remaining
}

async function consumeCredits(input: {
  userId: string
  credits: number
  scene?: string
  metadata?: Record<string, unknown>
  organizationId?: string
}): Promise<void> {
  if (!CREDIT_CHECK_ENABLED) return
  const response = await fetchDevKit("/api/credits/consume", {
    method: "POST",
    userId: input.userId,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      credits: input.credits,
      scene: input.scene,
      metadata: input.metadata,
      organizationId: input.organizationId,
    }),
  })
  if (!response) return
  if (!response.ok) {
    const text = await response.text().catch(() => "")
    console.warn("[Harvey API] credit consume failed:", response.status, text)
  }
}

function readJsonBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)))
    req.on("end", () => {
      if (chunks.length === 0) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")))
      } catch (error) {
        reject(error)
      }
    })
    req.on("error", reject)
  })
}

function writeJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader("content-type", "application/json")
  res.end(JSON.stringify(payload))
}

function writeSse(res: http.ServerResponse, payload: unknown) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`)
}

function writeHtml(res: http.ServerResponse, html: string) {
  res.statusCode = 200
  res.setHeader("content-type", "text/html; charset=utf-8")
  res.end(html)
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8"
    case ".js":
      return "application/javascript; charset=utf-8"
    case ".css":
      return "text/css; charset=utf-8"
    case ".json":
      return "application/json; charset=utf-8"
    case ".svg":
      return "image/svg+xml"
    case ".png":
      return "image/png"
    case ".jpg":
    case ".jpeg":
      return "image/jpeg"
    case ".webp":
      return "image/webp"
    case ".ico":
      return "image/x-icon"
    case ".mp3":
      return "audio/mpeg"
    default:
      return "application/octet-stream"
  }
}

function getWebDesktopApiShim() {
  return `<script>
  (function () {
    // #region agent log
    try {
      fetch('http://127.0.0.1:7245/ingest/7c130ddc-6de2-45b9-8257-0a53353be5f0',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'web-shim:load',message:'web shim loaded',data:{href: window.location.href},timestamp:Date.now(),runId:'pre-fix',hypothesisId:'H0'})}).catch(()=>{});
    } catch {}
    // #endregion agent log
    const listeners = new Map();
    function addListener(name, handler) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(handler);
      return function () {
        const set = listeners.get(name);
        if (set) set.delete(handler);
      };
    }
    async function signedFetch(url, options) {
      const res = await fetch(url, {
        method: options?.method || "GET",
        headers: options?.headers || {},
        body: options?.body,
        credentials: "include",
      });
      let data;
      try { data = await res.json(); } catch { data = await res.text(); }
      return { ok: res.ok, status: res.status, data };
    }
    async function streamFetch(url, options) {
      const streamId = "web-stream-" + Math.random().toString(36).slice(2);
      const res = await fetch(url, {
        method: options?.method || "POST",
        headers: options?.headers || {},
        body: options?.body,
        credentials: "include",
      });
      if (!res.ok || !res.body) {
        const handlers = listeners.get("stream-error:" + streamId) || [];
        handlers.forEach((fn) => fn("stream fetch failed"));
        return { ok: false, streamId };
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      (async () => {
        try {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            const text = decoder.decode(chunk.value, { stream: true });
            const handlers = listeners.get("stream-chunk:" + streamId) || [];
            handlers.forEach((fn) => fn(text));
          }
          const doneHandlers = listeners.get("stream-done:" + streamId) || [];
          doneHandlers.forEach((fn) => fn());
        } catch (e) {
          const errHandlers = listeners.get("stream-error:" + streamId) || [];
          errHandlers.forEach((fn) => fn(String(e)));
        }
      })();
      return { ok: true, streamId };
    }

    // Web shim object: keep app running, while isDesktopApp() still returns false via __WEB_SHIM__.
    window.desktopApi = {
      __WEB_SHIM__: true,
      platform: "darwin",
      arch: "arm64",
      getApiBaseUrl: async () => window.location.origin,
      signedFetch,
      streamFetch,
      onStreamChunk: (id, fn) => addListener("stream-chunk:" + id, fn),
      onStreamDone: (id, fn) => addListener("stream-done:" + id, fn),
      onStreamError: (id, fn) => addListener("stream-error:" + id, fn),
      openExternal: (url) => window.open(url, "_blank", "noopener,noreferrer"),
      getVersion: async () => "web",
      isPackaged: async () => false,
      getUpdateChannel: async () => "web",
      setUpdateChannel: async () => {},
      checkForUpdates: async () => ({ updateAvailable: false }),
      downloadUpdate: async () => {},
      installUpdate: async () => {},
      getUser: async () => null,
      updateUser: async () => null,
      logout: async () => {},
      setWindowTitle: async () => {},
      setTrafficLightVisibility: async () => {},
      windowIsFullscreen: async () => false,
      onFullscreenChange: () => () => {},
      onWorktreeSetupFailed: () => () => {},
      onFileChanged: () => () => {},
      onGitStatusChanged: () => () => {},
      subscribeToGitWatcher: async () => {},
      unsubscribeFromGitWatcher: async () => {},
      onShortcutNewAgent: () => () => {},
      setAnalyticsOptOut: async () => {},
      clipboardWrite: async (text) => {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      },
      saveFile: async () => ({ cancelled: true }),
      showNotification: async () => {},
      setBadgeIcon: async () => {},
      newWindow: async () => {},
      toggleDevTools: async () => {},
      unlockDevTools: async () => {},
      getWindowFrameState: async () => false,
      windowIsMaximized: async () => false,
      windowMinimize: async () => {},
      windowMaximize: async () => {},
      windowClose: async () => {},
      startAuthFlow: async () => {},
      onAuthSuccess: () => () => {},
    };

    // Provide no-op electronTRPC to avoid hard crash from ipcLink global check in older bundles.
    if (!globalThis.electronTRPC) {
      globalThis.electronTRPC = {
        onMessage: function () { return function () {}; },
        sendMessage: function () {},
      };
    }
  })();
  </script>`
}

function readFullWebIndexHtml(rendererOutDir: string): string | null {
  const indexPath = path.join(rendererOutDir, "index.html")
  if (!existsSync(indexPath)) return null
  const raw = readFileSync(indexPath, "utf8")
  const headInjection = `<head>\n  <base href="/web/full/" />\n  ${getWebDesktopApiShim()}\n`
  return raw
    .replace("<head>", headInjection)
    .replace("</head>", "</head>")
}

function resolveStaticFileUnder(baseDir: string, requestPath: string): string | null {
  const normalized = requestPath.replace(/^\/+/, "")
  const resolved = path.resolve(baseDir, normalized)
  const baseResolved = path.resolve(baseDir)
  if (!resolved.startsWith(baseResolved)) return null
  if (!existsSync(resolved)) return null
  return resolved
}

type CoreStreamErrorCode =
  | "FIRST_EVENT_TIMEOUT"
  | "ENV_BLOCKED"
  | "UPSTREAM_402"
  | "STREAM_ABORTED"
  | "UNKNOWN"

function classifyCoreStreamError(error: unknown): {
  code: CoreStreamErrorCode
  message: string
} {
  const message =
    error instanceof Error ? error.message : String(error || "Unknown error")
  const lower = message.toLowerCase()

  if (lower.includes("insufficient balance") || lower.includes("api error: 402")) {
    return { code: "UPSTREAM_402", message }
  }
  if (lower.includes("compinit") || lower.includes("insecure directories")) {
    return { code: "ENV_BLOCKED", message }
  }
  if (
    lower.includes("aborted") ||
    lower.includes("cancel") ||
    lower.includes("socket hang up") ||
    lower.includes("closed")
  ) {
    return { code: "STREAM_ABORTED", message }
  }

  return { code: "UNKNOWN", message }
}

async function resolveSessionFromRequest(input: {
  chatId?: string
  subChatId?: string
  sessionId?: string
  workspacePath: string
  mode?: "plan" | "agent"
  initialMessage?: string
}) {
  if (input.chatId && input.subChatId) {
    const existing = await getSessionMessages(input.subChatId)
    return {
      chatId: input.chatId,
      subChatId: input.subChatId,
      cwd: existing.cwd || input.workspacePath,
      sessionId: input.sessionId || existing.sessionId || undefined,
      mode: (existing.mode as "plan" | "agent") || input.mode || "agent",
    }
  }

  const created = await ensureSessionForWorkspace({
    workspacePath: input.workspacePath,
    mode: input.mode || "agent",
    initialMessage: input.initialMessage,
  })

  return {
    chatId: created.chatId,
    subChatId: created.subChatId,
    cwd: created.cwd,
    sessionId: input.sessionId,
    mode: input.mode || "agent",
  }
}

function createHarveyServer() {
  const useCoreService = process.env.USE_CORE_SERVICE === "true"
  const defaultModel = process.env.HARVEY_DEFAULT_MODEL || "glm-5"
  const coreService = getCoreService()
  const appRouter = createAppRouter(() => null)
  const trpcHandler = createHTTPHandler({
    basePath: "/api/trpc/",
    router: appRouter,
    transformer: superjson,
    responseMeta({ type }) {
      if (type === "subscription") {
        return {
          headers: {
            "cache-control": "no-cache",
            connection: "keep-alive",
            "x-accel-buffering": "no",
          },
        }
      }
      return {}
    },
    createContext: () => ({
      getWindow: () => null,
    }),
  })

  return http.createServer(async (req, res) => {
    const method = req.method || "GET"
    const requestUrl = new URL(req.url || "/", "http://localhost")

    try {
      if (requestUrl.pathname === "/web") {
        res.setHeader("cache-control", "no-store")
        return writeHtml(res, getWebAppHtml(useCoreService, defaultModel))
      }

      if (requestUrl.pathname === "/web/full") {
        const rendererOutDir = path.resolve(process.cwd(), "out/renderer")
        const html = readFullWebIndexHtml(rendererOutDir)
        if (!html) {
          return writeJson(res, 404, {
            error: {
              message:
                "Renderer build not found at out/renderer. Run `bun run build` first, then refresh /web/full.",
            },
          })
        }
        // #region agent log
        fetch('http://127.0.0.1:7245/ingest/7c130ddc-6de2-45b9-8257-0a53353be5f0',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'openai-api.ts:/web/full',message:'serve web full',data:{path:requestUrl.pathname},timestamp:Date.now(),runId:'pre-fix',hypothesisId:'H0'})}).catch(()=>{});
        // #endregion agent log
        res.setHeader("cache-control", "no-store")
        return writeHtml(res, html)
      }

      if (requestUrl.pathname === "/web/full/") {
        const rendererOutDir = path.resolve(process.cwd(), "out/renderer")
        const html = readFullWebIndexHtml(rendererOutDir)
        if (!html) {
          return writeJson(res, 404, {
            error: {
              message:
                "Renderer build not found at out/renderer. Run `bun run build` first, then refresh /web/full.",
            },
          })
        }
        // #region agent log
        fetch('http://127.0.0.1:7245/ingest/7c130ddc-6de2-45b9-8257-0a53353be5f0',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'openai-api.ts:/web/full/',message:'serve web full',data:{path:requestUrl.pathname},timestamp:Date.now(),runId:'pre-fix',hypothesisId:'H0'})}).catch(()=>{});
        // #endregion agent log
        res.setHeader("cache-control", "no-store")
        return writeHtml(res, html)
      }

      if (requestUrl.pathname.startsWith("/web/full/")) {
        const rendererOutDir = path.resolve(process.cwd(), "out/renderer")
        const relativePath = requestUrl.pathname.replace("/web/full/", "")
        const filePath = resolveStaticFileUnder(rendererOutDir, relativePath)
        if (!filePath) {
          return writeJson(res, 404, { error: { message: "Not found" } })
        }
        const contentType = getContentType(filePath)
        res.statusCode = 200
        res.setHeader("content-type", contentType)
        res.setHeader("cache-control", "public, max-age=300")
        res.end(readFileSync(filePath))
        return
      }

      if (
        requestUrl.pathname.startsWith("/web/assets/") ||
        requestUrl.pathname === "/sound.mp3"
      ) {
        const rendererOutDir = path.resolve(process.cwd(), "out/renderer")
        const relativePath = requestUrl.pathname.startsWith("/web/assets/")
          ? requestUrl.pathname.replace("/web/", "")
          : requestUrl.pathname.replace(/^\//, "")
        const filePath = resolveStaticFileUnder(rendererOutDir, relativePath)
        if (!filePath) {
          return writeJson(res, 404, { error: { message: "Not found" } })
        }
        const contentType = getContentType(filePath)
        res.statusCode = 200
        res.setHeader("content-type", contentType)
        res.setHeader("cache-control", "public, max-age=300")
        res.end(readFileSync(filePath))
        return
      }

      if (requestUrl.pathname === "/web/app.js") {
        res.statusCode = 200
        res.setHeader("content-type", "application/javascript; charset=utf-8")
        res.setHeader("cache-control", "no-store")
        res.end(getWebAppJs())
        return
      }

      if (requestUrl.pathname.startsWith("/core/") && !useCoreService) {
        return writeJson(res, 503, {
          error: {
            message:
              "Core service endpoints are disabled. Start with USE_CORE_SERVICE=true (bun run harvey:api:core:dev).",
          },
        })
      }

      if (requestUrl.pathname.startsWith("/api/trpc")) {
        return trpcHandler(req, res)
      }

      if (useCoreService && method === "GET" && requestUrl.pathname === "/core/capabilities") {
        return writeJson(res, 200, coreService.getCapabilities())
      }

      if (useCoreService && method === "POST" && requestUrl.pathname === "/core/session") {
        const body = await readJsonBody(req)
        if (!body?.workspacePath) {
          return writeJson(res, 400, { error: { message: "workspacePath is required" } })
        }

        const session = await coreService.resolveSession({
          workspacePath: body.workspacePath,
          mode: body.mode || "agent",
          initialMessage: body.initialMessage,
        })
        return writeJson(res, 200, session)
      }

      if (useCoreService && method === "GET" && requestUrl.pathname === "/core/history") {
        const subChatId = requestUrl.searchParams.get("sub_chat_id")
        if (!subChatId) {
          return writeJson(res, 400, { error: { message: "sub_chat_id is required" } })
        }
        const history = await coreService.getHistory(subChatId)
        return writeJson(res, 200, history)
      }

      if (useCoreService && method === "POST" && requestUrl.pathname === "/core/chat/cancel") {
        const body = await readJsonBody(req)
        if (!body?.subChatId) {
          return writeJson(res, 400, { error: { message: "subChatId is required" } })
        }
        const cancelled = await coreService.cancelChat(body.subChatId)
        return writeJson(res, 200, cancelled)
      }

      if (useCoreService && method === "POST" && requestUrl.pathname === "/core/chat/stream") {
        const body = await readJsonBody(req)

        if (!body?.chatId || !body?.subChatId || !body?.cwd || !body?.prompt) {
          return writeJson(res, 400, {
            error: {
              message: "chatId, subChatId, cwd, prompt are required",
            },
          })
        }

        const selectedModel = body.model || defaultModel
        const anthropicBaseUrl = process.env.ANTHROPIC_BASE_URL || ""
        const shouldUseDirectZhipuStream =
          process.env.HARVEY_ZHIPU_DIRECT !== "false" &&
          anthropicBaseUrl.includes("open.bigmodel.cn") &&
          String(selectedModel).toLowerCase().includes("glm")

        if (shouldUseDirectZhipuStream) {
          res.statusCode = 200
          res.setHeader("content-type", "text/event-stream")
          res.setHeader("cache-control", "no-cache")
          res.setHeader("connection", "keep-alive")
          res.setHeader("x-request-id", crypto.randomUUID())

          const requestId = res.getHeader("x-request-id") as string
          const startAt = Date.now()
          let firstMeaningfulEventReceived = false
          let streamEnded = false
          const upstreamController = new AbortController()

          const send = (payload: Record<string, unknown>) => {
            if (streamEnded) return
            writeSse(res, {
              ...payload,
              requestId,
              elapsedMs: Date.now() - startAt,
            })
          }

          const endWithDone = () => {
            if (streamEnded) return
            send({ type: "done" })
            streamEnded = true
            res.end()
          }

          const markFirstMeaningfulEvent = () => {
            if (firstMeaningfulEventReceived) return
            firstMeaningfulEventReceived = true
            clearTimeout(firstEventTimer)
          }

          send({ type: "status", stage: "stream-started" })
          send({ type: "status", stage: "direct-zhipu-stream" })

          const firstEventTimer = setTimeout(() => {
            if (firstMeaningfulEventReceived || streamEnded) return
            send({ type: "status", stage: "first-token-timeout" })
            send({
              type: "error",
              code: "FIRST_EVENT_TIMEOUT",
              message:
                "No content/error/done event received within 20s. Possible upstream stall.",
            })
            try {
              upstreamController.abort()
            } catch {
              // no-op
            }
            endWithDone()
          }, 20_000)

          req.on("close", () => {
            if (streamEnded) return
            clearTimeout(firstEventTimer)
            try {
              upstreamController.abort()
            } catch {
              // no-op
            }
            streamEnded = true
          })

          try {
            const endpoint = `${anthropicBaseUrl.replace(/\/$/, "")}/v1/messages`
            const authToken =
              process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY || ""
            const apiKey =
              process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || ""

            const upstream = await fetch(endpoint, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "anthropic-version": "2023-06-01",
                ...(apiKey ? { "x-api-key": apiKey } : {}),
                ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
              },
              body: JSON.stringify({
                model: selectedModel,
                max_tokens: 4096,
                stream: true,
                messages: [{ role: "user", content: String(body.prompt || "") }],
              }),
              signal: upstreamController.signal,
            })

            if (!upstream.ok || !upstream.body) {
              const errorText = await upstream.text().catch(() => "")
              const mapped = classifyCoreStreamError(
                `Upstream HTTP ${upstream.status}: ${errorText || upstream.statusText}`,
              )
              markFirstMeaningfulEvent()
              send({ type: "error", code: mapped.code, message: mapped.message })
              endWithDone()
              return
            }

            send({ type: "status", stage: "upstream-connected" })

            const reader = upstream.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ""

            const processRecord = (record: string) => {
              if (!record.trim()) return
              let eventName = ""
              const dataLines: string[] = []
              for (const rawLine of record.split("\n")) {
                const line = rawLine.trimEnd()
                if (line.startsWith("event:")) {
                  eventName = line.slice("event:".length).trim()
                } else if (line.startsWith("data:")) {
                  dataLines.push(line.slice("data:".length).trim())
                }
              }

              const dataRaw = dataLines.join("\n").trim()
              if (!dataRaw) return
              if (dataRaw === "[DONE]") {
                markFirstMeaningfulEvent()
                endWithDone()
                return
              }

              let parsed: any = null
              try {
                parsed = JSON.parse(dataRaw)
              } catch {
                parsed = { type: eventName || "raw", raw: dataRaw }
              }

              const eventType = parsed?.type || eventName

              if (
                eventType === "content_block_delta" &&
                typeof parsed?.delta?.text === "string" &&
                parsed.delta.text.length > 0
              ) {
                markFirstMeaningfulEvent()
                send({ type: "content", chunk: parsed.delta.text })
                return
              }

              if (
                eventType === "message_delta" &&
                typeof parsed?.delta?.text === "string" &&
                parsed.delta.text.length > 0
              ) {
                markFirstMeaningfulEvent()
                send({ type: "content", chunk: parsed.delta.text })
                return
              }

              if (eventType === "error" || eventName === "error") {
                const mapped = classifyCoreStreamError(
                  parsed?.error?.message || parsed?.message || dataRaw,
                )
                markFirstMeaningfulEvent()
                send({ type: "error", code: mapped.code, message: mapped.message })
                endWithDone()
                return
              }

              if (
                eventType === "message_stop" ||
                eventType === "done" ||
                eventName === "message_stop"
              ) {
                markFirstMeaningfulEvent()
                endWithDone()
                return
              }

              send({ type: "status", stage: String(eventType || "upstream-event"), raw: parsed })
            }

            while (!streamEnded) {
              const { done, value } = await reader.read()
              if (done) break
              buffer += decoder.decode(value, { stream: true })
              const records = buffer.split("\n\n")
              buffer = records.pop() || ""
              for (const record of records) {
                processRecord(record)
                if (streamEnded) break
              }
            }

            if (!streamEnded) {
              if (!firstMeaningfulEventReceived) {
                const mapped = classifyCoreStreamError("Upstream stream ended without content")
                send({ type: "error", code: mapped.code, message: mapped.message })
              }
              endWithDone()
            }
          } catch (error) {
            if (!streamEnded) {
              const mapped = classifyCoreStreamError(error)
              send({ type: "error", code: mapped.code, message: mapped.message })
              endWithDone()
            }
          } finally {
            clearTimeout(firstEventTimer)
          }
          return
        }

        const observable: any = await coreService.startChatStream({
          chatId: body.chatId,
          subChatId: body.subChatId,
          prompt: body.prompt,
          cwd: body.cwd,
          mode: body.mode || "agent",
          sessionId: body.sessionId,
          model: selectedModel,
          images: body.images,
        })

        res.statusCode = 200
        res.setHeader("content-type", "text/event-stream")
        res.setHeader("cache-control", "no-cache")
        res.setHeader("connection", "keep-alive")
        res.setHeader("x-request-id", crypto.randomUUID())

        const requestId = res.getHeader("x-request-id") as string
        const startAt = Date.now()
        let firstMeaningfulEventReceived = false
        let streamEnded = false
        let sub: { unsubscribe: () => void } | null = null

        const send = (payload: Record<string, unknown>) => {
          if (streamEnded) return
          writeSse(res, {
            ...payload,
            requestId,
            elapsedMs: Date.now() - startAt,
          })
        }

        const endWithDone = () => {
          if (streamEnded) return
          send({ type: "done" })
          streamEnded = true
          res.end()
        }

        const markFirstMeaningfulEvent = () => {
          if (firstMeaningfulEventReceived) return
          firstMeaningfulEventReceived = true
          clearTimeout(firstEventTimer)
        }

        send({ type: "status", stage: "stream-started" })

        const firstEventTimer = setTimeout(() => {
          if (firstMeaningfulEventReceived || streamEnded) return
          send({ type: "status", stage: "first-token-timeout" })
          send({
            type: "error",
            code: "FIRST_EVENT_TIMEOUT",
            message:
              "No content/error/done event received within 20s. Possible environment blocking or upstream stall.",
          })
          try {
            sub?.unsubscribe()
          } catch {
            // no-op
          }
          endWithDone()
        }, 20_000)

        sub = observable.subscribe({
          next: (chunk: any) => {
            if (streamEnded) return
            const mapped = mapClaudeChunkToStreamEvent(chunk) as Record<string, unknown>

            if (
              mapped.type === "content" ||
              mapped.type === "error" ||
              mapped.type === "done"
            ) {
              markFirstMeaningfulEvent()
            }

            if (mapped.type === "error") {
              const classified = classifyCoreStreamError(String(mapped.message || "Unknown error"))
              send({
                type: "error",
                code: classified.code,
                message: classified.message,
              })
              endWithDone()
              return
            }

            if (mapped.type === "done") {
              endWithDone()
              return
            }

            send(mapped)
          },
          error: (error: Error) => {
            if (streamEnded) return
            markFirstMeaningfulEvent()
            const mapped = classifyCoreStreamError(error)
            send({
              type: "error",
              code: mapped.code,
              message: mapped.message,
            })
            endWithDone()
          },
          complete: () => {
            if (streamEnded) return
            markFirstMeaningfulEvent()
            endWithDone()
          },
        })

        req.on("close", () => {
          if (streamEnded) return
          clearTimeout(firstEventTimer)
          try {
            sub?.unsubscribe()
          } catch {
            // no-op
          }
          streamEnded = true
        })
        return
      }

      if (method === "GET" && requestUrl.pathname === "/health") {
        return writeJson(res, 200, { ok: true, service: "harvey-api" })
      }

      if (method === "GET" && requestUrl.pathname === "/v1/models") {
        return writeJson(res, 200, {
          object: "list",
          data: [
            {
              id: defaultModel,
              object: "model",
              created: 0,
              owned_by: "harvey",
            },
          ],
        })
      }

      if (method === "POST" && requestUrl.pathname === "/v1/chat/cancel") {
        const body = await readJsonBody(req)
        if (!body?.sub_chat_id) {
          return writeJson(res, 400, { error: { message: "sub_chat_id is required" } })
        }
        const result = await cancelSession(body.sub_chat_id)
        return writeJson(res, 200, { cancelled: result.cancelled })
      }

      if (method === "GET" && requestUrl.pathname === "/v1/chat/messages") {
        const subChatId = requestUrl.searchParams.get("sub_chat_id")
        if (!subChatId) {
          return writeJson(res, 400, { error: { message: "sub_chat_id is required" } })
        }
        const result = await getSessionMessages(subChatId)
        return writeJson(res, 200, result)
      }

      if (method === "POST" && requestUrl.pathname === "/v1/chat/completions") {
        const auth = await applyHarveySdkGuards({ headers: req.headers })
        const body = await readJsonBody(req)
        const creditScene = body?.metadata?.credit_scene || "ai_agent_session"
        const creditsToConsume = Number(body?.metadata?.credits || 1)

        const model = body.model || defaultModel
        const stream = body.stream === true

        const parsed = await parseChatCompletionsInput(body.messages || [])
        const session = await resolveSessionFromRequest({
          chatId: body.metadata?.chat_id,
          subChatId: body.metadata?.sub_chat_id,
          sessionId: body.metadata?.session_id,
          workspacePath: auth.workspacePath,
          mode: body.metadata?.mode || "agent",
        })

        try {
          await ensureCredits(auth.userId)
        } catch (error: any) {
          if (error?.code === 402) {
            return writeJson(res, 402, { error: { message: "Insufficient credits" } })
          }
          throw error
        }

        const observable: any = await startClaudeStream({
          chatId: session.chatId,
          subChatId: session.subChatId,
          prompt: parsed.prompt,
          cwd: session.cwd,
          mode: session.mode,
          sessionId: session.sessionId,
          model,
          images: parsed.images,
        })

        const completionId = `chatcmpl_${crypto.randomUUID()}`

        if (stream) {
          res.statusCode = 200
          res.setHeader("content-type", "text/event-stream")
          res.setHeader("cache-control", "no-cache")
          res.setHeader("connection", "keep-alive")

          let sentRole = false
          let consumed = false
          let metadata: Record<string, unknown> = {
            chat_id: session.chatId,
            sub_chat_id: session.subChatId,
            tenant_id: auth.tenantId,
            user_id: auth.userId,
          }

          const sub = observable.subscribe({
            next: (chunk: any) => {
              if (!sentRole) {
                writeSse(res, {
                  id: completionId,
                  object: "chat.completion.chunk",
                  created: Math.floor(Date.now() / 1000),
                  model,
                  choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }],
                })
                sentRole = true
              }

              if (chunk?.type === "text-delta" && chunk.delta) {
                writeSse(res, buildChatChunk({ id: completionId, model, delta: chunk.delta }))
              }

              if (chunk?.type === "ask-user-question") {
                metadata = {
                  ...metadata,
                  ask_user_question: {
                    tool_use_id: chunk.toolUseId,
                    questions: chunk.questions,
                  },
                }
              }

              if (chunk?.type === "finish" || chunk?.type === "error") {
                if (!consumed && chunk?.type === "finish") {
                  consumed = true
                  void consumeCredits({
                    userId: auth.userId,
                    credits: creditsToConsume,
                    scene: creditScene,
                    organizationId: auth.tenantId,
                    metadata: { chat_id: session.chatId, sub_chat_id: session.subChatId },
                  })
                }
                writeSse(res, {
                  ...buildChatChunk({ id: completionId, model, finishReason: "stop" }),
                  harvey_metadata: metadata,
                })
                res.write("data: [DONE]\\n\\n")
                res.end()
                sub.unsubscribe()
              }
            },
            error: (error: Error) => {
              writeSse(res, {
                error: {
                  message: error.message,
                  type: "server_error",
                  code: "harvey_stream_error",
                },
              })
              res.write("data: [DONE]\\n\\n")
              res.end()
            },
          })

          req.on("close", () => {
            try {
              sub.unsubscribe()
            } catch {
              // no-op
            }
          })

          return
        }

        const textParts: string[] = []

        await new Promise<void>((resolve, reject) => {
          const sub = observable.subscribe({
            next: (chunk: any) => {
              if (chunk?.type === "text-delta" && chunk.delta) {
                textParts.push(chunk.delta)
              }
              if (chunk?.type === "finish") {
                sub.unsubscribe()
                resolve()
              }
              if (chunk?.type === "error") {
                sub.unsubscribe()
                reject(new Error(chunk.errorText || "Claude stream error"))
              }
            },
            error: reject,
          })
        })

        const payload = buildChatCompletion(completionId, model, textParts.join(""))
        await consumeCredits({
          userId: auth.userId,
          credits: creditsToConsume,
          scene: creditScene,
          organizationId: auth.tenantId,
          metadata: { chat_id: session.chatId, sub_chat_id: session.subChatId },
        })
        return writeJson(res, 200, {
          ...payload,
          harvey_metadata: {
            chat_id: session.chatId,
            sub_chat_id: session.subChatId,
            tenant_id: auth.tenantId,
            user_id: auth.userId,
          },
        })
      }

      if (method === "POST" && requestUrl.pathname === "/v1/responses") {
        const auth = await applyHarveySdkGuards({ headers: req.headers })
        const body = await readJsonBody(req)
        const model = body.model || defaultModel
        const stream = body.stream === true
        const creditScene = body?.metadata?.credit_scene || "ai_agent_session"
        const creditsToConsume = Number(body?.metadata?.credits || 1)

        const messages = Array.isArray(body.input)
          ? body.input
          : [{ role: "user", content: typeof body.input === "string" ? body.input : "" }]

        const parsed = await parseChatCompletionsInput(messages)

        const session = await resolveSessionFromRequest({
          chatId: body.metadata?.chat_id,
          subChatId: body.metadata?.sub_chat_id,
          sessionId: body.metadata?.session_id,
          workspacePath: auth.workspacePath,
          mode: body.metadata?.mode || "agent",
        })

        try {
          await ensureCredits(auth.userId)
        } catch (error: any) {
          if (error?.code === 402) {
            return writeJson(res, 402, { error: { message: "Insufficient credits" } })
          }
          throw error
        }

        const observable: any = await startClaudeStream({
          chatId: session.chatId,
          subChatId: session.subChatId,
          prompt: parsed.prompt,
          cwd: session.cwd,
          mode: session.mode,
          sessionId: session.sessionId,
          model,
          images: parsed.images,
        })

        const responseId = `resp_${crypto.randomUUID()}`

        if (stream) {
          res.statusCode = 200
          res.setHeader("content-type", "text/event-stream")
          res.setHeader("cache-control", "no-cache")
          res.setHeader("connection", "keep-alive")

          writeSse(res, buildResponseEvent("response.created", { id: responseId, model }))

          const sub = observable.subscribe({
            next: (chunk: any) => {
              if (chunk?.type === "text-delta" && chunk.delta) {
                writeSse(
                  res,
                  buildResponseEvent("response.output_text.delta", {
                    id: responseId,
                    delta: chunk.delta,
                  }),
                )
              }

              if (chunk?.type === "finish") {
                void consumeCredits({
                  userId: auth.userId,
                  credits: creditsToConsume,
                  scene: creditScene,
                  organizationId: auth.tenantId,
                  metadata: { chat_id: session.chatId, sub_chat_id: session.subChatId },
                })
                writeSse(
                  res,
                  buildResponseEvent("response.completed", {
                    id: responseId,
                    harvey_metadata: {
                      chat_id: session.chatId,
                      sub_chat_id: session.subChatId,
                      tenant_id: auth.tenantId,
                      user_id: auth.userId,
                    },
                  }),
                )
                res.write("data: [DONE]\\n\\n")
                res.end()
                sub.unsubscribe()
              }

              if (chunk?.type === "error") {
                writeSse(res, {
                  error: {
                    message: chunk.errorText || "Claude stream error",
                    type: "server_error",
                    code: "harvey_stream_error",
                  },
                })
                res.write("data: [DONE]\\n\\n")
                res.end()
                sub.unsubscribe()
              }
            },
            error: (error: Error) => {
              writeSse(res, {
                error: {
                  message: error.message,
                  type: "server_error",
                  code: "harvey_stream_error",
                },
              })
              res.write("data: [DONE]\\n\\n")
              res.end()
            },
          })

          req.on("close", () => {
            try {
              sub.unsubscribe()
            } catch {
              // no-op
            }
          })

          return
        }

        const textParts: string[] = []
        await new Promise<void>((resolve, reject) => {
          const sub = observable.subscribe({
            next: (chunk: any) => {
              if (chunk?.type === "text-delta" && chunk.delta) {
                textParts.push(chunk.delta)
              }
              if (chunk?.type === "finish") {
                sub.unsubscribe()
                resolve()
              }
              if (chunk?.type === "error") {
                sub.unsubscribe()
                reject(new Error(chunk.errorText || "Claude stream error"))
              }
            },
            error: reject,
          })
        })

        await consumeCredits({
          userId: auth.userId,
          credits: creditsToConsume,
          scene: creditScene,
          organizationId: auth.tenantId,
          metadata: { chat_id: session.chatId, sub_chat_id: session.subChatId },
        })
        return writeJson(res, 200, {
          ...buildResponseObject(responseId, model, textParts.join("")),
          harvey_metadata: {
            chat_id: session.chatId,
            sub_chat_id: session.subChatId,
            tenant_id: auth.tenantId,
            user_id: auth.userId,
          },
        })
      }

      writeJson(res, 404, { error: { message: "Not found" } })
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error"
      writeJson(res, 500, {
        error: {
          message,
          type: "server_error",
          code: "harvey_internal_error",
        },
      })
    }
  })
}

export function startHarveyApiServer(port: number) {
  const server = createHarveyServer()
  let resolvedPort = port
  server.listen(port, () => {
    const address = server.address()
    if (address && typeof address === "object") {
      resolvedPort = address.port
    }
    console.log(`[Harvey API] listening on http://localhost:${resolvedPort}`)
  })

  return {
    getPort: () => resolvedPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) return reject(error)
          resolve()
        })
      }),
  }
}
