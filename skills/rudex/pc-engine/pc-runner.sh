#!/bin/sh
# =============================================================================
# Rudex PC Engine — Cross-Platform POSIX Runner (macOS & Linux)
# Finds Node.js (including GUI-hidden Homebrew/nvm/volta/mise/asdf) or falls
# back to Antigravity's bundled Electron runtime with ELECTRON_RUN_AS_NODE=1.
# =============================================================================
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)"
SERVER_JS="$SCRIPT_DIR/rudex-pc-unix.js"

if [ ! -f "$SERVER_JS" ]; then
  exit 1
fi

find_node_bin() {
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  for cand in \
    "/opt/homebrew/bin/node" \
    "/usr/local/bin/node" \
    "/usr/bin/node" \
    "$HOME/.volta/bin/node" \
    "$HOME/.asdf/shims/node" \
    "$HOME/.mise/shims/node" \
    "$HOME/.local/share/fnm/aliases/default/bin/node" \
    "$HOME/.fnm/aliases/default/bin/node" \
    "$HOME/.local/bin/node"; do
    if [ -x "$cand" ]; then
      printf '%s\n' "$cand"
      return 0
    fi
  done
  latest_nvm=""
  for cand in "$HOME"/.nvm/versions/node/*/bin/node; do
    if [ -x "$cand" ]; then
      latest_nvm="$cand"
    fi
  done
  if [ -n "$latest_nvm" ]; then
    printf '%s\n' "$latest_nvm"
    return 0
  fi
  return 1
}

NODE_BIN="$(find_node_bin || true)"
if [ -n "$NODE_BIN" ] && [ -x "$NODE_BIN" ]; then
  exec "$NODE_BIN" "$SERVER_JS" "$@"
fi

AGY_BIN=""
if [ "$(uname -s)" = "Darwin" ]; then
  for cand in \
    "/Applications/Antigravity.app/Contents/MacOS/Antigravity" \
    "$HOME/Applications/Antigravity.app/Contents/MacOS/Antigravity" \
    "/Applications/Google Antigravity.app/Contents/MacOS/Google Antigravity" \
    "$HOME/Applications/Google Antigravity.app/Contents/MacOS/Google Antigravity"; do
    if [ -x "$cand" ]; then
      AGY_BIN="$cand"
      break
    fi
  done
else
  for cand in \
    "/opt/google/antigravity/antigravity" \
    "/opt/antigravity/antigravity" \
    "/opt/Antigravity/Antigravity" \
    "/usr/share/antigravity/antigravity" \
    "/usr/lib/antigravity/antigravity" \
    "/usr/lib64/antigravity/antigravity" \
    "$HOME/.local/share/antigravity/antigravity" \
    "$HOME/.local/share/Antigravity/Antigravity" \
    "/usr/local/bin/antigravity" \
    "/usr/bin/antigravity" \
    "/usr/bin/Antigravity"; do
    if [ -x "$cand" ]; then
      if command -v readlink >/dev/null 2>&1; then
        resolved="$(readlink -f "$cand" 2>/dev/null || printf '%s' "$cand")"
      else
        resolved="$cand"
      fi
      AGY_BIN="$resolved"
      break
    fi
  done
  if { [ -z "$AGY_BIN" ] || [ ! -x "$AGY_BIN" ]; } && command -v antigravity >/dev/null 2>&1; then
    AGY_BIN="$(command -v antigravity)"
  fi
fi

if [ -n "$AGY_BIN" ] && [ -x "$AGY_BIN" ]; then
  ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 exec "$AGY_BIN" "$SERVER_JS" "$@"
fi

exit 1
