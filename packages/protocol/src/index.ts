export type CapabilityLevel = "supported" | "unsupported" | "partial"

export interface HostCapabilities {
  fileRead: CapabilityLevel
  fileWrite: CapabilityLevel
  openExternal: CapabilityLevel
  terminal: CapabilityLevel
  notifications: CapabilityLevel
  windowControl: CapabilityLevel
  git: CapabilityLevel
  diagnostics: CapabilityLevel
}

export interface ToCoreChatStart {
  type: "chat.start"
  chatId: string
  subChatId: string
  prompt: string
  cwd: string
  mode?: "plan" | "agent"
  sessionId?: string
  model?: string
  images?: Array<{
    base64Data: string
    mediaType: string
    filename?: string
  }>
}

export interface ToCoreChatCancel {
  type: "chat.cancel"
  subChatId: string
}

export interface ToCoreHistoryList {
  type: "history.list"
  subChatId: string
}

export interface ToCoreHistoryGet {
  type: "history.get"
  subChatId: string
}

export type ToCore =
  | ToCoreChatStart
  | ToCoreChatCancel
  | ToCoreHistoryList
  | ToCoreHistoryGet

export interface StreamStatusEvent {
  type: "status"
  stage?: string
  detail?: string
  raw?: unknown
}

export interface StreamContentEvent {
  type: "content"
  chunk: string
  raw?: unknown
}

export interface StreamDoneEvent {
  type: "done"
  raw?: unknown
}

export interface StreamErrorEvent {
  type: "error"
  message: string
  code?: string
  raw?: unknown
}

export type StreamEvent =
  | StreamStatusEvent
  | StreamContentEvent
  | StreamDoneEvent
  | StreamErrorEvent

export interface FromCoreAck {
  type: "ack"
  requestType: ToCore["type"]
}

export interface FromCoreHistory {
  type: "history"
  subChatId: string
  messages: unknown[]
  sessionId: string | null
  mode?: "plan" | "agent"
  chatId?: string
  cwd?: string
}

export interface FromCoreCapabilities {
  type: "capabilities"
  capabilities: HostCapabilities
}

export type FromCore = FromCoreAck | FromCoreHistory | FromCoreCapabilities

export function mapClaudeChunkToStreamEvent(chunk: any): StreamEvent {
  if (chunk?.type === "error") {
    return {
      type: "error",
      message: chunk.errorText || "Claude stream error",
      raw: chunk,
    }
  }

  if (chunk?.type === "finish") {
    return { type: "done", raw: chunk }
  }

  if (chunk?.type === "text-delta" && typeof chunk.delta === "string") {
    return {
      type: "content",
      chunk: chunk.delta,
      raw: chunk,
    }
  }

  return {
    type: "status",
    stage: chunk?.type,
    raw: chunk,
  }
}
