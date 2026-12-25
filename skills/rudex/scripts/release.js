#!/usr/bin/env node
"use strict";

process.noAsar = true;

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync, spawnSync } = require("child_process");
const { buildPluginReleaseArchive, REQUIRED_RELEASE_REL_PATHS } = require("./zip-builder.js");
const { buildPreloadSnippet, readPluginMeta } = require("./install.js");
const {
  computeFileSha256,
  verifyFileSha256,
  readZipEocdComment,
  readGitHeadMeta,
  extractZipPureNode,
  findPluginRootInDir,
  checkRemoteRelease,
} = require("./updater-core.js");

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

function resolveGhExecutable(env = process.env) {
  const candidates = [];
  if (process.platform === "win32") {
    const localApp = (env && env.LOCALAPPDATA) || path.join(os.homedir(), "AppData", "Local");
    const progFiles = (env && env.ProgramFiles) || "C:\\Program Files";
    candidates.push(
      path.join(localApp, "Programs", "gh", "bin", "gh.exe"),
      path.join(progFiles, "GitHub CLI", "gh.exe")
    );
  } else {
    candidates.push("/opt/homebrew/bin/gh", "/usr/local/bin/gh", "/usr/bin/gh");
  }
  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  const whichCmd = process.platform === "win32" ? "where.exe" : "which";
  const r = spawnSync(whichCmd, ["gh"], { encoding: "utf8", timeout: 3000, windowsHide: true });
  if (r && r.status === 0 && r.stdout && r.stdout.trim()) {
    return r.stdout.trim().split(/\r?\n/)[0].trim();
  }
  return "";
}

function verifyZipPosixExecBits(zipPath, mustBeExecSuffixes) {
  const buf = fs.readFileSync(zipPath);
  let eocdPos = -1;
  const minPos = Math.max(0, buf.length - 65560);
  for (let pos = buf.length - 22; pos >= minPos; pos -= 1) {
    if (buf[pos] === 0x50 && buf[pos + 1] === 0x4b && buf[pos + 2] === 0x05 && buf[pos + 3] === 0x06) {
      const cLen = buf.readUInt16LE(pos + 20);
      if (pos + 22 + cLen === buf.length) {
        eocdPos = pos;
        break;
      }
    }
  }
  if (eocdPos === -1) throw new Error("ZIP EOCD not found while verifying Unix execute bits");
  const totalEntries = buf.readUInt16LE(eocdPos + 10);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);
  const modes = new Map();
  let off = cdOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const extAttrs = buf.readUInt32LE(off + 38);
    const name = buf.subarray(off + 46, off + 46 + nameLen).toString("utf8");
    modes.set(name, (extAttrs >>> 16) & 0o177777);
    off += 46 + nameLen + extraLen + commentLen;
  }
  for (const suffix of mustBeExecSuffixes) {
    let matched = false;
    for (const [name, mode] of modes.entries()) {
      if (name === suffix || name.endsWith(`/${suffix}`)) {
        matched = true;
        if ((mode & 0o111) === 0) {
          throw new Error(`Release ZIP entry missing Unix +x bit: ${name} (mode=${mode.toString(8)})`);
        }
      }
    }
    if (!matched) {
      throw new Error(`Release ZIP missing expected executable entry: ${suffix}`);
    }
  }
}

function validateReleaseReadiness(repoRoot = REPO_ROOT, opts = {}) {
  const errors = [];
  const pkgPath = path.join(repoRoot, "plugin.json");
  if (!fs.existsSync(pkgPath)) {
    return { ok: false, version: "", errors: ["plugin.json not found"] };
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const version = String((pkg && pkg.version) || "").trim();
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    errors.push(`Invalid semver in plugin.json: "${version}"`);
  }

  const readmePath = path.join(repoRoot, "README.md");
  if (fs.existsSync(readmePath)) {
    const readme = fs.readFileSync(readmePath, "utf8");
    if (!readme.includes(`version-${version}-`)) {
      errors.push(`README.md badge does not match version ${version}`);
    }
    if (!readme.includes(`## What's New in v${version}`) && !readme.includes(`## Что нового в v${version}`)) {
      errors.push(`README.md is missing changelog section "## What's New in v${version}" (or "## Что нового в v${version}")`);
    }
  } else {
    errors.push("README.md not found");
  }

  const readmeEnPath = path.join(repoRoot, "README.en.md");
  if (fs.existsSync(readmeEnPath)) {
    const readmeEn = fs.readFileSync(readmeEnPath, "utf8");
    if (!readmeEn.includes(`version-${version}-`)) {
      errors.push(`README.en.md badge does not match version ${version}`);
    }
    if (!readmeEn.includes(`## What's New in v${version}`)) {
      errors.push(`README.en.md is missing changelog section "## What's New in v${version}"`);
    }
  }

  const hooksPath = path.join(repoRoot, "hooks.json");
  if (fs.existsSync(hooksPath)) {
    const hooks = JSON.parse(fs.readFileSync(hooksPath, "utf8"));
    const grp = hooks && hooks["rudex-studio"];
    if (!grp) {
      errors.push("hooks.json missing rudex-studio group");
    } else if (grp.PreToolUse || grp.PostInvocation) {
      errors.push("Stock hooks.json must NOT contain PreToolUse or PostInvocation");
    }
  } else {
    errors.push("hooks.json not found");
  }

  const posixScripts = [
    "install.sh",
    "uninstall.sh",
    "skills/rudex/scripts/hook-runner.sh",
    "skills/rudex/pc-engine/pc-runner.sh",
    "skills/rudex/ssh-engine/ssh-runner.sh",
    "skills/rudex/phone-engine/phone-runner.sh",
  ];
  for (const rel of posixScripts) {
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
    if (raw.includes("\r")) {
      errors.push(`POSIX script contains Windows CR/CRLF line endings: ${rel}`);
    }
  }

  const winScripts = [
    "install.ps1",
    "Install-Rudex.cmd",
    "Uninstall-Rudex.cmd",
    "skills/rudex/scripts/hook-runner.cmd",
    "skills/rudex/ssh-engine/ssh-runner.cmd",
    "skills/rudex/phone-engine/phone-runner.cmd",
    "skills/rudex/pc-engine/src/build.ps1",
  ];
  for (const rel of winScripts) {
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
    if (/(?<!\r)\n/.test(raw)) {
      errors.push(`Windows script contains bare LF (non-CRLF) line endings: ${rel}`);
    }
  }

  const versionedScripts = [
    "install.ps1",
    "install.sh",
    "uninstall.sh",
    "Install-Rudex.cmd",
    "Uninstall-Rudex.cmd",
  ];
  for (const rel of versionedScripts) {
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing versioned script: ${rel}`);
      continue;
    }
    const raw = fs.readFileSync(full, "utf8");
    if (version && !raw.includes(`Rudex v${version}`)) {
      errors.push(`${rel} banner does not match Rudex v${version}`);
    }
  }

  // Validate remaining 5 version-synced files listed in .agent/rules/release.md (12 total with plugin.json, README.md & 5 wrappers)
  const versionedCodeChecks = [
    {
      rel: "skills/rudex/resources/studio-panel.js",
      test: (raw, ver) => raw.includes(`version: "${ver}"`) && raw.includes(`|| "${ver}"`),
      desc: `fallback version "${version}"`,
    },
    {
      rel: "skills/rudex/scripts/i18n-main.js",
      test: (raw, ver) => raw.includes(`pluginJson.version || "${ver}"`),
      desc: `pluginJson.version || "${version}"`,
    },
    {
      rel: "skills/rudex/scripts/install.js",
      test: (raw, ver) => raw.includes(`pkg.version || "${ver}"`) && raw.includes(`pkgVer = "${ver}"`),
      desc: `pkg.version || "${version}" and pkgVer = "${version}"`,
    },
    {
      rel: "skills/rudex/scripts/zip-builder.js",
      test: (raw, ver) => raw.includes(`pluginVersion = "${ver}"`),
      desc: `pluginVersion = "${version}"`,
    },
    {
      rel: "tests/rudex.test.js",
      test: (raw, ver) => raw.includes(`assert.equal(pkg.version, "${ver}"`),
      desc: `assert.equal(pkg.version, "${version}")`,
    },
  ];
  for (const chk of versionedCodeChecks) {
    const full = path.join(repoRoot, chk.rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing versioned file from release checklist: ${chk.rel}`);
      continue;
    }
    if (version) {
      const raw = fs.readFileSync(full, "utf8");
      if (!chk.test(raw, version)) {
        errors.push(`${chk.rel} does not match ${chk.desc}`);
      }
    }
  }

  // Verify all required core runtime files exist before packing
  if (Array.isArray(REQUIRED_RELEASE_REL_PATHS)) {
    for (const reqRel of REQUIRED_RELEASE_REL_PATHS) {
      const full = path.join(repoRoot, reqRel);
      if (!fs.existsSync(full)) {
        errors.push(`Missing required core release file: ${reqRel}`);
      }
    }
  }

  // Verify compiled Windows rudex-pc.exe is at least as fresh as all pc-engine/src/*.cs sources
  if (!opts || !opts.skipExeMtimeCheck) {
    const exePath = path.join(repoRoot, "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe");
    const srcDir = path.join(repoRoot, "skills", "rudex", "pc-engine", "src");
    if (!fs.existsSync(exePath)) {
      errors.push("Missing compiled binary: skills/rudex/pc-engine/bin/rudex-pc.exe");
    } else if (fs.existsSync(srcDir)) {
      const exeMtimeMs = fs.statSync(exePath).mtimeMs;
      const staleSources = [];
      const scanCsDir = (dir, relPrefix) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          if (ent.name === "bin" || ent.name === "obj") continue;
          const fullPath = path.join(dir, ent.name);
          const relPath = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
          if (ent.isDirectory()) {
            scanCsDir(fullPath, relPath);
          } else if (ent.isFile() && /\.cs$/i.test(ent.name)) {
            const csMtimeMs = fs.statSync(fullPath).mtimeMs;
            if (csMtimeMs > exeMtimeMs) {
              staleSources.push(relPath);
            }
          }
        }
      };
      scanCsDir(srcDir, "");
      if (staleSources.length > 0) {
        errors.push(
          `skills/rudex/pc-engine/bin/rudex-pc.exe is older than C# source(s): ${staleSources.sort().join(", ")}. Rebuild via skills/rudex/pc-engine/src/build.ps1.`
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    version,
    tagName: `v${version}`,
    errors,
  };
}

function extractChangelogNotes(repoRoot, version) {
  const readmePath = path.join(repoRoot, "README.md");
  if (!fs.existsSync(readmePath)) return `Rudex v${version}`;
  const text = fs.readFileSync(readmePath, "utf8");
  const headers = [`## What's New in v${version}`, `## Что нового в v${version}`];
  const header = headers.find((h) => text.includes(h));
  if (!header) return `Rudex v${version}`;
  const idx = text.indexOf(header);
  const rest = text.slice(idx + header.length);
  const nextSec = rest.search(/\r?\n---\r?\n|\r?\n##\s+|\r?\n<details>/i);
  const body = (nextSec === -1 ? rest : rest.slice(0, nextSec)).trim();
  return body || `Rudex v${version}`;
}

async function buildAndVerifyReleaseArtifacts(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || REPO_ROOT);
  const readiness = validateReleaseReadiness(repoRoot, {
    skipExeMtimeCheck: Boolean(options.skipExeMtimeCheck),
  });
  if (!readiness.ok) {
    throw new Error(`Release readiness check failed:\n- ${readiness.errors.join("\n- ")}`);
  }

  const gitMeta = readGitHeadMeta(repoRoot);
  const commitSha = options.commitSha || gitMeta.commitSha || "";
  const createdTempOut = !options.outDir;
  const outDir = options.outDir
    ? path.resolve(options.outDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), `rudex-release-${readiness.version}-`));
  try {
    fs.mkdirSync(outDir, { recursive: true });

    const zipName = `rudex-v${readiness.version}.zip`;
    const zipPath = path.join(outDir, zipName);
    const sumsPath = path.join(outDir, "SHA256SUMS.txt");

    const built = await buildPluginReleaseArchive({
      repoRoot,
      outPath: zipPath,
      commitSha,
      includeDevFiles: Boolean(options.includeDevFiles === true),
    });

    const sha256 = computeFileSha256(zipPath);
    const sumsContent = [
      `# Rudex v${readiness.version} release checksums`,
      commitSha ? `# Commit: ${commitSha}` : "",
      `${sha256}  ${zipName}`,
      "",
    ].filter(Boolean).join("\n") + "\n";
    fs.writeFileSync(sumsPath, sumsContent, "utf8");

    const checkVer = verifyFileSha256(zipPath, sha256);
    if (!checkVer.ok) {
      throw new Error(`SHA-256 self-verification failed for ${zipPath}`);
    }
    if (commitSha) {
      const eocd = readZipEocdComment(zipPath);
      if (eocd !== commitSha.toLowerCase()) {
        throw new Error(`ZIP EOCD comment mismatch: expected ${commitSha}, got ${eocd}`);
      }
    }

    // Verify Unix +x bits in Central Directory for POSIX scripts & CLI runners
    verifyZipPosixExecBits(zipPath, [
      "install.sh",
      "uninstall.sh",
      "skills/rudex/scripts/hook-runner.sh",
      "skills/rudex/pc-engine/pc-runner.sh",
      "skills/rudex/ssh-engine/ssh-runner.sh",
      "skills/rudex/phone-engine/phone-runner.sh",
      "skills/rudex/scripts/install.js",
      "skills/rudex/scripts/uninstall.js",
      "skills/rudex/scripts/rudex-hook.js",
      "skills/rudex/scripts/chrome-devtools-launcher.mjs",
      "skills/rudex/pc-engine/rudex-pc-unix.js",
      "skills/rudex/ssh-engine/rudex-ssh.js",
      "skills/rudex/phone-engine/rudex-phone.js",
      "skills/rudex-pc/scripts/rudex-motion.js",
      "skills/rudex-edit/scripts/rudex-edit-cli.js",
      "skills/rudex-edit/scripts/nb3-layers.js",
      "skills/rudex-edit/scripts/prepare-s8.js",
    ]);

    // Extract into temp dir and verify plugin structure, preload bundle assembly, + strict LF (.sh) / CRLF (.cmd, .ps1)
    const verifyExtractDir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-rel-verify-"));
    try {
      extractZipPureNode(zipPath, verifyExtractDir);
      const found = findPluginRootInDir(verifyExtractDir);
      if (!found || !found.pluginJson || found.pluginJson.version !== readiness.version) {
        throw new Error(`Extracted release archive failed findPluginRootInDir check`);
      }
      const extractedResDir = path.join(found.sourceDir, "skills", "rudex", "resources");
      const extractedManifest = path.join(found.sourceDir, "plugin.json");
      buildPreloadSnippet(extractedResDir, readPluginMeta(extractedResDir, extractedManifest));
      for (const shRel of [
        "install.sh",
        "uninstall.sh",
        path.join("skills", "rudex", "scripts", "hook-runner.sh"),
        path.join("skills", "rudex", "pc-engine", "pc-runner.sh"),
        path.join("skills", "rudex", "ssh-engine", "ssh-runner.sh"),
        path.join("skills", "rudex", "phone-engine", "phone-runner.sh"),
      ]) {
        const shFull = path.join(found.sourceDir, shRel);
        if (fs.existsSync(shFull) && fs.readFileSync(shFull, "utf8").includes("\r")) {
          throw new Error(`Extracted ${shRel} contains CR/CRLF inside release ZIP`);
        }
      }
      for (const winRel of [
        "install.ps1",
        "Install-Rudex.cmd",
        "Uninstall-Rudex.cmd",
        path.join("skills", "rudex", "scripts", "hook-runner.cmd"),
        path.join("skills", "rudex", "ssh-engine", "ssh-runner.cmd"),
        path.join("skills", "rudex", "phone-engine", "phone-runner.cmd"),
        path.join("skills", "rudex", "pc-engine", "src", "build.ps1"),
      ]) {
        const winFull = path.join(found.sourceDir, winRel);
        if (fs.existsSync(winFull) && /(?<!\r)\n/.test(fs.readFileSync(winFull, "utf8"))) {
          throw new Error(`Extracted ${winRel} contains bare LF inside release ZIP`);
        }
      }
    } finally {
      try { fs.rmSync(verifyExtractDir, { recursive: true, force: true }); } catch (_e) {}
    }

    const changelogBody = extractChangelogNotes(repoRoot, readiness.version);
    const releaseNotes = [
      `## What's New in Rudex ${readiness.tagName}`,
      "",
      changelogBody,
      "",
      commitSha ? `Commit: \`${commitSha}\`` : "",
      `SHA-256 (\`${zipName}\`): \`${sha256}\``,
    ].filter((ln, i, arr) => !(ln === "" && arr[i - 1] === "")).join("\n").trim() + "\n";

    const notesPath = path.join(outDir, "RELEASE_NOTES.md");
    fs.writeFileSync(notesPath, releaseNotes, "utf8");

    return {
      ok: true,
      version: readiness.version,
      tagName: readiness.tagName,
      commitSha,
      outDir,
      zipName,
      zipPath,
      sizeBytes: built.sizeBytes,
      entryCount: built.entryCount,
      sumsPath,
      sha256,
      notesPath,
      releaseNotes,
    };
  } catch (err) {
    if (createdTempOut) {
      try { fs.rmSync(outDir, { recursive: true, force: true }); } catch (_e) {}
    }
    throw err;
  }
}

async function runCli() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const isCheckOnly = args.has("--check");
  const isDryRun = args.has("--dry-run");
  const skipTests = args.has("--skip-tests");

  const readiness = validateReleaseReadiness(REPO_ROOT);
  if (!readiness.ok) {
    console.error("STATUS=READINESS_FAILED");
    for (const e of readiness.errors) console.error(`- ${e}`);
    process.exit(1);
  }
  console.log(`READINESS=OK (v${readiness.version})`);
  if (isCheckOnly) {
    return;
  }

  // Fail fast BEFORE running the test suite or pushing anything when publishing a real release
  let ghBin = "";
  let headSha = "";
  if (!isDryRun) {
    const activeBranch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
    }).trim();
    if (activeBranch !== "main") {
      throw new Error(`Release must be published from 'main' branch (current: '${activeBranch}').`);
    }
    const dirty = execFileSync("git", ["status", "--porcelain"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
    }).trim();
    if (dirty) {
      throw new Error(`Git working tree has uncommitted changes. Commit first:\n${dirty}`);
    }
    ghBin = resolveGhExecutable();
    if (!ghBin) {
      throw new Error("GitHub CLI (gh) not found. Install gh and run `gh auth login`.");
    }
    const authRes = spawnSync(ghBin, ["auth", "status"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
    });
    if (!authRes || authRes.status !== 0) {
      const authMsg = String((authRes && (authRes.stderr || authRes.stdout)) || "").trim();
      throw new Error(`GitHub CLI is not authenticated (run 'gh auth login'): ${authMsg || "exit " + (authRes ? authRes.status : "err")}`);
    }
    headSha = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
    }).trim();
    const remoteTagCheck = spawnSync("git", ["ls-remote", "--tags", "origin", `refs/tags/${readiness.tagName}^{}`, `refs/tags/${readiness.tagName}`], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
    });
    if (!remoteTagCheck || remoteTagCheck.error || remoteTagCheck.status !== 0) {
      const lsErr = String(
        (remoteTagCheck && (remoteTagCheck.stderr || remoteTagCheck.stdout || (remoteTagCheck.error && remoteTagCheck.error.message))) || ""
      ).trim();
      throw new Error(
        `Failed to query remote tag origin/${readiness.tagName} via git ls-remote: ${lsErr || "exit " + (remoteTagCheck ? remoteTagCheck.status : "err")}`
      );
    }
    if (remoteTagCheck.stdout && remoteTagCheck.stdout.trim()) {
      const lines = remoteTagCheck.stdout.trim().split(/\r?\n/);
      const peeled = lines.find((ln) => ln.endsWith("^{}")) || lines[0];
      const remoteTagSha = String(peeled || "").split(/\s+/)[0].trim();
      if (remoteTagSha && remoteTagSha !== headSha) {
        throw new Error(
          `Remote tag origin/${readiness.tagName} already points to ${remoteTagSha}, not HEAD (${headSha}). Bump plugin.json version before releasing.`
        );
      }
    }
  }

  if (!skipTests) {
    console.log("Running Rudex test suite before building release...");
    const requiredSuiteFiles = [
      "rudex.test.js",
      "rudex-next.test.js",
      "rudex-ssh.test.js",
      "rudex-phone.test.js",
      "rudex-edit.test.js",
      "rudex-pc-unix.test.js",
      "chrome-devtools-launcher.test.js",
      "rudex-wave0-regressions.test.js",
      "rudex-partner.test.js",
      "rudex-pc-cycle.test.js",
      "rudex-stream.test.js",
      "rudex-audit-regressions.test.js",
      "rudex-idle-themes.test.js",
    ].map((f) => path.join(REPO_ROOT, "tests", f));
    const missingSuiteFiles = requiredSuiteFiles.filter((p) => !fs.existsSync(p));
    if (missingSuiteFiles.length > 0) {
      throw new Error(
        `Missing required release test file(s): ${missingSuiteFiles.map((p) => path.relative(REPO_ROOT, p)).join(", ")}`
      );
    }
    const suiteFiles = requiredSuiteFiles;
    const testRun = spawnSync(process.execPath, ["--test", ...suiteFiles], {
      cwd: REPO_ROOT,
      stdio: "inherit",
      windowsHide: true,
    });
    if (testRun.status !== 0) {
      console.error("STATUS=TESTS_FAILED");
      process.exit(testRun.status || 1);
    }
  }

  const built = await buildAndVerifyReleaseArtifacts({ repoRoot: REPO_ROOT, commitSha: headSha || undefined });
  console.log(`ARCHIVE_BUILT=${built.zipPath} (${built.entryCount} files, ${(built.sizeBytes / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`ARCHIVE_SHA256=${built.sha256}`);

  if (isDryRun) {
    try { fs.rmSync(built.outDir, { recursive: true, force: true }); } catch (_e) {}
    console.log("STATUS=DRY_RUN_OK");
    return;
  }

  let finalBuilt = built;
  try {
    // 1. Push verified clean main branch to origin/main
    console.log("Pushing main branch to origin...");
    execFileSync("git", ["push", "origin", "main"], { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true });

    headSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true }).trim();
    const originSha = execFileSync("git", ["rev-parse", "origin/main"], { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true }).trim();
    if (!headSha || headSha !== originSha) {
      throw new Error(`Branch sync mismatch: HEAD (${headSha}) !== origin/main (${originSha})`);
    }

    // 2. Create/push annotated git tag (verify existing local tag matches HEAD!)
    const existingTag = spawnSync("git", ["rev-parse", "-q", "--verify", `refs/tags/${built.tagName}^{commit}`], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
    });
    if (existingTag.status !== 0) {
      execFileSync("git", ["tag", "-a", built.tagName, "-m", `Rudex ${built.tagName}`], {
        cwd: REPO_ROOT,
        stdio: "inherit",
        windowsHide: true,
      });
    } else {
      const tagCommitSha = String(existingTag.stdout || "").trim();
      if (!tagCommitSha || tagCommitSha !== headSha) {
        throw new Error(
          `Existing local tag ${built.tagName} points to ${tagCommitSha || "unknown"}, not HEAD (${headSha}). ` +
          `Delete/move the stale tag or bump plugin.json version before releasing.`
        );
      }
    }
    execFileSync("git", ["push", "origin", built.tagName], { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true });

    // 3. Rebuild archive now if commitSha differed so EOCD matches exact HEAD
    if (built.commitSha !== headSha) {
      try { fs.rmSync(built.outDir, { recursive: true, force: true }); } catch (_e) {}
      finalBuilt = await buildAndVerifyReleaseArtifacts({ repoRoot: REPO_ROOT, commitSha: headSha });
    }

    // 4. Create or update GitHub Release (--prerelease for '-' versions, --latest for stable)
    const isPrerelease = finalBuilt.version.includes("-");
    const channelFlag = isPrerelease ? "--prerelease" : "--latest";
    const viewRel = spawnSync(ghBin, ["release", "view", finalBuilt.tagName], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
    });
    const title = `Rudex ${finalBuilt.tagName}`;
    if (viewRel.status === 0) {
      execFileSync(
        ghBin,
        ["release", "upload", finalBuilt.tagName, finalBuilt.zipPath, finalBuilt.sumsPath, "--clobber"],
        { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true }
      );
      execFileSync(
        ghBin,
        ["release", "edit", finalBuilt.tagName, "--title", title, "--notes-file", finalBuilt.notesPath, channelFlag],
        { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true }
      );
    } else {
      execFileSync(
        ghBin,
        [
          "release",
          "create",
          finalBuilt.tagName,
          finalBuilt.zipPath,
          finalBuilt.sumsPath,
          "--verify-tag",
          channelFlag,
          "--title",
          title,
          "--notes-file",
          finalBuilt.notesPath,
        ],
        { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true }
      );
    }

    if (isPrerelease) {
      console.log(`REMOTE_PRERELEASE_PUBLISHED=${finalBuilt.tagName} (sha256=${finalBuilt.sha256})`);
    } else {
      let remoteCheck = null;
      const maxAttempts = 6;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        remoteCheck = await checkRemoteRelease({ bypassCache: true });
        if (
          remoteCheck &&
          remoteCheck.ok &&
          remoteCheck.remote &&
          remoteCheck.remote.source === "release" &&
          remoteCheck.remote.version === finalBuilt.version &&
          remoteCheck.remote.sha256 === finalBuilt.sha256
        ) {
          break;
        }
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
      if (!remoteCheck || !remoteCheck.ok || !remoteCheck.remote) {
        throw new Error(
          `Post-publish remote release verification failed: ${(remoteCheck && remoteCheck.error) || "empty response"}`
        );
      }
      if (remoteCheck.remote.source !== "release") {
        throw new Error(
          `Post-publish verification expected source="release", got "${remoteCheck.remote.source || "unknown"}"`
        );
      }
      if (remoteCheck.remote.version !== finalBuilt.version) {
        throw new Error(
          `Post-publish verification version mismatch: expected ${finalBuilt.version}, got ${remoteCheck.remote.version}`
        );
      }
      if (remoteCheck.remote.sha256 !== finalBuilt.sha256) {
        throw new Error(
          `Post-publish verification SHA-256 mismatch: expected ${finalBuilt.sha256}, got ${remoteCheck.remote.sha256 || "missing"}`
        );
      }
      console.log(`REMOTE_RELEASE_VERIFIED=${remoteCheck.remote.version} (source=${remoteCheck.remote.source}, sha256=${remoteCheck.remote.sha256})`);
    }
    console.log(`STATUS=RELEASE_PUBLISHED (${finalBuilt.tagName})`);
  } finally {
    try { fs.rmSync(built.outDir, { recursive: true, force: true }); } catch (_e) {}
    if (finalBuilt && finalBuilt.outDir && finalBuilt.outDir !== built.outDir) {
      try { fs.rmSync(finalBuilt.outDir, { recursive: true, force: true }); } catch (_e) {}
    }
  }
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error("STATUS=RELEASE_ERROR");
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}

module.exports = {
  resolveGhExecutable,
  validateReleaseReadiness,
  verifyZipPosixExecBits,
  extractChangelogNotes,
  buildAndVerifyReleaseArtifacts,
};
