import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from "bun:test"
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

mock.module("../../src/main/lib/trpc/routers", () => ({
  createAppRouter: () => ({}),
}))

mock.module("../../src/main/lib/trpc/routers/core", () => ({
  createCoreAppRouter: () => ({
    createCaller: () => ({}),
  }),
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

let streamMode: "finish" | "error" = "finish"

mock.module("../../src/main/lib/harvey/engine-adapter", () => ({
  cancelSession: async () => ({ cancelled: true }),
  ensureSessionForWorkspace: async () => ({
    chatId: "chat-test",
    subChatId: "sub-test",
    cwd: "/tmp",
    sessionId: "session-test",
  }),
  getSessionMessages: async () => ({
    chatId: "chat-test",
    subChatId: "sub-test",
    cwd: "/tmp",
    sessionId: "session-test",
    mode: "agent",
  }),
  startClaudeStream: async () => ({
    subscribe: ({ next }: { next: (chunk: any) => void }) => {
      queueMicrotask(() => {
        if (streamMode === "error") {
          next({ type: "error", errorText: "mock error" })
        } else {
          next({ type: "text-delta", delta: "ok" })
          next({ type: "finish" })
        }
      })
      return { unsubscribe: () => {} }
    },
  }),
}))

type DevkitServerState = {
  creditChecks: number
  consumes: number
}

function mockDevkitFetch(input: { remainingCredits: number }) {
  const state: DevkitServerState = { creditChecks: 0, consumes: 0 }
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const targetUrl =
      typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url
    const parsed = new URL(targetUrl)
    if (parsed.pathname === "/api/user/get-user-credits") {
      state.creditChecks += 1
      return Response.json({ remainingCredits: input.remainingCredits })
    }
    if (parsed.pathname === "/api/credits/consume") {
      state.consumes += 1
      return Response.json({ remainingCredits: Math.max(0, input.remainingCredits - 1) })
    }
    return originalFetch(url as any, init as any)
  }) as typeof fetch
  return {
    state,
    restore: () => {
      globalThis.fetch = originalFetch
    },
  }
}

async function getServerBaseUrl(server: { getPort: () => number }) {
  for (let i = 0; i < 40; i += 1) {
    const port = server.getPort()
    if (port > 0) {
      return `http://127.0.0.1:${port}`
    }
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error("Harvey API server did not bind a port")
}

function postJson(url: string, body: Record<string, unknown>, headers: Record<string, string>) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const parsed = new URL(url)
    const payload = JSON.stringify(body)
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: Number(parsed.port),
        path: parsed.pathname,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
          ...headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)))
        res.on("end", () =>
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString("utf-8"),
          }),
        )
      },
    )
    req.on("error", reject)
    req.write(payload)
    req.end()
  })
}

describe("credit gateway", () => {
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

  beforeAll(() => {
    for (const key of proxyKeys) {
      originalProxyEnv[key] = process.env[key]
      delete process.env[key]
    }
    process.env.NO_PROXY = "*"
    process.env.no_proxy = "*"
  })

  afterAll(() => {
    for (const key of proxyKeys) {
      if (originalProxyEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = originalProxyEnv[key]
      }
    }
  })

  afterEach(() => {
    streamMode = "finish"
  })

  it("returns 402 when credits are insufficient", async () => {
    const devkit = mockDevkitFetch({ remainingCredits: 0 })

    const originalDevkitUrl = process.env.HARVEY_DEVKIT_BASE_URL
    const originalInternalKey = process.env.HARVEY_INTERNAL_API_KEY
    const originalCreditCheck = process.env.HARVEY_CREDIT_CHECK
    process.env.HARVEY_DEVKIT_BASE_URL = "http://devkit.local"
    process.env.HARVEY_INTERNAL_API_KEY = "test-internal-key"
    process.env.HARVEY_CREDIT_CHECK = "true"

    const { startHarveyApiServer } = await import(
      "../../src/main/lib/harvey/openai-api?creditTest=insufficient"
    )
    const apiServer = startHarveyApiServer(0)

    try {
      const apiUrl = await getServerBaseUrl(apiServer)
      const response = await postJson(
        `${apiUrl}/v1/chat/completions`,
        {
          model: "glm-5",
          messages: [{ role: "user", content: "hello" }],
        },
        {
          "x-tenant-id": "tenant-test",
          "x-user-id": "user-test",
        },
      )
      if (response.status !== 402) {
        throw new Error(`Unexpected status ${response.status}: ${response.body}`)
      }

      const payload = JSON.parse(response.body || "{}")
      expect(payload?.error?.message).toBe("Insufficient credits")
    } finally {
      await apiServer.close()
      devkit.restore()
      process.env.HARVEY_DEVKIT_BASE_URL = originalDevkitUrl
      process.env.HARVEY_INTERNAL_API_KEY = originalInternalKey
      process.env.HARVEY_CREDIT_CHECK = originalCreditCheck
    }
  })

  it("calls consume when upstream succeeds", async () => {
    const devkit = mockDevkitFetch({ remainingCredits: 10 })
    const { state } = devkit

    const originalDevkitUrl = process.env.HARVEY_DEVKIT_BASE_URL
    const originalInternalKey = process.env.HARVEY_INTERNAL_API_KEY
    const originalCreditCheck = process.env.HARVEY_CREDIT_CHECK
    process.env.HARVEY_DEVKIT_BASE_URL = "http://devkit.local"
    process.env.HARVEY_INTERNAL_API_KEY = "test-internal-key"
    process.env.HARVEY_CREDIT_CHECK = "true"
    streamMode = "finish"

    const { startHarveyApiServer } = await import(
      "../../src/main/lib/harvey/openai-api?creditTest=success"
    )
    const apiServer = startHarveyApiServer(0)

    try {
      const apiUrl = await getServerBaseUrl(apiServer)
      const response = await postJson(
        `${apiUrl}/v1/chat/completions`,
        {
          model: "glm-5",
          messages: [{ role: "user", content: "hello" }],
        },
        {
          "x-tenant-id": "tenant-test",
          "x-user-id": "user-test",
        },
      )
      if (response.status !== 200) {
        throw new Error(`Unexpected status ${response.status}: ${response.body}`)
      }

      expect(response.status).toBe(200)
      expect(state.creditChecks).toBeGreaterThan(0)
      expect(state.consumes).toBe(1)
    } finally {
      await apiServer.close()
      devkit.restore()
      process.env.HARVEY_DEVKIT_BASE_URL = originalDevkitUrl
      process.env.HARVEY_INTERNAL_API_KEY = originalInternalKey
      process.env.HARVEY_CREDIT_CHECK = originalCreditCheck
    }
  })

  it("accepts x-organization-id as tenant header", async () => {
    const devkit = mockDevkitFetch({ remainingCredits: 10 })
    const { state } = devkit

    const originalDevkitUrl = process.env.HARVEY_DEVKIT_BASE_URL
    const originalInternalKey = process.env.HARVEY_INTERNAL_API_KEY
    const originalCreditCheck = process.env.HARVEY_CREDIT_CHECK
    process.env.HARVEY_DEVKIT_BASE_URL = "http://devkit.local"
    process.env.HARVEY_INTERNAL_API_KEY = "test-internal-key"
    process.env.HARVEY_CREDIT_CHECK = "true"
    streamMode = "finish"

    const { startHarveyApiServer } = await import(
      "../../src/main/lib/harvey/openai-api?creditTest=orgHeader"
    )
    const apiServer = startHarveyApiServer(0)

    try {
      const apiUrl = await getServerBaseUrl(apiServer)
      const response = await postJson(
        `${apiUrl}/v1/chat/completions`,
        {
          model: "glm-5",
          messages: [{ role: "user", content: "hello" }],
        },
        {
          "x-organization-id": "org-test",
          "x-user-id": "user-test",
        },
      )
      if (response.status !== 200) {
        throw new Error(`Unexpected status ${response.status}: ${response.body}`)
      }

      expect(state.creditChecks).toBeGreaterThan(0)
      expect(state.consumes).toBe(1)
    } finally {
      await apiServer.close()
      devkit.restore()
      process.env.HARVEY_DEVKIT_BASE_URL = originalDevkitUrl
      process.env.HARVEY_INTERNAL_API_KEY = originalInternalKey
      process.env.HARVEY_CREDIT_CHECK = originalCreditCheck
    }
  })

  it("does not consume when upstream errors", async () => {
    const devkit = mockDevkitFetch({ remainingCredits: 10 })
    const { state } = devkit

    const originalDevkitUrl = process.env.HARVEY_DEVKIT_BASE_URL
    const originalInternalKey = process.env.HARVEY_INTERNAL_API_KEY
    const originalCreditCheck = process.env.HARVEY_CREDIT_CHECK
    process.env.HARVEY_DEVKIT_BASE_URL = "http://devkit.local"
    process.env.HARVEY_INTERNAL_API_KEY = "test-internal-key"
    process.env.HARVEY_CREDIT_CHECK = "true"
    streamMode = "error"

    const { startHarveyApiServer } = await import(
      "../../src/main/lib/harvey/openai-api?creditTest=error"
    )
    const apiServer = startHarveyApiServer(0)

    try {
      const apiUrl = await getServerBaseUrl(apiServer)
      const response = await postJson(
        `${apiUrl}/v1/chat/completions`,
        {
          model: "glm-5",
          messages: [{ role: "user", content: "hello" }],
        },
        {
          "x-tenant-id": "tenant-test",
          "x-user-id": "user-test",
        },
      )

      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(state.consumes).toBe(0)
    } finally {
      await apiServer.close()
      devkit.restore()
      process.env.HARVEY_DEVKIT_BASE_URL = originalDevkitUrl
      process.env.HARVEY_INTERNAL_API_KEY = originalInternalKey
      process.env.HARVEY_CREDIT_CHECK = originalCreditCheck
    }
  })

  it("skips devkit calls when credit check disabled", async () => {
    const devkit = mockDevkitFetch({ remainingCredits: 10 })
    const { state } = devkit

    const originalDevkitUrl = process.env.HARVEY_DEVKIT_BASE_URL
    const originalInternalKey = process.env.HARVEY_INTERNAL_API_KEY
    const originalCreditCheck = process.env.HARVEY_CREDIT_CHECK
    process.env.HARVEY_DEVKIT_BASE_URL = "http://devkit.local"
    process.env.HARVEY_INTERNAL_API_KEY = "test-internal-key"
    process.env.HARVEY_CREDIT_CHECK = "false"
    streamMode = "finish"

    const { startHarveyApiServer } = await import(
      "../../src/main/lib/harvey/openai-api?creditTest=disabled"
    )
    const apiServer = startHarveyApiServer(0)

    try {
      const apiUrl = await getServerBaseUrl(apiServer)
      const response = await postJson(
        `${apiUrl}/v1/chat/completions`,
        {
          model: "glm-5",
          messages: [{ role: "user", content: "hello" }],
        },
        {
          "x-tenant-id": "tenant-test",
          "x-user-id": "user-test",
        },
      )
      if (response.status !== 200) {
        throw new Error(`Unexpected status ${response.status}: ${response.body}`)
      }

      expect(response.status).toBe(200)
      expect(state.creditChecks).toBe(0)
      expect(state.consumes).toBe(0)
    } finally {
      await apiServer.close()
      devkit.restore()
      process.env.HARVEY_DEVKIT_BASE_URL = originalDevkitUrl
      process.env.HARVEY_INTERNAL_API_KEY = originalInternalKey
      process.env.HARVEY_CREDIT_CHECK = originalCreditCheck
    }
  })
})
