/* eslint-disable no-console */
import superjson from "superjson"
const BASE_URL = process.env.HARVEY_API_BASE || "http://localhost:8787"
const MESSAGE = process.env.HARVEY_TEST_MESSAGE || "ping"
const PROJECT_PATH = process.env.HARVEY_PROJECT_PATH || ""
const PROJECT_ID = process.env.HARVEY_PROJECT_ID || ""

const CUSTOM_MODEL = process.env.HARVEY_CUSTOM_MODEL || ""
const CUSTOM_TOKEN = process.env.HARVEY_CUSTOM_TOKEN || ""
const CUSTOM_BASE_URL = process.env.HARVEY_CUSTOM_BASE_URL || ""

function serializeInput(input) {
  return encodeURIComponent(JSON.stringify(superjson.serialize(input ?? null)))
}

function deserializeData(data) {
  if (!data) return data
  return superjson.deserialize(data)
}

async function trpcQuery(path, input) {
  const qs = serializeInput(input)
  const url = `${BASE_URL}/api/trpc/${path}?input=${qs}`
  const res = await fetch(url, {
    method: "GET",
    headers: { accept: "application/json" },
  })
  const payload = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(`tRPC ${path} HTTP ${res.status}: ${JSON.stringify(payload)}`)
  }
  if (payload?.error) {
    throw new Error(`tRPC ${path} error: ${JSON.stringify(payload.error)}`)
  }
  return deserializeData(payload?.result?.data)
}

async function trpcMutation(path, input) {
  const url = `${BASE_URL}/api/trpc/${path}?batch=1`
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      0: superjson.serialize(input ?? null),
    }),
  })
  const payload = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(`tRPC ${path} HTTP ${res.status}: ${JSON.stringify(payload)}`)
  }
  const result = payload?.[0]
  if (result?.error) {
    throw new Error(`tRPC ${path} error: ${JSON.stringify(result.error)}`)
  }
  return deserializeData(result?.result?.data)
}

async function resolveProject() {
  if (PROJECT_ID) {
    return { id: PROJECT_ID }
  }
  const projects = await trpcQuery("projects.list")
  if (projects?.length) {
    return projects[0]
  }
  if (!PROJECT_PATH) {
    throw new Error(
      "No projects found. Set HARVEY_PROJECT_PATH or HARVEY_PROJECT_ID.",
    )
  }
  return trpcMutation("projects.create", { path: PROJECT_PATH })
}

function buildCustomConfig() {
  if (!CUSTOM_MODEL || !CUSTOM_TOKEN || !CUSTOM_BASE_URL) return undefined
  return {
    model: CUSTOM_MODEL,
    token: CUSTOM_TOKEN,
    baseUrl: CUSTOM_BASE_URL,
  }
}

async function main() {
  console.log(`[web-chat-smoke] Base URL: ${BASE_URL}`)
  const project = await resolveProject()
  if (!project?.id) {
    throw new Error("Failed to resolve project")
  }

  const chat = await trpcMutation("chats.create", {
    projectId: project.id,
    name: "Web smoke",
    initialMessageParts: [{ type: "text", text: MESSAGE }],
    useWorktree: false,
    mode: "agent",
  })

  const subChatId = chat?.subChats?.[0]?.id
  if (!chat?.id || !subChatId) {
    throw new Error(`Invalid chat response: ${JSON.stringify(chat)}`)
  }

  const input = {
    chatId: chat.id,
    subChatId,
    prompt: MESSAGE,
    cwd: project.path || PROJECT_PATH || process.cwd(),
    mode: "agent",
    customConfig: buildCustomConfig(),
  }

  const qs = serializeInput(input)
  const sseUrl = `${BASE_URL}/api/trpc/claude.chat?input=${qs}`
  const logInput = input.customConfig
    ? { ...input, customConfig: { ...input.customConfig, token: "[REDACTED]" } }
    : input
  const logQs = serializeInput(logInput)
  console.log(
    `[web-chat-smoke] Subscribe: ${BASE_URL}/api/trpc/claude.chat?input=${logQs}`,
  )

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)
  const res = await fetch(sseUrl, {
    method: "GET",
    headers: { accept: "text/event-stream" },
    signal: controller.signal,
  })

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "")
    throw new Error(`SSE HTTP ${res.status}: ${text}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let sawFinish = false

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split("\n\n")
    buffer = parts.pop() || ""
    for (const part of parts) {
      const line = part
        .split("\n")
        .find((l) => l.startsWith("data: "))
      if (!line) continue
      const data = line.slice("data: ".length)
      let parsed
      try {
        parsed = JSON.parse(data)
      } catch {
        parsed = data
      }
      console.log("[web-chat-smoke] event:", parsed)
      if (parsed?.type === "finish") {
        sawFinish = true
      }
      if (parsed?.type === "error") {
        console.error("[web-chat-smoke] error:", parsed)
        sawFinish = true
      }
    }
    if (sawFinish) break
  }

  clearTimeout(timeout)
  const chatDetail = await trpcQuery("chats.get", { id: chat.id })
  const subChat = chatDetail?.subChats?.find((s) => s.id === subChatId)
  const messages = JSON.parse(subChat?.messages || "[]")
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant")
  if (lastAssistant) {
    const textPart = lastAssistant.parts?.find((p) => p.type === "text")
    console.log("[web-chat-smoke] last assistant:", textPart?.text || "(no text)")
  } else {
    console.log("[web-chat-smoke] no assistant message saved")
  }
  console.log("[web-chat-smoke] done")
}

main().catch((error) => {
  console.error("[web-chat-smoke] failed:", error.message)
  process.exitCode = 1
})
