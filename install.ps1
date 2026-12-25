param(
  [switch]$DryRun,
  [switch]$Status,
  [switch]$Check,
  [switch]$Uninstall,
  [switch]$RemovePlugin,
  [switch]$KeepPlugin,
  [switch]$RestartApp,
  [switch]$NoRestart,
  [switch]$PluginOnly
)

$ErrorActionPreference = "Stop"

$script:IsMac = [bool]((Get-Variable -Name IsMacOS -ErrorAction SilentlyContinue) -and $IsMacOS)
$script:IsLin = [bool]((Get-Variable -Name IsLinux -ErrorAction SilentlyContinue) -and $IsLinux)
$script:IsWin = (-not $script:IsMac) -and (-not $script:IsLin)
$script:MacProcNames = @("Antigravity", "antigravity", "Google Antigravity", "Google Antigravi")

function Join-RudexPath([string]$Base, [string[]]$Segments) {
  $cur = $Base
  foreach ($seg in $Segments) {
    if ($null -ne $seg -and $seg.Length -gt 0) {
      $cur = Join-Path $cur $seg
    }
  }
  return $cur
}

function Format-WinProcessArg([string]$Arg) {
  if ($null -eq $Arg -or $Arg.Length -eq 0) { return '""' }
  if ($Arg -notmatch '[\s"]') { return $Arg }
  $escaped = [regex]::Replace($Arg, '(\\*)"', '$1$1\"')
  $escaped = [regex]::Replace($escaped, '(\\+)$', '$1$1')
  return '"' + $escaped + '"'
}

$ScriptPath = if ($PSCommandPath) { $PSCommandPath } else { $MyInvocation.MyCommand.Path }
$LocalRepoRoot = if ($ScriptPath) { Split-Path -Parent $ScriptPath } else { $null }
$IsLocalRepo = [bool](
  $LocalRepoRoot -and
  (Test-Path -LiteralPath (Join-RudexPath $LocalRepoRoot @("plugin.json"))) -and
  (Test-Path -LiteralPath (Join-RudexPath $LocalRepoRoot @("skills", "rudex", "scripts", "install.js")))
)

$RepoOwner = "Ivan0967pro"
$RepoName = "Rudex"
$ExplicitBranch = if ($env:RUDEX_BRANCH -and $env:RUDEX_BRANCH.Trim()) { $env:RUDEX_BRANCH.Trim() } else { "" }
$Branch = if ($ExplicitBranch) { $ExplicitBranch } else { "main" }
$AllowedGithubHosts = @(
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "codeload.github.com",
  "raw.githubusercontent.com"
)

$RepoPinnedGithubHosts = @(
  "github.com",
  "api.github.com",
  "codeload.github.com",
  "raw.githubusercontent.com"
)

function Assert-TrustedGithubHttpsUrl([string]$Url) {
  $uri = $null
  if (-not [Uri]::TryCreate($Url, [UriKind]::Absolute, [ref]$uri)) {
    throw "Invalid download URL: $Url"
  }
  if ($uri.Scheme -ne "https") {
    throw "Blocked non-HTTPS download URL: $Url"
  }
  if ($uri.UserInfo) {
    throw "Blocked download URL containing credentials: $Url"
  }
  if (-not $uri.IsDefaultPort) {
    throw "Blocked download URL with non-default port: $Url"
  }
  $hostLower = $uri.Host.ToLowerInvariant()
  if ($AllowedGithubHosts -notcontains $hostLower) {
    throw "Blocked untrusted download host: $($uri.Host)"
  }
  if ($RepoPinnedGithubHosts -contains $hostLower) {
    $rawPath = ($uri.OriginalString -replace '(?i)^https://[^/?#]*', '') -replace '[?#].*$', ''
    if ($rawPath -match '(?i)%2[ef]|%5c|\\') {
      throw "Blocked unsafe separator encoding in GitHub URL: $Url"
    }
    $decodedPath = [Uri]::UnescapeDataString($uri.AbsolutePath)
    if ($decodedPath.Contains([char]92)) {
      throw "Blocked backslash in GitHub URL path: $Url"
    }
    $normParts = New-Object System.Collections.Generic.List[string]
    foreach ($seg in ($decodedPath -split '/')) {
      if (-not $seg -or $seg -eq '.') { continue }
      if ($seg -eq '..') {
        throw "Blocked traversal segment in GitHub URL path: $Url"
      }
      [void]$normParts.Add($seg)
    }
    $normPath = "/" + ($normParts -join "/")
    if ($decodedPath.EndsWith("/") -and -not $normPath.EndsWith("/")) {
      $normPath += "/"
    }
    $ownerRepo = "$RepoOwner/$RepoName".ToLowerInvariant()
    $requiredPrefix = if ($hostLower -eq "api.github.com") { "/repos/$ownerRepo/" } else { "/$ownerRepo/" }
    if (-not $normPath.ToLowerInvariant().StartsWith($requiredPrefix)) {
      throw "Blocked GitHub URL outside $RepoOwner/$RepoName`: $($uri.GetLeftPart([System.UriPartial]::Path))"
    }
  }
}

function Assert-NoReparsePointUnderRoot([string]$RootFull, [string]$TargetFull) {
  $reparseAttr = [System.IO.FileAttributes]::ReparsePoint
  $sep = [System.IO.Path]::DirectorySeparatorChar
  $rootTrim = $RootFull.TrimEnd($sep)
  if (Test-Path -LiteralPath $rootTrim) {
    $rootItem = [System.IO.DirectoryInfo]::new($rootTrim)
    if (($rootItem.Attributes -band $reparseAttr) -ne 0) {
      throw "Extraction root is a reparse point/symlink: $rootTrim"
    }
  }
  $cur = $TargetFull.TrimEnd($sep)
  while ($cur.Length -gt $rootTrim.Length) {
    if ([System.IO.File]::Exists($cur) -or [System.IO.Directory]::Exists($cur)) {
      $attrs = [System.IO.File]::GetAttributes($cur)
      if (($attrs -band $reparseAttr) -ne 0) {
        throw "Blocked symlink/reparse point inside extraction directory: $cur"
      }
    }
    $parent = [System.IO.Path]::GetDirectoryName($cur)
    if (-not $parent -or $parent -eq $cur) { break }
    $cur = $parent
  }
}

function Expand-RudexZipSafe([string]$ZipPath, [string]$DestDir) {
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $maxEntries = 4000
  $maxEntryBytes = [int64](64 * 1024 * 1024)
  $maxTotalBytes = [int64](250 * 1024 * 1024)
  $sep = [System.IO.Path]::DirectorySeparatorChar
  if (-not (Test-Path -LiteralPath $DestDir)) {
    [void][System.IO.Directory]::CreateDirectory($DestDir)
  }
  $rootFull = [System.IO.Path]::GetFullPath($DestDir).TrimEnd($sep)
  $rootPrefix = $rootFull + $sep
  $entryCount = 0
  $totalBytes = [int64]0
  $buffer = New-Object byte[] 65536
  $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
  try {
    foreach ($entry in $zip.Entries) {
      $entryCount += 1
      if ($entryCount -gt $maxEntries) {
        throw "Archive exceeds maximum allowed entry count ($maxEntries)."
      }
      $rawName = [string]$entry.FullName
      if (-not $rawName) { continue }
      if ($rawName.IndexOf([char]0) -ge 0) {
        throw "Blocked NUL byte in ZIP entry path."
      }
      $normName = $rawName.Replace([char]92, '/')
      $isDir = $normName.EndsWith('/')
      $trimmedName = $normName.TrimEnd('/')
      if (-not $trimmedName) { continue }
      if ($trimmedName.StartsWith('/') -or ($trimmedName -match '^[A-Za-z]:')) {
        throw "Blocked absolute path in ZIP entry: $rawName"
      }
      $segments = $trimmedName -split '/'
      foreach ($seg in $segments) {
        if (-not $seg -or $seg -eq '.' -or $seg -eq '..') {
          throw "Blocked unsafe ZIP entry path: $rawName"
        }
      }
      $extAttrs = ([int64]$entry.ExternalAttributes) -band [int64]4294967295
      $unixType = ($extAttrs -shr 16) -band 0xF000
      $winAttrs = $extAttrs -band 0xFFFF
      if (($unixType -eq 0xA000) -or (($winAttrs -band 0x0400) -ne 0)) {
        continue
      }
      $destPath = [System.IO.Path]::GetFullPath((Join-RudexPath $rootFull $segments))
      if (-not $destPath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Blocked Zip-Slip entry escaping extraction directory: $rawName"
      }
      if ($isDir) {
        Assert-NoReparsePointUnderRoot $rootFull $destPath
        [void][System.IO.Directory]::CreateDirectory($destPath)
        continue
      }
      if ($entry.Length -gt $maxEntryBytes) {
        throw "ZIP entry exceeds maximum allowed size: $rawName"
      }
      $parentDir = [System.IO.Path]::GetDirectoryName($destPath)
      Assert-NoReparsePointUnderRoot $rootFull $parentDir
      if (-not [System.IO.Directory]::Exists($parentDir)) {
        [void][System.IO.Directory]::CreateDirectory($parentDir)
      }
      Assert-NoReparsePointUnderRoot $rootFull $destPath
      $inStream = $entry.Open()
      $outStream = $null
      try {
        $outStream = [System.IO.File]::Open($destPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
        $entryBytes = [int64]0
        while (($read = $inStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
          $entryBytes += $read
          $totalBytes += $read
          if ($entryBytes -gt $maxEntryBytes) {
            throw "Decompressed ZIP entry exceeds maximum allowed size: $rawName"
          }
          if ($totalBytes -gt $maxTotalBytes) {
            throw "Decompressed archive exceeds maximum allowed total size ($maxTotalBytes bytes)."
          }
          $outStream.Write($buffer, 0, $read)
        }
      } finally {
        if ($outStream) { $outStream.Dispose() }
        if ($inStream) { $inStream.Dispose() }
      }
    }
  } finally {
    $zip.Dispose()
  }
}

function Find-VerifiedRudexPluginDir([string]$ExtractDir, [int]$MaxDepth = 3) {
  $reparseAttr = [System.IO.FileAttributes]::ReparsePoint
  $sep = [System.IO.Path]::DirectorySeparatorChar
  $rootFull = [System.IO.Path]::GetFullPath($ExtractDir).TrimEnd($sep)
  $rootPrefix = $rootFull + $sep
  $queue = New-Object System.Collections.Generic.Queue[object]
  $queue.Enqueue(@{ Dir = $rootFull; Depth = 0 })
  while ($queue.Count -gt 0) {
    $cur = $queue.Dequeue()
    $curDir = [string]$cur.Dir
    $depth = [int]$cur.Depth
    if (($depth + 1) -le $MaxDepth) {
      $candManifest = [System.IO.Path]::Combine($curDir, "plugin.json")
      if ([System.IO.File]::Exists($candManifest)) {
        $mAttrs = [System.IO.File]::GetAttributes($candManifest)
        if (($mAttrs -band $reparseAttr) -eq 0) {
          $candInstall = Join-RudexPath $curDir @("skills", "rudex", "scripts", "install.js")
          $candInstallFull = [System.IO.Path]::GetFullPath($candInstall)
          if (
            $candInstallFull.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase) -and
            [System.IO.File]::Exists($candInstallFull) -and
            (([System.IO.File]::GetAttributes($candInstallFull) -band $reparseAttr) -eq 0)
          ) {
            try {
              Assert-NoReparsePointUnderRoot $rootFull $candInstallFull
              $mObj = Get-Content -LiteralPath $candManifest -Raw -Encoding UTF8 | ConvertFrom-Json
              if ($mObj -and $mObj.name -eq "rudex") {
                return $curDir
              }
            } catch {}
          }
        }
      }
    }
    if ($depth -lt ($MaxDepth - 1)) {
      foreach ($sub in [System.IO.Directory]::GetDirectories($curDir)) {
        $subAttrs = [System.IO.File]::GetAttributes($sub)
        if (($subAttrs -band $reparseAttr) -eq 0) {
          $queue.Enqueue(@{ Dir = $sub; Depth = ($depth + 1) })
        }
      }
    }
  }
  return $null
}

function Assert-SafeRudexBranch([string]$BranchName) {
  if (-not $BranchName) { return }
  if (($BranchName -notmatch '^[A-Za-z0-9._/-]+$') -or ($BranchName -match '\.\.|//|^/|/$|^-|\.lock$')) {
    throw "Invalid RUDEX_BRANCH value: $BranchName"
  }
}

function Invoke-TrustedGithubWebRequest {
  param(
    [Parameter(Mandatory = $true)][string]$Url,
    [string]$OutFile = "",
    [string]$Accept = "*/*",
    [int]$MaxRedirects = 6
  )
  $curUrl = $Url
  $curAccept = if ($Accept) { $Accept } else { "*/*" }
  Assert-TrustedGithubHttpsUrl $curUrl
  for ($hop = 0; $hop -le $MaxRedirects; $hop++) {
    $prevUri = [Uri]$curUrl
    $req = [System.Net.HttpWebRequest][System.Net.WebRequest]::Create($curUrl)
    $req.Method = "GET"
    $req.AllowAutoRedirect = $false
    $req.Timeout = 60000
    $req.ReadWriteTimeout = 60000
    $req.UserAgent = "Rudex-Installer"
    if ($curAccept) { $req.Accept = $curAccept }

    $resp = $null
    try {
      try {
        $resp = [System.Net.HttpWebResponse]$req.GetResponse()
      } catch [System.Net.WebException] {
        if ($_.Exception.Response) {
          $resp = [System.Net.HttpWebResponse]$_.Exception.Response
        } else {
          throw
        }
      }

      $code = [int]$resp.StatusCode
      if ($code -in @(301, 302, 303, 307, 308)) {
        if ($hop -ge $MaxRedirects) {
          throw "Too many HTTP redirects while downloading $Url"
        }
        $loc = $resp.Headers["Location"]
        if (-not $loc) {
          throw "HTTP $code redirect missing Location header from $curUrl"
        }
        $nextUri = New-Object System.Uri($prevUri, $loc)
        $nextUrl = $nextUri.AbsoluteUri
        Assert-TrustedGithubHttpsUrl $nextUrl
        if ($nextUri.Host.ToLowerInvariant() -ne $prevUri.Host.ToLowerInvariant()) {
          $curAccept = "*/*"
        }
        $curUrl = $nextUrl
        continue
      }

      if ($code -lt 200 -or $code -ge 300) {
        throw "HTTP $code error downloading $curUrl"
      }

      $respStream = $resp.GetResponseStream()
      try {
        if ($OutFile) {
          $fs = $null
          $okWrite = $false
          $maxFileBytes = [int64](50 * 1024 * 1024)
          try {
            $fs = [System.IO.File]::Create($OutFile)
            $buf = New-Object byte[] 65536
            [int64]$total = 0
            while (($read = $respStream.Read($buf, 0, $buf.Length)) -gt 0) {
              $total += $read
              if ($total -gt $maxFileBytes) {
                throw "Downloaded file exceeds 50 MB safety limit ($curUrl)"
              }
              $fs.Write($buf, 0, $read)
            }
            $fs.Flush()
            $okWrite = $true
          } finally {
            if ($fs) { $fs.Dispose() }
            if ((-not $okWrite) -and (Test-Path -LiteralPath $OutFile)) {
              Remove-Item -LiteralPath $OutFile -Force -ErrorAction SilentlyContinue
            }
          }
          return $null
        }
        $ms = New-Object System.IO.MemoryStream
        try {
          $maxTextBytes = [int64](2 * 1024 * 1024)
          $buf = New-Object byte[] 16384
          [int64]$total = 0
          while (($read = $respStream.Read($buf, 0, $buf.Length)) -gt 0) {
            $total += $read
            if ($total -gt $maxTextBytes) {
              throw "Downloaded response exceeds 2 MB safety limit ($curUrl)"
            }
            $ms.Write($buf, 0, $read)
          }
          return [System.Text.Encoding]::UTF8.GetString($ms.ToArray())
        } finally {
          $ms.Dispose()
        }
      } finally {
        if ($respStream) { $respStream.Dispose() }
      }
    } finally {
      if ($resp) { $resp.Dispose() }
    }
  }
  throw "Too many HTTP redirects while downloading $Url"
}

function Get-FileSha256Hex([string]$FilePath) {
  $getHashCmd = Get-Command Get-FileHash -ErrorAction SilentlyContinue
  if ($getHashCmd) {
    return (Get-FileHash -LiteralPath $FilePath -Algorithm SHA256).Hash.ToLowerInvariant()
  }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $fs = [System.IO.File]::OpenRead($FilePath)
  try {
    $bytes = $sha.ComputeHash($fs)
    return ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
  } finally {
    $fs.Dispose()
    $sha.Dispose()
  }
}

function Test-SafeRudexActivatorPath([string]$Candidate) {
  if ([string]::IsNullOrWhiteSpace($Candidate)) { return $false }
  if ($Candidate -match '[\r\n\0&|<>^%!"]') { return $false }
  try {
    $full = [System.IO.Path]::GetFullPath($Candidate)
  } catch { return $false }
  if (-not ($full -match '\.(?:cmd|bat)$')) { return $false }
  if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { return $false }
  $allowedRoots = @([System.IO.Path]::GetTempPath())
  try {
    $desk = [Environment]::GetFolderPath("Desktop")
    if ($desk) { $allowedRoots += $desk }
  } catch {}
  try {
    $appdata = [Environment]::GetFolderPath("ApplicationData")
    if ($appdata) { $allowedRoots += (Join-Path $appdata "Antigravity") }
  } catch {}
  foreach ($r in $allowedRoots) {
    if (-not $r) { continue }
    $rn = ([System.IO.Path]::GetFullPath($r)).TrimEnd('\') + '\'
    if ($full.StartsWith($rn, [System.StringComparison]::OrdinalIgnoreCase)) {
      return $true
    }
  }
  return $false
}

function Find-Sha256InSumsText([string]$SumsText, [string]$AssetName) {
  $targetLower = [System.IO.Path]::GetFileName($AssetName).ToLowerInvariant()
  foreach ($rawLine in ($SumsText -split "`r?`n")) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith("#")) { continue }
    if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') {
      $hex = $Matches[1].ToLowerInvariant()
      $entryName = [System.IO.Path]::GetFileName(($Matches[2].Trim() -replace '\\', '/')).ToLowerInvariant()
      if ($entryName -eq $targetLower) {
        return $hex
      }
    }
  }
  return $null
}

function Find-AntigravityExe {
  $candidates = @()
  if ($script:IsMac) {
    $homeDir = if ($env:HOME) { $env:HOME } else { $env:USERPROFILE }
    $candidates += "/Applications/Antigravity.app/Contents/MacOS/Antigravity"
    if ($homeDir) {
      $candidates += (Join-RudexPath $homeDir @("Applications", "Antigravity.app", "Contents", "MacOS", "Antigravity"))
      $candidates += (Join-RudexPath $homeDir @("Applications", "Google Antigravity.app", "Contents", "MacOS", "Google Antigravity"))
    }
    $candidates += "/Applications/Google Antigravity.app/Contents/MacOS/Google Antigravity"
  } elseif ($script:IsLin) {
    $homeDir = if ($env:HOME) { $env:HOME } else { $env:USERPROFILE }
    if ($env:APPIMAGE) { $candidates += $env:APPIMAGE }
    $candidates += "/opt/google/antigravity/antigravity"
    $candidates += "/opt/antigravity/antigravity"
    $candidates += "/opt/Antigravity/Antigravity"
    $candidates += "/usr/share/antigravity/antigravity"
    $candidates += "/usr/lib/antigravity/antigravity"
    $candidates += "/usr/lib64/antigravity/antigravity"
    if ($homeDir) {
      $candidates += (Join-RudexPath $homeDir @(".local", "share", "antigravity", "antigravity"))
      $candidates += (Join-RudexPath $homeDir @(".local", "share", "Antigravity", "Antigravity"))
      $candidates += (Join-RudexPath $homeDir @(".local", "opt", "antigravity", "antigravity"))
      $candidates += (Join-RudexPath $homeDir @("Applications", "antigravity", "antigravity"))
      $candidates += (Join-RudexPath $homeDir @("Applications", "Antigravity", "Antigravity"))
      $candidates += (Join-RudexPath $homeDir @(".local", "share", "flatpak", "app", "com.google.antigravity", "current", "active", "files", "antigravity", "antigravity"))
    }
    $candidates += "/var/lib/flatpak/app/com.google.antigravity/current/active/files/antigravity/antigravity"
    $candidates += "/snap/antigravity/current/antigravity"
    $candidates += "/snap/antigravity/current/opt/antigravity/antigravity"
    $candidates += "/var/lib/snapd/snap/antigravity/current/antigravity"
    $candidates += "/var/lib/snapd/snap/antigravity/current/opt/antigravity/antigravity"
    $candidates += "/snap/bin/antigravity"
    $candidates += "/usr/local/bin/antigravity"
    $candidates += "/usr/bin/antigravity"
    $candidates += "/usr/bin/Antigravity"
  } else {
    if ($env:LOCALAPPDATA) {
      $candidates += @(
        (Join-RudexPath $env:LOCALAPPDATA @("Programs", "antigravity", "Antigravity.exe")),
        (Join-RudexPath $env:LOCALAPPDATA @("Programs", "Google Antigravity", "Antigravity.exe")),
        (Join-RudexPath $env:LOCALAPPDATA @("Antigravity", "Antigravity.exe"))
      )
    }
    if ($env:ProgramFiles) {
      $candidates += @(
        (Join-RudexPath $env:ProgramFiles @("antigravity", "Antigravity.exe")),
        (Join-RudexPath $env:ProgramFiles @("Antigravity", "Antigravity.exe")),
        (Join-RudexPath $env:ProgramFiles @("Google Antigravity", "Antigravity.exe"))
      )
    }
    if (${env:ProgramFiles(x86)}) {
      $candidates += (Join-RudexPath ${env:ProgramFiles(x86)} @("Antigravity", "Antigravity.exe"))
    }
  }
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  return $null
}

function Test-UsableNodeExe([string]$NodePath) {
  if (-not $NodePath -or -not (Test-Path -LiteralPath $NodePath -PathType Leaf)) { return $false }
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $verOut = (& $NodePath -v 2>$null | Select-Object -First 1)
    if ($LASTEXITCODE -eq 0 -and $verOut -and ("$verOut".Trim() -match '^v?(\d+)')) {
      return ([int]$Matches[1] -ge 18)
    }
    return $false
  } catch {
    return $false
  } finally {
    $ErrorActionPreference = $prevEap
  }
}

function Find-UsableNodeExe {
  $cands = @()
  if ($script:IsWin) {
    foreach ($cmdName in @("node.exe", "node")) {
      $found = @(Get-Command $cmdName -All -ErrorAction SilentlyContinue)
      foreach ($f in $found) {
        if ($f -and $f.Source -and ($f.Source -match '\.(exe|cmd|bat)$')) {
          $cands += $f.Source
        }
      }
    }
    if ($env:ProgramFiles) { $cands += (Join-RudexPath $env:ProgramFiles @("nodejs", "node.exe")) }
    if ($env:LOCALAPPDATA) {
      $cands += (Join-RudexPath $env:LOCALAPPDATA @("Programs", "nodejs", "node.exe"))
      $cands += (Join-RudexPath $env:LOCALAPPDATA @("Volta", "bin", "node.exe"))
    }
    if ($env:NVM_SYMLINK) { $cands += (Join-RudexPath $env:NVM_SYMLINK @("node.exe")) }
    if ($env:VOLTA_HOME) { $cands += (Join-RudexPath $env:VOLTA_HOME @("bin", "node.exe")) }
    if ($env:USERPROFILE) {
      $cands += (Join-RudexPath $env:USERPROFILE @(".volta", "bin", "node.exe"))
      $cands += (Join-RudexPath $env:USERPROFILE @("scoop", "apps", "nodejs", "current", "node.exe"))
      $cands += (Join-RudexPath $env:USERPROFILE @("scoop", "apps", "nodejs-lts", "current", "node.exe"))
      $cands += (Join-RudexPath $env:USERPROFILE @("scoop", "shims", "node.exe"))
    }
  } else {
    $found = @(Get-Command node -All -ErrorAction SilentlyContinue)
    foreach ($f in $found) {
      if ($f -and $f.Source) { $cands += $f.Source }
    }
    $homeDir = if ($env:HOME) { $env:HOME } else { $env:USERPROFILE }
    $cands += @(
      "/opt/homebrew/bin/node",
      "/usr/local/bin/node",
      "/opt/local/bin/node",
      "/home/linuxbrew/.linuxbrew/bin/node",
      "/usr/bin/node"
    )
    if ($env:VOLTA_HOME) { $cands += (Join-RudexPath $env:VOLTA_HOME @("bin", "node")) }
    if ($homeDir) {
      $cands += @(
        (Join-RudexPath $homeDir @(".volta", "bin", "node")),
        (Join-RudexPath $homeDir @(".local", "share", "mise", "shims", "node")),
        (Join-RudexPath $homeDir @(".mise", "shims", "node")),
        (Join-RudexPath $homeDir @(".asdf", "shims", "node")),
        (Join-RudexPath $homeDir @(".local", "share", "fnm", "aliases", "default", "bin", "node")),
        (Join-RudexPath $homeDir @("Library", "Application Support", "fnm", "aliases", "default", "bin", "node")),
        (Join-RudexPath $homeDir @(".fnm", "aliases", "default", "bin", "node")),
        (Join-RudexPath $homeDir @(".local", "bin", "node"))
      )
      $nvmRoot = if ($env:NVM_DIR) { $env:NVM_DIR } else { Join-RudexPath $homeDir @(".nvm") }
      $nvmVersionsDir = Join-RudexPath $nvmRoot @("versions", "node")
      if (Test-Path -LiteralPath $nvmVersionsDir -PathType Container) {
        $nvmDirs = @(Get-ChildItem -LiteralPath $nvmVersionsDir -Directory -ErrorAction SilentlyContinue | Where-Object {
          $_.Name -match '^v?(\d+)\.(\d+)\.(\d+)' -and ([int]$Matches[1] -ge 18)
        } | Sort-Object -Descending -Property @{ Expression = { [void]($_.Name -match '^v?(\d+)\.(\d+)\.(\d+)'); [int]$Matches[1] } }, @{ Expression = { [void]($_.Name -match '^v?(\d+)\.(\d+)\.(\d+)'); [int]$Matches[2] } }, @{ Expression = { [void]($_.Name -match '^v?(\d+)\.(\d+)\.(\d+)'); [int]$Matches[3] } })
        foreach ($nd in $nvmDirs) {
          $cands += (Join-RudexPath $nd.FullName @("bin", "node"))
        }
      }
    }
  }
  $seen = @{}
  foreach ($c in $cands) {
    if (-not $c) { continue }
    $key = if ($script:IsWin) { $c.ToLowerInvariant() } else { $c }
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = $true
    if (Test-UsableNodeExe $c) { return $c }
  }
  return $null
}

function Start-AntigravityApp([string]$ExePath) {
  if (-not $ExePath -or -not (Test-Path -LiteralPath $ExePath)) { return }
  if ($script:IsMac) {
    $bundleDir = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $ExePath))
    if ($bundleDir -and $bundleDir.EndsWith(".app") -and (Test-Path -LiteralPath $bundleDir)) {
      Start-Process "open" -ArgumentList @("-a", $bundleDir)
    } else {
      Start-Process "open" -ArgumentList @("-a", "Antigravity")
    }
  } else {
    Start-Process -FilePath $ExePath
  }
}

function Invoke-RudexNode([string]$TargetScript, [string[]]$ScriptArgs) {
  $nodeExe = Find-UsableNodeExe
  if ($nodeExe) {
    $prevEap = $ErrorActionPreference
    $prevOutEnc = $OutputEncoding
    $prevConsoleEnc = $null
    $changedConsoleEnc = $false
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    $ErrorActionPreference = "Continue"
    try {
      try {
        $prevConsoleEnc = [Console]::OutputEncoding
        [Console]::OutputEncoding = $utf8NoBom
        $changedConsoleEnc = $true
      } catch {}
      $OutputEncoding = $utf8NoBom
      $captured = @(& $nodeExe $TargetScript @ScriptArgs 2>&1)
      $exitCode = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $prevEap
      $OutputEncoding = $prevOutEnc
      if ($changedConsoleEnc -and $null -ne $prevConsoleEnc) {
        try { [Console]::OutputEncoding = $prevConsoleEnc } catch {}
      }
    }
    $outLines = @()
    foreach ($line in $captured) {
      $str = "$line"
      if ($line -is [System.Management.Automation.ErrorRecord]) {
        Write-Host $str -ForegroundColor Yellow
      } else {
        $outLines += $str
        Write-Host $str
      }
    }
    if ($exitCode -ne 0) { throw "Rudex script failed with exit code $exitCode" }
    return ,([string[]]$outLines)
  }

  $agyExe = Find-AntigravityExe
  if (-not $agyExe) {
    throw "Neither Node.js nor Antigravity.exe was found. Install Antigravity first and retry."
  }

  $tempBase = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
  $logDir = Join-Path $tempBase ("rudex-log-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
  $logOut = Join-Path $logDir "stdout.log"
  $logErr = Join-Path $logDir "stderr.log"

  $prevElectronNode = $env:ELECTRON_RUN_AS_NODE
  $hadElectronNode = Test-Path Env:ELECTRON_RUN_AS_NODE
  $prevElectronNoAsar = $env:ELECTRON_NO_ASAR
  $hadElectronNoAsar = Test-Path Env:ELECTRON_NO_ASAR
  try {
    $env:ELECTRON_RUN_AS_NODE = "1"
    $env:ELECTRON_NO_ASAR = "1"
    $argList = if ($script:IsMac -or $script:IsLin) {
      @($TargetScript) + $ScriptArgs
    } else {
      $quoted = @((Format-WinProcessArg $TargetScript))
      foreach ($sa in $ScriptArgs) {
        $quoted += (Format-WinProcessArg "$sa")
      }
      $quoted
    }
    $proc = Start-Process -FilePath $agyExe `
      -ArgumentList $argList `
      -Wait -NoNewWindow -PassThru `
      -RedirectStandardOutput $logOut `
      -RedirectStandardError $logErr

    $outLines = @()
    if (Test-Path -LiteralPath $logOut) {
      $rawOut = Get-Content -LiteralPath $logOut -Encoding UTF8 -ErrorAction SilentlyContinue
      if ($rawOut) {
        $outLines = @($rawOut | ForEach-Object { "$_" })
        foreach ($line in $outLines) { Write-Host $line }
      }
    }
    if (Test-Path -LiteralPath $logErr) {
      $rawErr = Get-Content -LiteralPath $logErr -Encoding UTF8 -ErrorAction SilentlyContinue
      if ($rawErr) {
        foreach ($line in $rawErr) { Write-Host "$line" -ForegroundColor Yellow }
      }
    }
    if ($proc.ExitCode -ne 0) {
      throw "Rudex script failed with exit code $($proc.ExitCode)"
    }
    return ,([string[]]$outLines)
  } finally {
    if ($hadElectronNode) {
      $env:ELECTRON_RUN_AS_NODE = $prevElectronNode
    } else {
      Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
    }
    if ($hadElectronNoAsar) {
      $env:ELECTRON_NO_ASAR = $prevElectronNoAsar
    } else {
      Remove-Item Env:ELECTRON_NO_ASAR -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $logDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function ConvertTo-BatchSafeValue([string]$Value) {
  if ($null -eq $Value) { return "" }
  if ($Value -match '[\r\n"]') {
    throw "Unsafe character (quote or newline) in Windows batch path."
  }
  return $Value.Replace('%', '%%')
}

function Get-AntigravityGuiProcesses {
  if ($script:IsMac) {
    return @(Get-Process -Name $script:MacProcNames -ErrorAction SilentlyContinue)
  }
  if ($script:IsLin) {
    return @(Get-Process -Name "Antigravity", "antigravity" -ErrorAction SilentlyContinue)
  }
  try {
    return @(Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe' AND (CommandLine LIKE '%--type=renderer%' OR CommandLine LIKE '%--type=gpu-process%' OR CommandLine LIKE '%--app-path=%' OR (NOT CommandLine LIKE '%--type=%' AND CommandLine LIKE '%Antigravity.exe%'))" -ErrorAction SilentlyContinue)
  } catch {
    return @(Get-Process -Name "Antigravity", "antigravity" -ErrorAction SilentlyContinue)
  }
}

function Wait-AntigravityExit([int]$TimeoutMs = 8000) {
  $deadline = (Get-Date).AddMilliseconds($TimeoutMs)
  while ((Get-Date) -lt $deadline) {
    $running = @(Get-AntigravityGuiProcesses)
    if ($running.Count -eq 0) { return $true }
    Start-Sleep -Milliseconds 350
  }
  $rem = @(Get-AntigravityGuiProcesses)
  return ($rem.Count -eq 0)
}

function Restart-AntigravityDetached([string]$ExePath) {
  if (-not $ExePath -or -not (Test-Path -LiteralPath $ExePath)) { return }
  $running = @(Get-AntigravityGuiProcesses)
  if ($running.Count -gt 0) {
    Write-Host "[Rudex] Restarting Antigravity to load updated skill and UI..." -ForegroundColor Green
    if ($script:IsMac) {
      Stop-AntigravityCleanly
      Start-AntigravityApp $ExePath
      return
    }
    if ($script:IsLin) {
      Stop-AntigravityCleanly
      Start-Process -FilePath $ExePath
      return
    }
    $tempBase = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
    $wscriptExe = Join-RudexPath $env:SystemRoot @("System32", "wscript.exe")
    if (Test-Path -LiteralPath $wscriptExe) {
      $escapedExe = [regex]::Replace(($ExePath -replace '\\', '\\' -replace '"', '\"'), '[^\x20-\x7E]', { param($m) '\u' + ([int][char]$m.Value).ToString('x4') })
      $wshScript = Join-Path $tempBase ("rudex-restart-" + [Guid]::NewGuid().ToString("N") + ".js")
      $jsLines = @(
        "var fso = new ActiveXObject('Scripting.FileSystemObject');",
        "var sh = new ActiveXObject('WScript.Shell');",
        "var agyExe = `"$escapedExe`";",
        "function countAgy() { try { var wmi = GetObject('winmgmts:{impersonationLevel=impersonate}!\\\\.\\root\\cimv2'); return wmi.ExecQuery(`"SELECT ProcessId FROM Win32_Process WHERE Name = 'Antigravity.exe' AND NOT CommandLine LIKE '%sidecar_sdk%' AND NOT CommandLine LIKE '%--import=%' AND NOT CommandLine LIKE '%install.js%' AND NOT CommandLine LIKE '%rudex-recovery.js%' AND (CommandLine LIKE '%--type=renderer%' OR CommandLine LIKE '%--type=gpu-process%' OR CommandLine LIKE '%--app-path=%' OR NOT CommandLine LIKE '%--type=%')`").Count; } catch (e) { return -1; } }",
        "try {",
        "  try { sh.Run('taskkill /IM Antigravity.exe', 0, true); } catch (e) {}",
        "  WScript.Sleep(1800);",
        "  if (countAgy() > 0) { try { sh.Run('taskkill /F /IM Antigravity.exe', 0, true); } catch (e) {} }",
        "  for (var i = 0; i < 15; i++) { if (countAgy() === 0) break; WScript.Sleep(600); }",
        "  if (fso.FileExists(agyExe)) { try { sh.Environment('Process').Remove('ELECTRON_RUN_AS_NODE'); } catch (e1) {} try { sh.Environment('Process').Remove('ELECTRON_NO_ASAR'); } catch (e2) {} sh.Run('`"' + agyExe + '`"', 1, false); }",
        "} catch (e) {} finally { try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {} }",
        ""
      )
      [System.IO.File]::WriteAllText($wshScript, ($jsLines -join "`r`n"), [System.Text.Encoding]::ASCII)
      Start-Process -FilePath $wscriptExe -ArgumentList @("//B", "//Nologo", "//E:JScript", (Format-WinProcessArg $wshScript)) -WindowStyle Hidden
      return
    }
    $restartScript = Join-Path $tempBase ("rudex-restart-" + [Guid]::NewGuid().ToString("N") + ".cmd")
    $safeBatchExe = ConvertTo-BatchSafeValue $ExePath
    $cmdLines = @(
      "@echo off",
      "chcp 65001 >nul",
      "set `"AGY_EXE=$safeBatchExe`"",
      "setlocal EnableDelayedExpansion",
      "taskkill /IM Antigravity.exe >nul 2>&1",
      "ping -n 3 127.0.0.1 >nul",
      "taskkill /F /IM Antigravity.exe >nul 2>&1",
      "for /L %%I in (1,1,12) do (",
      "  tasklist /FI `"IMAGENAME eq Antigravity.exe`" 2>nul | find /I `"Antigravity.exe`" >nul",
      "  if errorlevel 1 goto launch",
      "  ping -n 2 127.0.0.1 >nul",
      ")",
      ":launch",
      "set `"ELECTRON_RUN_AS_NODE=`"",
      "set `"ELECTRON_NO_ASAR=`"",
      "start `"`" `"!AGY_EXE!`"",
      "endlocal",
      "del `"%~f0`" >nul 2>&1",
      ""
    )
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($restartScript, ($cmdLines -join "`r`n"), $utf8NoBom)
    Start-Process -FilePath "cmd.exe" -ArgumentList @("/d", "/s", "/c", "`"`"$restartScript`"`"") -WindowStyle Hidden
  } else {
    Write-Host "[Rudex] Starting Antigravity..." -ForegroundColor Green
    Start-AntigravityApp $ExePath
  }
}

function Test-InsideAntigravityProcess {
  try {
    $curPid = $PID
    if ($script:IsMac -or $script:IsLin) {
      for ($depth = 0; $depth -lt 12; $depth++) {
        if ($curPid -le 1) { break }
        $psLine = (& ps -o ppid=,comm= -p $curPid 2>$null | Select-Object -First 1)
        if (-not $psLine) { break }
        $trimmed = "$psLine".Trim()
        if ($trimmed -match '^(\d+)\s+(.+)$') {
          $ppidVal = [int]$Matches[1]
          $commVal = $Matches[2]
          if ($commVal -match 'antigravity') { return $true }
          if ($ppidVal -eq $curPid) { break }
          $curPid = $ppidVal
        } else {
          break
        }
      }
      return $false
    }
    for ($depth = 0; $depth -lt 12; $depth++) {
      $p = Get-CimInstance Win32_Process -Filter "ProcessId=$curPid" -ErrorAction SilentlyContinue
      if (-not $p -or -not $p.ParentProcessId -or $p.ParentProcessId -eq $curPid) { break }
      $parentProc = Get-Process -Id $p.ParentProcessId -ErrorAction SilentlyContinue
      if ($parentProc -and $parentProc.ProcessName -ieq "Antigravity") { return $true }
      $curPid = $p.ParentProcessId
    }
  } catch {}
  return $false
}

function Stop-AntigravityCleanly {
  if ($script:IsMac) {
    Stop-Process -Name $script:MacProcNames -ErrorAction SilentlyContinue
    if (-not (Wait-AntigravityExit -TimeoutMs 2500)) {
      Stop-Process -Name $script:MacProcNames -Force -ErrorAction SilentlyContinue
      [void](Wait-AntigravityExit)
    }
    return
  }
  if ($script:IsLin) {
    Stop-Process -Name "Antigravity", "antigravity" -ErrorAction SilentlyContinue
    if (-not (Wait-AntigravityExit -TimeoutMs 2500)) {
      Stop-Process -Name "Antigravity", "antigravity" -Force -ErrorAction SilentlyContinue
      [void](Wait-AntigravityExit)
    }
    return
  }
  try {
    & taskkill /IM Antigravity.exe 2>$null | Out-Null
  } catch {}
  if (-not (Wait-AntigravityExit -TimeoutMs 2500)) {
    $guiProcs = @(Get-AntigravityGuiProcesses)
    if ($guiProcs.Count -gt 0) {
      foreach ($gp in $guiProcs) {
        $gpid = if ($null -ne $gp.ProcessId) { $gp.ProcessId } else { $gp.Id }
        if ($gpid) { Stop-Process -Id $gpid -Force -ErrorAction SilentlyContinue }
      }
    } else {
      Stop-Process -Name "Antigravity", "antigravity" -Force -ErrorAction SilentlyContinue
    }
    [void](Wait-AntigravityExit)
  }
}

function Invoke-RudexUninstallAction([string]$UninstallJsPath, [bool]$ShouldRemovePlugin, [bool]$ShouldRestart, [bool]$SkipAutoClose) {
  $insideAgy = Test-InsideAntigravityProcess
  $wasRunning = [bool](@(Get-AntigravityGuiProcesses).Count -gt 0)
  $agyExe = Find-AntigravityExe
  $closedApp = $false
  if ($wasRunning -and (-not $SkipAutoClose) -and (-not $insideAgy)) {
    Write-Host "[Rudex] Closing Antigravity briefly before uninstalling..." -ForegroundColor Yellow
    Stop-AntigravityCleanly
    $closedApp = $true
  }
  $uArgs = @()
  if ($ShouldRemovePlugin) { $uArgs += "--remove-plugin" } else { $uArgs += "--keep-plugin" }
  $null = Invoke-RudexNode $UninstallJsPath $uArgs
  if ($closedApp -and $ShouldRestart -and $agyExe) {
    Start-AntigravityApp $agyExe
  } elseif ($closedApp) {
    Write-Host "[Rudex] Antigravity was closed to restore stock English UI cleanly. Launch it manually or pass -RestartApp next time." -ForegroundColor Green
  } elseif ($wasRunning -and $insideAgy) {
    Write-Host "[Rudex] Uninstalled from inside Antigravity -- restart Antigravity manually to finish." -ForegroundColor Yellow
  } elseif ($wasRunning -and $SkipAutoClose) {
    Write-Host "[Rudex] Antigravity was left running (-NoRestart) -- restart Antigravity manually to finish." -ForegroundColor Yellow
  }
}

Write-Host "Rudex v6.8.0 -- Skill & UI Installer for Antigravity" -ForegroundColor Cyan

if ($IsLocalRepo) {
  $InstallJs = Join-RudexPath $LocalRepoRoot @("skills", "rudex", "scripts", "install.js")
  $UninstallJs = Join-RudexPath $LocalRepoRoot @("skills", "rudex", "scripts", "uninstall.js")

  if ($Status -or $Check) {
    $null = Invoke-RudexNode $InstallJs @("--status")
    exit 0
  }

  if ($DryRun) {
    $null = Invoke-RudexNode $InstallJs @("--dry-run")
    exit 0
  }

  if ($PluginOnly) {
    $null = Invoke-RudexNode $InstallJs @("--plugin-only")
    Write-Host "[Rudex] Skill registered in Antigravity plugins." -ForegroundColor Green
    exit 0
  }

  if ($Uninstall) {
    $shouldRemoveLocal = [bool](-not ($KeepPlugin -or ($env:RUDEX_KEEP_PLUGIN -eq "1")))
    if ($RemovePlugin -and (-not $KeepPlugin)) { $shouldRemoveLocal = $true }
    Invoke-RudexUninstallAction -UninstallJsPath $UninstallJs -ShouldRemovePlugin $shouldRemoveLocal -ShouldRestart ([bool]$RestartApp) -SkipAutoClose ([bool]$NoRestart)
    exit 0
  }

  $insideAgyLocal = Test-InsideAntigravityProcess
  $wasRunning = [bool](@(Get-AntigravityGuiProcesses).Count -gt 0)
  $agyExe = Find-AntigravityExe

  if ($wasRunning -and $RestartApp -and (-not $NoRestart) -and (-not $insideAgyLocal)) {
    Write-Host "[Rudex] Closing Antigravity briefly..." -ForegroundColor Yellow
    Stop-AntigravityCleanly
  }

  $outLines = Invoke-RudexNode $InstallJs @("--sync-plugin")
  $installStatus = $null
  $activatorPath = $null
  $agyExeOut = $null
  foreach ($line in $outLines) {
    if ($line -match '^STATUS=(.+)$') { $installStatus = $Matches[1].Trim() }
    elseif ($line -match '^ACTIVATOR_PATH=(.+)$') { $activatorPath = $Matches[1].Trim() }
    elseif ($line -match '^AGY_EXE=(.+)$') { $agyExeOut = $Matches[1].Trim() }
  }
  $exeToUse = if ($agyExeOut) { $agyExeOut } else { $agyExe }

  if ($installStatus -eq "LOCKED_NEEDS_ACTIVATOR" -and $activatorPath -and (Test-Path -LiteralPath $activatorPath)) {
    if ($script:IsWin -and $RestartApp -and (-not $NoRestart) -and (-not $insideAgyLocal)) {
      if (-not (Test-SafeRudexActivatorPath $activatorPath)) {
        throw "Blocked unsafe activator path returned by install.js: $activatorPath"
      }
      Write-Host "[Rudex] Activating Rudex UI and restarting Antigravity..." -ForegroundColor Green
      Start-Process -FilePath "cmd.exe" -ArgumentList @("/d", "/s", "/c", "`"`"$activatorPath`"`"") -WindowStyle Hidden
    } elseif ($script:IsWin) {
      Write-Host "[Rudex] Skill synced and shell staged. Run: cmd /d /s /c `"`"$activatorPath`"`" (or restart Antigravity via Rudex) to unlock app.asar." -ForegroundColor Yellow
    } else {
      Write-Host "[Rudex] Skill synced and shell staged ($activatorPath). Close Antigravity and re-run install to finish activating." -ForegroundColor Yellow
    }
    exit 0
  }

  if ($RestartApp -and (-not $NoRestart) -and (-not $insideAgyLocal) -and $exeToUse) {
    Restart-AntigravityDetached $exeToUse
  } else {
    Write-Host "[Rudex] Skill installed! Restart Antigravity once to apply all updates in the UI." -ForegroundColor Green
  }
  exit 0
}

# Remote / standalone PowerShell mode (irm ... | iex or standalone install.ps1)
$DoStatus = [bool]($Status -or $Check -or ($env:RUDEX_STATUS -eq "1"))
$DoDryRun = [bool]($DryRun -or ($env:RUDEX_DRY_RUN -eq "1"))
$DoUninstall = [bool]($Uninstall -or ($env:RUDEX_UNINSTALL -eq "1"))
$DoKeepPlugin = [bool]($KeepPlugin -or ($env:RUDEX_KEEP_PLUGIN -eq "1"))
$DoRemovePlugin = [bool]((-not $DoKeepPlugin) -or ($RemovePlugin -and (-not $KeepPlugin)) -or (($env:RUDEX_REMOVE_PLUGIN -eq "1") -and (-not $DoKeepPlugin)))
$DoPluginOnly = [bool]($PluginOnly -or ($env:RUDEX_PLUGIN_ONLY -eq "1"))
$DoRestart = [bool]($RestartApp -or ($env:RUDEX_RESTART_APP -eq "1"))
$SkipRestart = [bool]($NoRestart -or ($env:RUDEX_NO_RESTART -eq "1"))

$homeTarget = if ($script:IsWin) {
  if ($env:USERPROFILE) { $env:USERPROFILE } else { $env:HOME }
} else {
  if ($env:HOME) { $env:HOME } else { $env:USERPROFILE }
}
$installedPluginDir = if ($homeTarget) { Join-RudexPath $homeTarget @(".gemini", "config", "plugins", "rudex") } else { "" }
$installedInstallJs = if ($installedPluginDir) { Join-RudexPath $installedPluginDir @("skills", "rudex", "scripts", "install.js") } else { "" }
$installedUninstallJs = if ($installedPluginDir) { Join-RudexPath $installedPluginDir @("skills", "rudex", "scripts", "uninstall.js") } else { "" }

# Fast-path for standalone -Status / -Check / -Uninstall when Rudex plugin is already installed locally
if ($DoStatus -and $installedInstallJs -and (Test-Path -LiteralPath $installedInstallJs)) {
  $null = Invoke-RudexNode $installedInstallJs @("--status")
  return
}
if ($DoUninstall -and $installedUninstallJs -and (Test-Path -LiteralPath $installedUninstallJs)) {
  Invoke-RudexUninstallAction -UninstallJsPath $installedUninstallJs -ShouldRemovePlugin $DoRemovePlugin -ShouldRestart ([bool]($DoRestart -and (-not $SkipRestart))) -SkipAutoClose $SkipRestart
  return
}

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$tempBaseRemote = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
$tempRoot = Join-Path $tempBaseRemote ("rudex-install-" + [Guid]::NewGuid().ToString("N"))
$zipPath = Join-Path $tempRoot "rudex.zip"
$sumsPath = Join-Path $tempRoot "SHA256SUMS.txt"
$extractDir = Join-Path $tempRoot "extracted"
$prevProgressPref = $ProgressPreference

try {
  $ProgressPreference = "SilentlyContinue"
  New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null

  if ($ExplicitBranch) {
    Assert-SafeRudexBranch $ExplicitBranch
    $zipUrl = "https://github.com/$RepoOwner/$RepoName/archive/refs/heads/$Branch.zip"
    Assert-TrustedGithubHttpsUrl $zipUrl
    Write-Host "[WARN] RUDEX_BRANCH override active ($Branch) -- downloading unverified branch archive (no SHA-256 check)." -ForegroundColor Yellow
    [void](Invoke-TrustedGithubWebRequest -Url $zipUrl -OutFile $zipPath)
  } else {
    $releaseApiUrl = "https://api.github.com/repos/$RepoOwner/$RepoName/releases/latest"
    Assert-TrustedGithubHttpsUrl $releaseApiUrl
    Write-Host "[Rudex] Querying latest verified GitHub Release for $RepoOwner/$RepoName..." -ForegroundColor Cyan
    $relContent = Invoke-TrustedGithubWebRequest -Url $releaseApiUrl -Accept "application/vnd.github+json"
    $relData = $relContent | ConvertFrom-Json
    if (-not $relData -or $relData.draft -or -not $relData.tag_name) {
      throw "Failed to resolve latest published GitHub Release for $RepoOwner/$RepoName."
    }
    $tagName = "$($relData.tag_name)".Trim()
    $relVer = ($tagName -replace '^[vV]', '').Trim()
    $expectedAssetName = "rudex-v$relVer.zip"
    $assets = @($relData.assets)
    $zipAsset = $assets | Where-Object { $_.name -and ($_.name.ToLowerInvariant() -eq $expectedAssetName.ToLowerInvariant()) -and $_.browser_download_url } | Select-Object -First 1
    if (-not $zipAsset) {
      $zipAsset = $assets | Where-Object { $_.name -and ($_.name -match '\.zip$') -and $_.browser_download_url } | Select-Object -First 1
    }
    $sumAsset = $assets | Where-Object { $_.name -and ($_.name -match '^(sha256sums|checksums)(\.txt)?$|\.sha256(\.txt)?$') -and $_.browser_download_url } | Select-Object -First 1
    if (-not $zipAsset) {
      throw "Release $tagName does not contain a downloadable .zip asset (set RUDEX_BRANCH=main only to explicitly opt into an unverified branch zip)."
    }
    if (-not $sumAsset) {
      throw "Release $tagName is missing SHA256SUMS.txt -- aborting fail-closed (set RUDEX_BRANCH=main only to explicitly opt into an unverified branch zip)."
    }
    $zipUrl = "$($zipAsset.browser_download_url)"
    $sumsUrl = "$($sumAsset.browser_download_url)"
    Assert-TrustedGithubHttpsUrl $zipUrl
    Assert-TrustedGithubHttpsUrl $sumsUrl

    Write-Host "[Rudex] Downloading $($zipAsset.name) ($tagName)..." -ForegroundColor Cyan
    [void](Invoke-TrustedGithubWebRequest -Url $zipUrl -OutFile $zipPath)
    [void](Invoke-TrustedGithubWebRequest -Url $sumsUrl -OutFile $sumsPath -Accept "text/plain, */*")

    $sumsText = Get-Content -LiteralPath $sumsPath -Raw -Encoding UTF8
    $expectedSha = Find-Sha256InSumsText -SumsText $sumsText -AssetName "$($zipAsset.name)"
    if (-not $expectedSha) {
      throw "SHA-256 entry for $($zipAsset.name) was not found in $($sumAsset.name) -- aborting."
    }
    $actualSha = Get-FileSha256Hex $zipPath
    if ($actualSha -ne $expectedSha) {
      throw "SHA-256 verification FAILED for $($zipAsset.name)! Expected $expectedSha, got $actualSha."
    }
    Write-Host "[Rudex] SHA-256 verified OK ($($actualSha.Substring(0, 12))...)." -ForegroundColor Green
  }

  Expand-RudexZipSafe -ZipPath $zipPath -DestDir $extractDir

  $sourceDir = Find-VerifiedRudexPluginDir -ExtractDir $extractDir -MaxDepth 3
  if (-not $sourceDir) {
    throw "Failed to locate verified rudex plugin.json with sibling install.js inside downloaded archive."
  }
  $sourceInstallJs = Join-RudexPath $sourceDir @("skills", "rudex", "scripts", "install.js")
  $sourceUninstallJs = Join-RudexPath $sourceDir @("skills", "rudex", "scripts", "uninstall.js")
  if (-not (Test-Path -LiteralPath $sourceInstallJs)) {
    throw "Installer script missing from archive: $sourceInstallJs"
  }

  if ($DoStatus) {
    $null = Invoke-RudexNode $sourceInstallJs @("--status")
    return
  }

  if ($DoDryRun) {
    $null = Invoke-RudexNode $sourceInstallJs @("--dry-run")
    return
  }

  if ($DoUninstall) {
    if (-not (Test-Path -LiteralPath $sourceUninstallJs)) {
      throw "Uninstaller script missing from archive: $sourceUninstallJs"
    }
    Invoke-RudexUninstallAction -UninstallJsPath $sourceUninstallJs -ShouldRemovePlugin $DoRemovePlugin -ShouldRestart ([bool]($DoRestart -and (-not $SkipRestart))) -SkipAutoClose $SkipRestart
    return
  }

  if ($DoPluginOnly) {
    $null = Invoke-RudexNode $sourceInstallJs @("--plugin-only")
    Write-Host "[Rudex] Skill installed into Antigravity ($installedPluginDir)." -ForegroundColor Green
    return
  }

  # Close running Antigravity before syncing plugin & app files when invoked from an external PowerShell
  # (prevents Windows 10 NTFS DELETE_PENDING / EPERM directory watcher locks on plugins\rudex & app.asar)
  $insideAgy = Test-InsideAntigravityProcess
  $wasRunningRemote = [bool](@(Get-AntigravityGuiProcesses).Count -gt 0)
  if ((-not $SkipRestart) -and $wasRunningRemote -and (-not $insideAgy)) {
    Write-Host "[Rudex] Closing Antigravity briefly so Windows releases file locks..." -ForegroundColor Yellow
    Stop-AntigravityCleanly
    Start-Sleep -Milliseconds 500
  }

  $env:RUDEX_ZIP_PATH = $zipPath
  $outLines = Invoke-RudexNode $sourceInstallJs @("--sync-plugin")
  Remove-Item Env:RUDEX_ZIP_PATH -ErrorAction SilentlyContinue
  $installStatus = $null
  $activatorPath = $null
  $agyExeOut = $null
  foreach ($line in $outLines) {
    if ($line -match '^STATUS=(.+)$') { $installStatus = $Matches[1].Trim() }
    elseif ($line -match '^ACTIVATOR_PATH=(.+)$') { $activatorPath = $Matches[1].Trim() }
    elseif ($line -match '^AGY_EXE=(.+)$') { $agyExeOut = $Matches[1].Trim() }
  }

  $exeToUse = if ($agyExeOut) { $agyExeOut } else { Find-AntigravityExe }

  if ($installStatus -eq "LOCKED_NEEDS_ACTIVATOR" -and $activatorPath -and (Test-Path -LiteralPath $activatorPath)) {
    if ((-not $script:IsWin) -or $SkipRestart -or $insideAgy) {
      if ($script:IsWin) {
        Write-Host "[Rudex] Skill files installed, but app.asar is locked by running Antigravity. Close Antigravity and run: cmd /d /s /c `"`"$activatorPath`"`"" -ForegroundColor Yellow
      } else {
        Write-Host "[Rudex] Skill files installed, but app.asar is locked ($activatorPath). Close Antigravity and re-run install." -ForegroundColor Yellow
      }
      return
    }
    if (-not (Test-SafeRudexActivatorPath $activatorPath)) {
      throw "Blocked unsafe activator path returned by install.js: $activatorPath"
    }
    Write-Host "[Rudex] Activating Rudex UI and restarting Antigravity..." -ForegroundColor Green
    Start-Process -FilePath "cmd.exe" -ArgumentList @("/d", "/s", "/c", "`"`"$activatorPath`"`"") -WindowStyle Hidden
  } elseif ((-not $SkipRestart) -and (-not $insideAgy) -and $exeToUse -and (Test-Path -LiteralPath $exeToUse)) {
    Restart-AntigravityDetached $exeToUse
  } elseif ($insideAgy) {
    Write-Host "[Rudex] Installed from inside Antigravity -- skipping auto-restart. Restart Antigravity once to apply updates." -ForegroundColor Yellow
  }

  $pluginTarget = Join-RudexPath $homeTarget @(".gemini", "config", "plugins", "rudex")
  Write-Host "[Rudex] Done! Rudex skill is installed in: $pluginTarget" -ForegroundColor Green
} finally {
  $ProgressPreference = $prevProgressPref
  Remove-Item Env:RUDEX_ZIP_PATH -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $tempRoot) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}
