#!/usr/bin/env bash
set -euo pipefail

# Upload desktop release artifacts to Cloudflare R2.
#
# Required env:
# - R2_BUCKET
#
# Optional env:
# - R2_PREFIX (default: releases/desktop)
# - RELEASE_DIR (default: ./release)
#
# Note:
# - This script assumes `wrangler` authentication is already configured.
# - Notarization submission is intentionally NOT automated here (team-specific Apple credentials).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -z "${R2_BUCKET:-}" ]]; then
  echo "Missing env: R2_BUCKET" >&2
  exit 1
fi

echo "== Desktop Release Upload (R2) =="
echo "bucket: ${R2_BUCKET}"
echo "prefix: ${R2_PREFIX:-releases/desktop}"
echo "dir:    ${RELEASE_DIR:-$ROOT_DIR/release}"
echo ""

node scripts/upload-release.mjs

