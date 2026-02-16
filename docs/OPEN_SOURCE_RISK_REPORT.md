# Open Source License Risk Report

Generated: 2026-02-14
Scope: `/Users/neal/Downloads/AI-agent-project/Harvey` (root + `harvey-devkit`)
Method: scan `node_modules/**/package.json` license fields.
Notes: This is an automated snapshot, not legal advice. Some packages declare license in README or external files.

## Summary
- Most dependencies are permissive (MIT/Apache-2.0/BSD/ISC).
- **LGPL-3.0-or-later** appears due to `@img/sharp-libvips-*` (libvips binaries).
- Several packages show **UNKNOWN** or **SEE LICENSE** and must be verified upstream.

## Findings (action required)

### 1) LGPL-3.0-or-later (copyleft)
- Root:
  - `@img/sharp-libvips-darwin-arm64@1.0.4` - LGPL-3.0-or-later
- Devkit:
  - `@img/sharp-libvips-darwin-arm64@1.2.4` - LGPL-3.0-or-later

**Risk:** LGPL requires specific distribution terms (license text included, allow relinking, provide source/offer for the LGPL component if you distribute binaries). In Electron apps, this is commonly handled by keeping it as a dynamically linked native dependency and including the license and a written offer.

**Recommended actions:**
- Confirm whether libvips is actually shipped in the production artifact. If yes:
  - Include LGPL-3.0 license text in `THIRD_PARTY_NOTICES.md`.
  - Provide a written offer or link to libvips source.
  - Ensure users can replace the LGPL component (dynamic linking). 
- If you want zero copyleft risk, consider replacing `sharp`/libvips usage or disabling it in production builds.

### 2) Unknown/External license declarations
- Root:
  - `@anthropic-ai/claude-agent-sdk@0.2.32` - SEE LICENSE IN README.md
  - `posthog-js@1.333.0` - SEE LICENSE IN LICENSE
  - `khroma@2.1.0` - UNKNOWN
- Devkit:
  - `@better-auth/core@1.4.18` - UNKNOWN
  - `@better-auth/telemetry@1.4.18` - UNKNOWN
  - `@better-fetch/fetch@1.1.21` - UNKNOWN

**Risk:** License unknown or declared externally. Without verification, you cannot assert compliance.

**Recommended actions:**
- Resolve each by checking upstream license file or repository.
- Update `THIRD_PARTY_NOTICES.md` with the correct license.
- If any are non-permissive, evaluate replacement.

## Optional checks (suggested)
- Verify any bundled binaries and fonts/assets have license files included.
- Add a CI step to re-run license scan before release.

## Inventory Snapshot (license counts)
Root:
- Apache-2.0: 76
- MIT: 782
- BSD-3-Clause: 24
- BSD-2-Clause: 9
- ISC: 93
- LGPL-3.0-or-later: 1
- Others: see scan logs

Devkit:
- MIT: 68
- Apache-2.0: 9
- BSD-3-Clause: 3
- ISC: 4
- LGPL-3.0-or-later: 1
- UNKNOWN: 3

