# Auth Debug Runbook

## Desktop OAuth Main Path

`Harvey startAuthFlow`  
→ `GET /auth/desktop?auto=true&callback=http://localhost:21322/auth/callback`  
→ browser login  
→ `localhost:21322/auth/callback?code=...`  
→ `POST /api/auth/desktop/exchange`  
→ local token store

## Quick Checks

1. DevKit auth page reachable:

```bash
curl --noproxy '*' -I 'http://localhost:3000/auth/desktop?auto=true&callback=http%3A%2F%2Flocalhost%3A21322%2Fauth%2Fcallback&protocol=twentyfirst-agents-dev'
```

2. Desktop exchange endpoint works:

```bash
curl --noproxy '*' -X POST http://localhost:3000/api/auth/desktop/exchange \
  -H 'content-type: application/json' \
  -d '{"code":"<one_time_code>"}'
```

3. Desktop refresh endpoint works:

```bash
curl --noproxy '*' -X POST http://localhost:3000/api/auth/desktop/refresh \
  -H 'content-type: application/json' \
  -d '{"refreshToken":"<refresh_token>"}'
```

## Failure Categories

- `desktop_code_reused`:
  - code 已被消费（重复回调或重复 exchange）。
- `desktop_code_expired`:
  - code 超时（默认 10 分钟）。
- `desktop_exchange_failed`:
  - code 缺失或无效。
- `session_refresh_failed`:
  - refresh token 缺失或无效。
- callback page error:
  - browser never reached `/auth/desktop` route.
- desktop no reaction after sign-in:
  - local callback server not active in running Electron process.

## Feature Flags

- `MAIN_VITE_HARVEY_DESKTOP_AUTH_V2=true`：启用 `callback + protocol` 的 Desktop OAuth 主链路。
- `VITE_HARVEY_WEB_LOGIN_GATE=true`：5173 仅显示登录引导页。
