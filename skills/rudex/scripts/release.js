#!/usr/bin/env node
"use strict";

process.noAsar = true;

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync, spawnSync } = require("child_process");
const { buildPluginReleaseArchive } = require("./zip-builder.js");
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
  const whichCmd = process.platform === "win32" ? "where" : "which";
  const r = spawnSync(whichCmd, ["gh"], { encoding: "utf8", windowsHide: true });
  if (r && r.status === 0 && r.stdout && r.stdout.trim()) {
    return r.stdout.trim().split(/\r?\n/)[0].trim();
  }
  return "";
}

function validateReleaseReadiness(repoRoot = REPO_ROOT) {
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
    if (!readme.includes(`## Что нового в v${version}`)) {
      errors.push(`README.md is missing changelog section "## Что нового в v${version}"`);
    }
  } else {
    errors.push("README.md not found");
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
  ];
  for (const rel of posixScripts) {
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
    if (raw.includes("\r\n")) {
      errors.push(`POSIX script contains Windows CRLF (\\r\\n) line endings: ${rel}`);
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
  const header = `## Что нового в v${version}`;
  const idx = text.indexOf(header);
  if (idx === -1) return `Rudex v${version}`;
  const rest = text.slice(idx + header.length);
  const nextSec = rest.search(/\r?\n---\r?\n|\r?\n##\s+/);
  const body = (nextSec === -1 ? rest : rest.slice(0, nextSec)).trim();
  return body || `Rudex v${version}`;
}

async function buildAndVerifyReleaseArtifacts(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || REPO_ROOT);
  const readiness = validateReleaseReadiness(repoRoot);
  if (!readiness.ok) {
    throw new Error(`Release readiness check failed:\n- ${readiness.errors.join("\n- ")}`);
  }

  const gitMeta = readGitHeadMeta(repoRoot);
  const commitSha = options.commitSha || gitMeta.commitSha || "";
  const outDir = options.outDir
    ? path.resolve(options.outDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), `rudex-release-${readiness.version}-`));
  fs.mkdirSync(outDir, { recursive: true });

  const zipName = `rudex-v${readiness.version}.zip`;
  const zipPath = path.join(outDir, zipName);
  const sumsPath = path.join(outDir, "SHA256SUMS.txt");

  const built = await buildPluginReleaseArchive({
    repoRoot,
    outPath: zipPath,
    commitSha,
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

  // Extract into temp dir and verify plugin structure + pure LF shell scripts
  const verifyExtractDir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-rel-verify-"));
  try {
    extractZipPureNode(zipPath, verifyExtractDir);
    const found = findPluginRootInDir(verifyExtractDir);
    if (!found || !found.pluginJson || found.pluginJson.version !== readiness.version) {
      throw new Error(`Extracted release archive failed findPluginRootInDir check`);
    }
    for (const shRel of [
      "install.sh",
      "uninstall.sh",
      path.join("skills", "rudex", "scripts", "hook-runner.sh"),
      path.join("skills", "rudex", "pc-engine", "pc-runner.sh"),
    ]) {
      const shFull = path.join(found.sourceDir, shRel);
      if (fs.existsSync(shFull) && fs.readFileSync(shFull, "utf8").includes("\r\n")) {
        throw new Error(`Extracted ${shRel} contains CRLF inside release ZIP`);
      }
    }
  } finally {
    try { fs.rmSync(verifyExtractDir, { recursive: true, force: true }); } catch (_e) {}
  }

  const changelogBody = extractChangelogNotes(repoRoot, readiness.version);
  const releaseNotes = [
    `## Что нового в Rudex ${readiness.tagName}`,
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

  if (!skipTests) {
    console.log("Running Rudex test suite before building release...");
    const testRun = spawnSync(process.execPath, ["--test", path.join(REPO_ROOT, "tests", "rudex.test.js")], {
      cwd: REPO_ROOT,
      stdio: "inherit",
      windowsHide: true,
    });
    if (testRun.status !== 0) {
      console.error("STATUS=TESTS_FAILED");
      process.exit(testRun.status || 1);
    }
  }

  const built = await buildAndVerifyReleaseArtifacts({ repoRoot: REPO_ROOT });
  console.log(`ARCHIVE_BUILT=${built.zipPath} (${built.entryCount} files, ${(built.sizeBytes / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`ARCHIVE_SHA256=${built.sha256}`);

  if (isDryRun) {
    try { fs.rmSync(built.outDir, { recursive: true, force: true }); } catch (_e) {}
    console.log("STATUS=DRY_RUN_OK");
    return;
  }

  let finalBuilt = built;
  try {
    // 1. Ensure git working tree is clean & pushed to origin/main
    const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true }).trim();
    if (dirty) {
      throw new Error(`Git working tree has uncommitted changes. Commit first:\n${dirty}`);
    }

    const ghBin = resolveGhExecutable();
    if (!ghBin) {
      throw new Error("GitHub CLI (gh) not found. Install gh and run `gh auth status`.");
    }

    console.log("Pushing main branch to origin...");
    execFileSync("git", ["push", "origin", "main"], { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true });

    const headSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true }).trim();
    const originSha = execFileSync("git", ["rev-parse", "origin/main"], { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true }).trim();
    if (!headSha || headSha !== originSha) {
      throw new Error(`Branch sync mismatch: HEAD (${headSha}) !== origin/main (${originSha})`);
    }

    // 2. Create/push annotated git tag
    const existingTag = spawnSync("git", ["rev-parse", "-q", "--verify", `refs/tags/${built.tagName}`], {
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
    }
    execFileSync("git", ["push", "origin", built.tagName], { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true });

    // 3. Rebuild archive now if commitSha was empty earlier so EOCD matches exact HEAD
    if (built.commitSha !== headSha) {
      try { fs.rmSync(built.outDir, { recursive: true, force: true }); } catch (_e) {}
      finalBuilt = await buildAndVerifyReleaseArtifacts({ repoRoot: REPO_ROOT, commitSha: headSha });
    }

    // 4. Create or update GitHub Release (--latest) with rudex-vX.Y.Z.zip + SHA256SUMS.txt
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
        ["release", "edit", finalBuilt.tagName, "--title", title, "--notes-file", finalBuilt.notesPath, "--latest"],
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
          "--latest",
          "--title",
          title,
          "--notes-file",
          finalBuilt.notesPath,
        ],
        { cwd: REPO_ROOT, stdio: "inherit", windowsHide: true }
      );
    }

    const remoteCheck = await checkRemoteRelease({ bypassCache: true });
    if (remoteCheck && remoteCheck.ok && remoteCheck.remote) {
      console.log(`REMOTE_RELEASE_VERIFIED=${remoteCheck.remote.version} (source=${remoteCheck.remote.source}, sha256=${remoteCheck.remote.sha256 || "n/a"})`);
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
  extractChangelogNotes,
  buildAndVerifyReleaseArtifacts,
};
