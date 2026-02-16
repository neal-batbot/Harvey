import { createTRPCReact } from "@trpc/react-query"
import type { AppRouter } from "../../main/lib/trpc/routers"
import { createRuntimeProxyClient } from "./trpc-runtime"

/**
 * React hooks for tRPC
 */
export const trpc: ReturnType<typeof createTRPCReact<AppRouter>> =
  createTRPCReact<AppRouter>()

/**
 * Vanilla client for use outside React components (stores, utilities)
 */
export const trpcClient = createRuntimeProxyClient()
