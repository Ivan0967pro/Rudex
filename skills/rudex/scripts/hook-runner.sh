#!/bin/sh
# =============================================================================
# Rudex -- POSIX Hook Runner for macOS & Linux
# Finds Node.js >= 18 (including GUI-hidden Homebrew/nvm/volta/mise/asdf/fnm)
# or falls back to Antigravity's bundled Electron runtime with ELECTRON_RUN_AS_NODE=1.
# =============================================================================
_script_path="$0"
_link_depth=0
while [ -L "$_script_path" ] && [ "$_link_depth" -lt 40 ]; do
  _link_dir="$(CDPATH= cd -- "$(dirname -- "$_script_path")" && pwd -P)" || break
  _link_target="$(readlink "$_script_path" 2>/dev/null || true)"
  [ -n "$_link_target" ] || break
  case "$_link_target" in
    /*) _script_path="$_link_target" ;;
    *) _script_path="$_link_dir/$_link_target" ;;
  esac
  _link_depth=$((_link_depth + 1))
done
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$_script_path")" && pwd -P)"
HOOK_JS="$SCRIPT_DIR/rudex-hook.js"

IS_PRETOOL=0
_expect_event=0
for _arg in "$@"; do
  if [ "$_expect_event" -eq 1 ]; then
    _expect_event=0
    case "$_arg" in
      [Pp][Rr][Ee][Tt][Oo][Oo][Ll][Uu][Ss][Ee])
        IS_PRETOOL=1
        break
        ;;
    esac
    continue
  fi
  case "$_arg" in
    --[Ee][Vv][Ee][Nn][Tt]=[Pp][Rr][Ee][Tt][Oo][Oo][Ll][Uu][Ss][Ee])
      IS_PRETOOL=1
      break
      ;;
    --[Ee][Vv][Ee][Nn][Tt])
      _expect_event=1
      ;;
  esac
done

emit_fallback() {
  FALLBACK_JSON='{}'
  if [ "$IS_PRETOOL" -eq 1 ]; then
    FALLBACK_JSON='{"decision":"allow"}'
    _ud=""
    if [ -n "${AGY_STUDIO_USER_DATA:-}" ]; then
      _ud="${AGY_STUDIO_USER_DATA%/}"
    elif [ -n "${AGY_STUDIO_USER_DATA_DIR:-}" ]; then
      _ud="${AGY_STUDIO_USER_DATA_DIR%/}"
    elif [ -n "${ANTIGRAVITY_USER_DATA_DIR:-}" ]; then
      _ud="${ANTIGRAVITY_USER_DATA_DIR%/}"
    elif [ "$(uname -s)" = "Darwin" ]; then
      _ud="$HOME/Library/Application Support/Antigravity"
    else
      _ud="${XDG_CONFIG_HOME:-$HOME/.config}/Antigravity"
    fi
    _pflag="$_ud/agy_studio_tool_policy.flag"
    if [ -n "$_ud" ] && [ -f "$_pflag" ]; then
      _pcontent="$(tr '[:upper:]' '[:lower:]' < "$_pflag" 2>/dev/null || true)"
      case "$_pcontent" in
        *readonly*)
          FALLBACK_JSON='{"decision":"deny","reason":"[Rudex] Hook runtime unavailable while readonly safety policy is active."}'
          ;;
        *cautious*)
          FALLBACK_JSON='{"decision":"force_ask","reason":"[Rudex] Hook runtime unavailable while cautious safety policy is active."}'
          ;;
      esac
    fi
  fi
  printf '%s\n' "$FALLBACK_JSON"
}

if [ ! -f "$HOOK_JS" ]; then
  emit_fallback
  exit 0
fi

is_usable_node() {
  [ -n "$1" ] && [ -x "$1" ] && "$1" -e 'process.exit(parseInt(process.versions.node,10)>=18?0:1)' >/dev/null 2>&1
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
  nvm_root="${NVM_DIR:-$HOME/.nvm}"
  for cand in "$nvm_root"/versions/node/*/bin/node; do
    if [ -x "$cand" ]; then
      ver_dir="$(basename -- "$(dirname -- "$(dirname -- "$cand")")")"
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
        latest_nvm="$cand"
      fi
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
  "$NODE_BIN" "$HOOK_JS" "$@"
  _rc=$?
  if [ "$_rc" -ne 0 ]; then
    emit_fallback
  fi
  exit 0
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
  _xdg_data=""
  if [ -n "${XDG_DATA_HOME:-}" ]; then
    _xdg_data="${XDG_DATA_HOME%/}"
  fi
  for cand in \
    "${APPIMAGE:-}" \
    "/opt/google/antigravity/antigravity" \
    "/opt/antigravity/antigravity" \
    "/opt/Antigravity/Antigravity" \
    "/usr/share/antigravity/antigravity" \
    "/usr/lib/antigravity/antigravity" \
    "/usr/lib64/antigravity/antigravity" \
    "${_xdg_data:+$_xdg_data/antigravity/antigravity}" \
    "${_xdg_data:+$_xdg_data/Antigravity/Antigravity}" \
    "$HOME/.local/share/antigravity/antigravity" \
    "$HOME/.local/share/Antigravity/Antigravity" \
    "$HOME/.local/opt/antigravity/antigravity" \
    "$HOME/Applications/antigravity/antigravity" \
    "$HOME/Applications/Antigravity/Antigravity" \
    "${_xdg_data:+$_xdg_data/flatpak/app/com.google.antigravity/current/active/files/antigravity/antigravity}" \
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
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      case "$cand" in
        /snap/bin/*)
          resolved="$cand"
          ;;
        *)
          if command -v readlink >/dev/null 2>&1; then
            resolved="$(readlink -f "$cand" 2>/dev/null || printf '%s' "$cand")"
            [ -n "$resolved" ] || resolved="$cand"
            if [ "$(basename -- "$resolved")" = "snap" ]; then
              resolved="$cand"
            fi
          else
            resolved="$cand"
          fi
          ;;
      esac
      AGY_BIN="$resolved"
      break
    fi
  done
  if { [ -z "$AGY_BIN" ] || [ ! -x "$AGY_BIN" ]; } && command -v antigravity >/dev/null 2>&1; then
    AGY_BIN="$(command -v antigravity)"
  fi
fi

if [ -n "$AGY_BIN" ] && [ -x "$AGY_BIN" ]; then
  ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 "$AGY_BIN" "$HOOK_JS" "$@"
  _rc=$?
  if [ "$_rc" -ne 0 ]; then
    emit_fallback
  fi
  exit 0
fi

emit_fallback
exit 0
