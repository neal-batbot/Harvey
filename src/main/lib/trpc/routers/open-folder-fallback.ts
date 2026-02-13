export function resolveOpenFolderFallbackPath(input: {
  hasWindow: boolean
  launchDirectory: string | null
  cwd: string
  exists: (path: string) => boolean
}): string | null {
  if (input.hasWindow) return null

  const fallbackPath = input.launchDirectory || input.cwd
  if (!input.exists(fallbackPath)) {
    return null
  }

  return fallbackPath
}
