import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test"
import http from "node:http"

mock.module("@sentry/electron", () => ({
  init: () => {},
  captureException: () => {},
  captureMessage: () => {},
  configureScope: () => {},
  addBreadcrumb: () => {},
  default: { init: () => {} },
}))

mock.module("@trpc/server/adapters/standalone", () => ({
  createHTTPHandler: () => async () => ({ ok: true }),
}))

mock.module("../../lib/trpc/routers", () => ({
  createAppRouter: () => ({}),
}))

mock.module("electron", () => ({
  app: {
    isPackaged: false,
    getPath: () => "/tmp",
    getVersion: () => "0.0.0",
    getName: () => "Harvey",
    requestSingleInstanceLock: () => true,
    on: () => {},
    whenReady: async () => {},
    setAppUserModelId: () => {},
  },
  BrowserWindow: class {},
  ipcMain: {
    handle: () => {},
    on: () => {},
    removeHandler: () => {},
  },
  nativeTheme: {},
  shell: { openExternal: () => {} },
  Notification: class {},
  clipboard: { writeText: () => {} },
  powerMonitor: {
    on: () => {},
    removeListener: () => {},
  },
  screen: {
    getPrimaryDisplay: () => ({ scaleFactor: 2, workAreaSize: { width: 1440, height: 900 } }),
  },
  autoUpdater: {
    on: () => {},
    removeListener: () => {},
    checkForUpdates: () => {},
    quitAndInstall: () => {},
  },
  crashReporter: {
    start: () => {},
  },
  net: {
    request: () => ({
      on: () => {},
      end: () => {},
    }),
  },
  protocol: {
    registerSchemesAsPrivileged: () => {},
  },
  webContents: {
    getAllWebContents: () => [],
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (buffer: Buffer) => buffer.toString("utf-8"),
  },
  contextBridge: {
    exposeInMainWorld: () => {},
  },
  ipcRenderer: {
    on: () => {},
    removeListener: () => {},
    invoke: async () => {},
    send: () => {},
  },
  Menu: {
    setApplicationMenu: () => {},
    buildFromTemplate: () => ({}),
  },
  session: {},
  nativeImage: { createFromPath: () => ({}) },
  dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
}))

describe("harvey web smoke", () => {
  const proxyKeys = [
    "HTTP_PROXY",
    "http_proxy",
    "HTTPS_PROXY",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
    "NO_PROXY",
    "no_proxy",
  ] as const
  const originalProxyEnv: Record<string, string | undefined> = {}
  const serverPromise = import("./openai-api").then((mod) =>
    mod.startHarveyApiServer(0),
  )

  const getBaseUrl = async () => {
    const server = await serverPromise
    for (let i = 0; i < 40; i += 1) {
      const port = server.getPort()
      if (port > 0) {
        return `http://127.0.0.1:${port}`
      }
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    throw new Error("Harvey server did not bind a port")
  }

  const httpGetText = async (url: string) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.get(url, (res) => {
        const chunks: Buffer[] = []
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)))
        res.on("end", () => {
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString("utf-8"),
          })
        })
      })
      req.on("error", reject)
    })

  beforeAll(() => {
    for (const key of proxyKeys) {
      originalProxyEnv[key] = process.env[key]
      delete process.env[key]
    }
    process.env.NO_PROXY = "*"
    process.env.no_proxy = "*"
  })

  afterAll(async () => {
    for (const key of proxyKeys) {
      if (originalProxyEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = originalProxyEnv[key]
      }
    }
    const server = await serverPromise
    await server.close()
  })

  it("serves /web html", async () => {
    const baseUrl = await getBaseUrl()
    const res = await httpGetText(`${baseUrl}/web`)
    if (res.status !== 200) {
      throw new Error(`Unexpected /web status ${res.status}: ${res.body}`)
    }
    expect(res.body.toLowerCase()).toContain("<!doctype html")
  })
})
