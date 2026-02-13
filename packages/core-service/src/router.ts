import { initTRPC, TRPCError } from "@trpc/server"
import superjson from "superjson"
import { z } from "zod"
import { getCoreService } from "./index"

export interface CoreContext {
  headers: Record<string, string | string[] | undefined>
}

function parseCookieHeader(cookieHeader: string | undefined) {
  if (!cookieHeader) return {}
  return cookieHeader.split(";").reduce<Record<string, string>>((acc, part) => {
    const [k, ...rest] = part.trim().split("=")
    if (!k) return acc
    acc[k] = decodeURIComponent(rest.join("="))
    return acc
  }, {})
}

const t = initTRPC.context<CoreContext>().create({
  transformer: superjson,
})

const sessionGuard = t.middleware(async ({ ctx, next }) => {
  const cookies = parseCookieHeader(
    typeof ctx.headers.cookie === "string" ? ctx.headers.cookie : undefined,
  )

  // Production web calls are expected to use same-origin session cookie.
  if (process.env.NODE_ENV === "production" && !cookies.harvey_session) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Missing harvey_session cookie",
    })
  }

  return next({
    ctx: {
      ...ctx,
      sessionId: cookies.harvey_session,
    },
  })
})

const guarded = t.procedure.use(sessionGuard)

type WebProject = {
  id: string
  name: string
  path: string
  gitRemoteUrl: string | null
  gitProvider: string | null
  gitOwner: string | null
  gitRepo: string | null
  iconPath: string | null
  createdAt: Date
  updatedAt: Date
}

type WebSubChat = {
  id: string
  chatId: string
  name: string | null
  mode: "plan" | "agent"
  messages: string
  createdAt: Date
  updatedAt: Date
}

type WebChat = {
  id: string
  name: string | null
  projectId: string
  worktreePath: string | null
  branch: string | null
  baseBranch: string | null
  archivedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

function getDefaultWorkspacePath(): string {
  return (
    process.env.HARVEY_WEB_WORKSPACE_PATH ||
    process.env.HARVEY_WORKSPACE_PATH ||
    process.cwd()
  )
}

function projectIdFromPath(projectPath: string): string {
  return `web-${Buffer.from(projectPath).toString("base64url").slice(0, 24)}`
}

function projectNameFromPath(projectPath: string): string {
  const normalized = projectPath.replace(/[\\\/]+$/, "")
  const parts = normalized.split(/[\\\/]/).filter(Boolean)
  return parts[parts.length - 1] || "Workspace"
}

const webProjects = new Map<string, WebProject>()
const webChats = new Map<string, WebChat>()
const webSubChats = new Map<string, WebSubChat[]>()

function ensureWebProject(projectPath: string, name?: string): WebProject {
  const id = projectIdFromPath(projectPath)
  const existing = webProjects.get(id)
  if (existing) {
    const updated = { ...existing, updatedAt: new Date() }
    webProjects.set(id, updated)
    return updated
  }

  const now = new Date()
  const project: WebProject = {
    id,
    name: name || projectNameFromPath(projectPath),
    path: projectPath,
    gitRemoteUrl: null,
    gitProvider: null,
    gitOwner: null,
    gitRepo: null,
    iconPath: null,
    createdAt: now,
    updatedAt: now,
  }
  webProjects.set(id, project)
  return project
}

const projectsRouter = t.router({
  list: guarded.query(() => {
    if (webProjects.size === 0) {
      ensureWebProject(getDefaultWorkspacePath())
    }
    return Array.from(webProjects.values()).sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    )
  }),

  get: guarded
    .input(
      z.object({
        id: z.string(),
      }),
    )
    .query(({ input }) => {
      return webProjects.get(input.id) || null
    }),

  create: guarded
    .input(
      z.object({
        path: z.string(),
        name: z.string().optional(),
      }),
    )
    .mutation(({ input }) => {
      return ensureWebProject(input.path, input.name)
    }),

  // Browser cannot open native folder picker here; use default configured workspace.
  openFolder: guarded.mutation(() => {
    return ensureWebProject(getDefaultWorkspacePath())
  }),
})

const chatsRouter = t.router({
  list: guarded
    .input(
      z.object({
        projectId: z.string().optional(),
      }),
    )
    .query(({ input }) => {
      return Array.from(webChats.values())
        .filter((chat) => chat.archivedAt === null)
        .filter((chat) => (input.projectId ? chat.projectId === input.projectId : true))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    }),

  listArchived: guarded
    .input(
      z.object({
        projectId: z.string().optional(),
      }),
    )
    .query(({ input }) => {
      return Array.from(webChats.values())
        .filter((chat) => chat.archivedAt !== null)
        .filter((chat) => (input.projectId ? chat.projectId === input.projectId : true))
        .sort((a, b) => (b.archivedAt?.getTime() || 0) - (a.archivedAt?.getTime() || 0))
    }),

  get: guarded
    .input(
      z.object({
        id: z.string(),
      }),
    )
    .query(({ input }) => {
      const chat = webChats.get(input.id)
      if (!chat) return null
      const subChats = webSubChats.get(chat.id) || []
      const project = webProjects.get(chat.projectId) || null
      return { ...chat, subChats, project }
    }),

  create: guarded
    .input(
      z.object({
        projectId: z.string(),
        name: z.string().optional(),
        initialMessage: z.string().optional(),
        initialMessageParts: z.array(z.any()).optional(),
        baseBranch: z.string().optional(),
        branchType: z.enum(["local", "remote"]).optional(),
        useWorktree: z.boolean().default(true),
        mode: z.enum(["plan", "agent"]).default("agent"),
      }),
    )
    .mutation(async ({ input }) => {
      const project = webProjects.get(input.projectId)
      if (!project) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Project not found: ${input.projectId}`,
        })
      }

      const session = await getCoreService().resolveSession({
        workspacePath: project.path,
        mode: input.mode,
        initialMessage: input.initialMessage,
      })

      const now = new Date()
      const chat: WebChat = {
        id: session.chatId,
        name: input.name || "New Workspace",
        projectId: project.id,
        worktreePath: session.cwd || project.path,
        branch: null,
        baseBranch: input.baseBranch || null,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      }
      webChats.set(chat.id, chat)

      const subChat: WebSubChat = {
        id: session.subChatId,
        chatId: chat.id,
        name: null,
        mode: input.mode,
        messages: JSON.stringify(
          input.initialMessageParts
            ? [{ id: `msg-${Date.now()}`, role: "user", parts: input.initialMessageParts }]
            : input.initialMessage
              ? [{ id: `msg-${Date.now()}`, role: "user", parts: [{ type: "text", text: input.initialMessage }] }]
              : [],
        ),
        createdAt: now,
        updatedAt: now,
      }
      webSubChats.set(chat.id, [subChat])

      return { ...chat, subChats: [subChat] }
    }),

  rename: guarded
    .input(
      z.object({
        id: z.string(),
        name: z.string().min(1),
      }),
    )
    .mutation(({ input }) => {
      const existing = webChats.get(input.id)
      if (!existing) return null
      const updated = { ...existing, name: input.name, updatedAt: new Date() }
      webChats.set(input.id, updated)
      return updated
    }),

  archive: guarded
    .input(
      z.object({
        id: z.string(),
        deleteWorktree: z.boolean().default(false),
      }),
    )
    .mutation(({ input }) => {
      const existing = webChats.get(input.id)
      if (!existing) return null
      const updated = { ...existing, archivedAt: new Date(), updatedAt: new Date() }
      webChats.set(input.id, updated)
      return updated
    }),

  restore: guarded
    .input(
      z.object({
        id: z.string(),
      }),
    )
    .mutation(({ input }) => {
      const existing = webChats.get(input.id)
      if (!existing) return null
      const updated = { ...existing, archivedAt: null, updatedAt: new Date() }
      webChats.set(input.id, updated)
      return updated
    }),
})

export const coreRouter = t.router({
  projects: projectsRouter,
  chats: chatsRouter,

  capabilities: guarded.query(() => {
    return getCoreService().getCapabilities()
  }),

  historyList: guarded
    .input(
      z.object({
        subChatId: z.string(),
      }),
    )
    .query(async ({ input }) => {
      return getCoreService().getHistory(input.subChatId)
    }),

  historyGet: guarded
    .input(
      z.object({
        subChatId: z.string(),
      }),
    )
    .query(async ({ input }) => {
      return getCoreService().getHistory(input.subChatId)
    }),

  chatCancel: guarded
    .input(
      z.object({
        subChatId: z.string(),
      }),
    )
    .mutation(({ input }) => {
      return getCoreService().cancelChat(input.subChatId)
    }),

  filesRead: guarded
    .input(
      z.object({
        filePath: z.string(),
      }),
    )
    .query(({ input }) => {
      return getCoreService().readFile(input.filePath)
    }),

  filesList: guarded
    .input(
      z.object({
        rootPath: z.string(),
      }),
    )
    .query(({ input }) => {
      return getCoreService().listFiles(input.rootPath)
    }),
})

export type CoreRouter = typeof coreRouter
