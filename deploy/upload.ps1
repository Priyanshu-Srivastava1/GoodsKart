# From Ved's laptop: packs D:\goodskart (no node_modules, .env or builds) and copies it to the server.
#   powershell -ExecutionPolicy Bypass -File D:\goodskart\deploy\upload.ps1 -Server 1.2.3.4
param([Parameter(Mandatory = $true)][string]$Server, [string]$User = 'root')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$zip = Join-Path $env:TEMP 'goodskart-upload.tgz'
Push-Location $root
tar -czf $zip --exclude=node_modules --exclude=.git --exclude=dist --exclude=dist-e2e --exclude=.next --exclude=.expo `
  --exclude=.env --exclude=.env.local --exclude=uploads --exclude=*.log --exclude=deploy/api.env --exclude=deploy/.env .
Pop-Location
scp $zip "${User}@${Server}:/root/goodskart-upload.tgz"
ssh "${User}@${Server}" "mkdir -p /root/goodskart && tar -xzf /root/goodskart-upload.tgz -C /root/goodskart && rm /root/goodskart-upload.tgz && echo Uploaded."
Write-Host "Code is on the server in /root/goodskart"
