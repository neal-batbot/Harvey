import path from "node:path"
import { readdir } from "node:fs/promises"
import type { HostAdapter } from "../../host-adapter/src"
import { DesktopHostAdapter } from "../../host-adapter/src/desktop"
import type { HostCapabilities } from "../../protocol/src"
import type { HarveyMode } from "../../../src/main/lib/harvey/engine-adapter"
import {
  cancelSession,
  ensureSessionForWorkspace,
  getSessionMessages,
  startClaudeStream,
} from "../../../src/main/lib/harvey/engine-adapter"

export interface StartChatInput {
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
}

export class CoreService {
  constructor(private readonly host: HostAdapter = new DesktopHostAdapter()) {}

  getCapabilities(): HostCapabilities {
    return this.host.getCapabilities()
  }

  async resolveSession(input: {
    workspacePath: string
    mode?: HarveyMode
    initialMessage?: string
  }) {
    return ensureSessionForWorkspace({
      workspacePath: path.resolve(input.workspacePath),
      mode: input.mode,
      initialMessage: input.initialMessage,
    })
  }

  async getHistory(subChatId: string) {
    return getSessionMessages(subChatId)
  }

  async startChatStream(input: StartChatInput) {
    return startClaudeStream({
      ...input,
      cwd: path.resolve(input.cwd),
    })
  }

  cancelChat(subChatId: string) {
    return cancelSession(subChatId)
  }

  async readFile(filePath: string): Promise<string> {
    return this.host.readFile(filePath)
  }

  async listFiles(rootPath: string): Promise<string[]> {
    if (this.host.getCapabilities().fileRead === "unsupported") {
      return []
    }

    if (this.host.listFiles) {
      return this.host.listFiles(rootPath)
    }

    // Minimal fallback for adapters that don't implement recursive listing.
    const entries = await readdir(rootPath, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(rootPath, entry.name))
  }
}

let sharedCoreService: CoreService | null = null

export function getCoreService(): CoreService {
  if (!sharedCoreService) {
    sharedCoreService = new CoreService()
  }
  return sharedCoreService
}
