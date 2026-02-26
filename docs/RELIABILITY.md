# Platform Reliability Rules

Harvey-specific reliability invariants.

## Desktop

- **Electron lifecycle**: Window must focus before `dialog.showOpenDialog()`
- **First install**: OAuth deep link may require second sign-in attempt; Launch Services registration can lag
- **Dev vs Prod**: Separate userData paths (`Agents Dev/` vs `Agents/`), separate protocols

## API / Web Mode

- **Health check**: `/health` must respond within 2s
- **Startup**: Harvey API must bind before serving; use curl loop in scripts
- **Proxy**: Use `--noproxy '*'` when curling localhost to avoid system proxy 502

## Data

- **SQLite**: Auto-migrate on startup; migrations in `drizzle/` (dev) or `resources/migrations` (packaged)
- **Auth tokens**: Stored encrypted via `safeStorage`
