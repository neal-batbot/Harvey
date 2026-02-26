import { z } from "zod"
import { router, publicProcedure } from "../index"
import { getDatabase, projects } from "../../db"
import { eq, desc } from "drizzle-orm"
import type { BrowserWindow as ElectronBrowserWindow, OpenDialogOptions } from "electron"
import { createRequire } from "node:module"
import { basename, join } from "path"
import { exec } from "node:child_process"
import { promisify } from "node:util"
import { existsSync } from "node:fs"
import { mkdir, copyFile, unlink } from "node:fs/promises"
import { extname } from "node:path"
import { homedir } from "node:os"
import { trackProjectOpened } from "../../analytics"
import {
  resolveOpenFolderFallbackPath,
  pickFolderWithoutWindow,
} from "./open-folder-fallback"
import {
  claimWorkspaceQuota,
  isWorkspaceQuotaError,
  releaseWorkspaceQuota,
} from "../../harvey/workspace-quota"

const execAsync = promisify(exec)
const requireElectron = createRequire(import.meta.url)
const WORKSPACE_QUOTA_EXCEEDED_MESSAGE = "工作区额度已满，请联系管理员或升级套餐"

type GitProvider = "github" | "gitlab" | "bitbucket" | null

type GitRemoteInfo = {
  remoteUrl: string | null
  provider: GitProvider
  owner: string | null
  repo: string | null
}

function parseGitRemoteUrl(url: string): Omit<GitRemoteInfo, "remoteUrl"> {
  let normalized = url.trim()
  if (normalized.endsWith(".git")) {
    normalized = normalized.slice(0, -4)
  }

  const httpsMatch = normalized.match(
    /https?:\/\/(github\.com|gitlab\.com|bitbucket\.org)\/([^/]+)\/([^/]+)/,
  )
  if (httpsMatch) {
    const [, host, owner, repo] = httpsMatch
    const provider: GitProvider =
      host === "github.com"
        ? "github"
        : host === "gitlab.com"
          ? "gitlab"
          : host === "bitbucket.org"
            ? "bitbucket"
            : null
    return { provider, owner: owner || null, repo: repo || null }
  }

  const sshMatch = normalized.match(
    /git@(github\.com|gitlab\.com|bitbucket\.org):([^/]+)\/(.+)/,
  )
  if (sshMatch) {
    const [, host, owner, repo] = sshMatch
    const provider: GitProvider =
      host === "github.com"
        ? "github"
        : host === "gitlab.com"
          ? "gitlab"
          : host === "bitbucket.org"
            ? "bitbucket"
            : null
    return { provider, owner: owner || null, repo: repo || null }
  }

  return { provider: null, owner: null, repo: null }
}

async function getGitRemoteInfo(path: string): Promise<GitRemoteInfo> {
  try {
    await execAsync("git rev-parse --git-dir", { cwd: path })
    const { stdout } = await execAsync("git remote get-url origin", { cwd: path })
    const remoteUrl = stdout.trim()
    if (!remoteUrl) {
      return { remoteUrl: null, provider: null, owner: null, repo: null }
    }
    const parsed = parseGitRemoteUrl(remoteUrl)
    return { remoteUrl, ...parsed }
  } catch {
    return { remoteUrl: null, provider: null, owner: null, repo: null }
  }
}

function getElectronModule():
  | {
      BrowserWindow?: typeof ElectronBrowserWindow
      dialog?: { showOpenDialog: (window: ElectronBrowserWindow, options: OpenDialogOptions) => Promise<{ canceled: boolean; filePaths: string[] }> }
      app?: { getPath: (name: string) => string }
    }
  | null {
  try {
    return requireElectron("electron") as any
  } catch {
    return null
  }
}

function getLaunchDirectorySafe(): string | null {
  try {
    const cliModule = requireElectron("../../cli") as {
      getLaunchDirectory?: () => string | null
    }
    return cliModule.getLaunchDirectory?.() ?? null
  } catch {
    return null
  }
}

function getSingleWebWorkspacePath(): string | null {
  return (
    process.env.HARVEY_WEB_WORKSPACE_PATH ||
    process.env.HARVEY_WORKSPACE_PATH ||
    null
  )
}

function shouldForceSingleWebRepo(): boolean {
  if (process.env.HARVEY_API_ONLY !== "1") return false
  if (process.env.HARVEY_WEB_SINGLE_REPO === "false") return false
  return Boolean(getSingleWebWorkspacePath())
}

async function ensureProjectForPath(folderPath: string) {
  if (!existsSync(folderPath)) return null

  const folderName = basename(folderPath)
  await enforceWorkspaceClaim(folderPath, folderName)

  const gitInfo = await getGitRemoteInfo(folderPath)
  const db = getDatabase()

  const existing = db
    .select()
    .from(projects)
    .where(eq(projects.path, folderPath))
    .get()

  if (existing) {
    return db
      .update(projects)
      .set({
        updatedAt: new Date(),
        gitRemoteUrl: gitInfo.remoteUrl,
        gitProvider: gitInfo.provider,
        gitOwner: gitInfo.owner,
        gitRepo: gitInfo.repo,
      })
      .where(eq(projects.id, existing.id))
      .returning()
      .get()
  }

  return db
    .insert(projects)
    .values({
      name: folderName,
      path: folderPath,
      gitRemoteUrl: gitInfo.remoteUrl,
      gitProvider: gitInfo.provider,
      gitOwner: gitInfo.owner,
      gitRepo: gitInfo.repo,
    })
    .returning()
    .get()
}

async function enforceWorkspaceClaim(workspacePath: string, workspaceName?: string) {
  try {
    await claimWorkspaceQuota({
      workspacePath,
      workspaceName,
    })
  } catch (error) {
    if (isWorkspaceQuotaError(error)) {
      if (
        error.code === "workspace_org_limit_exceeded" ||
        error.code === "workspace_member_limit_exceeded"
      ) {
        throw new Error(WORKSPACE_QUOTA_EXCEEDED_MESSAGE)
      }
      throw new Error(error.message || "workspace_quota_claim_failed")
    }
    throw error
  }
}

function getRequestWindow(
  ctx: { getWindow?: () => ElectronBrowserWindow | null } | undefined,
): ElectronBrowserWindow | null {
  const BrowserWindow = getElectronModule()?.BrowserWindow
  if (!BrowserWindow) return null
  try {
    return ctx?.getWindow?.() ?? BrowserWindow.getFocusedWindow() ?? null
  } catch (error) {
    console.warn("[Projects] Failed to resolve window:", error)
    return null
  }
}

export const projectsRouter = router({
  /**
   * Get launch directory from CLI args (consumed once)
   * Based on PR #16 by @caffeinum
   */
  getLaunchDirectory: publicProcedure.query(() => {
    return getLaunchDirectorySafe()
  }),

  /**
   * List all projects
   */
  list: publicProcedure.query(() => {
    if (shouldForceSingleWebRepo()) {
      const singlePath = getSingleWebWorkspacePath()
      if (!singlePath) return []
      return ensureProjectForPath(singlePath).then((project) => (project ? [project] : []))
    }
    const db = getDatabase()
    return db.select().from(projects).orderBy(desc(projects.updatedAt)).all()
  }),

  /**
   * Get a single project by ID
   */
  get: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(({ input }) => {
      const db = getDatabase()
      return db.select().from(projects).where(eq(projects.id, input.id)).get()
    }),

  /**
   * Open folder picker and create project
   */
  openFolder: publicProcedure.mutation(async ({ ctx }) => {
    if (shouldForceSingleWebRepo()) {
      const singlePath = getSingleWebWorkspacePath()
      if (!singlePath) return null
      return ensureProjectForPath(singlePath)
    }
    const window = getRequestWindow(ctx)

    // Ensure window is focused before showing dialog when available
    if (window && !window.isFocused()) {
      console.log("[Projects] Window not focused, focusing before dialog...")
      window.focus()
      // Small delay to ensure focus is applied by the OS
      await new Promise((resolve) => setTimeout(resolve, 100))
    }

    let folderPath: string | null = null

    const launchDirectory = getLaunchDirectorySafe()
    const cwd = process.cwd()
    const defaultPath = process.env.HARVEY_DEFAULT_PROJECT_PATH || null
    const fallbackPath = resolveOpenFolderFallbackPath({
      hasWindow: !!window,
      defaultPath,
      launchDirectory,
      cwd,
      exists: existsSync,
    })

    if (fallbackPath) {
      console.log(
        `[Projects] No focused window, using fallback project path: ${fallbackPath}`,
      )
      folderPath = fallbackPath
    } else if (!window) {
      const selection = await pickFolderWithoutWindow({
        platform: process.platform,
        promptTitle: "Select Project Folder",
        exec: execAsync,
      })
      if (selection.path) {
        folderPath = selection.path
      } else if (selection.reason === "canceled") {
        return null
      } else if (selection.reason === "unsupported-platform") {
        const inspectedPath = launchDirectory || cwd
        console.warn(
          `[Projects] No window and platform has no picker fallback: ${inspectedPath}`,
        )
        return null
      } else {
        console.warn("[Projects] Failed to open macOS folder picker without window")
        return null
      }
    } else {
      const electronModule = getElectronModule()
      const dialogApi = electronModule?.dialog
      if (!dialogApi) {
        console.warn("[Projects] dialog API unavailable in current runtime")
        return null
      }
      const dialogOptions: OpenDialogOptions = {
        properties: ["openDirectory", "createDirectory"],
        title: "Select Project Folder",
        buttonLabel: "Open Project",
      }

      const result = await dialogApi.showOpenDialog(window, dialogOptions)
      if (result.canceled || result.filePaths.length === 0) {
        return null
      }
      folderPath = result.filePaths[0]!
    }

    if (!folderPath) {
      return null
    }

    const folderName = basename(folderPath)
    await enforceWorkspaceClaim(folderPath, folderName)

    // Get git remote info
    const gitInfo = await getGitRemoteInfo(folderPath)

    const db = getDatabase()

    // Check if project already exists
    const existing = db
      .select()
      .from(projects)
      .where(eq(projects.path, folderPath))
      .get()

    if (existing) {
      // Update the updatedAt timestamp and git info (in case remote changed)
      const updatedProject = db
        .update(projects)
        .set({
          updatedAt: new Date(),
          gitRemoteUrl: gitInfo.remoteUrl,
          gitProvider: gitInfo.provider,
          gitOwner: gitInfo.owner,
          gitRepo: gitInfo.repo,
        })
        .where(eq(projects.id, existing.id))
        .returning()
        .get()

      // Track project opened
      trackProjectOpened({
        id: updatedProject!.id,
        hasGitRemote: !!gitInfo.remoteUrl,
      })

      return updatedProject
    }

    // Create new project with git info
    const newProject = db
      .insert(projects)
      .values({
        name: folderName,
        path: folderPath,
        gitRemoteUrl: gitInfo.remoteUrl,
        gitProvider: gitInfo.provider,
        gitOwner: gitInfo.owner,
        gitRepo: gitInfo.repo,
      })
      .returning()
      .get()

    // Track project opened
    trackProjectOpened({
      id: newProject!.id,
      hasGitRemote: !!gitInfo.remoteUrl,
    })

    return newProject
  }),

  /**
   * Create a project from a known path
   */
  create: publicProcedure
    .input(z.object({ path: z.string(), name: z.string().optional() }))
    .mutation(async ({ input }) => {
      const db = getDatabase()
      const name = input.name || basename(input.path)
      await enforceWorkspaceClaim(input.path, name)

      // Check if project already exists
      const existing = db
        .select()
        .from(projects)
        .where(eq(projects.path, input.path))
        .get()

      if (existing) {
        return existing
      }

      // Get git remote info
      const gitInfo = await getGitRemoteInfo(input.path)

      return db
        .insert(projects)
        .values({
          name,
          path: input.path,
          gitRemoteUrl: gitInfo.remoteUrl,
          gitProvider: gitInfo.provider,
          gitOwner: gitInfo.owner,
          gitRepo: gitInfo.repo,
        })
        .returning()
        .get()
    }),

  /**
   * Rename a project
   */
  rename: publicProcedure
    .input(z.object({ id: z.string(), name: z.string().min(1) }))
    .mutation(({ input }) => {
      const db = getDatabase()
      return db
        .update(projects)
        .set({ name: input.name, updatedAt: new Date() })
        .where(eq(projects.id, input.id))
        .returning()
        .get()
    }),

  /**
   * Delete a project and all its chats
   */
  delete: publicProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input }) => {
      const db = getDatabase()
      const removed = db
        .delete(projects)
        .where(eq(projects.id, input.id))
        .returning()
        .get()

      if (removed?.path) {
        try {
          await releaseWorkspaceQuota({ workspacePath: removed.path })
        } catch (error) {
          console.warn("[Projects] failed to release workspace quota:", error)
        }
      }

      return removed
    }),

  /**
   * Refresh git info for a project (in case remote changed)
   */
  refreshGitInfo: publicProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input }) => {
      const db = getDatabase()

      // Get project
      const project = db
        .select()
        .from(projects)
        .where(eq(projects.id, input.id))
        .get()

      if (!project) {
        return null
      }

      // Get fresh git info
      const gitInfo = await getGitRemoteInfo(project.path)

      // Update project
      return db
        .update(projects)
        .set({
          updatedAt: new Date(),
          gitRemoteUrl: gitInfo.remoteUrl,
          gitProvider: gitInfo.provider,
          gitOwner: gitInfo.owner,
          gitRepo: gitInfo.repo,
        })
        .where(eq(projects.id, input.id))
        .returning()
        .get()
    }),

  /**
   * Clone a GitHub repo and create a project
   */
  cloneFromGitHub: publicProcedure
    .input(z.object({ repoUrl: z.string() }))
    .mutation(async ({ input }) => {
      const { repoUrl } = input

      // Parse the URL to extract owner/repo
      let owner: string | null = null
      let repo: string | null = null

      // Match HTTPS format: https://github.com/owner/repo
      const httpsMatch = repoUrl.match(
        /https?:\/\/github\.com\/([^/]+)\/([^/]+)/,
      )
      if (httpsMatch) {
        owner = httpsMatch[1] || null
        repo = httpsMatch[2]?.replace(/\.git$/, "") || null
      }

      // Match SSH format: git@github.com:owner/repo
      const sshMatch = repoUrl.match(/git@github\.com:([^/]+)\/(.+)/)
      if (sshMatch) {
        owner = sshMatch[1] || null
        repo = sshMatch[2]?.replace(/\.git$/, "") || null
      }

      // Match short format: owner/repo
      const shortMatch = repoUrl.match(/^([^/]+)\/([^/]+)$/)
      if (shortMatch) {
        owner = shortMatch[1] || null
        repo = shortMatch[2]?.replace(/\.git$/, "") || null
      }

      if (!owner || !repo) {
        throw new Error("Invalid GitHub URL or repo format")
      }

      // Clone to ~/.21st/repos/{owner}/{repo}
      const homePath = getElectronModule()?.app?.getPath("home") || homedir()
      const reposDir = join(homePath, ".21st", "repos", owner)
      const clonePath = join(reposDir, repo)
      await enforceWorkspaceClaim(clonePath, repo)

      // Check if already cloned
      if (existsSync(clonePath)) {
        // Project might already exist in DB
        const db = getDatabase()
        const existing = db
          .select()
          .from(projects)
          .where(eq(projects.path, clonePath))
          .get()

        if (existing) {
          trackProjectOpened({
            id: existing.id,
            hasGitRemote: !!existing.gitRemoteUrl,
          })
          return existing
        }

        // Create project for existing clone
        const gitInfo = await getGitRemoteInfo(clonePath)
        const newProject = db
          .insert(projects)
          .values({
            name: repo,
            path: clonePath,
            gitRemoteUrl: gitInfo.remoteUrl,
            gitProvider: gitInfo.provider,
            gitOwner: gitInfo.owner,
            gitRepo: gitInfo.repo,
          })
          .returning()
          .get()

        trackProjectOpened({
          id: newProject!.id,
          hasGitRemote: !!gitInfo.remoteUrl,
        })
        return newProject
      }

      // Create repos directory
      await mkdir(reposDir, { recursive: true })

      // Clone the repo
      const cloneUrl = `https://github.com/${owner}/${repo}.git`
      try {
        await execAsync(`git clone "${cloneUrl}" "${clonePath}"`)
      } catch (error) {
        try {
          await releaseWorkspaceQuota({ workspacePath: clonePath })
        } catch (releaseError) {
          console.warn("[Projects] failed to release quota after clone error:", releaseError)
        }
        throw error
      }

      // Get git info and create project
      const db = getDatabase()
      const gitInfo = await getGitRemoteInfo(clonePath)

      const newProject = db
        .insert(projects)
        .values({
          name: repo,
          path: clonePath,
          gitRemoteUrl: gitInfo.remoteUrl,
          gitProvider: gitInfo.provider,
          gitOwner: gitInfo.owner,
          gitRepo: gitInfo.repo,
        })
        .returning()
        .get()

      trackProjectOpened({
        id: newProject!.id,
        hasGitRemote: !!gitInfo.remoteUrl,
      })

      return newProject
    }),

  /**
   * Open folder picker to locate an existing clone of a specific repo
   * Validates that the selected folder matches the expected owner/repo
   */
  locateAndAddProject: publicProcedure
    .input(
      z.object({
        expectedOwner: z.string(),
        expectedRepo: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const window = getRequestWindow(ctx)
      const electron = getElectronModule()
      const dialog = electron?.dialog

      if (!window || !dialog) {
        return { success: false as const, reason: "no-window" as const }
      }

      // Ensure window is focused
      if (!window.isFocused()) {
        window.focus()
        await new Promise((resolve) => setTimeout(resolve, 100))
      }

      const result = await dialog.showOpenDialog(window, {
        properties: ["openDirectory"],
        title: `Locate ${input.expectedOwner}/${input.expectedRepo}`,
        buttonLabel: "Select",
      })

      if (result.canceled || !result.filePaths[0]) {
        return { success: false as const, reason: "canceled" as const }
      }

      const folderPath = result.filePaths[0]
      const gitInfo = await getGitRemoteInfo(folderPath)

      // Validate it's the correct repo
      if (
        gitInfo.owner !== input.expectedOwner ||
        gitInfo.repo !== input.expectedRepo
      ) {
        return {
          success: false as const,
          reason: "wrong-repo" as const,
          found:
            gitInfo.owner && gitInfo.repo
              ? `${gitInfo.owner}/${gitInfo.repo}`
              : "not a git repository",
        }
      }

      await enforceWorkspaceClaim(folderPath, basename(folderPath))

      // Create or update project
      const db = getDatabase()
      const existing = db
        .select()
        .from(projects)
        .where(eq(projects.path, folderPath))
        .get()

      if (existing) {
        // Update git info in case it changed
        const updated = db
          .update(projects)
          .set({
            updatedAt: new Date(),
            gitRemoteUrl: gitInfo.remoteUrl,
            gitProvider: gitInfo.provider,
            gitOwner: gitInfo.owner,
            gitRepo: gitInfo.repo,
          })
          .where(eq(projects.id, existing.id))
          .returning()
          .get()

        return { success: true as const, project: updated }
      }

      const project = db
        .insert(projects)
        .values({
          name: basename(folderPath),
          path: folderPath,
          gitRemoteUrl: gitInfo.remoteUrl,
          gitProvider: gitInfo.provider,
          gitOwner: gitInfo.owner,
          gitRepo: gitInfo.repo,
        })
        .returning()
        .get()

      return { success: true as const, project }
    }),

  /**
   * Open folder picker to choose where to clone a repository
   */
  pickCloneDestination: publicProcedure
    .input(z.object({ suggestedName: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const window = getRequestWindow(ctx)
      const electron = getElectronModule()
      const dialog = electron?.dialog
      const app = electron?.app

      if (!window || !dialog || !app) {
        return { success: false as const, reason: "no-window" as const }
      }

      // Ensure window is focused
      if (!window.isFocused()) {
        window.focus()
        await new Promise((resolve) => setTimeout(resolve, 100))
      }

      // Default to ~/.21st/repos/
      const homePath = app.getPath("home")
      const defaultPath = join(homePath, ".21st", "repos")
      await mkdir(defaultPath, { recursive: true })

      const result = await dialog.showOpenDialog(window, {
        properties: ["openDirectory", "createDirectory"],
        title: "Choose where to clone",
        defaultPath,
        buttonLabel: "Clone Here",
      })

      if (result.canceled || !result.filePaths[0]) {
        return { success: false as const, reason: "canceled" as const }
      }

      const targetPath = join(result.filePaths[0], input.suggestedName)
      return { success: true as const, targetPath }
    }),

  /**
   * Upload a custom icon for a project (opens file picker for images)
   */
  uploadIcon: publicProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const window = getRequestWindow(ctx)
      const electron = getElectronModule()
      const dialog = electron?.dialog
      const app = electron?.app
      if (!window || !dialog || !app) return null

      if (!window.isFocused()) {
        window.focus()
        await new Promise((resolve) => setTimeout(resolve, 100))
      }

      const result = await dialog.showOpenDialog(window, {
        properties: ["openFile"],
        title: "Select Project Icon",
        buttonLabel: "Set Icon",
        filters: [
          { name: "Images", extensions: ["png", "jpg", "jpeg", "svg", "webp", "ico"] },
        ],
      })

      if (result.canceled || !result.filePaths[0]) return null

      const sourcePath = result.filePaths[0]
      const ext = extname(sourcePath)
      const iconsDir = join(app.getPath("userData"), "project-icons")
      await mkdir(iconsDir, { recursive: true })

      const destPath = join(iconsDir, `${input.id}${ext}`)
      await copyFile(sourcePath, destPath)

      const db = getDatabase()
      return db
        .update(projects)
        .set({ iconPath: destPath, updatedAt: new Date() })
        .where(eq(projects.id, input.id))
        .returning()
        .get()
    }),

  /**
   * Remove custom icon for a project
   */
  removeIcon: publicProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input }) => {
      const db = getDatabase()
      const project = db.select().from(projects).where(eq(projects.id, input.id)).get()

      if (project?.iconPath && existsSync(project.iconPath)) {
        try { await unlink(project.iconPath) } catch {}
      }

      return db
        .update(projects)
        .set({ iconPath: null, updatedAt: new Date() })
        .where(eq(projects.id, input.id))
        .returning()
        .get()
    }),
})
