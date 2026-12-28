param(
    [string]$ClientKey = 'mgb6ry6r2ru7hnw0',
    [string]$Note = 'Fix main package limit with resource subpackage and stripped engine',
    [string]$Proxy = 'http://127.0.0.1:10808'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
& node (Join-Path $PSScriptRoot 'check-tiktok.cjs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($Proxy) {
    $env:HTTP_PROXY = $Proxy
    $env:HTTPS_PROXY = $Proxy
}
& ttmg.cmd upload -ck $ClientKey -d (Join-Path $projectRoot 'build/tiktok') -n $Note
exit $LASTEXITCODE
