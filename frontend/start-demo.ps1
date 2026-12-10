# Builds and serves the offline Team Nova demonstration on http://127.0.0.1:5373
# Usage: .\start-demo.ps1            (opens your browser)
#        .\start-demo.ps1 -NoBrowser
param([switch]$NoBrowser)

$url = 'http://127.0.0.1:5373'
Set-Location -LiteralPath $PSScriptRoot

if (Get-NetTCPConnection -State Listen -LocalPort 5373 -ErrorAction SilentlyContinue) {
    Write-Host "Something is already serving on port 5373: $url"
    if (-not $NoBrowser) { Start-Process $url }
    exit 0
}
if (-not (Test-Path node_modules)) {
    npm install --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if (-not $NoBrowser) { Start-Process $url }
Write-Host "Serving $url  (press Ctrl+C to stop)"
npm run preview
