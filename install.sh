#!/usr/bin/env bash
# =============================================================================
# Rudex v6.4.2 -- Cross-Platform Installer & Antigravity Patcher (macOS / Linux)
# Local usage:  ./install.sh [--dry-run|--status|--plugin-only|--uninstall|--no-restart|--force]
# Remote usage: curl -fsSL https://raw.githubusercontent.com/Ivan0967pro/Rudex/main/install.sh | bash
# =============================================================================
set -e

REPO_OWNER="Ivan0967pro"
REPO_NAME="Rudex"
EXPLICIT_BRANCH="${RUDEX_BRANCH:-}"
BRANCH="${EXPLICIT_BRANCH:-main}"

echo "========================================================"
echo "  Rudex v6.4.2 -- Installer & Antigravity Patcher"
echo "========================================================"
echo ""

OS_TYPE="$(uname -s)"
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

IS_LOCAL_REPO=0
if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/plugin.json" ] && [ -f "$SCRIPT_DIR/skills/rudex/scripts/install.js" ]; then
  IS_LOCAL_REPO=1
fi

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
  echo "[ERROR] Neither Node.js nor Antigravity executable was found."
  echo "Install Antigravity or Node.js (https://nodejs.org) first and re-run."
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
    sudo env HOME="$TARGET_USER_HOME" ANTIGRAVITY_RESOURCES_DIR="$res_dir" RUDEX_ZIP_PATH="${RUDEX_ZIP_PATH:-}" "$RUNNER_BIN" "$target_script" "$@"
  else
    sudo env HOME="$TARGET_USER_HOME" ANTIGRAVITY_RESOURCES_DIR="$res_dir" RUDEX_ZIP_PATH="${RUDEX_ZIP_PATH:-}" ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 "$RUNNER_BIN" "$target_script" "$@"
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

handoff_temp_to_sudo_user() {
  if [ "$IS_LOCAL_REPO" -eq 0 ] && [ -n "$TEMP_DIR" ] && [ -d "$TEMP_DIR" ] && [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
    local target_grp=""
    target_grp="$(id -gn "$SUDO_USER" 2>/dev/null || true)"
    if [ -n "$target_grp" ]; then
      chown -hR "$SUDO_USER:$target_grp" "$TEMP_DIR" 2>/dev/null || true
    else
      chown -hR "$SUDO_USER" "$TEMP_DIR" 2>/dev/null || true
    fi
  fi
}

run_js_as_user() {
  local target_script="$1"
  shift
  if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ] && command -v sudo >/dev/null 2>&1; then
    if [ "$RUNTIME_MODE" = "node" ]; then
      sudo -u "$SUDO_USER" -H env HOME="$TARGET_USER_HOME" RUDEX_ZIP_PATH="${RUDEX_ZIP_PATH:-}" "$RUNNER_BIN" "$target_script" "$@"
    else
      sudo -u "$SUDO_USER" -H env HOME="$TARGET_USER_HOME" RUDEX_ZIP_PATH="${RUDEX_ZIP_PATH:-}" ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 "$RUNNER_BIN" "$target_script" "$@"
    fi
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
    osascript -e 'tell application "Antigravity" to quit' 2>/dev/null || true
    osascript -e 'tell application "Google Antigravity" to quit' 2>/dev/null || true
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

DO_DRY_RUN=0
DO_STATUS=0
DO_PLUGIN_ONLY=0
DO_UNINSTALL=0
DO_KEEP_PLUGIN=0
FORCE_CLOSE=0
NO_RESTART=0
[ "${RUDEX_PLUGIN_ONLY:-0}" = "1" ] && DO_PLUGIN_ONLY=1
[ "${RUDEX_NO_RESTART:-0}" = "1" ] && NO_RESTART=1
[ "${RUDEX_KEEP_PLUGIN:-0}" = "1" ] && DO_KEEP_PLUGIN=1

for arg in "$@"; do
  case "$arg" in
    --dry-run) DO_DRY_RUN=1 ;;
    --status|--check) DO_STATUS=1 ;;
    --plugin-only) DO_PLUGIN_ONLY=1 ;;
    --uninstall) DO_UNINSTALL=1 ;;
    --keep-plugin) DO_KEEP_PLUGIN=1 ;;
    --remove-plugin) DO_KEEP_PLUGIN=0 ;;
    --force|-f) FORCE_CLOSE=1 ;;
    --no-restart) NO_RESTART=1 ;;
  esac
done

TEMP_DIR=""
cleanup() {
  if [ -n "$TEMP_DIR" ] && [ -d "$TEMP_DIR" ]; then
    rm -rf "$TEMP_DIR" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

download_https() {
  local url="$1"
  local dest="$2"
  local accept_hdr="${3:-*/*}"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --proto '=https' --tlsv1.2 -H "User-Agent: Rudex-Installer" -H "Accept: $accept_hdr" "$url" -o "$dest"
  elif command -v wget >/dev/null 2>&1; then
    if wget --help 2>&1 | grep -q -- '--https-only'; then
      wget -q --https-only --secure-protocol=TLSv1_2 --header="User-Agent: Rudex-Installer" --header="Accept: $accept_hdr" -O "$dest" "$url"
    else
      case "$url" in
        https://*) wget -q --header="User-Agent: Rudex-Installer" --header="Accept: $accept_hdr" -O "$dest" "$url" ;;
        *) echo "[ERROR] Blocked non-HTTPS download URL: $url"; exit 1 ;;
      esac
    fi
  else
    echo "[ERROR] Neither curl nor wget is installed to download Rudex."
    exit 1
  fi
}

run_uninstall_fallback() {
  local target_uninstall_js="$1"
  local target_install_js="$2"
  local res_dir=""
  local res_out=""
  local det_exe=""
  local det_bundle=""
  if [ -n "$target_install_js" ] && [ -f "$target_install_js" ]; then
    res_out="$(HOME="$TARGET_USER_HOME" run_js "$target_install_js" --print-resources 2>/dev/null || true)"
    res_dir="$(printf '%s\n' "$res_out" | sed -n 's/^RESOURCES_DIR=//p' | head -n 1)"
    det_exe="$(printf '%s\n' "$res_out" | sed -n 's/^AGY_EXE=//p' | head -n 1)"
    det_bundle="$(printf '%s\n' "$res_out" | sed -n 's/^APP_BUNDLE=//p' | head -n 1)"
    [ -z "$AGY_BIN" ] && [ -n "$det_exe" ] && AGY_BIN="$det_exe"
    [ -z "$AGY_BUNDLE" ] && [ -n "$det_bundle" ] && AGY_BUNDLE="$det_bundle"
  fi
  local needs_sudo=0
  if [ -n "$res_dir" ] && [ -d "$res_dir" ] && [ ! -w "$res_dir" ]; then
    if ! command -v sudo >/dev/null 2>&1; then
      echo "[ERROR] No write permission to $res_dir and 'sudo' is unavailable."
      echo "Run as root or grant write permissions to $res_dir, then re-run."
      exit 1
    fi
    echo "[Rudex] Elevated permissions needed for $res_dir (requesting sudo before closing Antigravity)..."
    sudo -v
    needs_sudo=1
  fi
  local was_running=0
  local closed_app=0
  if is_antigravity_running; then
    was_running=1
  fi
  if [ "$was_running" -eq 1 ] && ! is_inside_antigravity; then
    if [ "$FORCE_CLOSE" -eq 1 ]; then
      echo "[Rudex] Closing Antigravity before restoring stock English UI..."
      close_antigravity
      closed_app=1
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
            closed_app=1
            ;;
        esac
      else
        echo "[Rudex] Closing Antigravity before restoring stock English UI..."
        close_antigravity
        closed_app=1
      fi
    fi
  fi
  echo "[Rudex] Restoring stock English Antigravity UI..."
  local u_args=()
  if [ "$DO_KEEP_PLUGIN" -eq 1 ]; then
    u_args+=(--keep-plugin)
  else
    u_args+=(--remove-plugin)
  fi
  if [ "$needs_sudo" -eq 1 ]; then
    run_js_as_sudo "$res_dir" "$target_uninstall_js" --resources-only
    handoff_temp_to_sudo_user
    if [ "${#u_args[@]}" -gt 0 ]; then
      run_js_as_user "$target_uninstall_js" "${u_args[@]}"
    else
      run_js_as_user "$target_uninstall_js"
    fi
  elif [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
    if [ -n "$res_dir" ] && [ -d "$res_dir" ]; then
      HOME="$TARGET_USER_HOME" ANTIGRAVITY_RESOURCES_DIR="$res_dir" run_js "$target_uninstall_js" --resources-only
    fi
    handoff_temp_to_sudo_user
    if [ "${#u_args[@]}" -gt 0 ]; then
      run_js_as_user "$target_uninstall_js" "${u_args[@]}"
    else
      run_js_as_user "$target_uninstall_js"
    fi
  else
    if [ "${#u_args[@]}" -gt 0 ]; then
      run_js_as_user "$target_uninstall_js" "${u_args[@]}"
    else
      run_js_as_user "$target_uninstall_js"
    fi
  fi
  if [ "$closed_app" -eq 1 ] && [ "$NO_RESTART" -eq 0 ] && ! is_inside_antigravity; then
    relaunch_antigravity
  fi
}

INSTALLED_PLUGIN_DIR="$TARGET_USER_HOME/.gemini/config/plugins/rudex"
if [ ! -d "$INSTALLED_PLUGIN_DIR" ] && [ -d "$HOME/.gemini/config/plugins/rudex" ]; then
  INSTALLED_PLUGIN_DIR="$HOME/.gemini/config/plugins/rudex"
fi
if [ "$IS_LOCAL_REPO" -eq 0 ]; then
  if [ "$DO_STATUS" -eq 1 ] && [ -f "$INSTALLED_PLUGIN_DIR/skills/rudex/scripts/install.js" ]; then
    run_js_as_user "$INSTALLED_PLUGIN_DIR/skills/rudex/scripts/install.js" --status
    exit 0
  fi
  if [ "$DO_UNINSTALL" -eq 1 ] && [ -f "$INSTALLED_PLUGIN_DIR/skills/rudex/scripts/uninstall.js" ]; then
    if [ -f "$INSTALLED_PLUGIN_DIR/uninstall.sh" ]; then
      "${BASH:-bash}" "$INSTALLED_PLUGIN_DIR/uninstall.sh" "$@"
      exit $?
    fi
    run_uninstall_fallback "$INSTALLED_PLUGIN_DIR/skills/rudex/scripts/uninstall.js" "$INSTALLED_PLUGIN_DIR/skills/rudex/scripts/install.js"
    exit 0
  fi
fi

SOURCE_DIR=""
if [ "$IS_LOCAL_REPO" -eq 1 ]; then
  SOURCE_DIR="$SCRIPT_DIR"
else
  TEMP_DIR="$(mktemp -d 2>/dev/null || mktemp -d -t 'rudex-install')"
  chmod 700 "$TEMP_DIR" 2>/dev/null || true
  ZIP_PATH="$TEMP_DIR/rudex.zip"
  SUMS_PATH="$TEMP_DIR/SHA256SUMS.txt"
  REL_JSON="$TEMP_DIR/release.json"
  VERIFY_JS="$TEMP_DIR/verify.js"
  EXTRACT_DIR="$TEMP_DIR/extracted"
  mkdir -p "$EXTRACT_DIR"

  if [ -n "$EXPLICIT_BRANCH" ]; then
    case "$EXPLICIT_BRANCH" in
      ""|/*|*/|*//*|*..*|*.lock|-*|*[[:space:]]*|*[[:cntrl:]]*|*[!A-Za-z0-9._/-]*)
        echo "[ERROR] Invalid RUDEX_BRANCH value."
        exit 1
        ;;
    esac
    ZIP_URL="https://github.com/$REPO_OWNER/$REPO_NAME/archive/refs/heads/$EXPLICIT_BRANCH.zip"
    echo "[WARN] RUDEX_BRANCH override active ($EXPLICIT_BRANCH) -- downloading unverified branch archive (no SHA-256 check)."
    download_https "$ZIP_URL" "$ZIP_PATH"
  else
    REL_API_URL="https://api.github.com/repos/$REPO_OWNER/$REPO_NAME/releases/latest"
    echo "[Rudex] Querying latest verified GitHub Release for $REPO_OWNER/$REPO_NAME..."
    download_https "$REL_API_URL" "$REL_JSON" "application/vnd.github+json"

    cat > "$VERIFY_JS" <<'EOF'
"use strict";
process.noAsar = true;
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");
const ALLOWED = new Set([
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "codeload.github.com",
  "raw.githubusercontent.com",
]);
function checkUrl(u) {
  const p = new URL(String(u || ""));
  if (p.protocol !== "https:") throw new Error("Non-HTTPS URL blocked: " + u);
  if (!ALLOWED.has(p.hostname.toLowerCase())) throw new Error("Untrusted host blocked: " + p.hostname);
  return p.toString();
}
const mode = process.argv[2];
if (mode === "parse") {
  const data = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  if (!data || data.draft || !data.tag_name) throw new Error("No published GitHub Release found.");
  const tag = String(data.tag_name).trim();
  const ver = tag.replace(/^v/i, "").trim();
  const exact = ("rudex-v" + ver + ".zip").toLowerCase();
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const zip =
    assets.find((a) => a && typeof a.name === "string" && a.name.toLowerCase() === exact && a.browser_download_url) ||
    assets.find((a) => a && typeof a.name === "string" && /\.zip$/i.test(a.name) && a.browser_download_url);
  const sum = assets.find(
    (a) => a && typeof a.name === "string" && /^(sha256sums|checksums)(\.txt)?$|\.sha256(\.txt)?$/i.test(a.name) && a.browser_download_url
  );
  if (!zip) throw new Error("Release " + tag + " has no .zip asset.");
  if (!sum) throw new Error("Release " + tag + " is missing SHA256SUMS.txt (fail-closed).");
  console.log("TAG=" + tag);
  console.log("ASSET_NAME=" + zip.name);
  console.log("ZIP_URL=" + checkUrl(zip.browser_download_url));
  console.log("SUMS_URL=" + checkUrl(sum.browser_download_url));
} else if (mode === "verify") {
  const zipPath = process.argv[3];
  const sumsPath = process.argv[4];
  const assetName = path.basename(String(process.argv[5] || "")).toLowerCase();
  const lines = fs.readFileSync(sumsPath, "utf8").split(/\r?\n/);
  let expected = "";
  for (const raw of lines) {
    const ln = raw.trim();
    if (!ln || ln.startsWith("#")) continue;
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(ln);
    if (!m) continue;
    const bn = path.basename(m[2].trim().replace(/\\/g, "/")).toLowerCase();
    if (bn === assetName) {
      expected = m[1].toLowerCase();
      break;
    }
  }
  if (!expected) throw new Error("SHA-256 entry missing for " + assetName + " in SHA256SUMS.txt.");
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(zipPath, "r");
  try {
    const buf = Buffer.allocUnsafe(256 * 1024);
    while (true) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (n <= 0) break;
      h.update(n === buf.length ? buf : buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  const actual = h.digest("hex").toLowerCase();
  if (actual !== expected) {
    throw new Error("SHA-256 mismatch for " + assetName + " (expected " + expected + ", got " + actual + ").");
  }
  console.log(actual.slice(0, 12));
}
EOF

    REL_PARSED="$(run_js "$VERIFY_JS" parse "$REL_JSON")"
    REL_TAG="$(printf '%s\n' "$REL_PARSED" | sed -n 's/^TAG=//p' | head -n 1)"
    ASSET_NAME="$(printf '%s\n' "$REL_PARSED" | sed -n 's/^ASSET_NAME=//p' | head -n 1)"
    ZIP_URL="$(printf '%s\n' "$REL_PARSED" | sed -n 's/^ZIP_URL=//p' | head -n 1)"
    SUMS_URL="$(printf '%s\n' "$REL_PARSED" | sed -n 's/^SUMS_URL=//p' | head -n 1)"
    if [ -z "$ZIP_URL" ] || [ -z "$SUMS_URL" ] || [ -z "$ASSET_NAME" ]; then
      echo "[ERROR] Failed to resolve verified release archive metadata (set RUDEX_BRANCH=main only to explicitly opt into an unverified branch zip)."
      exit 1
    fi

    echo "[Rudex] Downloading $ASSET_NAME ($REL_TAG)..."
    download_https "$ZIP_URL" "$ZIP_PATH"
    download_https "$SUMS_URL" "$SUMS_PATH" "text/plain, */*"

    SHORT_SHA="$(run_js "$VERIFY_JS" verify "$ZIP_PATH" "$SUMS_PATH" "$ASSET_NAME")"
    echo "[Rudex] SHA-256 verified OK (${SHORT_SHA}...)."
  fi

  if command -v unzip >/dev/null 2>&1; then
    unzip -qo "$ZIP_PATH" -d "$EXTRACT_DIR"
  elif [ "$OS_TYPE" = "Darwin" ] && command -v ditto >/dev/null 2>&1; then
    ditto -xk "$ZIP_PATH" "$EXTRACT_DIR"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m zipfile -e "$ZIP_PATH" "$EXTRACT_DIR"
  elif command -v python >/dev/null 2>&1; then
    python -m zipfile -e "$ZIP_PATH" "$EXTRACT_DIR"
  elif command -v bsdtar >/dev/null 2>&1; then
    bsdtar -xf "$ZIP_PATH" -C "$EXTRACT_DIR"
  elif command -v tar >/dev/null 2>&1 && tar --version 2>/dev/null | grep -qi bsdtar; then
    tar -xf "$ZIP_PATH" -C "$EXTRACT_DIR"
  else
    echo "[ERROR] No unzip, ditto, python3, or bsdtar available to extract Rudex archive."
    exit 1
  fi

  MANIFEST="$(find "$EXTRACT_DIR" -maxdepth 3 -name "plugin.json" | head -n 1)"
  if [ -z "$MANIFEST" ] || [ ! -f "$MANIFEST" ]; then
    echo "[ERROR] Failed to locate plugin.json inside downloaded archive."
    exit 1
  fi
  SOURCE_DIR="$(dirname "$MANIFEST")"
  export RUDEX_ZIP_PATH="$ZIP_PATH"
fi

INSTALL_JS="$SOURCE_DIR/skills/rudex/scripts/install.js"
UNINSTALL_JS="$SOURCE_DIR/skills/rudex/scripts/uninstall.js"

if [ "$DO_STATUS" -eq 1 ]; then
  handoff_temp_to_sudo_user
  run_js_as_user "$INSTALL_JS" --status
  exit 0
fi

if [ "$DO_DRY_RUN" -eq 1 ]; then
  handoff_temp_to_sudo_user
  run_js_as_user "$INSTALL_JS" --dry-run
  exit 0
fi

if [ "$DO_UNINSTALL" -eq 1 ]; then
  if [ -f "$SOURCE_DIR/uninstall.sh" ]; then
    if [ "$IS_LOCAL_REPO" -eq 1 ]; then
      exec "${BASH:-bash}" "$SOURCE_DIR/uninstall.sh" "$@"
    else
      handoff_temp_to_sudo_user
      "${BASH:-bash}" "$SOURCE_DIR/uninstall.sh" "$@"
      exit $?
    fi
  fi
  run_uninstall_fallback "$UNINSTALL_JS" "$INSTALL_JS"
  exit 0
fi

if [ "$DO_PLUGIN_ONLY" -eq 1 ]; then
  echo "[Rudex] Installing skill into ~/.gemini/config/plugins/rudex..."
  handoff_temp_to_sudo_user
  run_js_as_user "$INSTALL_JS" --plugin-only
  echo "[Rudex] Skill installed (--plugin-only)."
  exit 0
fi

# 1. Detect Antigravity resources directory BEFORE syncing plugin metadata
RES_OUT="$(HOME="$TARGET_USER_HOME" run_js "$INSTALL_JS" --print-resources 2>/dev/null || true)"
RES_DIR="$(printf '%s\n' "$RES_OUT" | sed -n 's/^RESOURCES_DIR=//p' | head -n 1)"
DETECTED_EXE="$(printf '%s\n' "$RES_OUT" | sed -n 's/^AGY_EXE=//p' | head -n 1)"
DETECTED_BUNDLE="$(printf '%s\n' "$RES_OUT" | sed -n 's/^APP_BUNDLE=//p' | head -n 1)"
[ -z "$AGY_BIN" ] && [ -n "$DETECTED_EXE" ] && AGY_BIN="$DETECTED_EXE"
[ -z "$AGY_BUNDLE" ] && [ -n "$DETECTED_BUNDLE" ] && AGY_BUNDLE="$DETECTED_BUNDLE"

if [ -z "$RES_DIR" ] || [ ! -d "$RES_DIR" ]; then
  echo "[Rudex] Installing skill into ~/.gemini/config/plugins/rudex..."
  handoff_temp_to_sudo_user
  run_js_as_user "$INSTALL_JS" --plugin-only
  echo "[WARN] Antigravity installation directory was not auto-detected."
  echo "Skill files are installed in ~/.gemini/config/plugins/rudex."
  echo "Re-run with: ANTIGRAVITY_RESOURCES_DIR=/path/to/antigravity/resources ./install.sh"
  exit 1
fi

# Guard against immutable read-only Snap / Flatpak OSTree / mounted AppImage filesystems
_TMP_BASE="${TMPDIR:-/tmp}"
_TMP_BASE="${_TMP_BASE%/}"
_XDG_FLATPAK="${XDG_DATA_HOME:-$TARGET_USER_HOME/.local/share}"
_XDG_FLATPAK="${_XDG_FLATPAK%/}/flatpak"
case "$RES_DIR" in
  /snap/*|/var/lib/snapd/snap/*|/tmp/.mount_*|"$_TMP_BASE"/.mount_*|/var/lib/flatpak/*|"$_XDG_FLATPAK"/*|"$HOME"/.local/share/flatpak/*|"$TARGET_USER_HOME"/.local/share/flatpak/*)
    echo "[Rudex] Installing skill into ~/.gemini/config/plugins/rudex..."
    handoff_temp_to_sudo_user
    run_js_as_user "$INSTALL_JS" --plugin-only
    echo "[WARN] Antigravity is running from a read-only filesystem ($RES_DIR)."
    echo "Rudex skill files are installed in ~/.gemini/config/plugins/rudex."
    echo "To patch the UI, use a .deb/.rpm/tar.gz build or extract the AppImage (--appimage-extract) and set ANTIGRAVITY_RESOURCES_DIR."
    exit 0
    ;;
esac

# Verify write access and obtain sudo credentials BEFORE closing Antigravity or syncing plugin metadata
NEEDS_SUDO=0
if [ ! -w "$RES_DIR" ]; then
  if ! command -v sudo >/dev/null 2>&1; then
    echo "[ERROR] No write permission to $RES_DIR and 'sudo' is unavailable."
    echo "Run as root or grant write permissions to $RES_DIR, then re-run."
    exit 1
  fi
  echo "[Rudex] Elevated permissions needed for $RES_DIR (requesting sudo before closing Antigravity)..."
  sudo -v
  NEEDS_SUDO=1
fi

# 2. Close Antigravity if running (unless invoked inside Antigravity itself or --no-restart)
WAS_RUNNING=0
if is_antigravity_running; then
  WAS_RUNNING=1
fi

if [ "$WAS_RUNNING" -eq 1 ] && ! is_inside_antigravity; then
  if [ "$NO_RESTART" -eq 0 ]; then
    if [ "$FORCE_CLOSE" -eq 1 ]; then
      echo "[Rudex] Closing running Antigravity process..."
      close_antigravity
    elif [ -t 0 ]; then
      printf "Antigravity is running. Close it now to apply Rudex cleanly? [Y/n] "
      read -r resp || resp=""
      case "$resp" in
        [nN][oO]|[nN])
          echo "Continuing without closing Antigravity -- restart it manually afterward."
          WAS_RUNNING=0
          ;;
        *)
          echo "[Rudex] Closing Antigravity..."
          close_antigravity
          ;;
      esac
    else
      echo "[Rudex] Closing Antigravity briefly before patching..."
      close_antigravity
    fi
  fi
fi

# 3. Patch Antigravity resources (elevate ONLY for system resources dir if needed)
echo "[Rudex] Patching Antigravity UI ($RES_DIR)..."
inst_args=(--no-sync-plugin)
[ "$FORCE_CLOSE" -eq 1 ] && inst_args+=(--force)
if [ "$NEEDS_SUDO" -eq 0 ]; then
  HOME="$TARGET_USER_HOME" ANTIGRAVITY_RESOURCES_DIR="$RES_DIR" run_js "$INSTALL_JS" "${inst_args[@]}"
else
  echo "[Rudex] Elevated permissions needed for $RES_DIR (using sudo)..."
  run_js_as_sudo "$RES_DIR" "$INSTALL_JS" "${inst_args[@]}"
fi

# 4. Sync skill/plugin files as the real non-root user AFTER patching succeeds so ~/.gemini/config/plugins/rudex is never root-owned or placed in /root
echo "[Rudex] Installing skill into ~/.gemini/config/plugins/rudex..."
handoff_temp_to_sudo_user
run_js_as_user "$INSTALL_JS" --plugin-only --mode=full

echo ""
echo "[Rudex] Rudex v6.4.2 installed cleanly!"

if [ "$WAS_RUNNING" -eq 1 ] && [ "$NO_RESTART" -eq 0 ] && ! is_inside_antigravity; then
  echo "[Rudex] Relaunching Antigravity..."
  relaunch_antigravity
else
  echo "[Rudex] Launch or restart Antigravity once to activate all updates."
fi

exit 0
