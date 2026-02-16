import path from "node:path"
import { createCoreAppRouter } from "../trpc/routers/core"

export type HarveyMode = "plan" | "agent"

async function createCaller() {
  const appRouter = createCoreAppRouter(() => null)
  return appRouter.createCaller({
    getWindow: () => null,
  })
}

export async function ensureSessionForWorkspace(input: {
  workspacePath: string
  mode?: HarveyMode
  initialMessage?: string
}) {
  const caller = await createCaller()
  const mode = input.mode ?? "agent"

  const project = await caller.projects.create({
    path: path.resolve(input.workspacePath),
  })

  const chat = await caller.chats.create({
    projectId: project!.id,
    mode,
    useWorktree: false,
    ...(input.initialMessage ? { initialMessage: input.initialMessage } : {}),
  })

  const subChat = chat?.subChats?.[0]
  if (!subChat?.id) {
    throw new Error("Failed to create sub-chat session")
  }

  return {
    projectId: project!.id,
    chatId: chat.id,
    subChatId: subChat.id,
    cwd: chat.worktreePath || path.resolve(input.workspacePath),
  }
}

export async function getSessionMessages(subChatId: string) {
  const caller = await createCaller()
  const result = await caller.chats.getSubChat({ id: subChatId })
  if (!result) return { messages: [], sessionId: null }

  let messages: any[] = []
  try {
    messages = JSON.parse(result.messages || "[]")
  } catch {
    messages = []
  }

  return {
    messages,
    sessionId: result.sessionId || null,
    mode: result.mode,
    chatId: result.chat?.id,
    cwd: result.chat?.worktreePath,
  }
}

export async function cancelSession(subChatId: string) {
  const caller = await createCaller()
  return (caller as any).claude.cancel({ subChatId })
}

export async function startClaudeStream(input: {
  subChatId: string
  chatId: string
  prompt: string
  cwd: string
  mode?: HarveyMode
  sessionId?: string
  model?: string
  images?: Array<{
    base64Data: string
    mediaType: string
    filename?: string
  }>
}) {
  const appRouter = createCoreAppRouter(() => null)
  const caller = appRouter.createCaller({ getWindow: () => null })

  return (caller as any).claude.chat({
    subChatId: input.subChatId,
    chatId: input.chatId,
    prompt: input.prompt,
    cwd: path.resolve(input.cwd),
    mode: input.mode ?? "agent",
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    ...(input.model ? { model: input.model } : {}),
    ...(input.images && input.images.length > 0 ? { images: input.images } : {}),
  } as any)
}
