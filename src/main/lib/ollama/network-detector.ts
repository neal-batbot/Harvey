/**
 * Network connectivity detector
 * Checks if internet is available for Claude API
 */

import { isOfflineSimulated } from '../trpc/routers/debug'

export interface NetworkStatus {
  online: boolean
  lastCheck: number
}

let cachedStatus: NetworkStatus = {
  online: true,
  lastCheck: 0,
}

const CACHE_TTL = 10000 // 10 seconds cache

/**
 * Check if internet is available
 * Tries multiple endpoints for reliability
 */
export async function checkInternetConnection(): Promise<boolean> {
  // Check if offline mode is being simulated (for testing)
  if (isOfflineSimulated()) {
    console.log('[Network] Offline mode is being simulated (debug feature)')
    cachedStatus = { online: false, lastCheck: Date.now() }
    return false
  }

  const now = Date.now()

  // Return cached result if fresh
  if (now - cachedStatus.lastCheck < CACHE_TTL) {
    return cachedStatus.online
  }

  // Try multiple endpoints for more reliable detection
  const endpoints = [
    'https://api.anthropic.com',
    'https://www.google.com',
    'https://1.1.1.1', // Cloudflare DNS
  ]

  const controllers = endpoints.map(() => new AbortController())
  const timeoutIds = controllers.map((controller) =>
    setTimeout(() => controller.abort(), 2000),
  )

  try {
    const winner = await Promise.any(
      endpoints.map((endpoint, i) =>
        fetch(endpoint, {
          method: 'HEAD',
          signal: controllers[i].signal,
        }).then(() => endpoint),
      ),
    )

    // If we get any response (any status), internet is available.
    // Many endpoints respond with redirects (3xx) to HEAD requests, which still indicates connectivity.
    cachedStatus = { online: true, lastCheck: now }
    console.log(`[Network] Internet check: ONLINE (via ${winner})`)
    return true
  } catch {
    // All endpoints failed - likely offline
    cachedStatus = { online: false, lastCheck: now }
    console.log('[Network] Internet check: OFFLINE (all endpoints failed)')
    return false
  } finally {
    timeoutIds.forEach(clearTimeout)
    // Abort any in-flight requests to avoid extra work after we know the answer.
    controllers.forEach((c) => c.abort())
  }

  // Unreachable
}

/**
 * Clear cache to force next check
 */
export function clearNetworkCache(): void {
  cachedStatus = { online: true, lastCheck: 0 }
}
