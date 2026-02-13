#!/usr/bin/env bash

set -euo pipefail

# ========================
#       Constants
# ========================
SCRIPT_NAME=$(basename "$0")
NODE_MIN_VERSION=18
NODE_INSTALL_VERSION=22
NVM_VERSION="v0.40.3"
CLAUDE_PACKAGE="@anthropic-ai/claude-code"
CLAUDE_DIR="$HOME/.claude"
CLAUDE_SETTINGS_FILE="$CLAUDE_DIR/settings.json"
CLAUDE_JSON_FILE="$HOME/.claude.json"
API_BASE_URL="https://open.bigmodel.cn/api/anthropic"
API_KEY_URL="https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys"
API_TIMEOUT_MS="3000000"
HARVEY_ROOT="/Users/neal/Downloads/AI-agent-project/Harvey"
HARVEY_API_PORT_DEFAULT="8787"

START_HARVEY=0
HARVEY_API_PORT="$HARVEY_API_PORT_DEFAULT"

# ========================
#       Helpers
# ========================
log_info() { echo "[INFO] $*"; }
log_success() { echo "[OK] $*"; }
log_error() { echo "[ERR] $*" >&2; }

usage() {
  cat <<USAGE
Usage: $SCRIPT_NAME [--start-harvey] [--port <port>]

Options:
  --start-harvey     Start Harvey API after configuration
  --port <port>      Harvey API port (default: ${HARVEY_API_PORT_DEFAULT})
  -h, --help         Show this help
USAGE
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --start-harvey)
        START_HARVEY=1
        shift
        ;;
      --port)
        if [[ $# -lt 2 ]]; then
          log_error "--port requires a value"
          exit 1
        fi
        HARVEY_API_PORT="$2"
        shift 2
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        log_error "Unknown argument: $1"
        usage
        exit 1
        ;;
    esac
  done
}

ensure_dir_exists() {
  local dir="$1"
  if [[ ! -d "$dir" ]]; then
    mkdir -p "$dir"
  fi
}

# ========================
#     Node.js install
# ========================
install_nodejs() {
  local platform
  platform=$(uname -s)

  case "$platform" in
    Linux|Darwin)
      log_info "Installing Node.js on $platform"
      log_info "Installing nvm (${NVM_VERSION})"
      curl -fsSL "https://raw.githubusercontent.com/nvm-sh/nvm/${NVM_VERSION}/install.sh" | bash

      # shellcheck disable=SC1090
      . "$HOME/.nvm/nvm.sh"

      log_info "Installing Node.js ${NODE_INSTALL_VERSION}"
      nvm install "$NODE_INSTALL_VERSION"

      command -v node >/dev/null || {
        log_error "Node.js installation failed"
        exit 1
      }
      log_success "Node.js: $(node -v), npm: $(npm -v)"
      ;;
    *)
      log_error "Unsupported platform: $platform"
      exit 1
      ;;
  esac
}

check_nodejs() {
  if command -v node >/dev/null 2>&1; then
    local current_version major_version
    current_version=$(node -v | sed 's/^v//')
    major_version=$(echo "$current_version" | cut -d. -f1)

    if [[ "$major_version" -ge "$NODE_MIN_VERSION" ]]; then
      log_success "Node.js already installed: v${current_version}"
      return
    fi

    log_info "Node.js v${current_version} < ${NODE_MIN_VERSION}, upgrading"
    install_nodejs
  else
    log_info "Node.js not found, installing"
    install_nodejs
  fi
}

# ========================
#     Claude Code install
# ========================
install_claude_code() {
  if command -v claude >/dev/null 2>&1; then
    log_success "Claude Code already installed: $(claude --version)"
  else
    log_info "Installing Claude Code package: ${CLAUDE_PACKAGE}"
    npm install -g "$CLAUDE_PACKAGE"
    log_success "Claude Code installed"
  fi
}

configure_claude_onboarding() {
  node <<'NODE'
const fs = require("fs");
const os = require("os");
const path = require("path");

const filePath = path.join(os.homedir(), ".claude.json");
let content = {};

if (fs.existsSync(filePath)) {
  try {
    content = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch {
    content = {};
  }
}

content.hasCompletedOnboarding = true;
fs.writeFileSync(filePath, JSON.stringify(content, null, 2), "utf-8");
NODE
  log_success "Configured ${CLAUDE_JSON_FILE}"
}

configure_claude_settings() {
  log_info "Configure Claude Code API"
  echo "Get API key: ${API_KEY_URL}"

  local api_key
  read -r -s -p "Enter ZHIPU API key: " api_key
  echo

  if [[ -z "$api_key" ]]; then
    log_error "API key cannot be empty"
    exit 1
  fi

  ensure_dir_exists "$CLAUDE_DIR"

  # Avoid interpolating secrets into command strings; pass through env instead.
  CLAUDE_SETTINGS_FILE="$CLAUDE_SETTINGS_FILE" \
  CLAUDE_API_KEY="$api_key" \
  CLAUDE_API_BASE_URL="$API_BASE_URL" \
  CLAUDE_API_TIMEOUT_MS="$API_TIMEOUT_MS" \
  node <<'NODE'
const fs = require("fs");

const filePath = process.env.CLAUDE_SETTINGS_FILE;
const apiKey = process.env.CLAUDE_API_KEY;
const apiBaseUrl = process.env.CLAUDE_API_BASE_URL;
const apiTimeoutMs = process.env.CLAUDE_API_TIMEOUT_MS;

let content = {};
if (fs.existsSync(filePath)) {
  try {
    content = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch {
    content = {};
  }
}

const next = {
  ...content,
  env: {
    ...(content.env || {}),
    ANTHROPIC_AUTH_TOKEN: apiKey,
    ANTHROPIC_BASE_URL: apiBaseUrl,
    API_TIMEOUT_MS: apiTimeoutMs,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: 1,
  },
};

fs.writeFileSync(filePath, JSON.stringify(next, null, 2), "utf-8");
NODE

  log_success "Configured ${CLAUDE_SETTINGS_FILE}"

  # Current shell session exports so Harvey starts with expected config.
  export ANTHROPIC_AUTH_TOKEN="$api_key"
  export ANTHROPIC_BASE_URL="$API_BASE_URL"
  export API_TIMEOUT_MS="$API_TIMEOUT_MS"
  export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1

  log_success "Exported runtime env vars for current shell"
}

start_harvey_api() {
  if [[ ! -d "$HARVEY_ROOT" ]]; then
    log_error "Harvey directory not found: ${HARVEY_ROOT}"
    exit 1
  fi

  log_info "Starting Harvey API on port ${HARVEY_API_PORT}"
  cd "$HARVEY_ROOT"
  HARVEY_API_PORT="$HARVEY_API_PORT" HARVEY_API_ONLY=1 bun run dev
}

main() {
  parse_args "$@"

  log_info "Starting ${SCRIPT_NAME}"
  check_nodejs
  install_claude_code
  configure_claude_onboarding
  configure_claude_settings

  echo
  log_success "Claude Code setup completed"
  echo "Try: claude --version"
  echo "Config file: ${CLAUDE_SETTINGS_FILE}"

  if [[ "$START_HARVEY" -eq 1 ]]; then
    start_harvey_api
  else
    echo
    echo "To start Harvey API:"
    echo "  cd ${HARVEY_ROOT}"
    echo "  HARVEY_API_PORT=${HARVEY_API_PORT} HARVEY_API_ONLY=1 bun run dev"
  fi
}

main "$@"
