import { startHarveyApiServer } from "./lib/harvey/openai-api"

const requestedPort = Number.parseInt(process.env.HARVEY_API_PORT || "8787", 10)

if (!Number.isFinite(requestedPort) || requestedPort <= 0) {
  console.error("[Harvey API] invalid HARVEY_API_PORT:", process.env.HARVEY_API_PORT)
  process.exit(1)
}

const server = startHarveyApiServer(requestedPort)
let shuttingDown = false

const shutdown = async (signal: string) => {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[Harvey API] received ${signal}, shutting down...`)
  try {
    await server.close()
    process.exit(0)
  } catch (error) {
    console.error("[Harvey API] shutdown failed:", error)
    process.exit(1)
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT")
})
process.on("SIGTERM", () => {
  void shutdown("SIGTERM")
})
