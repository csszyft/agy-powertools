[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$entry = Join-Path $scriptDir "scripts/uninstall.mjs"

Write-Host "=====================================================" -ForegroundColor Yellow
Write-Host "  正在卸载 agy-powertools-mods-custom-ui 独立伴生插件..." -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor Yellow

& node $entry @args
$exitCode = $LASTEXITCODE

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
