import type { HostCapabilities } from "../../protocol/src"

export class UnsupportedCapabilityError extends Error {
  readonly code = "UNSUPPORTED_CAPABILITY"

  constructor(capability: keyof HostCapabilities) {
    super(`Capability '${capability}' is not supported in this host`)
    this.name = "UnsupportedCapabilityError"
  }
}

export interface GitStatusSummary {
  branch?: string
  clean?: boolean
  changedFiles?: string[]
}

export interface HostAdapter {
  getCapabilities(): HostCapabilities
  readFile(filePath: string): Promise<string>
  listFiles(rootPath: string): Promise<string[]>
  openExternal(url: string): Promise<void>
  startTerminal?(cwd: string, command?: string): Promise<{ pid?: number }>
  getGitStatus?(repoPath: string): Promise<GitStatusSummary>
}

export const WEB_DEFAULT_CAPABILITIES: HostCapabilities = {
  fileRead: "unsupported",
  fileWrite: "unsupported",
  openExternal: "supported",
  terminal: "unsupported",
  notifications: "partial",
  windowControl: "unsupported",
  git: "unsupported",
  diagnostics: "unsupported",
}

export const DESKTOP_DEFAULT_CAPABILITIES: HostCapabilities = {
  fileRead: "supported",
  fileWrite: "supported",
  openExternal: "supported",
  terminal: "supported",
  notifications: "supported",
  windowControl: "supported",
  git: "supported",
  diagnostics: "partial",
}
