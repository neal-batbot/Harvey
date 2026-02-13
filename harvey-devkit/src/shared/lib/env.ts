export const isCloudflareWorker =
  typeof (globalThis as any).WebSocketPair !== 'undefined' ||
  typeof (globalThis as any).EdgeRuntime !== 'undefined' ||
  typeof process === 'undefined';
