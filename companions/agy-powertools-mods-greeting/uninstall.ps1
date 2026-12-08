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
    if ($env:APPDATA) { $candidates += (Join-Path (Join-Path (Join-Path $env:APPDATA "Antigravity") "bin") "agy-node.cmd") }
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    return $null
}

$exitCode = 0
try {
    $NodeBin = Find-NodeRuntime
    if (-not $NodeBin) { throw "未找到 Node.js 运行时。" }
    $safeDir = if ($env:TEMP -and (Test-Path -LiteralPath $env:TEMP)) { $env:TEMP } else { $env:USERPROFILE }
    Set-Location -LiteralPath $safeDir
    $uninstallMjs = Join-Path (Join-Path $ScriptDir "scripts") "uninstall.mjs"
    $nodeArgs = @($uninstallMjs)
    if ($HomeDir -and $HomeDir.Trim()) { $nodeArgs += @("--home", $HomeDir.Trim()) }
    if ($PurgeData) { $nodeArgs += "--purge-data" }
    & $NodeBin @nodeArgs
    if ($LASTEXITCODE -ne 0) { throw "卸载脚本返回非零退出码：$LASTEXITCODE" }
    Write-Host "卸载完成！" -ForegroundColor Green
} catch {
    Write-Host "卸载失败：$($_.Exception.Message)" -ForegroundColor Red
    $exitCode = 1
}

if (-not $NoPause) {
    Start-Sleep -Seconds 3
}
exit $exitCode
