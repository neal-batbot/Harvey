import { describe, expect, it } from "bun:test"
import { resolveOpenFolderFallbackPath } from "./open-folder-fallback"

describe("resolveOpenFolderFallbackPath", () => {
  it("returns null when window exists", () => {
    const path = resolveOpenFolderFallbackPath({
      hasWindow: true,
      defaultPath: "/tmp/default",
      launchDirectory: "/tmp/project",
      cwd: "/tmp/cwd",
      exists: () => true,
    })

    expect(path).toBeNull()
  })

  it("uses launchDirectory first when no window", () => {
    const path = resolveOpenFolderFallbackPath({
      hasWindow: false,
      defaultPath: null,
      launchDirectory: "/tmp/project",
      cwd: "/tmp/cwd",
      exists: (inputPath) => inputPath === "/tmp/project",
    })

    expect(path).toBe("/tmp/project")
  })

  it("falls back to cwd when launchDirectory is missing", () => {
    const path = resolveOpenFolderFallbackPath({
      hasWindow: false,
      defaultPath: null,
      launchDirectory: null,
      cwd: "/tmp/cwd",
      exists: (inputPath) => inputPath === "/tmp/cwd",
    })

    expect(path).toBe("/tmp/cwd")
  })

  it("returns null when fallback path does not exist", () => {
    const path = resolveOpenFolderFallbackPath({
      hasWindow: false,
      defaultPath: null,
      launchDirectory: "/tmp/project",
      cwd: "/tmp/cwd",
      exists: () => false,
    })

    expect(path).toBeNull()
  })

  it("prefers defaultPath when provided", () => {
    const path = resolveOpenFolderFallbackPath({
      hasWindow: false,
      defaultPath: "/tmp/default",
      launchDirectory: "/tmp/project",
      cwd: "/tmp/cwd",
      exists: (inputPath) => inputPath === "/tmp/default",
    })

    expect(path).toBe("/tmp/default")
  })
})
