import { describe, expect, it } from "bun:test"
import { $ } from "bun"

describe("architecture: boundary schemas", () => {
  it("lint:boundaries passes", async () => {
    const proc = await $`bun run lint:boundaries`.quiet().nothrow()
    expect(proc.exitCode).toBe(0)
  })
})
