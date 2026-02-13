import type { HostAdapter } from "./index"
import {
  UnsupportedCapabilityError,
  WEB_DEFAULT_CAPABILITIES,
} from "./index"

export class WebHostAdapter implements HostAdapter {
  getCapabilities() {
    return WEB_DEFAULT_CAPABILITIES
  }

  async readFile(_filePath: string): Promise<string> {
    throw new UnsupportedCapabilityError("fileRead")
  }

  async listFiles(_rootPath: string): Promise<string[]> {
    throw new UnsupportedCapabilityError("fileRead")
  }

  async openExternal(url: string): Promise<void> {
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer")
    }
  }
}
