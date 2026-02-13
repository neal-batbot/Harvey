import { describe, expect, it, mock } from "bun:test"
import { fetchRequestHandler } from "@trpc/server/adapters/fetch"
import { router } from "../index"

type DbProject = {
  id: string
  name: string
  path: string
  createdAt: Date
  updatedAt: Date
  gitRemoteUrl: string | null
  gitProvider: string | null
  gitOwner: string | null
  gitRepo: string | null
  iconPath: string | null
}

const now = new Date("2026-02-13T00:00:00.000Z")
let storedProject: DbProject | null = null

mock.module("../../db", () => ({
  getDatabase: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          get: () => storedProject,
        }),
      }),
    }),
    update: () => ({
      set: (values: Partial<DbProject>) => ({
        where: () => ({
          returning: () => ({
            get: () => {
              if (!storedProject) return null
              storedProject = {
                ...storedProject,
                ...values,
                updatedAt: values.updatedAt ?? storedProject.updatedAt,
              }
              return storedProject
            },
          }),
        }),
      }),
    }),
    insert: () => ({
      values: (values: Partial<DbProject>) => ({
        returning: () => ({
          get: () => {
            storedProject = {
              id: "test-project-id",
              name: values.name ?? "Harvey",
              path: values.path ?? "/tmp/harvey",
              createdAt: now,
              updatedAt: now,
              gitRemoteUrl: values.gitRemoteUrl ?? null,
              gitProvider: values.gitProvider ?? null,
              gitOwner: values.gitOwner ?? null,
              gitRepo: values.gitRepo ?? null,
              iconPath: null,
            }
            return storedProject
          },
        }),
      }),
    }),
  }),
  projects: {
    id: "id",
    path: "path",
    updatedAt: "updatedAt",
  },
}))

mock.module("../../git", () => ({
  getGitRemoteInfo: async () => ({
    remoteUrl: "https://github.com/21st-dev/1code.git",
    provider: "github",
    owner: "21st-dev",
    repo: "1code",
  }),
}))

mock.module("../../analytics", () => ({
  trackProjectOpened: () => {},
}))

mock.module("../../cli", () => ({
  getLaunchDirectory: () => process.cwd(),
}))

mock.module("electron", () => ({
  BrowserWindow: {
    getFocusedWindow: () => null,
  },
  dialog: {
    showOpenDialog: async () => ({
      canceled: false,
      filePaths: ["/tmp/from-dialog"],
    }),
  },
  app: {
    isPackaged: false,
    getPath: () => "/tmp",
  },
}))

const { projectsRouter } = await import("./projects")

const appRouter = router({
  projects: projectsRouter,
})

describe("projects.openFolder transport integration", () => {
  it("returns in no-window mode instead of hanging", async () => {
    storedProject = null

    const request = new Request(
      "http://localhost/api/trpc/projects.openFolder?input=%7B%7D",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      },
    )

    const response = await Promise.race([
      fetchRequestHandler({
        endpoint: "/api/trpc",
        req: request,
        router: appRouter,
        createContext: () => ({
          getWindow: () => null,
        }),
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("projects.openFolder timed out")), 1500),
      ),
    ])

    expect(response.status).toBe(200)
    const payload = (await response.json()) as {
      result?: { data?: { json?: { path?: string } } }
    }
    expect(payload.result?.data?.json?.path).toBe(process.cwd())
  })
})
