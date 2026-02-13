import type { HostCapabilities } from "../../../packages/protocol/src"
import { isDesktopApp } from "./utils/platform"

const WEB_CAPABILITIES: HostCapabilities = {
  fileRead: "unsupported",
  fileWrite: "unsupported",
  openExternal: "supported",
  terminal: "unsupported",
  notifications: "partial",
  windowControl: "unsupported",
  git: "unsupported",
  diagnostics: "unsupported",
}

const DESKTOP_CAPABILITIES: HostCapabilities = {
  fileRead: "supported",
  fileWrite: "supported",
  openExternal: "supported",
  terminal: "supported",
  notifications: "supported",
  windowControl: "supported",
  git: "supported",
  diagnostics: "partial",
}

export function getHostCapabilities(): HostCapabilities {
  return isDesktopApp() ? DESKTOP_CAPABILITIES : WEB_CAPABILITIES
}

export function getDesktopApi(): Window["desktopApi"] | undefined {
  if (typeof window === "undefined") return undefined
  return window.desktopApi
}

export function canUseDesktopCapability(
  capability: keyof HostCapabilities,
): boolean {
  const caps = getHostCapabilities()
  return caps[capability] !== "unsupported"
}
