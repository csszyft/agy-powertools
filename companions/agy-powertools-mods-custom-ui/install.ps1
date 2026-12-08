[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$entry = Join-Path $scriptDir "scripts/install.mjs"

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  正在安装 agy-powertools-mods-custom-ui 独立伴生插件..." -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan

& node $entry @args
$exitCode = $LASTEXITCODE

if ($exitCode -eq 0) {
    Write-Host ""
    Write-Host "[OK] 安装已完成！可在 Antigravity 插件页查看并管理。" -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host "[!] 安装未成功，退出码：$exitCode" -ForegroundColor Red
}

try {
    if ($Host.UI.RawUI.KeyAvailable) {
        $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
    } else {
        Start-Sleep -Seconds 2
    }
} catch {
    Start-Sleep -Seconds 1
}
exit $exitCode
