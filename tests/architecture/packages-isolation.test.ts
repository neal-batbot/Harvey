import { describe, expect, it } from "bun:test"
import { $ } from "bun"

describe("architecture: packages isolation", () => {
  it("lint:arch passes (includes packages->src check)", async () => {
    const proc = await $`bun run lint:arch`.quiet().nothrow()
    expect(proc.exitCode).toBe(0)
  })
})
