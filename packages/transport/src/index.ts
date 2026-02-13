import type { StreamEvent } from "../../protocol/src"
import { mapClaudeChunkToStreamEvent } from "../../protocol/src"

export { mapClaudeChunkToStreamEvent }

export function mapSsePayloadToStreamEvent(payload: string): StreamEvent {
  if (payload === "[DONE]") {
    return { type: "done" }
  }

  try {
    const parsed = JSON.parse(payload)

    if (parsed?.error?.message) {
      return {
        type: "error",
        message: parsed.error.message,
        raw: parsed,
      }
    }

    if (typeof parsed?.delta === "string") {
      return {
        type: "content",
        chunk: parsed.delta,
        raw: parsed,
      }
    }

    return mapClaudeChunkToStreamEvent(parsed)
  } catch {
    return {
      type: "status",
      stage: "sse.parse",
      detail: payload,
    }
  }
}
