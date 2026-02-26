import { describe, expect, it } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

const ROOT = join(import.meta.dir, "..", "..")
const ARCH_DOC = join(ROOT, "docs", "architecture", "ARCHITECTURE.md")

describe("architecture: docs freshness", () => {
  it("ARCHITECTURE.md references all 5 domain docs", async () => {
    const content = await readFile(ARCH_DOC, "utf-8")
    const domains = ["domain-chat", "domain-projects", "domain-auth", "domain-claude", "domain-enterprise"]
    for (const d of domains) {
      expect(content).toInclude(d)
    }
  })
})
