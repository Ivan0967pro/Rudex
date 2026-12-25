#!/usr/bin/env bash
# =============================================================================
# Rudex v6.8.0 -- Uninstaller for macOS & Linux (Restores Stock English UI)
# =============================================================================
set -e

echo "========================================================"
echo "  Rudex v6.8.0 -- Uninstaller (Restore English UI)"
echo "========================================================"
echo ""

OS_TYPE="$(uname -s)"
resolve_target_user_home() {
  if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
    local resolved=""
    if [ "$OS_TYPE" = "Darwin" ] && command -v dscl >/dev/null 2>&1; then
      resolved="$(dscl . -read "/Users/$SUDO_USER" NFSHomeDirectory 2>/dev/null | sed -n 's/^NFSHomeDirectory:[[:space:]]*//p' | head -n 1 || true)"
    elif command -v getent >/dev/null 2>&1; then
      resolved="$(getent passwd "$SUDO_USER" 2>/dev/null | cut -d: -f6 | head -n 1 || true)"
    elif [ -r /etc/passwd ]; then
      resolved="$(awk -F: -v u="$SUDO_USER" '$1 == u { print $6; exit }' /etc/passwd 2>/dev/null || true)"
    fi
    if [ -n "$resolved" ] && [ -d "$resolved" ]; then
      printf '%s\n' "$resolved"
      return 0
    fi
  fi
  printf '%s\n' "$HOME"
}
TARGET_USER_HOME="$(resolve_target_user_home)"
SCRIPT_PATH="${BASH_SOURCE[0]:-}"
SCRIPT_DIR=""
if [ -n "$SCRIPT_PATH" ]; then
  _link_depth=0
  while [ -L "$SCRIPT_PATH" ] && [ "$_link_depth" -lt 40 ]; do
    _link_dir="$(cd -- "$(dirname -- "$SCRIPT_PATH")" >/dev/null 2>&1 && pwd -P)" || break
    _link_target="$(readlink "$SCRIPT_PATH" 2>/dev/null || true)"
    [ -n "$_link_target" ] || break
    case "$_link_target" in
      /*) SCRIPT_PATH="$_link_target" ;;
      *) SCRIPT_PATH="$_link_dir/$_link_target" ;;
    esac
    _link_depth=$((_link_depth + 1))
  done
  if [ -f "$SCRIPT_PATH" ]; then
    SCRIPT_DIR="$(cd -- "$(dirname -- "$SCRIPT_PATH")" >/dev/null 2>&1 && pwd -P)"
  fi
fi

UNINSTALL_JS=""
INSTALL_JS=""
if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/skills/rudex/scripts/uninstall.js" ]; then
  UNINSTALL_JS="$SCRIPT_DIR/skills/rudex/scripts/uninstall.js"
  INSTALL_JS="$SCRIPT_DIR/skills/rudex/scripts/install.js"
elif [ -f "$TARGET_USER_HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/uninstall.js" ]; then
  UNINSTALL_JS="$TARGET_USER_HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/uninstall.js"
  INSTALL_JS="$TARGET_USER_HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/install.js"
elif [ -f "$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/uninstall.js" ]; then
  UNINSTALL_JS="$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/uninstall.js"
  INSTALL_JS="$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/install.js"
fi

if [ -z "$UNINSTALL_JS" ] || [ ! -f "$UNINSTALL_JS" ]; then
  echo "[ERROR] Uninstaller script not found."
  exit 1
fi

is_usable_node() {
  [ -n "$1" ] && [ -x "$1" ] && "$1" -e 'process.exit(parseInt(process.versions.node,10)>=18?0:1)' >/dev/null 2>&1
}

find_node() {
  local user_home="${TARGET_USER_HOME:-$HOME}"
  if command -v node >/dev/null 2>&1; then
    local path_node=""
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
    "$user_home/.volta/bin/node" \
    "$user_home/.local/share/mise/shims/node" \
    "$user_home/.mise/shims/node" \
    "$user_home/.asdf/shims/node" \
    "$user_home/.local/share/fnm/aliases/default/bin/node" \
    "$user_home/Library/Application Support/fnm/aliases/default/bin/node" \
    "$user_home/.fnm/aliases/default/bin/node" \
    "$user_home/.local/bin/node"; do
    if is_usable_node "$cand"; then
      printf '%s\n' "$cand"
      return 0
    fi
  done
  local latest_nvm=""
  local best_maj=-1
  local best_min=-1
  local best_pat=-1
  local ver=""
  local old_ifs=""
  local maj=""
  local min=""
  local pat=""
  local nvm_root="${NVM_DIR:-$user_home/.nvm}"
  for cand in "$nvm_root"/versions/node/*/bin/node; do
    if [ -x "$cand" ]; then
      ver="${cand#"$nvm_root"/versions/node/}"
      ver="${ver%%/bin/node}"
      ver="${ver#v}"
      old_ifs="$IFS"
      IFS=.
      set -f
      set -- $ver
      set +f
      IFS="$old_ifs"
      maj="${1:-}"
      min="${2:-0}"
      pat="${3:-0}"
      pat="${pat%%[-+]*}"
      case "$maj:$min:$pat" in
        ""|:*|*:*:|*[!0-9:]*) continue ;;
      esac
      if [ "$maj" -lt 18 ]; then
        continue
      fi
      if { [ "$maj" -gt "$best_maj" ] || \
         { [ "$maj" -eq "$best_maj" ] && [ "$min" -gt "$best_min" ]; } || \
         { [ "$maj" -eq "$best_maj" ] && [ "$min" -eq "$best_min" ] && [ "$pat" -ge "$best_pat" ]; }; } && \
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

find_antigravity_bin() {
  local user_home="${TARGET_USER_HOME:-$HOME}"
  if [ "$OS_TYPE" = "Darwin" ]; then
    for cand in \
      "/Applications/Antigravity.app/Contents/MacOS/Antigravity" \
      "$user_home/Applications/Antigravity.app/Contents/MacOS/Antigravity" \
      "/Applications/Google Antigravity.app/Contents/MacOS/Google Antigravity" \
      "$user_home/Applications/Google Antigravity.app/Contents/MacOS/Google Antigravity"; do
      if [ -x "$cand" ]; then
        printf '%s\n' "$cand"
        return 0
      fi
    done
  else
    local xdg_data=""
    if [ -n "${XDG_DATA_HOME:-}" ] && [ "$user_home" = "$HOME" ]; then
      xdg_data="${XDG_DATA_HOME%/}"
    fi
    for cand in \
      "${APPIMAGE:-}" \
      "/opt/google/antigravity/antigravity" \
      "/opt/antigravity/antigravity" \
      "/opt/Antigravity/Antigravity" \
      "/usr/share/antigravity/antigravity" \
      "/usr/lib/antigravity/antigravity" \
      "/usr/lib64/antigravity/antigravity" \
      "${xdg_data:+$xdg_data/antigravity/antigravity}" \
      "${xdg_data:+$xdg_data/Antigravity/Antigravity}" \
      "$user_home/.local/share/antigravity/antigravity" \
      "$user_home/.local/share/Antigravity/Antigravity" \
      "$user_home/.local/opt/antigravity/antigravity" \
      "$user_home/Applications/antigravity/antigravity" \
      "$user_home/Applications/Antigravity/Antigravity" \
      "${xdg_data:+$xdg_data/flatpak/app/com.google.antigravity/current/active/files/antigravity/antigravity}" \
      "$user_home/.local/share/flatpak/app/com.google.antigravity/current/active/files/antigravity/antigravity" \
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
            printf '%s\n' "$cand"
            ;;
          *)
            if command -v readlink >/dev/null 2>&1; then
              local resolved=""
              resolved="$(readlink -f "$cand" 2>/dev/null || printf '%s' "$cand")"
              [ -n "$resolved" ] || resolved="$cand"
              if [ "$(basename -- "$resolved")" = "snap" ]; then
                printf '%s\n' "$cand"
              else
                printf '%s\n' "$resolved"
              fi
            else
              printf '%s\n' "$cand"
            fi
            ;;
        esac
        return 0
      fi
    done
    if command -v antigravity >/dev/null 2>&1; then
      command -v antigravity
      return 0
    fi
  fi
  return 1
}

find_antigravity_bundle() {
  local user_home="${TARGET_USER_HOME:-$HOME}"
  if [ "$OS_TYPE" = "Darwin" ]; then
    for cand in \
      "/Applications/Antigravity.app" \
      "$user_home/Applications/Antigravity.app" \
      "/Applications/Google Antigravity.app" \
      "$user_home/Applications/Google Antigravity.app"; do
      if [ -d "$cand" ]; then
        printf '%s\n' "$cand"
        return 0
      fi
    done
  fi
  return 1
}

NODE_BIN="$(find_node || true)"
AGY_BIN="$(find_antigravity_bin || true)"
AGY_BUNDLE="$(find_antigravity_bundle || true)"

RUNTIME_MODE=""
RUNNER_BIN=""
if [ -n "$NODE_BIN" ] && [ -x "$NODE_BIN" ]; then
  RUNTIME_MODE="node"
  RUNNER_BIN="$NODE_BIN"
elif [ -n "$AGY_BIN" ] && [ -x "$AGY_BIN" ]; then
  RUNTIME_MODE="electron"
  RUNNER_BIN="$AGY_BIN"
else
  echo "[ERROR] Neither Node.js nor Antigravity executable found to run uninstall.js."
  exit 1
fi

run_js() {
  local target_script="$1"
  shift
  if [ "$RUNTIME_MODE" = "node" ]; then
    "$RUNNER_BIN" "$target_script" "$@"
  else
    ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 "$RUNNER_BIN" "$target_script" "$@"
  fi
}

run_js_as_sudo() {
  local res_dir="$1"
  local target_script="$2"
  shift 2
  if [ "$RUNTIME_MODE" = "node" ]; then
    set -- "$RUNNER_BIN" "$target_script" "$@"
  else
    set -- ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 "$RUNNER_BIN" "$target_script" "$@"
  fi
  [ -n "${XDG_DATA_HOME:-}" ] && set -- "XDG_DATA_HOME=$XDG_DATA_HOME" "$@"
  [ -n "${XDG_CONFIG_HOME:-}" ] && set -- "XDG_CONFIG_HOME=$XDG_CONFIG_HOME" "$@"
  [ -n "${RUDEX_PLUGIN_DIR:-}" ] && set -- "RUDEX_PLUGIN_DIR=$RUDEX_PLUGIN_DIR" "$@"
  [ -n "${ANTIGRAVITY_CONFIG_DIR:-}" ] && set -- "ANTIGRAVITY_CONFIG_DIR=$ANTIGRAVITY_CONFIG_DIR" "$@"
  [ -n "${RUDEX_AGY_CONFIG_DIR:-}" ] && set -- "RUDEX_AGY_CONFIG_DIR=$RUDEX_AGY_CONFIG_DIR" "$@"
  [ -n "${ANTIGRAVITY_USER_DATA_DIR:-}" ] && set -- "ANTIGRAVITY_USER_DATA_DIR=$ANTIGRAVITY_USER_DATA_DIR" "$@"
  [ -n "${AGY_STUDIO_USER_DATA:-}" ] && set -- "AGY_STUDIO_USER_DATA=$AGY_STUDIO_USER_DATA" "$@"
  [ -n "${AGY_STUDIO_USER_DATA_DIR:-}" ] && set -- "AGY_STUDIO_USER_DATA_DIR=$AGY_STUDIO_USER_DATA_DIR" "$@"
  sudo env HOME="$TARGET_USER_HOME" ANTIGRAVITY_RESOURCES_DIR="$res_dir" "$@"
}

run_js_as_user() {
  local target_script="$1"
  shift
  if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ] && command -v sudo >/dev/null 2>&1; then
    if [ "$RUNTIME_MODE" = "node" ]; then
      set -- "$RUNNER_BIN" "$target_script" "$@"
    else
      set -- ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 "$RUNNER_BIN" "$target_script" "$@"
    fi
    [ -n "${XDG_DATA_HOME:-}" ] && set -- "XDG_DATA_HOME=$XDG_DATA_HOME" "$@"
    [ -n "${XDG_CONFIG_HOME:-}" ] && set -- "XDG_CONFIG_HOME=$XDG_CONFIG_HOME" "$@"
    [ -n "${RUDEX_PLUGIN_DIR:-}" ] && set -- "RUDEX_PLUGIN_DIR=$RUDEX_PLUGIN_DIR" "$@"
    [ -n "${ANTIGRAVITY_CONFIG_DIR:-}" ] && set -- "ANTIGRAVITY_CONFIG_DIR=$ANTIGRAVITY_CONFIG_DIR" "$@"
    [ -n "${RUDEX_AGY_CONFIG_DIR:-}" ] && set -- "RUDEX_AGY_CONFIG_DIR=$RUDEX_AGY_CONFIG_DIR" "$@"
    [ -n "${ANTIGRAVITY_USER_DATA_DIR:-}" ] && set -- "ANTIGRAVITY_USER_DATA_DIR=$ANTIGRAVITY_USER_DATA_DIR" "$@"
    [ -n "${AGY_STUDIO_USER_DATA:-}" ] && set -- "AGY_STUDIO_USER_DATA=$AGY_STUDIO_USER_DATA" "$@"
    [ -n "${AGY_STUDIO_USER_DATA_DIR:-}" ] && set -- "AGY_STUDIO_USER_DATA_DIR=$AGY_STUDIO_USER_DATA_DIR" "$@"
    sudo -u "$SUDO_USER" -H env HOME="$TARGET_USER_HOME" "$@"
  else
    run_js "$target_script" "$@"
  fi
}

is_inside_antigravity() {
  local cur_pid="$$"
  local depth=0
  while [ "$depth" -lt 12 ] && [ -n "$cur_pid" ] && [ "$cur_pid" -gt 1 ] 2>/dev/null; do
    local info=""
    info="$(ps -o ppid=,comm= -p "$cur_pid" 2>/dev/null || true)"
    [ -z "$info" ] && break
    local ppid=""
    local comm=""
    ppid="$(printf '%s\n' "$info" | awk '{print $1}')"
    comm="$(printf '%s\n' "$info" | awk '{$1=""; sub(/^[ \t]+/, ""); print}')"
    case "$comm" in
      *Antigravity*|*antigravity*)
        return 0
        ;;
    esac
    [ "$ppid" = "$cur_pid" ] && break
    cur_pid="$ppid"
    depth=$((depth + 1))
  done
  return 1
}

is_antigravity_running() {
  if [ "$OS_TYPE" = "Darwin" ]; then
    pgrep -x "Antigravity" >/dev/null 2>&1 || pgrep -x "Google Antigravity" >/dev/null 2>&1 || pgrep -x "Google Antigravi" >/dev/null 2>&1 || pgrep -f "[/]Contents/MacOS/Google Antigravity" >/dev/null 2>&1
  else
    pgrep -x "antigravity" >/dev/null 2>&1 || pgrep -x "Antigravity" >/dev/null 2>&1
  fi
}

close_antigravity() {
  pkill -TERM -f "[s]herpa-onnx-online-websocket-server" 2>/dev/null || true
  if [ "$OS_TYPE" = "Darwin" ]; then
    osascript -e 'if application "Antigravity" is running then tell application "Antigravity" to quit' 2>/dev/null || true
    osascript -e 'if application "Google Antigravity" is running then tell application "Google Antigravity" to quit' 2>/dev/null || true
  else
    pkill -TERM -x "antigravity" 2>/dev/null || true
    pkill -TERM -x "Antigravity" 2>/dev/null || true
  fi
  local waited=0
  while is_antigravity_running && [ "$waited" -lt 10 ]; do
    sleep 0.5 2>/dev/null || sleep 1
    waited=$((waited + 1))
  done
  if is_antigravity_running; then
    if [ "$OS_TYPE" = "Darwin" ]; then
      pkill -KILL -x "Antigravity" 2>/dev/null || true
      pkill -KILL -x "Google Antigravity" 2>/dev/null || true
      pkill -KILL -x "Google Antigravi" 2>/dev/null || true
      pkill -KILL -f "[/]Contents/MacOS/Google Antigravity" 2>/dev/null || true
    else
      pkill -KILL -x "antigravity" 2>/dev/null || true
      pkill -KILL -x "Antigravity" 2>/dev/null || true
    fi
    sleep 0.5 2>/dev/null || sleep 1
  fi
}

relaunch_antigravity() {
  local as_sudo_user=0
  if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ] && command -v sudo >/dev/null 2>&1; then
    as_sudo_user=1
  fi
  if [ "$OS_TYPE" = "Darwin" ]; then
    if [ -n "$AGY_BUNDLE" ] && [ -d "$AGY_BUNDLE" ]; then
      if [ "$as_sudo_user" -eq 1 ]; then
        sudo -u "$SUDO_USER" -H open -a "$AGY_BUNDLE" >/dev/null 2>&1 || sudo -u "$SUDO_USER" -H open "$AGY_BUNDLE" >/dev/null 2>&1 || true
      else
        open -a "$AGY_BUNDLE" >/dev/null 2>&1 || open "$AGY_BUNDLE" >/dev/null 2>&1 || true
      fi
    elif [ "$as_sudo_user" -eq 1 ]; then
      sudo -u "$SUDO_USER" -H open -a "Antigravity" >/dev/null 2>&1 || true
    else
      open -a "Antigravity" >/dev/null 2>&1 || true
    fi
  elif [ -n "$AGY_BIN" ] && [ -x "$AGY_BIN" ]; then
    if [ "$as_sudo_user" -eq 1 ]; then
      local env_args=("HOME=$TARGET_USER_HOME")
      local uid_val=""
      uid_val="$(id -u "$SUDO_USER" 2>/dev/null || true)"
      local xdg_rt="${XDG_RUNTIME_DIR:-}"
      if [ -z "$xdg_rt" ] && [ -n "$uid_val" ] && [ -d "/run/user/$uid_val" ]; then
        xdg_rt="/run/user/$uid_val"
      fi
      [ -n "${DISPLAY:-}" ] && env_args+=("DISPLAY=$DISPLAY")
      [ -n "${WAYLAND_DISPLAY:-}" ] && env_args+=("WAYLAND_DISPLAY=$WAYLAND_DISPLAY")
      [ -n "$xdg_rt" ] && env_args+=("XDG_RUNTIME_DIR=$xdg_rt")
      [ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ] && env_args+=("DBUS_SESSION_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS")
      nohup sudo -u "$SUDO_USER" -H env "${env_args[@]}" "$AGY_BIN" >/dev/null 2>&1 &
    else
      nohup "$AGY_BIN" >/dev/null 2>&1 &
    fi
  fi
}

NO_RESTART=0
KEEP_PLUGIN=0
FORCE_CLOSE=0
[ "${RUDEX_NO_RESTART:-0}" = "1" ] && NO_RESTART=1
[ "${RUDEX_KEEP_PLUGIN:-0}" = "1" ] && KEEP_PLUGIN=1
for arg in "$@"; do
  case "$arg" in
    --no-restart) NO_RESTART=1 ;;
    --keep-plugin) KEEP_PLUGIN=1 ;;
    --remove-plugin) KEEP_PLUGIN=0 ;;
    --force|-f) FORCE_CLOSE=1 ;;
  esac
done

# Detect resources dir and verify/obtain sudo credentials BEFORE closing Antigravity
RES_DIR=""
if [ -n "$INSTALL_JS" ] && [ -f "$INSTALL_JS" ]; then
  RES_OUT="$(HOME="$TARGET_USER_HOME" run_js "$INSTALL_JS" --print-resources 2>/dev/null || true)"
  RES_DIR="$(printf '%s\n' "$RES_OUT" | sed -n 's/^RESOURCES_DIR=//p' | head -n 1)"
  DETECTED_EXE="$(printf '%s\n' "$RES_OUT" | sed -n 's/^AGY_EXE=//p' | head -n 1)"
  DETECTED_BUNDLE="$(printf '%s\n' "$RES_OUT" | sed -n 's/^APP_BUNDLE=//p' | head -n 1)"
  [ -z "$AGY_BIN" ] && [ -n "$DETECTED_EXE" ] && AGY_BIN="$DETECTED_EXE"
  [ -z "$AGY_BUNDLE" ] && [ -n "$DETECTED_BUNDLE" ] && AGY_BUNDLE="$DETECTED_BUNDLE"
fi

NEEDS_SUDO=0
if [ -n "$RES_DIR" ] && [ -d "$RES_DIR" ] && [ ! -w "$RES_DIR" ]; then
  if ! command -v sudo >/dev/null 2>&1; then
    echo "[ERROR] No write permission to $RES_DIR and 'sudo' is unavailable."
    echo "Run as root or grant write permissions to $RES_DIR, then re-run."
    exit 1
  fi
  echo "[Rudex] Elevated permissions needed for $RES_DIR (requesting sudo before closing Antigravity)..."
  sudo -v
  NEEDS_SUDO=1
fi

WAS_RUNNING=0
CLOSED_APP=0
if is_antigravity_running; then
  WAS_RUNNING=1
fi

if [ "$WAS_RUNNING" -eq 1 ] && ! is_inside_antigravity; then
  if [ "$FORCE_CLOSE" -eq 1 ]; then
    echo "[Rudex] Closing Antigravity before restoring stock English UI..."
    close_antigravity
    CLOSED_APP=1
  elif [ "$NO_RESTART" -eq 0 ]; then
    if [ -t 0 ]; then
      printf "Antigravity is running. Close it now to restore stock English UI? [Y/n] "
      read -r resp || resp=""
      case "$resp" in
        [nN][oO]|[nN])
          echo "Continuing without closing Antigravity -- restart it manually afterward."
          ;;
        *)
          echo "[Rudex] Closing Antigravity..."
          close_antigravity
          CLOSED_APP=1
          ;;
      esac
    else
      echo "[Rudex] Closing Antigravity before restoring stock English UI..."
      close_antigravity
      CLOSED_APP=1
    fi
  fi
fi

write_uninstall_tombstone() {
  local ud=""
  if [ -n "${AGY_STUDIO_USER_DATA:-}" ]; then
    ud="${AGY_STUDIO_USER_DATA%/}"
  elif [ -n "${AGY_STUDIO_USER_DATA_DIR:-}" ]; then
    ud="${AGY_STUDIO_USER_DATA_DIR%/}"
  elif [ -n "${ANTIGRAVITY_USER_DATA_DIR:-}" ]; then
    ud="${ANTIGRAVITY_USER_DATA_DIR%/}"
  elif [ "$(uname -s)" = "Darwin" ]; then
    ud="$TARGET_USER_HOME/Library/Application Support/Antigravity"
  elif [ -n "${XDG_CONFIG_HOME:-}" ] && [ "$TARGET_USER_HOME" = "$HOME" ]; then
    ud="${XDG_CONFIG_HOME%/}/Antigravity"
  else
    ud="$TARGET_USER_HOME/.config/Antigravity"
  fi
  [ -n "$ud" ] || return 0
  if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ] && command -v sudo >/dev/null 2>&1; then
    sudo -u "$SUDO_USER" sh -c 'mkdir -p "$1" && [ ! -L "$1/rudex_uninstalled.flag" ] && printf "1\n" > "$1/rudex_uninstalled.flag"' _ "$ud" 2>/dev/null || true
  else
    mkdir -p "$ud" 2>/dev/null || true
    if [ -d "$ud" ] && [ ! -L "$ud/rudex_uninstalled.flag" ]; then
      printf '1\n' > "$ud/rudex_uninstalled.flag" 2>/dev/null || true
    fi
  fi
}

echo "[Rudex] Restoring stock English Antigravity UI..."
u_arg="--remove-plugin"
if [ "$KEEP_PLUGIN" -eq 1 ]; then
  u_arg="--keep-plugin"
fi

if [ "$NEEDS_SUDO" -eq 1 ]; then
  write_uninstall_tombstone
  run_js_as_sudo "$RES_DIR" "$UNINSTALL_JS" --resources-only
  run_js "$UNINSTALL_JS" "$u_arg"
elif [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ] && command -v sudo >/dev/null 2>&1; then
  write_uninstall_tombstone
  if [ -n "$RES_DIR" ] && [ -d "$RES_DIR" ]; then
    HOME="$TARGET_USER_HOME" ANTIGRAVITY_RESOURCES_DIR="$RES_DIR" run_js "$UNINSTALL_JS" --resources-only
  fi
  run_js_as_user "$UNINSTALL_JS" "$u_arg"
else
  run_js_as_user "$UNINSTALL_JS" "$u_arg"
fi

echo ""
echo "[Rudex] Stock English Antigravity UI restored cleanly."
if [ "$CLOSED_APP" -eq 1 ] && [ "$NO_RESTART" -eq 0 ] && ! is_inside_antigravity; then
  relaunch_antigravity
fi

exit 0
