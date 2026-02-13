import { afterEach, describe, expect, it } from "bun:test"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import {
  appendRuntimeLog,
  getRuntimeLogPath,
} from "./runtime-log"

const testBaseDir = join(tmpdir(), `harvey-runtime-log-test-${Date.now()}`)

afterEach(async () => {
  await rm(testBaseDir, { recursive: true, force: true })
})

describe("runtime log file", () => {
  it("writes log lines to a file", async () => {
    await appendRuntimeLog("first line", { baseDir: testBaseDir })
    await appendRuntimeLog("second line", { baseDir: testBaseDir })

    const logPath = getRuntimeLogPath({ baseDir: testBaseDir })
    const content = await Bun.file(logPath).text()

    expect(content.includes("first line")).toBeTrue()
    expect(content.includes("second line")).toBeTrue()
  })

  it("rotates when file exceeds max size", async () => {
    await appendRuntimeLog("x".repeat(120), {
      baseDir: testBaseDir,
      maxBytes: 64,
    })
    await appendRuntimeLog("new line", {
      baseDir: testBaseDir,
      maxBytes: 64,
    })

    const logPath = getRuntimeLogPath({ baseDir: testBaseDir })
    const rotatedPath = `${logPath}.1`
    const rotatedExists = await Bun.file(rotatedPath).exists()
    const currentContent = await Bun.file(logPath).text()

    expect(rotatedExists).toBeTrue()
    expect(currentContent.includes("new line")).toBeTrue()
  })
})
