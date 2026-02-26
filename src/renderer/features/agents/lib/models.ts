export type ClaudeModelOption = {
  id: string
  name: string
  version?: string
  provider?: string
  description?: string
}

export const CLAUDE_MODELS: ClaudeModelOption[] = [
  { id: "glm-4.7", name: "GLM", version: "4.7", provider: "dashscope" },
  { id: "opus", name: "Opus", version: "4.6", provider: "anthropic" },
  { id: "sonnet", name: "Sonnet", version: "4.5", provider: "anthropic" },
  { id: "haiku", name: "Haiku", version: "4.5", provider: "anthropic" },
]

type RemoteModelsResponse = {
  code?: number
  data?: unknown
}

export function normalizeRemoteModelsPayload(payload: unknown): ClaudeModelOption[] {
  const asObj = payload as RemoteModelsResponse | null | undefined
  const raw = Array.isArray(asObj?.data)
    ? asObj?.data
    : Array.isArray(payload)
      ? payload
      : []

  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null
      const model = item as Record<string, unknown>
      const id = String(model.id || "").trim()
      const name = String(model.name || "").trim()
      if (!id || !name) return null

      return {
        id,
        name,
        version: typeof model.version === "string" ? model.version : undefined,
        provider:
          typeof model.provider === "string" ? model.provider : undefined,
        description:
          typeof model.description === "string" ? model.description : undefined,
      } as ClaudeModelOption
    })
    .filter(Boolean) as ClaudeModelOption[]
}
