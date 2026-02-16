import http from "node:http"
import { URL } from "node:url"
import crypto from "node:crypto"
import { createHTTPHandler } from "@trpc/server/adapters/standalone"
import superjson from "superjson"
import { createCoreAppRouter } from "../trpc/routers/core"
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
import {
  canWriteByRole,
  execInProject,
  getMemberRole,
  listProjectDirectory,
  readProjectFile,
  resolveProjectForUser,
  writeProjectFile,
} from "./project-runtime"
import { getWebAppHtml, getWebAppJs } from "./web-playground"

const DEVKIT_BASE_URL = process.env.HARVEY_DEVKIT_BASE_URL || ""
const DEVKIT_INTERNAL_KEY = process.env.HARVEY_INTERNAL_API_KEY || ""
const CREDIT_CHECK_ENABLED = process.env.HARVEY_CREDIT_CHECK !== "false"
const DEVKIT_USER_ID = process.env.HARVEY_DEVKIT_USER_ID || ""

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

async function getOrgOverviewFromDevKit(userId: string) {
  const [planRes, orgsRes] = await Promise.all([
    fetchDevKit("/api/desktop/user/plan", { method: "GET", userId }),
    fetchDevKit("/api/user/organizations", { method: "GET", userId }),
  ])

  const plan = planRes && planRes.ok ? await planRes.json().catch(() => ({})) : {}
  const orgsData = orgsRes && orgsRes.ok ? await orgsRes.json().catch(() => ({})) : {}
  const organizations =
    orgsData?.data?.organizations ||
    (orgsData?.success ? orgsData?.data?.organizations : null) ||
    []
  const currentOrganization =
    organizations.find((organization: any) => organization?.isCurrent) || null

  return {
    email: plan?.email ?? null,
    plan: plan?.plan ?? "free",
    status: plan?.status ?? null,
    remainingCredits: plan?.credits?.remainingCredits ?? 0,
    currentOrganization,
    organizations,
  }
}

async function getOrgHistoryFromDevKit(input: {
  userId: string
  page: number
  limit: number
}) {
  const response = await fetchDevKit(
    `/api/user/credits/history?page=${input.page}&limit=${input.limit}`,
    { method: "GET", userId: input.userId },
  )
  const data = response && response.ok ? await response.json().catch(() => ({})) : {}
  return {
    records:
      data?.data?.records ||
      (data?.success ? data?.data?.records : null) ||
      [],
    total: data?.data?.total ?? (data?.success ? data?.data?.total : null) ?? 0,
    page: data?.data?.page ?? (data?.success ? data?.data?.page : null) ?? input.page,
    limit: data?.data?.limit ?? (data?.success ? data?.data?.limit : null) ?? input.limit,
  }
}

async function switchOrgFromDevKit(input: {
  userId: string
  organizationId: string
}) {
  const response = await fetchDevKit("/api/user/switch-organization", {
    method: "POST",
    userId: input.userId,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ organizationId: input.organizationId }),
  })
  if (!response) {
    throw new Error("Harvey DevKit is not configured")
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "")
    throw new Error(`switch organization failed: ${response.status} ${text}`)
  }
  const data = await response.json().catch(() => ({}))
  return {
    currentOrgId: data?.data?.currentOrgId ?? input.organizationId,
  }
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
  let trpcHandler: ((req: http.IncomingMessage, res: http.ServerResponse) => Promise<void> | void) | null = null

  const getTrpcHandler = async (): Promise<
    (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void> | void
  > => {
    if (trpcHandler) return trpcHandler
    const appRouter = createCoreAppRouter(() => null)
    trpcHandler = createHTTPHandler({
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
    }) as any
    return trpcHandler!
  }

  return http.createServer((req, res) => {
    void (async () => {
      const method = req.method || "GET"
      let requestUrl: URL

      try {
        requestUrl = new URL(req.url || "/", "http://localhost")

        if (requestUrl.pathname === "/web") {
        res.setHeader("cache-control", "no-store")
        return writeHtml(res, getWebAppHtml(useCoreService, defaultModel))
      }

      if (requestUrl.pathname === "/web/full") {
        res.setHeader("cache-control", "no-store")
        return writeHtml(res, getWebAppHtml(useCoreService, defaultModel))
      }

      if (requestUrl.pathname === "/web/full/") {
        res.setHeader("cache-control", "no-store")
        return writeHtml(res, getWebAppHtml(useCoreService, defaultModel))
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
        const handler = await getTrpcHandler()
        return handler(req, res)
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

      if (useCoreService && method === "GET" && requestUrl.pathname === "/core/org/overview") {
        try {
          if (!DEVKIT_USER_ID) {
            return writeJson(res, 500, { success: false, error: { message: "HARVEY_DEVKIT_USER_ID is required" } })
          }
          const overview = await getOrgOverviewFromDevKit(DEVKIT_USER_ID)
          return writeJson(res, 200, { success: true, data: overview })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return writeJson(res, 500, { success: false, error: { message } })
        }
      }

      if (useCoreService && method === "GET" && requestUrl.pathname === "/core/org/history") {
        try {
          if (!DEVKIT_USER_ID) {
            return writeJson(res, 500, { success: false, error: { message: "HARVEY_DEVKIT_USER_ID is required" } })
          }
          const page = Number(requestUrl.searchParams.get("page") || 1)
          const limit = Number(requestUrl.searchParams.get("limit") || 20)
          const history = await getOrgHistoryFromDevKit({
            userId: DEVKIT_USER_ID,
            page: Number.isFinite(page) ? page : 1,
            limit: Number.isFinite(limit) ? limit : 20,
          })
          return writeJson(res, 200, { success: true, data: history })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return writeJson(res, 500, { success: false, error: { message } })
        }
      }

      if (useCoreService && method === "POST" && requestUrl.pathname === "/core/org/switch") {
        try {
          if (!DEVKIT_USER_ID) {
            return writeJson(res, 500, { success: false, error: { message: "HARVEY_DEVKIT_USER_ID is required" } })
          }
          const body = await readJsonBody(req)
          if (!body?.organizationId) {
            return writeJson(res, 400, { error: { message: "organizationId is required" } })
          }
          const result = await switchOrgFromDevKit({
            userId: DEVKIT_USER_ID,
            organizationId: String(body.organizationId),
          })
          return writeJson(res, 200, { success: true, data: result })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return writeJson(res, 500, { success: false, error: { message } })
        }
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
            const mapped = mapClaudeChunkToStreamEvent(chunk) as unknown as Record<string, unknown>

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

      const projectFsListMatch = requestUrl.pathname.match(/^\/v1\/projects\/([^/]+)\/fs\/list$/)
      if (method === "GET" && projectFsListMatch) {
        const auth = await applyHarveySdkGuards({ headers: req.headers })
        const projectId = decodeURIComponent(projectFsListMatch[1] || "")
        const project = await resolveProjectForUser({
          projectId,
          userId: auth.userId,
          expectedOrgId: auth.tenantId,
        })
        await getMemberRole({ organizationId: project.organizationId, userId: auth.userId })

        const relativePath = requestUrl.searchParams.get("path") || "."
        const entries = await listProjectDirectory({
          projectRoot: project.serverPath,
          relativePath,
        })
        return writeJson(res, 200, {
          projectId: project.id,
          path: relativePath,
          entries,
        })
      }

      const projectFsReadMatch = requestUrl.pathname.match(/^\/v1\/projects\/([^/]+)\/fs\/read$/)
      if (method === "GET" && projectFsReadMatch) {
        const auth = await applyHarveySdkGuards({ headers: req.headers })
        const projectId = decodeURIComponent(projectFsReadMatch[1] || "")
        const project = await resolveProjectForUser({
          projectId,
          userId: auth.userId,
          expectedOrgId: auth.tenantId,
        })
        await getMemberRole({ organizationId: project.organizationId, userId: auth.userId })

        const relativePath = requestUrl.searchParams.get("path")
        if (!relativePath) {
          return writeJson(res, 400, { error: { message: "path is required" } })
        }
        const file = await readProjectFile({
          projectRoot: project.serverPath,
          relativePath,
        })
        return writeJson(res, 200, {
          projectId: project.id,
          path: relativePath,
          content: file.content,
        })
      }

      const projectFsWriteMatch = requestUrl.pathname.match(/^\/v1\/projects\/([^/]+)\/fs\/write$/)
      if (method === "POST" && projectFsWriteMatch) {
        const auth = await applyHarveySdkGuards({ headers: req.headers })
        const projectId = decodeURIComponent(projectFsWriteMatch[1] || "")
        const project = await resolveProjectForUser({
          projectId,
          userId: auth.userId,
          expectedOrgId: auth.tenantId,
        })
        const role = await getMemberRole({
          organizationId: project.organizationId,
          userId: auth.userId,
        })
        if (!canWriteByRole(role)) {
          return writeJson(res, 403, { error: { message: "write forbidden for viewer role" } })
        }

        const body = await readJsonBody(req)
        if (!body?.path || typeof body.path !== "string") {
          return writeJson(res, 400, { error: { message: "path is required" } })
        }
        if (typeof body.content !== "string") {
          return writeJson(res, 400, { error: { message: "content must be a string" } })
        }

        const result = await writeProjectFile({
          projectRoot: project.serverPath,
          relativePath: body.path,
          content: body.content,
        })
        return writeJson(res, 200, {
          projectId: project.id,
          path: body.path,
          resolvedPath: result.path,
          ok: true,
        })
      }

      const projectExecMatch = requestUrl.pathname.match(/^\/v1\/projects\/([^/]+)\/exec$/)
      if (method === "POST" && projectExecMatch) {
        const auth = await applyHarveySdkGuards({ headers: req.headers })
        const projectId = decodeURIComponent(projectExecMatch[1] || "")
        const project = await resolveProjectForUser({
          projectId,
          userId: auth.userId,
          expectedOrgId: auth.tenantId,
        })
        const role = await getMemberRole({
          organizationId: project.organizationId,
          userId: auth.userId,
        })
        if (!canWriteByRole(role)) {
          return writeJson(res, 403, { error: { message: "exec forbidden for viewer role" } })
        }

        const body = await readJsonBody(req)
        const result = await execInProject({
          projectRoot: project.serverPath,
          command: String(body?.command || ""),
          args: Array.isArray(body?.args) ? body.args.map(String) : [],
          cwd: typeof body?.cwd === "string" ? body.cwd : ".",
          timeoutMs: Number(body?.timeoutMs || 60_000),
          maxOutputBytes: Number(body?.maxOutputBytes || 1024 * 1024),
        })
        return writeJson(res, 200, {
          projectId: project.id,
          ...result,
        })
      }

      const projectChatCompletionsMatch = requestUrl.pathname.match(
        /^\/v1\/projects\/([^/]+)\/chat\/completions$/,
      )
      if (method === "POST" && projectChatCompletionsMatch) {
        const auth = await applyHarveySdkGuards({ headers: req.headers })
        const projectId = decodeURIComponent(projectChatCompletionsMatch[1] || "")
        const project = await resolveProjectForUser({
          projectId,
          userId: auth.userId,
          expectedOrgId: auth.tenantId,
        })
        const role = await getMemberRole({
          organizationId: project.organizationId,
          userId: auth.userId,
        })
        if (!canWriteByRole(role)) {
          return writeJson(res, 403, { error: { message: "chat forbidden for viewer role" } })
        }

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
          workspacePath: project.serverPath,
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
            project_id: project.id,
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
                    metadata: {
                      chat_id: session.chatId,
                      sub_chat_id: session.subChatId,
                      project_id: project.id,
                    },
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
          metadata: {
            chat_id: session.chatId,
            sub_chat_id: session.subChatId,
            project_id: project.id,
          },
        })
        return writeJson(res, 200, {
          ...payload,
          harvey_metadata: {
            chat_id: session.chatId,
            sub_chat_id: session.subChatId,
            tenant_id: auth.tenantId,
            user_id: auth.userId,
            project_id: project.id,
          },
        })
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
        console.error("[Harvey API] request failed:", error)
        if (!res.writableEnded) {
          writeJson(res, 500, {
            error: {
              message,
              type: "server_error",
              code: "harvey_internal_error",
            },
          })
        }
      }
    })()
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
