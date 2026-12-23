param(
    [switch]$ForceInterop,
    [switch]$InteropOnly
)

$ErrorActionPreference = 'Stop'

$sysRoot   = if ($env:SystemRoot) { $env:SystemRoot } else { 'C:\Windows' }
$engineDir = Split-Path -Parent $PSScriptRoot
$srcDir    = $PSScriptRoot
$binDir    = Join-Path $engineDir 'bin'

if (-not (Test-Path $binDir)) {
    New-Item -ItemType Directory -Path $binDir -Force | Out-Null
}

$interopDll = Join-Path $binDir 'Interop.UIAutomationClient.dll'
if ($ForceInterop -or -not (Test-Path $interopDll)) {
    Write-Host "Generating $interopDll from UIAutomationCore.dll..."
    Add-Type -TypeDefinition @"
using System;
using System.Reflection;
using System.Reflection.Emit;
using System.Runtime.InteropServices;

public static class UiaInteropGen {
    [DllImport("oleaut32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    private static extern void LoadTypeLibEx(string szFile, int regkind, [MarshalAs(UnmanagedType.Interface)] out object pptlib);

    private class Sink : ITypeLibImporterNotifySink {
        public void ReportEvent(ImporterEventKind eventKind, int eventCode, string eventMsg) { }
        public Assembly ResolveRef(object typeLib) { return null; }
    }

    public static void Generate(string uiaDll, string outPath) {
        object tlb;
        LoadTypeLibEx(uiaDll, 2 /* REGKIND_NONE */, out tlb);
        TypeLibConverter conv = new TypeLibConverter();
        AssemblyBuilder asm = conv.ConvertTypeLibToAssembly(
            tlb, outPath, TypeLibImporterFlags.None, new Sink(), null, null, "UIAutomationClient", null
        );
        asm.Save(System.IO.Path.GetFileName(outPath));
    }
}
"@
    Push-Location $binDir
    try {
        if (Test-Path $interopDll) { Remove-Item $interopDll -Force }
        [UiaInteropGen]::Generate((Join-Path $sysRoot 'System32\UIAutomationCore.dll'), $interopDll)
    } finally {
        Pop-Location
    }
}

if ($InteropOnly) { exit 0 }

$fx = Join-Path $sysRoot 'Microsoft.NET\Framework64\v4.0.30319'
$csc = Join-Path $fx 'csc.exe'
$stageDir = Join-Path $binDir '.build_stage'
if (-not (Test-Path $stageDir)) {
    New-Item -ItemType Directory -Path $stageDir -Force | Out-Null
}
$outExe = Join-Path $stageDir 'rudex-pc.exe'
$targetExe = Join-Path $binDir 'rudex-pc.exe'
$csFiles = Get-ChildItem -Path $srcDir -Filter '*.cs' | Sort-Object Name | ForEach-Object { $_.FullName }

$winmdDir = Join-Path $sysRoot 'System32\WinMetadata'
$refs = @(
    $interopDll,
    (Join-Path $fx 'System.dll'),
    (Join-Path $fx 'System.Core.dll'),
    (Join-Path $fx 'System.Drawing.dll'),
    (Join-Path $fx 'System.Windows.Forms.dll'),
    (Join-Path $fx 'System.Runtime.dll'),
    (Join-Path $fx 'System.Runtime.InteropServices.WindowsRuntime.dll'),
    (Join-Path $fx 'System.Runtime.WindowsRuntime.dll'),
    (Join-Path $winmdDir 'Windows.Foundation.winmd'),
    (Join-Path $winmdDir 'Windows.Globalization.winmd'),
    (Join-Path $winmdDir 'Windows.Graphics.winmd'),
    (Join-Path $winmdDir 'Windows.Media.winmd'),
    (Join-Path $winmdDir 'Windows.Storage.winmd')
)

$argList = @('/nologo', '/codepage:65001', '/target:exe', '/platform:x64', '/optimize+', '/unsafe+', '/langversion:5', '/warn:4', "/out:$outExe")
foreach ($r in $refs) { $argList += "/reference:$r" }
$argList += $csFiles

Write-Host "Compiling $($csFiles.Count) C# files -> $targetExe..."
& $csc @argList
if ($LASTEXITCODE -ne 0) {
    Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue
    throw "csc.exe failed with exit code $LASTEXITCODE"
}

try {
    Copy-Item -Path $outExe -Destination $targetExe -Force
} catch {
    $oldExe = Join-Path $binDir ("rudex-pc.exe.old-" + $PID + "-" + [DateTime]::UtcNow.ToString('yyyyMMddHHmmss'))
    Move-Item -Path $targetExe -Destination $oldExe -Force
    Copy-Item -Path $outExe -Destination $targetExe -Force
}
Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue
Get-ChildItem -Path $binDir -Filter 'rudex-pc*.old*' -ErrorAction SilentlyContinue | ForEach-Object {
    try { Remove-Item $_.FullName -Force -ErrorAction Stop } catch { }
}
Write-Host "Build succeeded: $targetExe"
