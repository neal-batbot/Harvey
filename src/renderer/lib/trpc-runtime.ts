import {
  createTRPCProxyClient,
  httpSubscriptionLink,
  httpLink,
  splitLink,
  type TRPCLink,
} from "@trpc/client"
import { ipcLink } from "trpc-electron/renderer"
import superjson from "superjson"
import type { AppRouter } from "../../main/lib/trpc/routers"
import { isDesktopApp } from "./utils/platform"

function getWebTrpcUrl(): string {
  const explicit = import.meta.env.VITE_TRPC_URL
  if (explicit && explicit.trim().length > 0) {
    return explicit
  }
  // Web debug mode uses Vite proxy `/api/trpc` -> `localhost:8787`.
  if (!isDesktopApp()) {
    const fallback = "/api/trpc"
    console.warn(`[TRPC] VITE_TRPC_URL is not set, fallback to ${fallback}`)
    return fallback
  }
  return "/api/trpc"
}

function useCoreServiceTransport(): boolean {
  return import.meta.env.VITE_USE_CORE_SERVICE === "true"
}

function webFetch(input: RequestInfo | URL, init?: RequestInit) {
  return fetch(input, {
    ...init,
    credentials: "include",
  })
}

export function createRuntimeLinks(): TRPCLink<AppRouter>[] {
  if (isDesktopApp() && !useCoreServiceTransport()) {
    return [ipcLink({ transformer: superjson })]
  }

  return [
    splitLink({
      condition: (op) => op.type === "subscription",
      true: httpSubscriptionLink({
        url: getWebTrpcUrl(),
        transformer: superjson,
        eventSourceOptions: {
          withCredentials: true,
        },
      }),
      false: httpLink({
        url: getWebTrpcUrl(),
        transformer: superjson,
        fetch: webFetch,
      }),
    }),
  ]
}

export function createRuntimeProxyClient() {
  return createTRPCProxyClient<AppRouter>({
    links: createRuntimeLinks(),
  })
}
