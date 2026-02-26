# Release Runbook

## Prerequisites

- Keychain profile: `21st-notarize`
- Create: `xcrun notarytool store-credentials "21st-notarize" --apple-id YOUR_APPLE_ID --team-id YOUR_TEAM_ID`

## Bump Version

```bash
npm version patch --no-git-tag-version
```

## Release Commands

```bash
bun run release
# Or step by step:
bun run build
bun run package:mac
bun run dist:manifest
./scripts/upload-release-wrangler.sh
```

## After Script Completes

1. Wait for notarization (2–5 min): `xcrun notarytool history --keychain-profile "21st-notarize"`
2. Staple DMGs: `cd release && xcrun stapler staple *.dmg`
3. Re-upload stapled DMGs to R2 and GitHub
4. Update changelog: `gh release edit v0.0.X --notes "..."`
5. Upload manifests (triggers auto-updates)
6. Sync to public: `./scripts/sync-to-public.sh`

## CDN Files

| File | Purpose |
|------|---------|
| `latest-mac.yml` | arm64 auto-update manifest |
| `latest-mac-x64.yml` | Intel auto-update manifest |
| `Harvey-{version}-arm64-mac.zip` | arm64 payload |
| `Harvey-{version}-mac.zip` | Intel payload |
| `Harvey-{version}-arm64.dmg` | arm64 manual |
| `Harvey-{version}.dmg` | Intel manual |

## Auto-Update Flow

1. App checks `https://cdn.harvey.dev/releases/desktop/latest-mac.yml` on startup and focus
2. If manifest version > current → "Update Available" banner
3. Download ZIP → Restart Now → install
