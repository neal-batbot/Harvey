# Dev Startup Runbook

## Goal
Start `Harvey-DevKit` and `Harvey` with stable, independent entry points:

- DevKit Web（正式）: `http://localhost:3000`
- Harvey Desktop（正式）: `bun run dev` 启动 Electron
- Harvey Renderer Dev（调试）: `http://localhost:5173`
- Harvey API/Web view: `http://localhost:8787`

## One-command Startup

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey
./scripts/start-devkit.sh
./scripts/start-harvey-client.sh
./scripts/start-harvey-web.sh
```

## Health Checks

```bash
curl --noproxy '*' http://localhost:3000/api/health
curl --noproxy '*' http://localhost:8787/health
curl --noproxy '*' -I http://localhost:5173
```

## Stop All

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey
./scripts/stop-all.sh
```

## Common Pitfalls

- `5173 connection refused`: client process is not running (`bun run dev` exited).
- `3000 not healthy`: DevKit did not boot or DB is unavailable.
- `8787 healthy but chat fails`: provider env missing (`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`).
