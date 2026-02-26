import { describe, expect, it } from "bun:test"
import { $ } from "bun"

describe("architecture: dependency direction", () => {
  it("lint:arch passes", async () => {
    const proc = await $`bun run lint:arch`.quiet().nothrow()
    expect(proc.exitCode).toBe(0)
  })
})
