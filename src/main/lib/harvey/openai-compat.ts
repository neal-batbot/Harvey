import crypto from "node:crypto"

type OpenAIMessagePart =
  | { type: "text"; text: string }
  | { type: "input_text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: string } }
  | { type: "input_image"; image_url?: string; url?: string }

type OpenAIMessage = {
  role: string
  content: string | OpenAIMessagePart[]
}

export type ParsedPrompt = {
  prompt: string
  images: Array<{ base64Data: string; mediaType: string; filename?: string }>
}

function extractText(content: string | OpenAIMessagePart[]) {
  if (typeof content === "string") return content
  return content
    .filter((p) => p.type === "text")
    .map((p) => p.text)
    .join("\n")
}

function parseDataUrl(url: string): { mediaType: string; base64Data: string } | null {
  const match = url.match(/^data:(.+?);base64,(.+)$/)
  if (!match) return null
  return { mediaType: match[1] || "application/octet-stream", base64Data: match[2] || "" }
}

async function fetchImageAsBase64(url: string): Promise<{ mediaType: string; base64Data: string } | null> {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const mediaType = response.headers.get("content-type") || "application/octet-stream"
    const arrayBuffer = await response.arrayBuffer()
    const base64Data = Buffer.from(arrayBuffer).toString("base64")
    return { mediaType, base64Data }
  } catch {
    return null
  }
}

async function parseImageUrlToBase64(url: string): Promise<{ mediaType: string; base64Data: string } | null> {
  const inline = parseDataUrl(url)
  if (inline) return inline
  if (/^https?:\/\//i.test(url)) {
    return fetchImageAsBase64(url)
  }
  return null
}

export async function parseChatCompletionsInput(messages: OpenAIMessage[]): Promise<ParsedPrompt> {
  const systemTexts: string[] = []
  const userTexts: string[] = []
  const images: ParsedPrompt["images"] = []

  for (const msg of messages || []) {
    if (msg.role === "system") {
      systemTexts.push(extractText(msg.content))
      continue
    }

    if (msg.role !== "user") continue

    if (typeof msg.content === "string") {
      userTexts.push(msg.content)
      continue
    }

    for (const part of msg.content) {
      if (part.type === "text" || part.type === "input_text") {
        userTexts.push(part.text)
      }

      if (part.type === "image_url") {
        const parsed = await parseImageUrlToBase64(part.image_url.url)
        if (parsed) {
          images.push({
            base64Data: parsed.base64Data,
            mediaType: parsed.mediaType,
          })
        }
      }

      if (part.type === "input_image") {
        const sourceUrl = part.image_url || part.url
        if (!sourceUrl) continue
        const parsed = await parseImageUrlToBase64(sourceUrl)
        if (parsed) {
          images.push({
            base64Data: parsed.base64Data,
            mediaType: parsed.mediaType,
          })
        }
      }
    }
  }

  const prompt = [
    systemTexts.length > 0 ? `System:\n${systemTexts.join("\n")}` : "",
    userTexts.join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n")

  return { prompt, images }
}

export function buildChatCompletion(id: string, model: string, text: string, created = Math.floor(Date.now() / 1000)) {
  return {
    id,
    object: "chat.completion",
    created,
    model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: text },
        finish_reason: "stop",
      },
    ],
  }
}

export function buildChatChunk(params: {
  id: string
  model: string
  delta?: string
  finishReason?: "stop" | null
  created?: number
}) {
  return {
    id: params.id,
    object: "chat.completion.chunk",
    created: params.created || Math.floor(Date.now() / 1000),
    model: params.model,
    choices: [
      {
        index: 0,
        delta: params.delta !== undefined ? { content: params.delta } : {},
        finish_reason: params.finishReason ?? null,
      },
    ],
  }
}

export function buildResponseObject(id: string, model: string, text: string) {
  return {
    id,
    object: "response",
    created_at: Math.floor(Date.now() / 1000),
    status: "completed",
    model,
    output: [
      {
        id: `msg_${crypto.randomUUID()}`,
        type: "message",
        role: "assistant",
        content: [
          {
            type: "output_text",
            text,
            annotations: [],
          },
        ],
      },
    ],
    output_text: text,
  }
}

export function buildResponseEvent(type: string, data: Record<string, unknown>) {
  return { type, ...data }
}
