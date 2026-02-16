export function resolveOpenFolderFallbackPath(input: {
  hasWindow: boolean
  defaultPath?: string | null
  launchDirectory: string | null
  cwd: string
  exists: (path: string) => boolean
}): string | null {
  if (input.hasWindow) return null

  const fallbackPath =
    input.defaultPath || input.launchDirectory || input.cwd
  if (!input.exists(fallbackPath)) {
    return null
  }

  return fallbackPath
}

export async function pickFolderWithoutWindow(input: {
  platform: NodeJS.Platform
  promptTitle?: string
  exec: (command: string) => Promise<{ stdout: string; stderr: string }>
}): Promise<{ path: string | null; reason?: "unsupported-platform" | "canceled" | "failed" }> {
  if (input.platform !== "darwin") {
    return { path: null, reason: "unsupported-platform" }
  }

  const title = (input.promptTitle || "Select Project Folder").replace(/"/g, '\\"')
  const command = `osascript -e 'POSIX path of (choose folder with prompt "${title}")'`

  try {
    const { stdout } = await input.exec(command)
    const selected = stdout.trim()
    if (!selected) {
      return { path: null, reason: "failed" }
    }
    return { path: selected }
  } catch (error) {
    const text = [
      String(error || ""),
      typeof error === "object" && error && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "",
      typeof error === "object" && error && "stderr" in error
        ? String((error as { stderr?: unknown }).stderr ?? "")
        : "",
    ]
      .filter(Boolean)
      .join(" ")
    if (text.includes("User canceled") || text.includes("execution error: User canceled")) {
      return { path: null, reason: "canceled" }
    }
    return { path: null, reason: "failed" }
  }
}
