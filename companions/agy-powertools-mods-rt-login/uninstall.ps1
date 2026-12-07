param(
    [string]$HomeDir = "",
    [switch]$PurgeData,
    [switch]$NoPause
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Find-NodeRuntime {
    $candidates = @()
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { $candidates += $cmd.Source }
    if ($env:ProgramFiles) { $candidates += (Join-Path (Join-Path $env:ProgramFiles "nodejs") "node.exe") }
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    return $null
}

$exitCode = 0
try {
    $NodeBin = Find-NodeRuntime
    if (-not $NodeBin) { throw "未找到 Node.js 运行时。" }
    $uninstallMjs = Join-Path (Join-Path $ScriptDir "scripts") "uninstall.mjs"
    $cliArgs = @($uninstallMjs)
    if ($HomeDir -and $HomeDir.Trim()) { $cliArgs += @("--home", $HomeDir.Trim()) }
    if ($PurgeData) { $cliArgs += "--purge-data" }
    & $NodeBin @cliArgs
    if ($LASTEXITCODE -ne 0) { throw "卸载脚本返回非零退出码：$LASTEXITCODE" }
} catch {
    Write-Host "卸载失败：$($_.Exception.Message)" -ForegroundColor Red
    $exitCode = 1
}

if (-not $NoPause) {
    try {
        if ($Host.UI.RawUI.KeyAvailable) { $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown") }
        else { Start-Sleep -Seconds 3 }
    } catch { Start-Sleep -Seconds 2 }
}
exit $exitCode
