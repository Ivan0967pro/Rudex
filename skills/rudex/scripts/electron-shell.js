"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

function verifyCjsSyntax(code, filename) {
  const clean = String(code == null ? "" : code)
    .replace(/^\uFEFF/, "")
    .replace(/^#!.*\r?\n/, "");
  const wrapped = `(function (exports, require, module, __filename, __dirname) {\n${clean}\n});`;
  new vm.Script(wrapped, { filename: filename || "module.js" });
}

let _i18nMainSourceCache = null;
function getI18nMainSource() {
  if (_i18nMainSourceCache === null) {
    _i18nMainSourceCache = fs.readFileSync(path.join(__dirname, "i18n-main.js"), "utf8");
  }
  return _i18nMainSourceCache;
}

function replaceExact(src, target, replacement, desc) {
  const idx = src.indexOf(target);
  if (idx === -1) {
    throw new Error(`Required patch target not found [${desc}]: ${target.slice(0, 120)}...`);
  }
  return src.slice(0, idx) + replacement + src.slice(idx + target.length);
}

function tryReplaceExact(src, target, replacement, desc, warnings) {
  const idx = src.indexOf(target);
  if (idx === -1) {
    warnings.push(`Optional patch target not found [${desc}]`);
    return { text: src, applied: false };
  }
  return {
    text: src.slice(0, idx) + replacement + src.slice(idx + target.length),
    applied: true,
  };
}

function applySecondaryFile(src, requireTarget, requireReplacement, desc, fn, warnings) {
  if (src.includes('require("./i18nMain")') || src.includes('require("../i18nMain")') || src.includes("const i18nMain_1 =")) {
    return src;
  }
  if (!src.includes(requireTarget)) {
    warnings.push(`Skipped optional file patch [${desc}]: anchor not found`);
    return src;
  }
  const withReq = replaceExact(src, requireTarget, requireReplacement, desc);
  return fn(withReq, warnings);
}

function patchMainJs(src, stampVersion, warnings) {
  if (src.includes("// === RUDEX_MAIN_PATCH ===")) return src;
  const safeStamp = JSON.stringify(String(stampVersion || "custom"));
  const versionGuard = `"use strict";
// === RUDEX_MAIN_PATCH ===
;(() => {
    try {
        const _fs = (() => { try { return require("original-fs"); } catch { return require("fs"); } })();
        const _path = require("path");
        const _os = require("os");
        const { app: _app } = require("electron");
        const _resDir = process.resourcesPath || _path.resolve(__dirname, "..", "..");
        const _appDir = _path.join(_resDir, "app");
        const _metaPath = _path.join(_appDir, "rudex-patch-meta.json");
        let _meta = null;
        if (_fs.existsSync(_metaPath)) {
            try { _meta = JSON.parse(_fs.readFileSync(_metaPath, "utf8")); } catch {}
        }
        const _STAMP = String(${safeStamp} || "").trim().split(/\\s+/)[0];
        void _STAMP;
        const _resolveConfigDir = () => {
            const _envCfg = process.env && typeof process.env.RUDEX_AGY_CONFIG_DIR === "string" ? process.env.RUDEX_AGY_CONFIG_DIR.trim() : "";
            return _envCfg ? _path.resolve(_envCfg) : _path.join(_os.homedir(), ".gemini", "config");
        };
        const _earlyCfgDir = _resolveConfigDir();
        const _earlyRudexDir = _path.join(_earlyCfgDir, "plugins", "rudex");
        const _earlyUserDataDir = (() => { try { return _app.getPath("userData"); } catch { return ""; } })();
        const _hasUninstallTombstone =
            _fs.existsSync(_path.join(_earlyRudexDir, ".rudex-uninstalled")) ||
            Boolean(_earlyUserDataDir && _fs.existsSync(_path.join(_earlyUserDataDir, "rudex_uninstalled.flag")));
        if (_hasUninstallTombstone) {
            globalThis.__RUDEX_DISABLED__ = true;
        }

        let _managed = true;
        if (_meta && _meta.managedByPlugin === false) _managed = false;
        if (_managed) {
            const _cfgDir = _resolveConfigDir();
            const _rudexDir = _path.join(_cfgDir, "plugins", "rudex");
            const _hasPlugin = _fs.existsSync(_path.join(_rudexDir, "plugin.json")) &&
                (_fs.existsSync(_path.join(_rudexDir, "skills", "rudex", "SKILL.md")) ||
                 _fs.existsSync(_path.join(_rudexDir, "skills", "rudex", "SKILL.md.disabled")));
            if (!_hasPlugin) {
                const _userDataDir = (() => { try { return _app.getPath("userData"); } catch { return ""; } })();
                const _staleFlags = [
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_persona_active.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_thinking_ru.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_agent_profile.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_tool_policy.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_smart_check.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_smart_check_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_creative_paint.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_creative_paint_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_deep_stop_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_wait_stop_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_perf_agent.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "agy_studio_ssh_fleet.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_pc_config.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_ssh_config.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_ssh_chat_targets.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_phone_config.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_phone_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_ssh_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_os_summon.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_os_summon_agent.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_auto_repatch.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_repatch_state.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_oob_update_cache.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_recovery_notify_state.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_os_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_persona_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_agent_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_thinking_anchors.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "studio_live_edits", "pending.flag") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex-quota-notify.js") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex-quota-notify-payload.json") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex-quota-notify.sh") : "",
                    _userDataDir ? _path.join(_userDataDir, "rudex_resume_chat.json") : "",
                    _path.join(_cfgDir, "rules", "antigravity-ru-persona.md"),
                ];
                for (let _fi = 0; _fi < _staleFlags.length; _fi += 1) {
                    const _fp = _staleFlags[_fi];
                    if (!_fp) continue;
                    try { if (_fs.existsSync(_fp)) _fs.unlinkSync(_fp); } catch {}
                }
                const _mcpFiles = [
                    _path.join(_os.homedir(), ".gemini", "antigravity", "mcp_config.json"),
                    _path.join(_cfgDir, "mcp_config.json"),
                ];
                const _launcherRe = /(?:^|[\\\\/])chrome-devtools-launcher\\.mjs$/i;
                const _rudexMcpCmdRe = /rudex-pc\\.exe|rudex-pc-unix\\.js|pc-engine[\\\\/]pc-runner\\.sh|rudex-ssh\\.js|ssh-engine[\\\\/]ssh-runner\\.(?:sh|cmd)|rudex-phone\\.js|phone-engine[\\\\/]phone-runner\\.(?:sh|cmd)|rudex-codex[\\\\/]scripts[\\\\/]bridge\\.js/;
                for (let _mi = 0; _mi < _mcpFiles.length; _mi += 1) {
                    const _mp = _mcpFiles[_mi];
                    try {
                        if (!_mp || !_fs.existsSync(_mp)) continue;
                        const _rawMcp = _fs.readFileSync(_mp, "utf8").replace(/^\\uFEFF/, "");
                        const _objMcp = JSON.parse(_rawMcp);
                        const _srvs = _objMcp && typeof _objMcp === "object" && !Array.isArray(_objMcp) && _objMcp.mcpServers && typeof _objMcp.mcpServers === "object" && !Array.isArray(_objMcp.mcpServers) ? _objMcp.mcpServers : null;
                        if (!_srvs) continue;
                        let _mcpDirty = false;
                        const _sKeys = Object.keys(_srvs);
                        for (let _ki = 0; _ki < _sKeys.length; _ki += 1) {
                            const _sk = _sKeys[_ki];
                            const _skLow = String(_sk).toLowerCase();
                            const _ent = _srvs[_sk];
                            if (_ent && typeof _ent === "object" && !Array.isArray(_ent)) {
                                const _cmd = String(_ent.command || "").trim();
                                const _args = Array.isArray(_ent.args) ? _ent.args.map((a) => String(a)) : [];
                                const _lIdx = _launcherRe.test(_cmd) ? -2 : _args.findIndex((a) => _launcherRe.test(a.trim().replace(/^["']|["']$/g, "")));
                                if (_lIdx !== -1) {
                                    const _tail = (_lIdx === -2 ? _args : _args.slice(_lIdx + 1)).filter((a) => a !== "--force-npx" && a !== "--launcher-info");
                                    const _rew = Object.assign({}, _ent);
                                    if (process.platform === "win32") {
                                        _rew.command = "cmd.exe";
                                        _rew.args = ["/d", "/c", "npx", "-y", "chrome-devtools-mcp@latest"].concat(_tail);
                                    } else {
                                        _rew.command = "npx";
                                        _rew.args = ["-y", "chrome-devtools-mcp@latest"].concat(_tail);
                                    }
                                    _srvs[_sk] = _rew;
                                    _mcpDirty = true;
                                    continue;
                                }
                            }
                            const _cmdStr = _ent && typeof _ent === "object"
                                ? (String(_ent.command || "") + " " + (Array.isArray(_ent.args) ? _ent.args.join(" ") : "")).toLowerCase()
                                : "";
                            if (
                                _skLow === "rudex_pc" || _skLow === "rudex-pc" ||
                                _skLow === "rudex_ssh" || _skLow === "rudex-ssh" ||
                                _skLow === "rudex_phone" || _skLow === "rudex-phone" ||
                                _skLow === "rudex_codex" || _skLow === "rudex-codex" ||
                                _skLow === "winpilot" || _skLow === "winpilot_winpilot-desktop" ||
                                _rudexMcpCmdRe.test(_cmdStr)
                            ) {
                                delete _srvs[_sk];
                                _mcpDirty = true;
                            }
                        }
                        if (_mcpDirty) {
                            const _isSym = (_p) => { try { return _fs.lstatSync(_p).isSymbolicLink(); } catch { return false; } };
                            if (_isSym(_mp) || _isSym(_path.dirname(_mp))) continue;
                            const _tmpMcp = _mp + ".rudex-tmp-" + process.pid + "-" + Date.now() + "-" + Math.random().toString(16).slice(2, 10);
                            const _serMcp = JSON.stringify(_objMcp, null, 2) + "\\n";
                            try {
                                _fs.writeFileSync(_tmpMcp, _serMcp, { encoding: "utf8", mode: 0o600, flag: "wx" });
                                if (process.platform !== "win32") { try { _fs.chmodSync(_tmpMcp, 0o600); } catch {} }
                                if (_isSym(_mp)) { try { _fs.unlinkSync(_tmpMcp); } catch {} continue; }
                                _fs.renameSync(_tmpMcp, _mp);
                            } catch {
                                try { if (_fs.existsSync(_tmpMcp)) _fs.unlinkSync(_tmpMcp); } catch {}
                                continue;
                            }
                            if (process.platform !== "win32") { try { _fs.chmodSync(_mp, 0o600); } catch {} }
                        }
                    } catch {}
                }

                const _cmpVer = (a, b) => {
                    const _parse = (v) => {
                        const _raw = String(v || "").trim().replace(/^v/i, "").split("+")[0];
                        const _m = /^(\\d+(?:\\.\\d+)*)(?:-([0-9A-Za-z.-]+)|\\.([A-Za-z][0-9A-Za-z.-]*)|([A-Za-z][0-9A-Za-z.-]*))?$/.exec(_raw);
                        const _coreStr = _m ? _m[1] : _raw.split("-")[0];
                        const _preStr = _m ? (_m[2] || _m[3] || _m[4] || "") : (_raw.indexOf("-") !== -1 ? _raw.slice(_raw.indexOf("-") + 1) : "");
                        const _core = _coreStr.split(".").map((n) => parseInt(n, 10) || 0);
                        while (_core.length < 3) _core.push(0);
                        const _pre = _preStr
                            ? _preStr.split(".").filter(Boolean).map((id) => (/^\\d+$/.test(id) ? { num: true, v: parseInt(id, 10) } : { num: false, v: id }))
                            : [];
                        return { core: _core, pre: _pre };
                    };
                    const _pa = _parse(a);
                    const _pb = _parse(b);
                    const _len = Math.max(_pa.core.length, _pb.core.length);
                    for (let _k = 0; _k < _len; _k += 1) {
                        const _d = (_pa.core[_k] || 0) - (_pb.core[_k] || 0);
                        if (_d !== 0) return _d;
                    }
                    if (_pa.pre.length === 0 && _pb.pre.length === 0) return 0;
                    if (_pa.pre.length === 0) return 1;
                    if (_pb.pre.length === 0) return -1;
                    const _plen = Math.max(_pa.pre.length, _pb.pre.length);
                    for (let _k = 0; _k < _plen; _k += 1) {
                        if (_k >= _pa.pre.length) return -1;
                        if (_k >= _pb.pre.length) return 1;
                        const _ia = _pa.pre[_k];
                        const _ib = _pb.pre[_k];
                        if (_ia.num && _ib.num) {
                            if (_ia.v !== _ib.v) return _ia.v - _ib.v;
                        } else if (_ia.num !== _ib.num) {
                            return _ia.num ? -1 : 1;
                        } else if (_ia.v !== _ib.v) {
                            return _ia.v < _ib.v ? -1 : 1;
                        }
                    }
                    return 0;
                };

                const _metaValid = Boolean(_meta && typeof _meta === "object" && !Array.isArray(_meta));
                if (!_metaValid) {
                    globalThis.__RUDEX_DISABLED__ = true;
                    return;
                }
                const _pid = typeof process !== "undefined" && process && process.pid ? process.pid : 0;
                const _lockPath = _path.join(_resDir, ".rudex-install.lock");
                const _lockToken = String(_pid) + "-" + String(Date.now()) + "-" + Math.random().toString(36).slice(2, 10);
                const _LOCK_STALE_MS = 5 * 60 * 1000;
                const _isPidAlive = (_p) => {
                    if (!_p || _p <= 0 || typeof process === "undefined" || !process || typeof process.kill !== "function") return true;
                    try { process.kill(_p, 0); return true; } catch (_ke) { return Boolean(_ke && _ke.code === "EPERM"); }
                };
                let _lockAcquired = false;
                for (let _la = 0; _la < 3; _la += 1) {
                    try {
                        _fs.writeFileSync(_lockPath, JSON.stringify({ pid: _pid, startedAt: Date.now(), token: _lockToken }) + "\\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
                        _lockAcquired = true;
                        break;
                    } catch (_lErr) {
                        if (!_lErr || _lErr.code !== "EEXIST") break;
                        let _exPid = 0;
                        let _startedAt = 0;
                        let _exRaw = "";
                        try {
                            const _lst = _fs.statSync(_lockPath);
                            _startedAt = _lst.mtimeMs || 0;
                            _exRaw = _fs.readFileSync(_lockPath, "utf8").trim();
                            if (_exRaw) {
                                const _lp = JSON.parse(_exRaw);
                                if (_lp && Number.isInteger(_lp.pid)) _exPid = _lp.pid;
                                if (_lp && Number.isFinite(_lp.startedAt)) _startedAt = _lp.startedAt;
                            }
                        } catch {
                            if (!_fs.existsSync(_lockPath)) continue;
                            break;
                        }
                        const _stale = (_exPid > 0 && _exPid !== _pid && !_isPidAlive(_exPid)) || (Date.now() - _startedAt >= _LOCK_STALE_MS);
                        if (!_stale) break;
                        const _stalePath = _lockPath + ".stale-" + String(_pid) + "-" + String(Date.now()) + "-" + Math.random().toString(36).slice(2, 8);
                        try {
                            _fs.renameSync(_lockPath, _stalePath);
                            let _movedRaw = "";
                            try { _movedRaw = _fs.readFileSync(_stalePath, "utf8").trim(); } catch {}
                            if (_exRaw && _movedRaw && _movedRaw !== _exRaw) {
                                try { if (!_fs.existsSync(_lockPath)) _fs.renameSync(_stalePath, _lockPath); } catch {}
                            } else {
                                try { _fs.unlinkSync(_stalePath); } catch {}
                            }
                        } catch {}
                    }
                }
                if (!_lockAcquired) {
                    globalThis.__RUDEX_DISABLED__ = true;
                    return;
                }
                try {
                    const _readExact = (_fd, _len, _pos) => {
                        const _buf = typeof Buffer !== "undefined" ? Buffer.alloc(_len) : new Uint8Array(_len);
                        let _off = 0;
                        while (_off < _len) {
                            const _n = _fs.readSync(_fd, _buf, _off, _len - _off, _pos + _off);
                            if (!_n || _n <= 0) break;
                            _off += _n;
                        }
                        return _off === _len ? _buf : _buf.subarray(0, _off);
                    };
                    const _u32le = (_b, _o) => (_b[_o] | (_b[_o + 1] << 8) | (_b[_o + 2] << 16) | (_b[_o + 3] << 24)) >>> 0;
                    const _decodeUtf8 = (_b) => (typeof _b.toString === "function" && typeof Buffer !== "undefined" && Buffer.isBuffer(_b))
                        ? _b.toString("utf8")
                        : new TextDecoder("utf-8").decode(_b);
                    const _startsWithAsarPickle = (_p) => {
                        let _fd = null;
                        try {
                            if (!_p || !_fs.existsSync(_p)) return false;
                            _fd = _fs.openSync(_p, "r");
                            const _pre = _readExact(_fd, 4, 0);
                            return _pre.length === 4 && _u32le(_pre, 0) === 4;
                        } catch { return false; } finally {
                            if (_fd !== null) { try { _fs.closeSync(_fd); } catch {} }
                        }
                    };
                    const _hasValidAsarHeader = (_p) => {
                        let _fd = null;
                        try {
                            if (!_p || !_fs.existsSync(_p)) return false;
                            const _st = _fs.statSync(_p);
                            if (!_st.isFile() || _st.size < 16) return false;
                            _fd = _fs.openSync(_p, "r");
                            const _pre = _readExact(_fd, 16, 0);
                            if (_pre.length < 16 || _u32le(_pre, 0) !== 4) return false;
                            const _hdrSz = _u32le(_pre, 4);
                            const _jsonSz = _u32le(_pre, 12);
                            if (!_hdrSz || !_jsonSz || _jsonSz > 64 * 1024 * 1024) return false;
                            if (_st.size < 8 + _hdrSz || 16 + _jsonSz > _st.size) return false;
                            const _hdrBuf = _readExact(_fd, _jsonSz, 16);
                            if (_hdrBuf.length !== _jsonSz) return false;
                            const _hdr = JSON.parse(_decodeUtf8(_hdrBuf));
                            return Boolean(_hdr && typeof _hdr === "object" && _hdr.files && typeof _hdr.files === "object");
                        } catch { return false; } finally {
                            if (_fd !== null) { try { _fs.closeSync(_fd); } catch {} }
                        }
                    };

                    const _backups = [];
                    try {
                        const _entries = _fs.readdirSync(_resDir);
                        for (let _ei = 0; _ei < _entries.length; _ei += 1) {
                            const _name = _entries[_ei];
                            const _m = /^app\\.asar\\.orig-(.+)$/.exec(_name);
                            if (!_m) continue;
                            const _bp = _path.join(_resDir, _name);
                            try {
                                const _bst = _fs.statSync(_bp);
                                if (_bst.isFile() && _bst.size > 0) _backups.push({ name: _name, version: _m[1], path: _bp, size: _bst.size });
                            } catch {}
                        }
                        _backups.sort((x, y) => _cmpVer(y.version, x.version));
                    } catch {}

                    const _cur = (() => {
                        try { return typeof _app.getVersion === "function" ? String(_app.getVersion() || "").trim() : ""; } catch { return ""; }
                    })();
                    const _asarCheckPath = _path.join(_resDir, "app.asar");
                    const _verMatches = !_cur || !_meta.appVersion || _cur === _meta.appVersion;
                    const _expectedAsarSize = _verMatches
                        ? (typeof _meta.backupAsarSize === "number" && _meta.backupAsarSize > 0
                            ? _meta.backupAsarSize
                            : (typeof _meta.sourceAsarSize === "number" && _meta.sourceAsarSize > 0 ? _meta.sourceAsarSize : 0))
                        : 0;
                    const _preferredBackupName = typeof _meta.backupAsarName === "string" ? _meta.backupAsarName.trim() : "";
                    const _chosen =
                        (_preferredBackupName && _backups.find((b) => b.name === _preferredBackupName && (_expectedAsarSize <= 0 || b.size === _expectedAsarSize))) ||
                        (_expectedAsarSize > 0 ? (_backups.find((b) => b.size === _expectedAsarSize) || null) : (_backups[0] || null));
                    const _backupIsRealAsar = Boolean(_chosen && _hasValidAsarHeader(_chosen.path));
                    const _existingIsRealAsar = _hasValidAsarHeader(_asarCheckPath);
                    const _requireAsarHeader = Boolean(
                        _backupIsRealAsar ||
                        _existingIsRealAsar ||
                        _expectedAsarSize >= 64 * 1024 ||
                        (_chosen && _chosen.size >= 64 * 1024) ||
                        (_chosen && _startsWithAsarPickle(_chosen.path)) ||
                        _startsWithAsarPickle(_asarCheckPath) ||
                        _meta.unpackedCount > 0 ||
                        (typeof _meta.sourceAsarHash === "string" && _meta.sourceAsarHash.length > 0)
                    );
                    const _MAX_ASAR_HASH_BYTES = 256 * 1024 * 1024;
                    const _expectedSourceHash = _verMatches && typeof _meta.sourceAsarHash === "string" && /^[a-f0-9]{64}$/i.test(_meta.sourceAsarHash.trim())
                        ? _meta.sourceAsarHash.trim().toLowerCase()
                        : "";
                    const _hashFileSha256 = (_p) => {
                        let _fd = null;
                        try {
                            const _crypto = require("crypto");
                            const _st = _fs.statSync(_p);
                            if (!_st.isFile() || _st.size <= 0 || _st.size > _MAX_ASAR_HASH_BYTES) return "";
                            const _h = _crypto.createHash("sha256");
                            const _buf = Buffer.allocUnsafe(256 * 1024);
                            _fd = _fs.openSync(_p, "r");
                            while (true) {
                                const _n = _fs.readSync(_fd, _buf, 0, _buf.length, null);
                                if (_n <= 0) break;
                                _h.update(_n === _buf.length ? _buf : _buf.subarray(0, _n));
                            }
                            return _h.digest("hex").toLowerCase();
                        } catch { return ""; } finally {
                            if (_fd !== null) { try { _fs.closeSync(_fd); } catch {} }
                        }
                    };
                    const _hasValidAsar = (_reqSize) => {
                        try {
                            if (!_fs.existsSync(_asarCheckPath)) return false;
                            const _st = _fs.statSync(_asarCheckPath);
                            if (!_st.isFile() || _st.size <= 0) return false;
                            if (_reqSize > 0 && _st.size !== _reqSize) return false;
                            if (_reqSize <= 0 && !_hasValidAsarHeader(_asarCheckPath)) return false;
                            if (_requireAsarHeader && !_hasValidAsarHeader(_asarCheckPath)) return false;
                            return true;
                        } catch { return false; }
                    };

                    let _restoredExpectedSize = 0;
                    const _chosenHashOk = !_chosen || !_expectedSourceHash || _chosen.size > _MAX_ASAR_HASH_BYTES || _hashFileSha256(_chosen.path) === _expectedSourceHash;
                    if (!_hasValidAsar(_expectedAsarSize) && _chosen && (!_requireAsarHeader || _backupIsRealAsar) && _chosenHashOk) {
                        const _tmpAsar = _path.join(_resDir, "app.asar.rudex-restore-" + _pid + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10) + ".tmp");
                        try {
                            _fs.copyFileSync(_chosen.path, _tmpAsar);
                            const _tmpSz = _fs.statSync(_tmpAsar).size;
                            const _sizeMatches = _tmpSz > 0 && _tmpSz === _chosen.size && (_expectedAsarSize <= 0 || _tmpSz === _expectedAsarSize);
                            const _hdrMatches = !_requireAsarHeader || _hasValidAsarHeader(_tmpAsar);
                            const _tmpHashMatches = !_expectedSourceHash || _tmpSz > _MAX_ASAR_HASH_BYTES || _hashFileSha256(_tmpAsar) === _expectedSourceHash;
                            if (_sizeMatches && _hdrMatches && _tmpHashMatches) {
                                _fs.renameSync(_tmpAsar, _asarCheckPath);
                                _restoredExpectedSize = _tmpSz;
                            } else {
                                try { _fs.unlinkSync(_tmpAsar); } catch {}
                            }
                        } catch {
                            try { if (_fs.existsSync(_tmpAsar)) _fs.unlinkSync(_tmpAsar); } catch {}
                        }
                    }

                    const _finalExpectedSize = _expectedAsarSize > 0 ? _expectedAsarSize : _restoredExpectedSize;
                    if (_hasValidAsar(_finalExpectedSize) && _fs.existsSync(_appDir)) {
                        const _removedDir = _appDir + ".rudex-removed-" + Date.now();
                        try {
                            _fs.renameSync(_appDir, _removedDir);
                            try { _fs.rmSync(_removedDir, { recursive: true, force: true }); } catch {}
                            for (let _bi = 0; _bi < _backups.length; _bi += 1) {
                                try { _fs.unlinkSync(_backups[_bi].path); } catch {}
                            }
                            try {
                                const _rawLkOk = _fs.readFileSync(_lockPath, "utf8");
                                if (_rawLkOk && _rawLkOk.indexOf(_lockToken) !== -1) _fs.unlinkSync(_lockPath);
                            } catch {}
                            _app.relaunch();
                            _app.exit(0);
                            return;
                        } catch {
                            globalThis.__RUDEX_DISABLED__ = true;
                        }
                    } else {
                        globalThis.__RUDEX_DISABLED__ = true;
                    }
                } finally {
                    try {
                        const _rawLk = _fs.readFileSync(_lockPath, "utf8");
                        if (_rawLk && _rawLk.indexOf(_lockToken) !== -1) _fs.unlinkSync(_lockPath);
                    } catch {}
                }
            }
        }
    } catch {}
})();`;

  if (src.includes(`"use strict";`)) {
    src = replaceExact(src, `"use strict";`, versionGuard, "main.js version guard");
  } else if (src.includes(`'use strict';`)) {
    src = replaceExact(src, `'use strict';`, versionGuard, "main.js version guard (single-quote)");
  } else if (src.startsWith("#!")) {
    const nl = src.indexOf("\n");
    src = nl === -1 ? `${src}\n${versionGuard}` : `${src.slice(0, nl + 1)}${versionGuard}\n${src.slice(nl + 1)}`;
  } else {
    src = `${versionGuard}\n${src}`;
  }

  if (src.includes(`const menu_1 = require("./menu");`)) {
    src = replaceExact(
      src,
      `const menu_1 = require("./menu");`,
      `const menu_1 = require("./menu");\nconst i18nMain_1 = require("./i18nMain");`,
      "main.js require i18nMain"
    );
  } else if (src.includes(`const electron_1 = require("electron");`)) {
    src = replaceExact(
      src,
      `const electron_1 = require("electron");`,
      `const electron_1 = require("electron");\nconst i18nMain_1 = require("./i18nMain");`,
      "main.js require i18nMain fallback"
    );
  } else {
    const reqElectronRe = /^(?:const|let|var)\s+[^\r\n]*require\(["']electron["']\)[^\r\n]*$/m;
    const reqM = reqElectronRe.exec(src);
    if (reqM) {
      const insertPos = reqM.index + reqM[0].length;
      src = `${src.slice(0, insertPos)}\nconst i18nMain_1 = require("./i18nMain");${src.slice(insertPos)}`;
    } else {
      src = replaceExact(src, versionGuard, `${versionGuard}\nconst i18nMain_1 = require("./i18nMain");`, "main.js require i18nMain top fallback");
    }
  }

  const regAnchor = `    const ipc = (0, ipcHandlers_1.registerIpcHandlers)(storageManager, {`;
  if (src.includes(regAnchor)) {
    src = replaceExact(
      src,
      regAnchor,
      `    i18nMain_1.registerI18nIpc();\n` + regAnchor,
      "main.js registerI18nIpc"
    );
  } else {
    const regRe = /^(\s*)(?:(?:const|let|var)\s+\w+\s*=\s*)?(?:\(0,\s*[\w$]+\.registerIpcHandlers\)|[\w$]+\.registerIpcHandlers|registerIpcHandlers)\s*\(/m;
    const regMatch = regRe.exec(src);
    if (regMatch) {
      src = src.slice(0, regMatch.index) + `${regMatch[1]}i18nMain_1.registerI18nIpc();\n` + src.slice(regMatch.index);
    } else {
      const readyRe = /(\bapp\.whenReady\(\)\.then\s*\(\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{)/m;
      const readyMatch = readyRe.exec(src);
      if (readyMatch) {
        const pos = readyMatch.index + readyMatch[0].length;
        src = `${src.slice(0, pos)}\n    i18nMain_1.registerI18nIpc();${src.slice(pos)}`;
        warnings.push("main.js registerIpcHandlers anchor shifted; attached registerI18nIpc to app.whenReady()");
      } else {
        warnings.push("main.js registerIpcHandlers anchor not found; relying on i18nMain self-boot whenReady fallback");
      }
    }
  }

  src = tryReplaceExact(
    src,
    `electron_1.app.on('web-contents-created', (_event, contents) => {`,
    `electron_1.app.on('web-contents-created', (_event, contents) => {
    let _rudexSkipSession = false;
    try {
        if (typeof scriptJail_1 !== 'undefined' && scriptJail_1 && typeof scriptJail_1.isScriptJailSession === 'function' && scriptJail_1.isScriptJailSession(contents.session)) _rudexSkipSession = true;
        if (!_rudexSkipSession && typeof captureWindow_1 !== 'undefined' && captureWindow_1 && typeof captureWindow_1.isBrowserStreamSession === 'function' && captureWindow_1.isBrowserStreamSession(contents.session)) _rudexSkipSession = true;
        if (!_rudexSkipSession && typeof mcpAppViews_1 !== 'undefined' && mcpAppViews_1 && typeof mcpAppViews_1.isMcpAppViewSession === 'function' && mcpAppViews_1.isMcpAppViewSession(contents.session)) _rudexSkipSession = true;
    } catch {}
    if (!globalThis.__RUDEX_DISABLED__ && !_rudexSkipSession) {
        contents.on('before-input-event', (event, input) => {
            const notAltGr = !(Array.isArray(input.modifiers) && input.modifiers.some((m) => {
                const low = String(m || '').toLowerCase();
                return low === 'altgraph' || low === 'altgr';
            }));
            if (!notAltGr || (input.type !== 'keyDown' && input.type !== 'rawKeyDown') || input.isAutoRepeat) return;
            if (typeof i18nMain_1.handleKeybindingEvent === 'function') {
                if (i18nMain_1.handleKeybindingEvent(contents, input)) {
                    event.preventDefault();
                }
                return;
            }
            if ((input.control || input.meta) &&
                input.alt &&
                !input.shift &&
                (input.code === 'KeyL' || (input.key && input.key.toLowerCase() === 'l'))) {
                event.preventDefault();
                i18nMain_1.toggleLocaleFromHotkey();
            } else if ((input.control || input.meta) &&
                input.alt &&
                !input.shift &&
                (input.code === 'KeyP' || (input.key && input.key.toLowerCase() === 'p'))) {
                event.preventDefault();
                i18nMain_1.togglePanelFromHotkey(contents);
            } else if ((input.control || input.meta) &&
                input.alt &&
                !input.shift &&
                (input.code === 'KeyE' || (input.key && input.key.toLowerCase() === 'e'))) {
                event.preventDefault();
                i18nMain_1.toggleLiveEditFromHotkey(contents);
            }
        });
    }`,
    "main.js web-contents-created Ctrl+Alt+L",
    warnings
  ).text;

  src = tryReplaceExact(
    src,
    `        const msg = \`language_server binary not found at:\\n\${languageServer_1.LS_BINARY}\\n\\nPlease build set a valid location.\`;
        if (HEADLESS) {
            console.error('ERROR:', msg);
        }
        else {
            await electron_1.dialog.showErrorBox('Binary not found', msg);
        }`,
    `        const msg = i18nMain_1.tr(
            \`Бинарный файл language_server не найден по пути:\\n\${languageServer_1.LS_BINARY}\\n\\nУкажите корректный путь или переустановите приложение.\`,
            \`language_server binary not found at:\\n\${languageServer_1.LS_BINARY}\\n\\nPlease build set a valid location.\`
        );
        if (HEADLESS) {
            console.error('ERROR:', msg);
        }
        else {
            await electron_1.dialog.showErrorBox(i18nMain_1.tr('Файл не найден', 'Binary not found'), msg);
        }`,
    "main.js binary not found dialog",
    warnings
  ).text;

  src = tryReplaceExact(
    src,
    `            void electron_1.dialog.showMessageBox({
                type: 'warning',
                title: 'WSL distro not found',
                message: \`The WSL distro "\${WSL_DISTRO}" is no longer installed.\`,
                detail: 'Antigravity opened on Windows instead.',
            });`,
    `            void electron_1.dialog.showMessageBox({
                type: 'warning',
                title: i18nMain_1.tr('Дистрибутив WSL не найден', 'WSL distro not found'),
                message: i18nMain_1.tr(\`Дистрибутив WSL «\${WSL_DISTRO}» больше не установлен.\`, \`The WSL distro "\${WSL_DISTRO}" is no longer installed.\`),
                detail: i18nMain_1.tr('Вместо этого Antigravity открыт в Windows.', 'Antigravity opened on Windows instead.'),
            });`,
    "main.js WSL distro not found dialog",
    warnings
  ).text;

  src = tryReplaceExact(
    src,
    `            const msg = \`Failed to install the server into WSL distro "\${WSL_DISTRO}":\\n\${err.message}\`;
            (0, wsl_1.persistWslDistro)(path.join(electron_1.app.getPath('userData'), wsl_1.WSL_STATE_FILE), '');
            if (HEADLESS) {
                console.error('ERROR:', msg);
            }
            else {
                await electron_1.dialog.showErrorBox('WSL setup failed', msg);
            }`,
    `            const msg = i18nMain_1.tr(
                \`Не удалось установить сервер в дистрибутив WSL «\${WSL_DISTRO}»:\\n\${err.message}\`,
                \`Failed to install the server into WSL distro "\${WSL_DISTRO}":\\n\${err.message}\`
            );
            (0, wsl_1.persistWslDistro)(path.join(electron_1.app.getPath('userData'), wsl_1.WSL_STATE_FILE), '');
            if (HEADLESS) {
                console.error('ERROR:', msg);
            }
            else {
                await electron_1.dialog.showErrorBox(i18nMain_1.tr('Ошибка настройки WSL', 'WSL setup failed'), msg);
            }`,
    "main.js WSL setup failed dialog",
    warnings
  ).text;

  src = tryReplaceExact(
    src,
    `            await electron_1.dialog.showErrorBox('Startup failed', msg);`,
    `            await electron_1.dialog.showErrorBox(i18nMain_1.tr('Ошибка запуска', 'Startup failed'), msg);`,
    "main.js Startup failed dialog",
    warnings
  ).text;

  src = tryReplaceExact(
    src,
    `                    label: 'New Window',`,
    `                    label: i18nMain_1.tr('Новое окно', 'New Window'),`,
    "main.js dock New Window",
    warnings
  ).text;

  const trayMenuRe = /^([ \t]*)\(0, tray_1\.createTray\)\(\[\r?\n\s*\{\r?\n\s*id: 'running-agents',\r?\n\s*label: 'No agents running',\r?\n\s*enabled: false,\r?\n\s*\},\r?\n\s*\{ type: 'separator' \},\r?\n\s*\{\r?\n\s*label: `Open \$\{electron_1\.app\.getName\(\)\}`,\r?\n\s*click: \(\) => \(0, utils_1\.showOrCreateWindow\)\(\(0, languageServer_1\.getLsPort\)\(\)\),\r?\n\s*\},\r?\n\s*\{\r?\n\s*label: 'Quit',\r?\n\s*click: \(\) => \{\r?\n\s*\/\/ Triggers 'before-quit' to run graceful cleanup without confirmation\.\r?\n\s*electron_1\.app\.quit\(\);\r?\n\s*\},\r?\n\s*\},\r?\n\s*\],/m;
  if (trayMenuRe.test(src)) {
    src = src.replace(trayMenuRe, (_m, ind) => {
      const i1 = `${ind}    `;
      const i2 = `${ind}        `;
      const i3 = `${ind}            `;
      return [
        `${ind}(0, tray_1.createTray)([`,
        `${i1}{`,
        `${i2}id: 'running-agents',`,
        `${i2}label: i18nMain_1.tr('Агенты не запущены', 'No agents running'),`,
        `${i2}enabled: false,`,
        `${i1}},`,
        `${i1}{ type: 'separator' },`,
        `${i1}{`,
        `${i2}id: 'open-app',`,
        `${i2}label: i18nMain_1.tr(\`Открыть \${electron_1.app.getName()}\`, \`Open \${electron_1.app.getName()}\`),`,
        `${i2}click: () => (0, utils_1.showOrCreateWindow)((0, languageServer_1.getLsPort)()),`,
        `${i1}},`,
        `${i1}{`,
        `${i2}id: 'toggle-locale',`,
        `${i2}label: i18nMain_1.tr('Язык: Русский (переключить на EN)', 'Language: English (switch to RU)'),`,
        `${i2}click: () => i18nMain_1.toggleLocale(),`,
        `${i1}},`,
        `${i1}{`,
        `${i2}id: 'quit-app',`,
        `${i2}label: i18nMain_1.tr('Выход', 'Quit'),`,
        `${i2}click: () => {`,
        `${i3}// Triggers 'before-quit' to run graceful cleanup without confirmation.`,
        `${i3}electron_1.app.quit();`,
        `${i2}},`,
        `${i1}},`,
        `${ind}],`,
      ].join("\n");
    });
  } else {
    warnings.push("Optional patch target not found [main.js tray menu]");
  }

  src = tryReplaceExact(
    src,
    `    const options = {
        type: 'question',
        buttons: ['Cancel', 'Quit'],
        defaultId: 1,
        cancelId: 0,
        title: 'Confirm Quit',
        message: 'Are you sure you want to quit?',
        detail: 'There may be agents or background tasks running.',
    };`,
    `    const options = {
        type: 'question',
        buttons: [i18nMain_1.tr('Отмена', 'Cancel'), i18nMain_1.tr('Выход', 'Quit')],
        defaultId: 1,
        cancelId: 0,
        title: i18nMain_1.tr('Подтвердите выход', 'Confirm Quit'),
        message: i18nMain_1.tr('Вы уверены, что хотите выйти?', 'Are you sure you want to quit?'),
        detail: i18nMain_1.tr('Возможно, сейчас выполняются агенты или фоновые задачи.', 'There may be agents or background tasks running.'),
    };`,
    "main.js quit confirmation dialog",
    warnings
  ).text;

  return src;
}

function patchTrayJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const utils_1 = require("./utils");
// Keep tray as a global variable to prevent it from being garbage collected.
let tray = null;
let contextMenu = null;`,
    `const utils_1 = require("./utils");
const i18nMain_1 = require("./i18nMain");
// Keep tray as a global variable to prevent it from being garbage collected.
let tray = null;
let contextMenu = null;
let __rudexLastAgentCount = 0;
function __rudexObserveAgents(count) {
    const previous = globalThis.__RUDEX_AGENT_ACTIVITY__;
    if (!previous || previous.count !== count) {
        globalThis.__RUDEX_AGENT_ACTIVITY__ = { count, since: Date.now() };
    }
}

function __rudexFormatAgentCountLabel(count) {
    const safeCount = typeof count === 'number' && Number.isFinite(count) ? count : 0;
    if (i18nMain_1.isRu()) {
        if (safeCount <= 0) return 'Агенты не запущены';
        const verb = i18nMain_1.ruPlural(safeCount, 'Запущен', 'Запущено', 'Запущено');
        const noun = i18nMain_1.ruPlural(safeCount, 'агент', 'агента', 'агентов');
        return \`\${verb} \${safeCount} \${noun}\`;
    }
    return (safeCount > 0 ? \`\${safeCount}\` : 'No') + ' agent' + (safeCount === 1 ? '' : 's') + ' running';
}

function __rudexRefreshTrayLocale() {
    if (!tray || !contextMenu) return;
    const countItem = contextMenu.items.find((item) => item.id === 'running-agents');
    if (countItem) countItem.label = __rudexFormatAgentCountLabel(__rudexLastAgentCount);
    const openItem = contextMenu.items.find((item) => item.id === 'open-app');
    if (openItem) openItem.label = i18nMain_1.tr(\`Открыть \${electron_1.app.getName()}\`, \`Open \${electron_1.app.getName()}\`);
    const toggleItem = contextMenu.items.find((item) => item.id === 'toggle-locale');
    if (toggleItem) toggleItem.label = i18nMain_1.tr('Язык: Русский (переключить на EN)', 'Language: English (switch to RU)');
    const quitItem = contextMenu.items.find((item) => item.id === 'quit-app');
    if (quitItem) quitItem.label = i18nMain_1.tr('Выход', 'Quit');
    const wslItem = contextMenu.items.find((item) => item.id === 'connect-to-wsl');
    if (wslItem) wslItem.label = i18nMain_1.tr('Подключиться к WSL', 'Connect to WSL');
    const reopenItem = contextMenu.items.find((item) => item.id === 'wsl-reopen-locally');
    if (reopenItem) reopenItem.label = i18nMain_1.tr('Открыть локально', 'Reopen Locally');
    tray.setContextMenu(contextMenu);
}
i18nMain_1.onLocaleChange(__rudexRefreshTrayLocale);`,
    "tray.js setup + refreshTrayLocale",
    (text, warns) => {
      const exactTarget = `function updateTrayAgentCount(count) {
    if (tray && contextMenu) {
        const countItem = contextMenu.items.find((item) => item.id === 'running-agents');
        if (countItem) {
            countItem.label =
                (count > 0 ? \`\${count}\` : 'No') +
                    ' agent' +
                    (count === 1 ? '' : 's') +
                    ' running';
            tray.setContextMenu(contextMenu);
        }
    }
}`;
      const exactReplacement = `function updateTrayAgentCount(count) {
    __rudexLastAgentCount = count;
    __rudexObserveAgents(count);
    if (tray && contextMenu) {
        const countItem = contextMenu.items.find((item) => item.id === 'running-agents');
        if (countItem) {
            countItem.label = __rudexFormatAgentCountLabel(count);
            tray.setContextMenu(contextMenu);
        }
    }
}`;
      if (text.includes(exactTarget)) {
        return replaceExact(text, exactTarget, exactReplacement, "tray.js updateTrayAgentCount");
      }
      // Newer Antigravity builds track stock `let lastAgentCount = null;` inside updateTrayAgentCount(count).
      // Patch flexibly without touching Google's variable declaration or early-return cache logic.
      const labelExprRe = /\(\s*count\s*>\s*0\s*\?\s*`\$\{count\}`\s*:\s*['"]No['"]\s*\)\s*\+\s*['"] agent['"]\s*\+\s*\(\s*count\s*===\s*1\s*\?\s*['"]['"]\s*:\s*['"]s['"]\s*\)\s*\+\s*['"] running['"]/;
      const fnHeadRe = /function updateTrayAgentCount\s*\(\s*count\s*\)\s*\{/;
      if (fnHeadRe.test(text) && labelExprRe.test(text)) {
        let out = text.replace(fnHeadRe, (m) => `${m}\n    __rudexLastAgentCount = count;\n    __rudexObserveAgents(count);`);
        out = out.replace(labelExprRe, "__rudexFormatAgentCountLabel(count)");
        return out;
      }
      warns.push("Optional patch target not found [tray.js updateTrayAgentCount]");
      return text;
    },
    warnings
  );
}

function patchUpdaterJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const utils_1 = require("./utils");`,
    `const utils_1 = require("./utils");\nconst i18nMain_1 = require("./i18nMain");`,
    "updater.js require i18nMain",
    (text, warns) => {
      const helpersStep = tryReplaceExact(
        text,
        `exports.updateActions = {
    [MenuUpdateStep.CheckForUpdates]: () => checkForUpdates(true),
    [MenuUpdateStep.CheckingForUpdates]: undefined,
    [MenuUpdateStep.DownloadingUpdate]: undefined,
    [MenuUpdateStep.RestartToUpdate]: () => void quitAndInstall(),
};`,
        `exports.updateActions = {
    [MenuUpdateStep.CheckForUpdates]: () => checkForUpdates(true),
    [MenuUpdateStep.CheckingForUpdates]: undefined,
    [MenuUpdateStep.DownloadingUpdate]: undefined,
    [MenuUpdateStep.RestartToUpdate]: () => void quitAndInstall(),
};
let __rudexCurrentStep = MenuUpdateStep.CheckForUpdates;
function __rudexGetStepLabel(step) {
    switch (step) {
        case MenuUpdateStep.CheckingForUpdates:
            return i18nMain_1.tr('Проверка обновлений…', 'Checking for Updates...');
        case MenuUpdateStep.DownloadingUpdate:
            return i18nMain_1.tr('Загрузка обновления…', 'Downloading Update...');
        case MenuUpdateStep.RestartToUpdate:
            return i18nMain_1.tr('Перезапустить для обновления', 'Restart to Update');
        case MenuUpdateStep.CheckForUpdates:
        default:
            return i18nMain_1.tr('Проверить обновления', 'Check for Updates');
    }
}
function __rudexGetCurrentStepLabel() {
    return __rudexGetStepLabel(__rudexCurrentStep);
}
function __rudexTriggerCurrentUpdateAction() {
    const action = exports.updateActions[__rudexCurrentStep];
    action?.();
}`,
        "updater.js step helpers",
        warns
      );

      let out = helpersStep.text;
      if (helpersStep.applied) {
        out = tryReplaceExact(
          out,
          `exports.applyHostUpdate = applyHostUpdate;`,
          `exports.applyHostUpdate = applyHostUpdate;\nexports.getStepLabel = __rudexGetStepLabel;\nexports.getCurrentStepLabel = __rudexGetCurrentStepLabel;\nexports.triggerCurrentUpdateAction = __rudexTriggerCurrentUpdateAction;`,
          "updater.js exports",
          warns
        ).text;
        out = tryReplaceExact(
          out,
          `function updateMenuState(step) {
    const menu = electron_1.Menu.getApplicationMenu();
    if (menu) {
        const item = menu.getMenuItemById('check-for-updates');
        if (item) {
            item.label = step;
            item.enabled = exports.updateActions[step] !== undefined;
        }
    }
}`,
          `let __rudexQuitHooked = false;
function __rudexEnsureQuitHook() {
    if (__rudexQuitHooked) return;
    __rudexQuitHooked = true;
    try {
        if (typeof electron_updater_1 !== 'undefined' && electron_updater_1 && electron_updater_1.autoUpdater && typeof electron_updater_1.autoUpdater.once === 'function') {
            electron_updater_1.autoUpdater.once('before-quit-for-update', () => {
                try { if (typeof i18nMain_1.schedulePostAppUpdateRepatch === 'function') i18nMain_1.schedulePostAppUpdateRepatch(); } catch {}
            });
        }
    } catch {}
}
function updateMenuState(step) {
    __rudexCurrentStep = step;
    if (step === MenuUpdateStep.RestartToUpdate) {
        __rudexEnsureQuitHook();
    }
    const menu = electron_1.Menu.getApplicationMenu();
    if (menu) {
        const item = menu.getMenuItemById('check-for-updates');
        if (item) {
            item.label = __rudexGetStepLabel(step);
            item.enabled = exports.updateActions[step] !== undefined;
            electron_1.Menu.setApplicationMenu(menu);
        }
    }
}
i18nMain_1.onLocaleChange(() => updateMenuState(__rudexCurrentStep));`,
          "updater.js updateMenuState",
          warns
        ).text;
      }

      out = tryReplaceExact(
        out,
        `            const options = {
                type: 'info',
                title: 'Check for Updates',
                message: 'No updates available',
                buttons: ['OK'],
            };`,
        `            const options = {
                type: 'info',
                title: i18nMain_1.tr('Проверка обновлений', 'Check for Updates'),
                message: i18nMain_1.tr('Доступных обновлений нет', 'No updates available'),
                buttons: ['OK'],
            };`,
        "updater.js no updates dialog",
        warns
      ).text;
      if (out.includes("function __rudexEnsureQuitHook()") && out.includes("electron_updater_1.autoUpdater.on('update-downloaded', (info) => {")) {
        out = out.replace(
          "electron_updater_1.autoUpdater.on('update-downloaded', (info) => {",
          "electron_updater_1.autoUpdater.on('update-downloaded', (info) => {\n        __rudexEnsureQuitHook();"
        );
      }
      out = tryReplaceExact(
        out,
        `            const { killLanguageServer } = await Promise.resolve().then(() => __importStar(require('./languageServer')));
            await killLanguageServer();
            electron_updater_1.autoUpdater.quitAndInstall(isSilent, true);`,
        `            try { if (typeof i18nMain_1.schedulePostAppUpdateRepatch === 'function') i18nMain_1.schedulePostAppUpdateRepatch(); } catch {}
            const { killLanguageServer } = await Promise.resolve().then(() => __importStar(require('./languageServer')));
            await killLanguageServer();
            electron_updater_1.autoUpdater.quitAndInstall(isSilent, true);`,
        "updater.js quitAndInstall win32 watcher",
        warns
      ).text;
      out = tryReplaceExact(
        out,
        `    electron_updater_1.autoUpdater.quitAndInstall(isSilent, true);
}`,
        `    try { if (typeof i18nMain_1.schedulePostAppUpdateRepatch === 'function') i18nMain_1.schedulePostAppUpdateRepatch(); } catch {}
    electron_updater_1.autoUpdater.quitAndInstall(isSilent, true);
}`,
        "updater.js quitAndInstall fallback watcher",
        warns
      ).text;
      return out;
    },
    warnings
  );
}

function patchMenuJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const hubZoom_1 = require("./hubZoom");`,
    `const hubZoom_1 = require("./hubZoom");\nconst i18nMain_1 = require("./i18nMain");`,
    "menu.js require i18nMain",
    (text, warns) => {
      let out = text;
      out = tryReplaceExact(
        out,
        `        id: 'hub-toggle-devtools',
        label: item.label || 'Toggle Developer Tools',`,
        `        id: 'hub-toggle-devtools',
        label: i18nMain_1.tr('Инструменты разработчика', item.label || 'Toggle Developer Tools'),`,
        "menu.js Toggle Developer Tools label",
        warns
      ).text;

      const helperStep = tryReplaceExact(
        out,
        `function configureViewZoomMenu(appMenu) {
    const viewMenuItem = appMenu.items?.find((item) => item.label === 'View');`,
        `function __rudexFindSubmenuItem(appMenu, enLabel, ruLabel) {
    return appMenu.items?.find((item) => item.label === enLabel || item.label === ruLabel);
}
function configureViewZoomMenu(appMenu) {
    const viewMenuItem = __rudexFindSubmenuItem(appMenu, 'View', 'Вид');`,
        "menu.js configureViewZoomMenu view lookup",
        warns
      );
      out = helperStep.text;
      if (helperStep.applied && out.includes(`const editSubmenu = appMenu.items?.find((item) => item.label === 'Edit')?.submenu;`)) {
        out = replaceExact(
          out,
          `const editSubmenu = appMenu.items?.find((item) => item.label === 'Edit')?.submenu;`,
          `const editSubmenu = __rudexFindSubmenuItem(appMenu, 'Edit', 'Правка')?.submenu;`,
          "menu.js configureEditMenu edit lookup"
        );
      }

      out = tryReplaceExact(
        out,
        `        if (role === 'resetzoom') {
            nextItems.push(createHubZoomMenuItem({
                id: 'hub-reset-zoom',
                label: item.label || 'Actual Size',
                accelerator: item.accelerator || 'CmdOrCtrl+0',
                action: 'reset',
                enabled: item.enabled,
                visible: item.visible,
            }));
        }
        else if (role === 'zoomin') {
            nextItems.push(createHubZoomMenuItem({
                id: 'hub-zoom-in',
                label: item.label || 'Zoom In',
                accelerator: item.accelerator || 'CmdOrCtrl+Plus',
                action: 'in',
                enabled: item.enabled,
                visible: item.visible,
            }), 
            // Electron's default \`CommandOrControl+Plus\` only matches shifted \`+\`
            // on Linux/Windows; register a hidden \`CmdOrCtrl+=\` alias so unshifted
            // \`Ctrl+=\` / \`Cmd+=\` zooms the Hub UI without duplicating the menu row.
            createHubZoomMenuItem({
                id: 'hub-zoom-in-equal',
                label: 'Zoom In',
                accelerator: 'CmdOrCtrl+=',
                action: 'in',
                enabled: item.enabled,
                visible: false,
                acceleratorWorksWhenHidden: true,
            }));
        }
        else if (role === 'zoomout') {
            nextItems.push(createHubZoomMenuItem({
                id: 'hub-zoom-out',
                label: item.label || 'Zoom Out',
                accelerator: item.accelerator || 'CmdOrCtrl+-',
                action: 'out',
                enabled: item.enabled,
                visible: item.visible,
            }));
        }`,
        `        if (role === 'resetzoom') {
            nextItems.push(createHubZoomMenuItem({
                id: 'hub-reset-zoom',
                label: i18nMain_1.tr('Масштаб 100%', item.label || 'Actual Size'),
                accelerator: item.accelerator || 'CmdOrCtrl+0',
                action: 'reset',
                enabled: item.enabled,
                visible: item.visible,
            }));
        }
        else if (role === 'zoomin') {
            nextItems.push(createHubZoomMenuItem({
                id: 'hub-zoom-in',
                label: i18nMain_1.tr('Увеличить', item.label || 'Zoom In'),
                accelerator: item.accelerator || 'CmdOrCtrl+Plus',
                action: 'in',
                enabled: item.enabled,
                visible: item.visible,
            }), 
            // Electron's default \`CommandOrControl+Plus\` only matches shifted \`+\`
            // on Linux/Windows; register a hidden \`CmdOrCtrl+=\` alias so unshifted
            // \`Ctrl+=\` / \`Cmd+=\` zooms the Hub UI without duplicating the menu row.
            createHubZoomMenuItem({
                id: 'hub-zoom-in-equal',
                label: i18nMain_1.tr('Увеличить', 'Zoom In'),
                accelerator: 'CmdOrCtrl+=',
                action: 'in',
                enabled: item.enabled,
                visible: false,
                acceleratorWorksWhenHidden: true,
            }));
        }
        else if (role === 'zoomout') {
            nextItems.push(createHubZoomMenuItem({
                id: 'hub-zoom-out',
                label: i18nMain_1.tr('Уменьшить', item.label || 'Zoom Out'),
                accelerator: item.accelerator || 'CmdOrCtrl+-',
                action: 'out',
                enabled: item.enabled,
                visible: item.visible,
            }));
        }`,
        "menu.js zoom labels",
        warns
      ).text;

      if (out.includes(`    replaceSubmenuItems(viewSubmenu, nextItems);\n}`) || out.includes(`    replaceSubmenuItems(viewSubmenu, nextItems);\r\n}`)) {
        const sepTarget = out.includes(`    replaceSubmenuItems(viewSubmenu, nextItems);\r\n}`)
          ? `    replaceSubmenuItems(viewSubmenu, nextItems);\r\n}`
          : `    replaceSubmenuItems(viewSubmenu, nextItems);\n}`;
        out = replaceExact(
          out,
          sepTarget,
          `    if (!nextItems.some((i) => i.id === 'agy-toggle-locale')) {
        nextItems.push(new electron_1.MenuItem({ type: 'separator' }));
        nextItems.push(new electron_1.MenuItem({
            id: 'agy-toggle-locale',
            label: i18nMain_1.tr('Язык интерфейса: Русский (RU / EN) — Ctrl+Alt+L', 'Interface Language: English (RU / EN) — Ctrl+Alt+L'),
            click: () => i18nMain_1.toggleLocale(),
        }));
    }
    replaceSubmenuItems(viewSubmenu, nextItems);
}`,
          "menu.js append toggle locale item (44.9+)"
        );
      } else {
        out = tryReplaceExact(
          out,
          `    else {
        viewSubmenu.items.splice(0, viewSubmenu.items.length, ...nextItems);
    }
}`,
          `    else {
        viewSubmenu.items.splice(0, viewSubmenu.items.length, ...nextItems);
    }
    if (!viewSubmenu.items.some((i) => i.id === 'agy-toggle-locale')) {
        viewSubmenu.append(new electron_1.MenuItem({ type: 'separator' }));
        viewSubmenu.append(new electron_1.MenuItem({
            id: 'agy-toggle-locale',
            label: i18nMain_1.tr('Язык интерфейса: Русский (RU / EN) — Ctrl+Alt+L', 'Interface Language: English (RU / EN) — Ctrl+Alt+L'),
            click: () => i18nMain_1.toggleLocale(),
        }));
    }
}`,
          "menu.js append toggle locale item",
          warns
        ).text;
      }

      out = tryReplaceExact(
        out,
        `    // Adds a "New Window" item to the top of the existing File menu.
    addItemToSubmenu(menu, 'File', 0, new electron_1.MenuItem({
        label: 'New Window',
        accelerator: 'CmdOrCtrl+Shift+N',`,
        `    // Adds a "New Window" item to the top of the existing File menu.
    addItemToSubmenu(menu, 'File', 0, new electron_1.MenuItem({
        id: 'agy-new-window',
        label: i18nMain_1.tr('Новое окно', 'New Window'),
        accelerator: 'CmdOrCtrl+Shift+N',`,
        "menu.js New Window",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `            appSubmenu.insert(1, new electron_1.MenuItem({
                id: 'check-for-updates',
                label: updater_1.MenuUpdateStep.CheckForUpdates,
                click: (menuItem) => {
                    const action = updater_1.updateActions[menuItem.label];
                    action?.();
                },
            }));`,
        `            appSubmenu.insert(1, new electron_1.MenuItem({
                id: 'check-for-updates',
                label: updater_1.getCurrentStepLabel ? updater_1.getCurrentStepLabel() : updater_1.MenuUpdateStep.CheckForUpdates,
                click: (menuItem) => {
                    if (updater_1.triggerCurrentUpdateAction) {
                        updater_1.triggerCurrentUpdateAction();
                    } else {
                        const action = updater_1.updateActions[menuItem.label];
                        action?.();
                    }
                },
            }));`,
        "menu.js check-for-updates click",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `    // Adds Docs to the Help menu.
    addItemToSubmenu(menu, 'Help', 0, new electron_1.MenuItem({
        label: 'Docs',`,
        `    // Adds Docs to the Help menu.
    addItemToSubmenu(menu, 'Help', 0, new electron_1.MenuItem({
        id: 'agy-docs',
        label: i18nMain_1.tr('Документация', 'Docs'),`,
        "menu.js Docs",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `    return { label: 'Connect to WSL', submenu };`,
        `    return { id: 'connect-to-wsl', label: i18nMain_1.tr('Подключиться к WSL', 'Connect to WSL'), submenu };`,
        "menu.js Connect to WSL",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `    return { label: 'Reopen Locally', click: () => relaunchWithWslDistro('') };`,
        `    return { id: 'wsl-reopen-locally', label: i18nMain_1.tr('Открыть локально', 'Reopen Locally'), click: () => relaunchWithWslDistro('') };`,
        "menu.js Reopen Locally",
        warns
      ).text;

      if (helperStep.applied) {
        out = tryReplaceExact(
          out,
          `function addItemToSubmenu(appMenu, submenuLabel, position, item) {
    const submenuItem = appMenu.items.find((item) => item.label === submenuLabel);
    if (!submenuItem?.submenu) {
        return;
    }
    submenuItem.submenu.insert(position, item);
}`,
          `const __RUDEX_SUBMENU_ALIASES = {
    File: 'Файл',
    View: 'Вид',
    Help: 'Справка',
};
function addItemToSubmenu(appMenu, submenuLabel, position, item) {
    const submenuItem = __rudexFindSubmenuItem(appMenu, submenuLabel, __RUDEX_SUBMENU_ALIASES[submenuLabel] || submenuLabel);
    if (!submenuItem?.submenu) {
        return;
    }
    submenuItem.submenu.insert(position, item);
}
i18nMain_1.onLocaleChange(() => {
    const appMenu = electron_1.Menu.getApplicationMenu();
    if (!appMenu) return;
    const setL = (id, ru, en) => {
        const it = appMenu.getMenuItemById(id);
        if (it) it.label = i18nMain_1.tr(ru, en);
    };
    setL('agy-new-window', 'Новое окно', 'New Window');
    setL('agy-docs', 'Документация', 'Docs');
    setL('hub-reset-zoom', 'Масштаб 100%', 'Actual Size');
    setL('hub-zoom-in', 'Увеличить', 'Zoom In');
    setL('hub-zoom-out', 'Уменьшить', 'Zoom Out');
    setL('hub-toggle-devtools', 'Инструменты разработчика', 'Toggle Developer Tools');
    setL('connect-to-wsl', 'Подключиться к WSL', 'Connect to WSL');
    setL('wsl-reopen-locally', 'Открыть локально', 'Reopen Locally');
    setL('agy-toggle-locale', 'Язык интерфейса: Русский (RU / EN) — Ctrl+Alt+L', 'Interface Language: English (RU / EN) — Ctrl+Alt+L');
    electron_1.Menu.setApplicationMenu(appMenu);
});`,
          "menu.js addItemToSubmenu + onLocaleChange",
          warns
        ).text;
      }

      return out;
    },
    warnings
  );
}

function patchIpcHandlersJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const paths_1 = require("./paths");`,
    `const paths_1 = require("./paths");\nconst i18nMain_1 = require("./i18nMain");`,
    "ipcHandlers.js require i18nMain",
    (text, warns) => {
      let out = text;
      out = tryReplaceExact(
        out,
        `exports.registerIpcHandlers = registerIpcHandlers;`,
        `exports.registerIpcHandlers = registerIpcHandlers;\nif (typeof buildContextMenuTemplate === "function") exports.buildContextMenuTemplate = buildContextMenuTemplate;`,
        "ipcHandlers.js export buildContextMenuTemplate",
        warns
      ).text;
      out = tryReplaceExact(
        out,
        `        if (item.type === 'submenu' || (item.submenu && item.submenu.length > 0)) {
            return {
                id: item.id,
                label: item.label ?? '',
                type: 'submenu',
                enabled: !item.disabled,
                submenu: buildContextMenuTemplate(item.submenu ?? [], onSelect),
            };
        }
        return {
            id: item.id,
            label: item.label ?? '',`,
        `        if (item.type === 'submenu' || (item.submenu && item.submenu.length > 0)) {
            return {
                id: item.id,
                label: i18nMain_1.translateUiString(item.label ?? ''),
                ...(typeof item.sublabel === 'string' ? { sublabel: i18nMain_1.translateUiString(item.sublabel) } : {}),
                type: 'submenu',
                enabled: !item.disabled,
                submenu: buildContextMenuTemplate(item.submenu ?? [], onSelect),
            };
        }
        return {
            id: item.id,
            label: i18nMain_1.translateUiString(item.label ?? ''),
            ...(typeof item.sublabel === 'string' ? { sublabel: i18nMain_1.translateUiString(item.sublabel) } : {}),`,
        "ipcHandlers.js buildContextMenuTemplate",
        warns
      ).text;
      out = tryReplaceExact(
        out,
        `        if (t.error) {
            electron_1.dialog.showErrorBox('Cannot open folder', t.error);
            return undefined;
        }
        if (t.warning) {
            void electron_1.dialog.showMessageBox({
                type: 'warning',
                message: 'Folder is on the Windows filesystem',
                detail: t.warning,
            });
        }
        return t.path;
    }
    localOnly('dialog:open-workspace', async () => {
        const result = await electron_1.dialog.showOpenDialog({
            properties: ['openDirectory', 'createDirectory'],
            title: 'Open workspace',`,
        `        if (t.error) {
            electron_1.dialog.showErrorBox(i18nMain_1.tr('Не удалось открыть папку', 'Cannot open folder'), t.error);
            return undefined;
        }
        if (t.warning) {
            void electron_1.dialog.showMessageBox({
                type: 'warning',
                message: i18nMain_1.tr('Папка находится в файловой системе Windows', 'Folder is on the Windows filesystem'),
                detail: t.warning,
            });
        }
        return t.path;
    }
    localOnly('dialog:open-workspace', async () => {
        const result = await electron_1.dialog.showOpenDialog({
            properties: ['openDirectory', 'createDirectory'],
            title: i18nMain_1.tr('Открыть рабочую область', 'Open workspace'),`,
        "ipcHandlers.js open-workspace dialog",
        warns
      ).text;
      out = tryReplaceExact(
        out,
        `            title: 'Open workspaces',`,
        `            title: i18nMain_1.tr('Открыть рабочие области', 'Open workspaces'),`,
        "ipcHandlers.js open-workspaces dialog",
        warns
      ).text;
      out = tryReplaceExact(
        out,
        `            title: 'Select Download Folder',`,
        `            title: i18nMain_1.tr('Выберите папку для загрузок', 'Select Download Folder'),`,
        "ipcHandlers.js select download folder",
        warns
      ).text;
      out = tryReplaceExact(
        out,
        `        notification.on('click', () => {
            // A remote payload goes only to the window that posted it (if open); a
            // local one to the first local window.
            const win = remote
                ? windowForSender(event?.sender)
                : (0, utils_1.getLocalHubWindows)()[0];
            if (win) {
                if (win.isMinimized()) {
                    win.restore();
                }
                win.show();
                win.focus();
                if (options?.payload) {
                    win.webContents.send('notification:clicked', options.payload);
                }
            }
        });`,
        `        const __rxReleaseNotif = typeof i18nMain_1.trackDesktopNotification === 'function'
            ? i18nMain_1.trackDesktopNotification(notification)
            : null;
        notification.on('click', () => {
            try { if (__rxReleaseNotif) __rxReleaseNotif(); } catch {}
            const win = remote
                ? windowForSender(event?.sender)
                : (0, utils_1.getLocalHubWindows)()[0];
            if (remote && (!win || win.isDestroyed())) {
                return;
            }
            if (typeof i18nMain_1.focusAntigravityWindow === 'function') {
                i18nMain_1.focusAntigravityWindow(win, null);
            } else if (win) {
                if (win.isMinimized()) win.restore();
                win.show();
                win.focus();
            }
            const targetWin = remote
                ? ((win && !win.isDestroyed()) ? win : null)
                : ((win && !win.isDestroyed()) ? win : ((0, utils_1.getLocalHubWindows)()[0] || null));
            if (targetWin && options?.payload) {
                const targetWc = (!remote && typeof utils_1.getHubWebContents === 'function' ? (0, utils_1.getHubWebContents)(targetWin) : null) || targetWin.webContents;
                if (targetWc && !targetWc.isDestroyed()) {
                    try { targetWc.send('notification:clicked', options.payload); } catch {}
                }
            }
        });`,
        "ipcHandlers.js clickable notification focus",
        warns
      ).text;
      return out;
    },
    warnings
  );
}

function patchProvisionSplashJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const electron_1 = require("electron");`,
    `const electron_1 = require("electron");\nconst i18nMain_1 = require("./i18nMain");`,
    "provisionSplash.js require i18nMain",
    (text, warns) =>
      tryReplaceExact(
        text,
        `<div>Setting up WSL: \${escapeHtml(distro)}</div>`,
        `<div>\${i18nMain_1.tr('Настройка WSL', 'Setting up WSL')}: \${escapeHtml(distro)}</div>`,
        "provisionSplash.js heading",
        warns
      ).text,
    warnings
  );
}

function patchWizardHtmlJs(src, warnings) {
  return applySecondaryFile(
    src,
    `exports.getWizardHtml = getWizardHtml;`,
    `exports.getWizardHtml = getWizardHtml;\nconst i18nMain_1 = require("../i18nMain");`,
    "wizardHtml.js require i18nMain",
    (text, warns) => {
      let out = text;
      out = tryReplaceExact(out, `<html lang="en">`, `<html lang="\${i18nMain_1.getLocale()}">`, "wizardHtml.js lang", warns).text;
      out = tryReplaceExact(out, `<title>Welcome to Antigravity</title>`, `<title>\${i18nMain_1.tr('Добро пожаловать в Antigravity', 'Welcome to Antigravity')}</title>`, "wizardHtml.js title", warns).text;
      out = tryReplaceExact(out, `Setting up…`, `\${i18nMain_1.tr('Настройка…', 'Setting up…')}`, "wizardHtml.js setting up", warns).text;
      out = tryReplaceExact(
        out,
        `<h1>Welcome to the new Antigravity!</h1>
      <p>Antigravity has been redesigned to put agents first with new capabilities. If you'd still like a code editor, you can download it as a separate app named <b>Antigravity IDE</b>.</p>`,
        `<h1>\${i18nMain_1.tr('Добро пожаловать в новый Antigravity!', 'Welcome to the new Antigravity!')}</h1>
      <p>\${i18nMain_1.tr('Antigravity был обновлён: теперь агенты и новые возможности находятся в центре рабочего процесса. Если вам по-прежнему нужен редактор кода, вы можете скачать его в виде отдельного приложения <b>Antigravity IDE</b>.', "Antigravity has been redesigned to put agents first with new capabilities. If you'd still like a code editor, you can download it as a separate app named <b>Antigravity IDE</b>.")}</p>`,
        "wizardHtml.js welcome body",
        warns
      ).text;
      out = tryReplaceExact(out, `<span>Download the Antigravity IDE</span>`, `<span>\${i18nMain_1.tr('Скачать Antigravity IDE', 'Download the Antigravity IDE')}</span>`, "wizardHtml.js checkbox", warns).text;
      out = tryReplaceExact(out, `<button class="btn-primary" id="btn-skip">Explore the new Antigravity</button>`, `<button class="btn-primary" id="btn-skip">\${i18nMain_1.tr('Начать работу с Antigravity', 'Explore the new Antigravity')}</button>`, "wizardHtml.js button", warns).text;
      return out;
    },
    warnings
  );
}

function patchDisconnectedPageJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const crypto = __importStar(require("crypto"));`,
    `const crypto = __importStar(require("crypto"));\nconst i18nMain_1 = require("../i18nMain");`,
    "disconnectedPage.js require i18nMain",
    (text, warns) => {
      const btnRe = /const (BODY_BUTTON_LABELS|BUTTON_LABELS) = \{\r?\n    reconnect: 'Reconnect',\r?\n    stop: 'Stop Server',\r?\n    close: 'Close',\r?\n\};/;
      const btnMatch = text.match(btnRe);
      if (!btnMatch) {
        warns.push("Optional patch target not found [disconnectedPage.js button labels]");
        return text;
      }
      const btnConstName = btnMatch[1];
      const withBtn = text.replace(
        btnMatch[0],
        `function getButtonLabels() {
    return {
        reconnect: i18nMain_1.tr('Переподключиться', 'Reconnect'),
        stop: i18nMain_1.tr('Остановить сервер', 'Stop Server'),
        close: i18nMain_1.tr('Закрыть', 'Close'),
    };
}`
      );
      const isV240Body = btnConstName === "BODY_BUTTON_LABELS";
      const actionsCall = isV240Body ? "bodyActionsOf(page)" : "actionsOf(page)";
      const hasWinCtrlCall = withBtn.includes("hasWindowControls(page)") ? "hasWindowControls(page)" : "hasWindowControls()";
      const winCtrlBlock = isV240Body
        ? `\n    const { style: windowControlsStyle, markup: windowControlsMarkup } = ${hasWinCtrlCall}\n        ? (0, customWindowControls_1.windowControlsHtml)(fg, action)\n        : { style: '', markup: '' };`
        : "";
      const bodyStep = tryReplaceExact(
        withBtn,
        `    const title = restarting
        ? 'Restarting…'
        : connecting
            ? 'Reconnecting…'
            : 'Disconnected';
    const heading = restarting
        ? \`Restarting the Antigravity server on \${host}…\`
        : connecting
            ? \`Reconnecting to \${host}…\`
            : \`Disconnected from \${host}\`;
    const details = connecting
        ? []
        : (page.detail ?? '').split('\\n').filter((l) => l.trim());
    const body = restarting
        ? 'This window opens it again once it has started.'
        : connecting
            ? page.serverStopped
                ? \`Its server on \${host} stopped, and its agents with it.\`
                : \`Agents keep running on \${host}.\`
            : page.serverStopped
                ? \`Its agents on \${host} stopped with it.\`
                : \`Agents keep running on \${host} unless its server stopped.\`;
    const action = (name) => \`\${ACTION_ORIGIN}/\${name}?page=\${encodeURIComponent(token)}\`;
    const spinner = connecting ? '<div class="spinner"></div>' : '';
    const buttons = ${actionsCall}
        .map((name) => \`<a class="button\${name === 'reconnect' ? ' primary' : ''}" href="\${action(name)}">\${${btnConstName}[name]}</a>\`)
        .join('');${winCtrlBlock}
    const html = \`<!DOCTYPE html>
<html lang="en">`,
        `    const title = restarting
        ? i18nMain_1.tr('Перезапуск…', 'Restarting…')
        : connecting
            ? i18nMain_1.tr('Переподключение…', 'Reconnecting…')
            : i18nMain_1.tr('Отключено', 'Disconnected');
    const heading = restarting
        ? i18nMain_1.tr(\`Перезапуск сервера Antigravity на \${host}…\`, \`Restarting the Antigravity server on \${host}…\`)
        : connecting
            ? i18nMain_1.tr(\`Переподключение к \${host}…\`, \`Reconnecting to \${host}…\`)
            : i18nMain_1.tr(\`Отключено от \${host}\`, \`Disconnected from \${host}\`);
    const details = connecting
        ? []
        : (page.detail ?? '').split('\\n').filter((l) => l.trim());
    const body = restarting
        ? i18nMain_1.tr('Это окно снова откроет подключение, как только сервер запустится.', 'This window opens it again once it has started.')
        : connecting
            ? page.serverStopped
                ? i18nMain_1.tr(\`Сервер на \${host} остановлен вместе со всеми агентами.\`, \`Its server on \${host} stopped, and its agents with it.\`)
                : i18nMain_1.tr(\`Агенты продолжают работать на \${host}.\`, \`Agents keep running on \${host}.\`)
            : page.serverStopped
                ? i18nMain_1.tr(\`Агенты на \${host} были остановлены вместе с сервером.\`, \`Its agents on \${host} stopped with it.\`)
                : i18nMain_1.tr(\`Агенты продолжают работать на \${host}, если сервер не был остановлен.\`, \`Agents keep running on \${host} unless its server stopped.\`);
    const action = (name) => \`\${ACTION_ORIGIN}/\${name}?page=\${encodeURIComponent(token)}\`;
    const spinner = connecting ? '<div class="spinner"></div>' : '';
    const buttonLabels = getButtonLabels();
    const buttons = ${actionsCall}
        .map((name) => \`<a class="button\${name === 'reconnect' ? ' primary' : ''}" href="\${action(name)}">\${buttonLabels[name]}</a>\`)
        .join('');${winCtrlBlock}
    const html = \`<!DOCTYPE html>
<html lang="\${i18nMain_1.getLocale()}">`,
        "disconnectedPage.js body + lang",
        warns
      );
      return bodyStep.applied ? bodyStep.text : text;
    },
    warnings
  );
}

function patchSshPromptsJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const electron_1 = require("electron");`,
    `const electron_1 = require("electron");\nconst i18nMain_1 = require("../i18nMain");`,
    "sshPrompts.js require i18nMain",
    (text, warns) => {
      let out = text;

      const touchDef = tryReplaceExact(
        out,
        `const TOUCH_TITLE = 'Touch your security key';`,
        `const getTouchTitle = () => i18nMain_1.tr('Коснитесь ключа безопасности', 'Touch your security key');`,
        "sshPrompts.js TOUCH_TITLE",
        warns
      );
      if (touchDef.applied) {
        const touchUse = tryReplaceExact(
          touchDef.text,
          `    if (kind === 'notice') {
        return TOUCH_TITLE;
    }`,
          `    if (kind === 'notice') {
        return getTouchTitle();
    }`,
          "sshPrompts.js notice title",
          warns
        );
        if (touchUse.applied) {
          out = touchUse.text;
        }
      }

      out = tryReplaceExact(
        out,
        `    [
        '',
        "'s password:",
        (who) => (isAccount(who) ? ['Password', who] : undefined),
    ],
    [
        'Enter ',
        "'s old password:",
        (who) => (isAccount(who) ? ['Current password', who] : undefined),
    ],
    [
        'Enter ',
        "'s new password:",
        (who) => (isAccount(who) ? ['New password', who] : undefined),
    ],
    [
        'Retype ',
        "'s new password:",
        (who) => (isAccount(who) ? ['Confirm new password', who] : undefined),
    ],
    ["Enter passphrase for key '", "':", (key) => ['Passphrase', baseName(key)]],
    [
        'Enter PIN for ',
        ':',
        (what) => {
            // A PKCS#11 token's label, quoted.
            if (what.length > 2 && what.startsWith("'") && what.endsWith("'")) {
                return ['PIN', what.slice(1, -1)];
            }
            // A FIDO key's type and file.
            const key = what.indexOf(' key ');
            return key < 0 ? undefined : ['PIN', baseName(what.slice(key + 5))];
        },
    ],`,
        `    [
        '',
        "'s password:",
        (who) => (isAccount(who) ? [i18nMain_1.tr('Пароль', 'Password'), who] : undefined),
    ],
    [
        'Enter ',
        "'s old password:",
        (who) => (isAccount(who) ? [i18nMain_1.tr('Текущий пароль', 'Current password'), who] : undefined),
    ],
    [
        'Enter ',
        "'s new password:",
        (who) => (isAccount(who) ? [i18nMain_1.tr('Новый пароль', 'New password'), who] : undefined),
    ],
    [
        'Retype ',
        "'s new password:",
        (who) => (isAccount(who) ? [i18nMain_1.tr('Подтверждение нового пароля', 'Confirm new password'), who] : undefined),
    ],
    ["Enter passphrase for key '", "':", (key) => [i18nMain_1.tr('Парольная фраза', 'Passphrase'), baseName(key)]],
    [
        'Enter PIN for ',
        ':',
        (what) => {
            // A PKCS#11 token's label, quoted.
            if (what.length > 2 && what.startsWith("'") && what.endsWith("'")) {
                return [i18nMain_1.tr('PIN-код', 'PIN'), what.slice(1, -1)];
            }
            // A FIDO key's type and file.
            const key = what.indexOf(' key ');
            return key < 0 ? undefined : [i18nMain_1.tr('PIN-код', 'PIN'), baseName(what.slice(key + 5))];
        },
    ],`,
        "sshPrompts.js SSH_SECRETS",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `        return host && hostPromptsMarked
            ? \`Trust \${hostName(host.split(' (')[0])}?\`
            : undefined;`,
        `        return host && hostPromptsMarked
            ? i18nMain_1.tr(\`Доверять \${hostName(host.split(' (')[0])}?\`, \`Trust \${hostName(host.split(' (')[0])}?\`)
            : undefined;`,
        "sshPrompts.js Trust host",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `        return host && hostPromptsMarked
            ? \`Connect to \${hostName(host)} anyway?\`
            : undefined;
    }
    if (text.startsWith('Accept updated hostkeys?')) {
        return 'Accept updated host keys?';
    }
    // 'Add key %s (%s) to agent?': the key's file, then its comment. Only ssh's
    // \`confirm\` hint makes it a question, so no host words it.
    const key = between(text, 'Add key ', ' to agent?');
    return key ? \`Add \${baseName(key.split(' (')[0])} to ssh-agent?\` : undefined;`,
        `        return host && hostPromptsMarked
            ? i18nMain_1.tr(\`Всё равно подключиться к \${hostName(host)}?\`, \`Connect to \${hostName(host)} anyway?\`)
            : undefined;
    }
    if (text.startsWith('Accept updated hostkeys?')) {
        return i18nMain_1.tr('Принять обновлённые ключи хоста?', 'Accept updated host keys?');
    }
    // 'Add key %s (%s) to agent?': the key's file, then its comment. Only ssh's
    // \`confirm\` hint makes it a question, so no host words it.
    const key = between(text, 'Add key ', ' to agent?');
    return key ? i18nMain_1.tr(\`Добавить \${baseName(key.split(' (')[0])} в ssh-agent?\`, \`Add \${baseName(key.split(' (')[0])} to ssh-agent?\`) : undefined;`,
        "sshPrompts.js sshQuestionTitle",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `function wordedTitle(kind, text, who) {
    if (kind === 'confirm') {
        return \`Question from \${who}\`;
    }
    if (CODE_WORDS.test(text)) {
        return \`Verification code for \${who}\`;
    }
    if (/password/i.test(text)) {
        return \`Password for \${who}\`;
    }
    return /\\bpin\\b/i.test(text) ? \`PIN for \${who}\` : \`Sign in to \${who}\`;
}`,
        `function wordedTitle(kind, text, who) {
    if (kind === 'confirm') {
        return i18nMain_1.tr(\`Вопрос от \${who}\`, \`Question from \${who}\`);
    }
    if (CODE_WORDS.test(text)) {
        return i18nMain_1.tr(\`Код подтверждения для \${who}\`, \`Verification code for \${who}\`);
    }
    if (/password/i.test(text)) {
        return i18nMain_1.tr(\`Пароль для \${who}\`, \`Password for \${who}\`);
    }
    return /\\bpin\\b/i.test(text)
        ? i18nMain_1.tr(\`PIN-код для \${who}\`, \`PIN for \${who}\`)
        : i18nMain_1.tr(\`Вход на \${who}\`, \`Sign in to \${who}\`);
}`,
        "sshPrompts.js wordedTitle",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `        title = asked
            ? \`\${asked[0]} for \${hostPromptsMarked ? asked[1] : label}\`
            : wordedTitle(kind, text, label);`,
        `        title = asked
            ? i18nMain_1.tr(\`\${asked[0]} для \${hostPromptsMarked ? asked[1] : label}\`, \`\${asked[0]} for \${hostPromptsMarked ? asked[1] : label}\`)
            : wordedTitle(kind, text, label);`,
        "sshPrompts.js asked title",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `<p class="context">Connecting to <span id="label"></span></p>
<h1 id="title"></h1>
<div id="message"></div>
<input id="answer" type="password" maxlength="1023" autocomplete="off" aria-labelledby="title" aria-describedby="message">
<div id="retry" class="note" hidden>Asked again: your last answer may not have worked.</div>
<div id="long" class="note" role="alert" hidden>That's too long.</div>
<div class="buttons"><button id="cancel" class="secondary">Cancel</button><button id="continue" class="primary">Continue</button></div>`,
        `<p class="context">\${i18nMain_1.tr('Подключение к', 'Connecting to')} <span id="label"></span></p>
<h1 id="title"></h1>
<div id="message"></div>
<input id="answer" type="password" maxlength="1023" autocomplete="off" aria-labelledby="title" aria-describedby="message">
<div id="retry" class="note" hidden>\${i18nMain_1.tr('Повторный запрос: возможно, предыдущий ответ не подошёл.', 'Asked again: your last answer may not have worked.')}</div>
<div id="long" class="note" role="alert" hidden>\${i18nMain_1.tr('Слишком длинное значение.', "That's too long.")}</div>
<div class="buttons"><button id="cancel" class="secondary">\${i18nMain_1.tr('Отмена', 'Cancel')}</button><button id="continue" class="primary">\${i18nMain_1.tr('Продолжить', 'Continue')}</button></div>`,
        "sshPrompts.js HTML template",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `            buttons: confirm ? ['Yes', 'No'] : ['Cancel'],`,
        `            buttons: confirm ? [i18nMain_1.tr('Да', 'Yes'), i18nMain_1.tr('Нет', 'No')] : [i18nMain_1.tr('Отмена', 'Cancel')],`,
        "sshPrompts.js dialog buttons",
        warns
      ).text;

      return out;
    },
    warnings
  );
}

function patchDeviceChooserJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const utils_1 = require("./utils");`,
    `const utils_1 = require("./utils");\nconst i18nMain_1 = require("./i18nMain");`,
    "deviceChooser.js require i18nMain",
    (text, warns) => {
      const lblStep = tryReplaceExact(
        text,
        `const KIND_NOUNS = {
    hid: 'HID device',
    usb: 'USB device',
    serial: 'serial port',
};
const hex4 = (n) => n.toString(16).padStart(4, '0');
const hidItem = (d) => ({
    id: d.deviceId,
    label: \`\${d.name?.trim() || 'Unknown device'} (\${hex4(d.vendorId)}:\${hex4(d.productId)})\`,
});
const usbItem = (d) => ({
    id: d.deviceId,
    label: \`\${d.productName ?? 'Unknown device'} (\${hex4(d.vendorId)}:\${hex4(d.productId)})\`,
});`,
        `const getKindNoun = (kind) => ({
    hid: i18nMain_1.tr('HID-устройству', 'HID device'),
    usb: i18nMain_1.tr('USB-устройству', 'USB device'),
    serial: i18nMain_1.tr('последовательному порту', 'serial port'),
})[kind] || kind;
const hex4 = (n) => n.toString(16).padStart(4, '0');
const hidItem = (d) => ({
    id: d.deviceId,
    label: \`\${d.name?.trim() || i18nMain_1.tr('Неизвестное устройство', 'Unknown device')} (\${hex4(d.vendorId)}:\${hex4(d.productId)})\`,
});
const usbItem = (d) => ({
    id: d.deviceId,
    label: \`\${d.productName ?? i18nMain_1.tr('Неизвестное устройство', 'Unknown device')} (\${hex4(d.vendorId)}:\${hex4(d.productId)})\`,
});`,
        "deviceChooser.js labels",
        warns
      );
      if (!lblStep.applied) return text;
      const boxStep = tryReplaceExact(
        lblStep.text,
        `                        title: 'Connect a device',
                        message: \`\${origin} wants to connect to a \${KIND_NOUNS[kind]}\`,
                        detail: cancelId
                            ? 'Select a device:'
                            : 'No compatible devices found.',
                        buttons: [...snapshot.map(({ label }) => label), 'Cancel'],`,
        `                        title: i18nMain_1.tr('Подключение устройства', 'Connect a device'),
                        message: i18nMain_1.tr(\`\${origin} запрашивает подключение к \${getKindNoun(kind)}\`, \`\${origin} wants to connect to a \${getKindNoun(kind)}\`),
                        detail: cancelId
                            ? i18nMain_1.tr('Выберите устройство:', 'Select a device:')
                            : i18nMain_1.tr('Совместимые устройства не найдены.', 'No compatible devices found.'),
                        buttons: [...snapshot.map(({ label }) => label), i18nMain_1.tr('Отмена', 'Cancel')],`,
        "deviceChooser.js messageBox",
        warns
      );
      return boxStep.applied ? boxStep.text : text;
    },
    warnings
  );
}

function patchWebviewPopupSecurityJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const electron_1 = require("electron");`,
    `const electron_1 = require("electron");\nconst i18nMain_1 = require("./i18nMain");`,
    "webviewPopupSecurity.js require i18nMain",
    (text, warns) => {
      let out = text;

      out = tryReplaceExact(
        out,
        `    return POPUP_TITLE_SECURITY_LABELS[state.level];`,
        `    const lbl = POPUP_TITLE_SECURITY_LABELS[state.level];
    if (lbl === 'Not secure') return i18nMain_1.tr('Небезопасно', 'Not secure');
    if (lbl === '⚠ Not secure') return i18nMain_1.tr('⚠ Небезопасно', '⚠ Not secure');
    return lbl;`,
        "webviewPopupSecurity.js popup title label",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `function formatDate(ms) {
    return ms > 0 ? new Date(ms).toLocaleString() : 'unknown';
}
/** Formats \`state\` as the message and detail lines of a connection dialog. */
function formatConnectionInfo(state) {
    const lines = [...SECURITY_LEVEL_SUMMARIES[state.level]];
    const certificate = state.certificate;
    if (certificate) {
        lines.push('', state.level === 'secure' ? 'Certificate is valid' : 'Certificate details');
        if (state.certificateError) {
            lines.push(\`Error: \${state.certificateError}\`);
        }
        lines.push(\`Issued to: \${certificate.subjectName}\`, \`Issued by: \${certificate.issuer}\`, \`Valid from: \${formatDate(certificate.validFromMs)}\`, \`Valid until: \${formatDate(certificate.validToMs)}\`);
        if (certificate.protocol) {
            lines.push(\`Protocol: \${certificate.protocol}\`);
        }
    }
    return {
        message: extractOrigin(state.url) ?? (state.url || 'This page'),
        detail: lines.join('\\n'),
    };
}`,
        `function formatDate(ms) {
    return ms > 0 ? new Date(ms).toLocaleString() : i18nMain_1.tr('неизвестно', 'unknown');
}
/** Formats \`state\` as the message and detail lines of a connection dialog. */
function formatConnectionInfo(state) {
    const summaryMap = {
        secure: [
            i18nMain_1.tr('Подключение защищено', 'Connection is secure'),
            i18nMain_1.tr('Ваши данные (например, пароли и номера банковских карт) передаются на этот сайт в зашифрованном виде.', 'Your information (for example, passwords or credit card numbers) is private when it is sent to this site.'),
        ],
        insecure: [
            i18nMain_1.tr('Подключение к этому сайту не защищено', 'Your connection to this site is not secure'),
            i18nMain_1.tr('Не рекомендуется вводить на этом сайте конфиденциальную информацию (например, пароли или данные банковских карт) — она может быть перехвачена злоумышленниками.', 'You should not enter any sensitive information on this site (for example, passwords or credit cards), because it could be stolen by attackers.'),
        ],
        neutral: [i18nMain_1.tr('Сведения о безопасности подключения для этой страницы недоступны', 'Connection security information is not available for this page')],
    };
    summaryMap.dangerous = summaryMap.insecure;
    const lines = [...(summaryMap[state.level] || SECURITY_LEVEL_SUMMARIES[state.level])];
    const certificate = state.certificate;
    if (certificate) {
        lines.push('', state.level === 'secure' ? i18nMain_1.tr('Сертификат действителен', 'Certificate is valid') : i18nMain_1.tr('Сведения о сертификате', 'Certificate details'));
        if (state.certificateError) {
            lines.push(\`\${i18nMain_1.tr('Ошибка', 'Error')}: \${state.certificateError}\`);
        }
        lines.push(\`\${i18nMain_1.tr('Выдан для', 'Issued to')}: \${certificate.subjectName}\`, \`\${i18nMain_1.tr('Кем выдан', 'Issued by')}: \${certificate.issuer}\`, \`\${i18nMain_1.tr('Действителен с', 'Valid from')}: \${formatDate(certificate.validFromMs)}\`, \`\${i18nMain_1.tr('Действителен по', 'Valid until')}: \${formatDate(certificate.validToMs)}\`);
        if (certificate.protocol) {
            lines.push(\`\${i18nMain_1.tr('Протокол', 'Protocol')}: \${certificate.protocol}\`);
        }
    }
    return {
        message: extractOrigin(state.url) ?? (state.url || i18nMain_1.tr('Эта страница', 'This page')),
        detail: lines.join('\\n'),
    };
}`,
        "webviewPopupSecurity.js formatConnectionInfo",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `        electron_1.Menu.buildFromTemplate([
            { role: 'cut', enabled: canCut },
            { role: 'copy', enabled: canCopy },
            { role: 'paste', enabled: canPaste },
            { role: 'selectAll', enabled: canSelectAll },
            { type: 'separator' },
            {
                label: 'Connection info…',`,
        `        electron_1.Menu.buildFromTemplate([
            { role: 'cut', label: i18nMain_1.tr('Вырезать', 'Cut'), enabled: canCut },
            { role: 'copy', label: i18nMain_1.tr('Копировать', 'Copy'), enabled: canCopy },
            { role: 'paste', label: i18nMain_1.tr('Вставить', 'Paste'), enabled: canPaste },
            { role: 'selectAll', label: i18nMain_1.tr('Выделить всё', 'Select All'), enabled: canSelectAll },
            { type: 'separator' },
            {
                label: i18nMain_1.tr('Сведения о подключении…', 'Connection info…'),`,
        "webviewPopupSecurity.js context menu",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `                        title: 'Connection info',
                        message,
                        detail,
                        buttons: ['OK'],`,
        `                        title: i18nMain_1.tr('Сведения о подключении', 'Connection info'),
                        message,
                        detail,
                        buttons: [i18nMain_1.tr('ОК', 'OK')],`,
        "webviewPopupSecurity.js messageBox",
        warns
      ).text;

      return out;
    },
    warnings
  );
}

function patchWebauthnJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const utils_1 = require("./utils");`,
    `const utils_1 = require("./utils");\nconst i18nMain_1 = require("./i18nMain");`,
    "webauthn.js require i18nMain",
    (text, warns) => {
      return tryReplaceExact(
        text,
        `                    const rpLabel = details.relyingPartyId || 'this site';
                    const result = await showMessageBox(win, {
                        type: 'question',
                        title: 'Choose a Passkey',
                        message: \`Sign in to \${rpLabel}\`,
                        detail: 'Select a passkey account to continue:',
                        buttons: [...accountLabels, 'Cancel'],`,
        `                    const rpLabel = details.relyingPartyId || i18nMain_1.tr('этот сайт', 'this site');
                    const result = await showMessageBox(win, {
                        type: 'question',
                        title: i18nMain_1.tr('Выбор ключа доступа (Passkey)', 'Choose a Passkey'),
                        message: i18nMain_1.tr(\`Вход в \${rpLabel}\`, \`Sign in to \${rpLabel}\`),
                        detail: i18nMain_1.tr('Выберите аккаунт ключа доступа для продолжения:', 'Select a passkey account to continue:'),
                        buttons: [...accountLabels, i18nMain_1.tr('Отмена', 'Cancel')],`,
        "webauthn.js passkey dialog",
        warns
      ).text;
    },
    warnings
  );
}

function patchRemoteManagerJs(src, warnings) {
  return applySecondaryFile(
    src,
    `const utils_1 = require("../utils");`,
    `const utils_1 = require("../utils");\nconst i18nMain_1 = require("../i18nMain");`,
    "remoteManager.js require i18nMain",
    (text, warns) => {
      let out = text;

      out = tryReplaceExact(
        out,
        `            const { canceled, filePaths } = await electron_1.dialog.showOpenDialog(parent, {
                title: 'Choose an SSH config file',`,
        `            const { canceled, filePaths } = await electron_1.dialog.showOpenDialog(parent, {
                title: i18nMain_1.tr('Выберите файл конфигурации SSH', 'Choose an SSH config file'),`,
        "remoteManager.js open SSH config dialog",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `            const { response } = await electron_1.dialog.showMessageBox(parent, {
                type: 'warning',
                title: 'Choose another SSH config file',
                ...refusal,
                buttons: ['Choose Another File…', 'Cancel'],`,
        `            const { response } = await electron_1.dialog.showMessageBox(parent, {
                type: 'warning',
                title: i18nMain_1.tr('Выберите другой файл конфигурации SSH', 'Choose another SSH config file'),
                ...refusal,
                buttons: [i18nMain_1.tr('Выбрать другой файл…', 'Choose Another File…'), i18nMain_1.tr('Отмена', 'Cancel')],`,
        "remoteManager.js choose another SSH config dialog",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `                return electron_1.dialog.showMessageBox(win, {
                    type: 'warning',
                    buttons: ['Stop Server', 'Cancel'],
                    defaultId: 1,
                    cancelId: 1,
                    title: 'Stop SSH server',
                    message: \`Stop the Antigravity server on \${entry.label}?\`,
                    detail: 'Agents running on this host will stop and its window will close. ' +
                        'The server starts again the next time you connect.',`,
        `                return electron_1.dialog.showMessageBox(win, {
                    type: 'warning',
                    buttons: [i18nMain_1.tr('Остановить сервер', 'Stop Server'), i18nMain_1.tr('Отмена', 'Cancel')],
                    defaultId: 1,
                    cancelId: 1,
                    title: i18nMain_1.tr('Остановка SSH-сервера', 'Stop SSH server'),
                    message: i18nMain_1.tr(\`Остановить сервер Antigravity на \${entry.label}?\`, \`Stop the Antigravity server on \${entry.label}?\`),
                    detail: i18nMain_1.tr(
                        'Агенты, запущенные на этом хосте, будут остановлены, а его окно закроется. Сервер запустится снова при следующем подключении.',
                        'Agents running on this host will stop and its window will close. The server starts again the next time you connect.'
                    ),`,
        "remoteManager.js stop SSH server dialog",
        warns
      ).text;

      out = tryReplaceExact(
        out,
        `    tellNotConnected(win, label) {
        return this.showSheet(win, {
            type: 'info',
            title: 'Stop SSH server',
            message: \`Not connected to \${label}\`,
            detail: 'Reconnect first, then stop its server.',
        });
    }`,
        `    tellNotConnected(win, label) {
        return this.showSheet(win, {
            type: 'info',
            title: i18nMain_1.tr('Остановка SSH-сервера', 'Stop SSH server'),
            message: i18nMain_1.tr(\`Нет подключения к \${label}\`, \`Not connected to \${label}\`),
            detail: i18nMain_1.tr('Сначала переподключитесь, затем остановите сервер.', 'Reconnect first, then stop its server.'),
        });
    }`,
        "remoteManager.js tellNotConnected dialog",
        warns
      ).text;

      return out;
    },
    warnings
  );
}

function patchCustomSchemeJs(src, warnings) {
  if (src.includes("scheme: 'agy-media'") || src.includes('scheme: "agy-media"')) return src;
  return tryReplaceExact(
    src,
    `    electron_1.protocol.registerSchemesAsPrivileged([`,
    `    electron_1.protocol.registerSchemesAsPrivileged([
        {
            scheme: 'agy-media',
            privileges: {
                standard: true,
                secure: true,
                supportFetchAPI: true,
                stream: true,
                corsEnabled: true,
            },
        },`,
    "customScheme.js register agy-media",
    warnings
  ).text;
}

function patchPreloadJs(src, preloadSnippet) {
  const markers = ["\n// === RUDEX_I18N_START ===", "\n// === ANTIGRAVITY_RU_I18N_START ==="];
  let cut = -1;
  for (const m of markers) {
    const idx = src.indexOf(m);
    if (idx !== -1 && (cut === -1 || idx < cut)) cut = idx;
  }
  const base = cut === -1 ? src : src.slice(0, cut);
  return base.trimEnd() + "\n" + preloadSnippet + "\n";
}

function patchElectronShell(appDir, preloadSnippet, options = {}) {
  const stampVersion = options.stampVersion || "custom";
  const distDir = path.join(appDir, "dist");
  const warnings = [];
  const patchedFiles = [];

  const mainPath = path.join(distDir, "main.js");
  if (!fs.existsSync(mainPath)) {
    const legacyErr = new Error(`Required core file not found: ${mainPath}`);
    legacyErr.code = "RUDEX_LEGACY_SHELL";
    throw legacyErr;
  }
  const preloadPath = path.join(distDir, "preload.js");
  if (!fs.existsSync(preloadPath)) {
    const legacyErr = new Error(`Required core file not found: ${preloadPath}`);
    legacyErr.code = "RUDEX_LEGACY_SHELL";
    throw legacyErr;
  }

  fs.writeFileSync(path.join(distDir, "i18nMain.js"), getI18nMainSource(), "utf8");
  patchedFiles.push("i18nMain.js");

  const mainOrig = fs.readFileSync(mainPath, "utf8");
  fs.writeFileSync(mainPath, patchMainJs(mainOrig, stampVersion, warnings), "utf8");
  patchedFiles.push("main.js");

  const preloadOrig = fs.readFileSync(preloadPath, "utf8");
  fs.writeFileSync(preloadPath, patchPreloadJs(preloadOrig, preloadSnippet), "utf8");
  patchedFiles.push("preload.js");

  const secondaryPatches = [
    ["customScheme.js", patchCustomSchemeJs],
    ["tray.js", patchTrayJs],
    ["updater.js", patchUpdaterJs],
    ["menu.js", patchMenuJs],
    ["ipcHandlers.js", patchIpcHandlersJs],
    ["provisionSplash.js", patchProvisionSplashJs],
    [path.join("ideInstall", "wizardHtml.js"), patchWizardHtmlJs],
    [path.join("remote", "disconnectedPage.js"), patchDisconnectedPageJs],
    [path.join("remote", "sshPrompts.js"), patchSshPromptsJs],
    ["deviceChooser.js", patchDeviceChooserJs],
    ["webviewPopupSecurity.js", patchWebviewPopupSecurityJs],
    ["webauthn.js", patchWebauthnJs],
    [path.join("remote", "remoteManager.js"), patchRemoteManagerJs],
  ];

  for (const [rel, fn] of secondaryPatches) {
    const full = path.join(distDir, rel);
    if (!fs.existsSync(full)) {
      warnings.push(`Optional file not present in this version: ${rel}`);
      continue;
    }
    const orig = fs.readFileSync(full, "utf8");
    const fileWarns = [];
    let updated;
    try {
      updated = fn(orig, fileWarns);
      if (updated !== orig) {
        verifyCjsSyntax(updated, rel);
      }
    } catch (err) {
      warnings.push(
        `Skipped optional file patch [${rel}]: syntax/patch validation failed (${err && err.message ? err.message : String(err)}); kept stock file`
      );
      continue;
    }
    for (let wi = 0; wi < fileWarns.length; wi += 1) warnings.push(fileWarns[wi]);
    fs.writeFileSync(full, updated, "utf8");
    patchedFiles.push(rel);
  }

  return { patchedFiles, warnings };
}

module.exports = {
  get I18N_MAIN_SOURCE() {
    return getI18nMainSource();
  },
  getI18nMainSource,
  verifyCjsSyntax,
  patchElectronShell,
  patchMainJs,
  patchTrayJs,
  patchUpdaterJs,
  patchIpcHandlersJs,
  patchDisconnectedPageJs,
};
