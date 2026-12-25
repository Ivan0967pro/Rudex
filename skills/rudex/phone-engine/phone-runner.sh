#!/bin/sh
# =============================================================================
# Rudex Phone Control Engine — Cross-Platform POSIX Runner (macOS & Linux)
# Finds Node.js >= 18 (including GUI-hidden Homebrew/nvm/volta/mise/asdf/fnm)
# or falls back to Antigravity's bundled Electron runtime with ELECTRON_RUN_AS_NODE=1.
# =============================================================================
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)"
SERVER_JS="$SCRIPT_DIR/rudex-phone.js"

if [ ! -f "$SERVER_JS" ]; then
  printf '%s\n' "[rudex-phone] Missing server script: $SERVER_JS" >&2
  exit 1
fi

# GUI-launched Electron/IDE apps (especially macOS launchd) inherit minimal PATH=/usr/bin:/bin:/usr/sbin:/sbin.
# Export standard Homebrew/MacPorts/Linuxbrew/user tool directories so node, adb, ffmpeg, and magick are discoverable.
append_path_if_dir() {
  if [ -n "$1" ] && [ -d "$1" ]; then
    case ":${PATH:-}:" in
      *":$1:"*) ;;
      *) PATH="${PATH:+$PATH:}$1" ;;
    esac
  fi
}
prepend_path_if_dir() {
  if [ -n "$1" ] && [ -d "$1" ]; then
    case ":${PATH:-}:" in
      *":$1:"*) ;;
      *) PATH="$1${PATH:+:$PATH}" ;;
    esac
  fi
}
if [ "$(uname -s)" = "Darwin" ]; then
  prepend_path_if_dir "/opt/local/bin"
  prepend_path_if_dir "/usr/local/bin"
  prepend_path_if_dir "/opt/homebrew/bin"
else
  append_path_if_dir "/home/linuxbrew/.linuxbrew/bin"
  append_path_if_dir "/usr/local/bin"
fi
append_path_if_dir "$HOME/.local/bin"
export PATH

is_usable_node() {
  [ -n "$1" ] && [ -f "$1" ] && [ -x "$1" ] && "$1" -e 'process.exit(parseInt(process.versions.node,10)>=18?0:1)' >/dev/null 2>&1
}

find_node_bin() {
  if command -v node >/dev/null 2>&1; then
    path_node="$(command -v node)"
    if is_usable_node "$path_node"; then
      printf '%s\n' "$path_node"
      return 0
    fi
  fi
  for cand in \
    "/opt/homebrew/bin/node" \
    "/usr/local/bin/node" \
    "/opt/local/bin/node" \
    "/home/linuxbrew/.linuxbrew/bin/node" \
    "/usr/bin/node" \
    "$HOME/.volta/bin/node" \
    "$HOME/.local/share/mise/shims/node" \
    "$HOME/.mise/shims/node" \
    "$HOME/.asdf/shims/node" \
    "$HOME/.local/share/fnm/aliases/default/bin/node" \
    "$HOME/Library/Application Support/fnm/aliases/default/bin/node" \
    "$HOME/.fnm/aliases/default/bin/node" \
    "$HOME/.local/bin/node"; do
    if is_usable_node "$cand"; then
      printf '%s\n' "$cand"
      return 0
    fi
  done
  latest_nvm=""
  best_maj=-1
  best_min=-1
  best_pat=-1
  scan_versioned_nodes() {
    for cand in "$@"; do
      if [ -n "$cand" ] && [ -f "$cand" ] && [ -x "$cand" ]; then
        ver_raw="$cand"
        case "$cand" in
          */installation/bin/node) ver_dir="$(basename -- "$(dirname -- "$(dirname -- "$(dirname -- "$cand")")")")" ;;
          *) ver_dir="$(basename -- "$(dirname -- "$(dirname -- "$cand")")")" ;;
        esac
        ver_clean="${ver_dir#v}"
        maj="${ver_clean%%.*}"
        rest="${ver_clean#*.}"
        if [ "$rest" = "$ver_clean" ]; then
          min=0
          pat=0
        else
          min="${rest%%.*}"
          pat_raw="${rest#*.}"
          if [ "$pat_raw" = "$rest" ]; then
            pat=0
          else
            pat="${pat_raw%%[-+]*}"
          fi
        fi
        case "$maj" in ''|*[!0-9]*) maj=0 ;; esac
        case "$min" in ''|*[!0-9]*) min=0 ;; esac
        case "$pat" in ''|*[!0-9]*) pat=0 ;; esac
        if [ "$maj" -lt 18 ]; then
          continue
        fi
        if { [ "$maj" -gt "$best_maj" ] || \
           { [ "$maj" -eq "$best_maj" ] && [ "$min" -gt "$best_min" ]; } || \
           { [ "$maj" -eq "$best_maj" ] && [ "$min" -eq "$best_min" ] && [ "$pat" -gt "$best_pat" ]; }; } && \
           is_usable_node "$cand"; then
          best_maj="$maj"
          best_min="$min"
          best_pat="$pat"
          latest_nvm="$ver_raw"
        fi
      fi
    done
  }
  nvm_root="${NVM_DIR:-$HOME/.nvm}"
  asdf_root="${ASDF_DATA_DIR:-$HOME/.asdf}"
  scan_versioned_nodes \
    "$nvm_root"/versions/node/*/bin/node \
    "$HOME/.local/share/fnm/node-versions"/*/installation/bin/node \
    "$HOME/Library/Application Support/fnm/node-versions"/*/installation/bin/node \
    "$HOME/.fnm/node-versions"/*/installation/bin/node \
    "$HOME/.local/share/mise/installs/node"/*/bin/node \
    "$asdf_root/installs/nodejs"/*/bin/node
  if [ -n "$latest_nvm" ]; then
    printf '%s\n' "$latest_nvm"
    return 0
  fi
  return 1
}

NODE_BIN="$(find_node_bin || true)"
if [ -n "$NODE_BIN" ] && [ -f "$NODE_BIN" ] && [ -x "$NODE_BIN" ]; then
  exec "$NODE_BIN" "$SERVER_JS" "$@"
fi

AGY_BIN=""
if [ "$(uname -s)" = "Darwin" ]; then
  for cand in \
    "/Applications/Antigravity.app/Contents/MacOS/Antigravity" \
    "$HOME/Applications/Antigravity.app/Contents/MacOS/Antigravity" \
    "/Applications/Google Antigravity.app/Contents/MacOS/Google Antigravity" \
    "$HOME/Applications/Google Antigravity.app/Contents/MacOS/Google Antigravity"; do
    if [ -n "$cand" ] && [ -f "$cand" ] && [ -x "$cand" ]; then
      AGY_BIN="$cand"
      break
    fi
  done
else
  for cand in \
    "${APPIMAGE:-}" \
    "/opt/google/antigravity/antigravity" \
    "/opt/antigravity/antigravity" \
    "/opt/Antigravity/Antigravity" \
    "/usr/share/antigravity/antigravity" \
    "/usr/local/share/antigravity/antigravity" \
    "/usr/lib/antigravity/antigravity" \
    "/usr/lib64/antigravity/antigravity" \
    "$HOME/.local/share/antigravity/antigravity" \
    "$HOME/.local/share/Antigravity/Antigravity" \
    "$HOME/.local/opt/antigravity/antigravity" \
    "$HOME/Applications/antigravity/antigravity" \
    "$HOME/Applications/Antigravity/Antigravity" \
    "$HOME/.local/share/flatpak/app/com.google.antigravity/current/active/files/antigravity/antigravity" \
    "/var/lib/flatpak/app/com.google.antigravity/current/active/files/antigravity/antigravity" \
    "/snap/antigravity/current/antigravity" \
    "/snap/antigravity/current/opt/antigravity/antigravity" \
    "/var/lib/snapd/snap/antigravity/current/antigravity" \
    "/var/lib/snapd/snap/antigravity/current/opt/antigravity/antigravity" \
    "/snap/bin/antigravity" \
    "/usr/local/bin/antigravity" \
    "/usr/bin/antigravity" \
    "/usr/bin/Antigravity"; do
    if [ -n "$cand" ] && [ -f "$cand" ] && [ -x "$cand" ]; then
      case "$cand" in
        /snap/bin/*|/var/lib/snapd/snap/bin/*)
          resolved="$cand"
          ;;
        *)
          if command -v readlink >/dev/null 2>&1; then
            resolved="$(readlink -f "$cand" 2>/dev/null || printf '%s' "$cand")"
            case "$resolved" in
              */snap|snap) resolved="$cand" ;;
            esac
          else
            resolved="$cand"
          fi
          ;;
      esac
      AGY_BIN="$resolved"
      break
    fi
  done
  if { [ -z "$AGY_BIN" ] || [ ! -f "$AGY_BIN" ] || [ ! -x "$AGY_BIN" ]; } && command -v antigravity >/dev/null 2>&1; then
    AGY_BIN="$(command -v antigravity)"
  fi
fi

if [ -n "$AGY_BIN" ] && [ -f "$AGY_BIN" ] && [ -x "$AGY_BIN" ]; then
  ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 exec "$AGY_BIN" "$SERVER_JS" "$@"
fi

printf '%s\n' "[rudex-phone] No Node.js or Antigravity Electron runtime found in PATH or standard locations." >&2
exit 1
