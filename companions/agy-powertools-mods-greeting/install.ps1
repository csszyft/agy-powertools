param(
    [string]$HomeDir = "",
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
    if (-not $NodeBin) { throw "未找到 Node.js 22+ 或 Antigravity 内置运行时，请先安装 Node.js 或启动一次 Antigravity。" }
    $installMjs = Join-Path (Join-Path $ScriptDir "scripts") "install.mjs"
    if ($HomeDir -and $HomeDir.Trim()) {
        & $NodeBin $installMjs --home $HomeDir.Trim()
    } else {
        & $NodeBin $installMjs
    }
    if ($LASTEXITCODE -ne 0) { throw "安装脚本返回非零退出码：$LASTEXITCODE" }
    Write-Host ""
    Write-Host "安装完成！Antigravity 会自动发现并加载插件，可在「Powertools -> 设置 -> 常规与外观」自由修改首页欢迎语称谓（默认留空不替换）。" -ForegroundColor Green
} catch {
    Write-Host "安装失败：$($_.Exception.Message)" -ForegroundColor Red
    $exitCode = 1
}

if (-not $NoPause) {
    Write-Host "按任意键关闭窗口，或 5 秒后自动退出..." -ForegroundColor Yellow
    try {
        if ($Host.UI.RawUI.KeyAvailable) { $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown") }
        else { Start-Sleep -Seconds 5 }
    } catch { Start-Sleep -Seconds 3 }
}
exit $exitCode
