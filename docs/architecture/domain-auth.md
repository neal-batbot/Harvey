# Auth Domain

OAuth, credentials, multi-account.

## Boundaries

| Layer | Location | Purpose |
|-------|----------|---------|
| Types | Token shapes, user types | Auth payload types |
| Repo | `src/main/auth-store.ts` | Encrypted credential storage |
| Service | `src/main/auth-manager.ts`, `lib/oauth.ts` | OAuth flow, token refresh |
| Runtime | IPC handlers (preload) | desktopApi.startAuthFlow, getUser |
| UI | `src/renderer/features/onboarding/` | Login page, sign-in flow |

## Key Files

- `src/main/auth-manager.ts`
- `src/main/auth-store.ts`
- `src/main/lib/oauth.ts`
- `src/renderer/features/onboarding/web-login-page.tsx`

## Allowed Edges

- UI → `getDesktopApi()` for auth (startAuthFlow, getUser)
- Main → auth-store, oauth
- No renderer → auth-store or oauth directly
