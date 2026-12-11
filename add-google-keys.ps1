# GoodsKart: paste your two Google Maps keys here. They are saved only in your .env files on this laptop.
$Host.UI.RawUI.WindowTitle = 'GoodsKart - add Google Maps keys'
function Set-EnvLine($file, $name, $value) {
  $lines = @(); if (Test-Path $file) { $lines = Get-Content $file }
  $found = $false
  $lines = @($lines | ForEach-Object { if ($_ -match "^$name=") { $found = $true; "$name=$value" } else { $_ } })
  if (-not $found) { $lines += "$name=$value" }
  Set-Content -Path $file -Value $lines -Encoding utf8
}
Write-Host ''
Write-Host 'Paste the SERVER key (goodskart-server), then press Enter:' -ForegroundColor Cyan
$server = (Read-Host).Trim()
Write-Host 'Paste the BROWSER key (goodskart-browser), then press Enter:' -ForegroundColor Cyan
$browser = (Read-Host).Trim()
if (-not $server.StartsWith('AIza') -or -not $browser.StartsWith('AIza')) {
  Write-Host 'A key should start with AIza. Nothing was saved. Close this window and try again.' -ForegroundColor Red
  return
}
Set-EnvLine 'D:\goodskart\apps\api\.env' 'MAPS_PROVIDER' 'google'
Set-EnvLine 'D:\goodskart\apps\api\.env' 'GOOGLE_MAPS_SERVER_KEY' $server
Set-EnvLine 'D:\goodskart\apps\mobile\.env' 'EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY' $browser
Write-Host ''
Write-Host 'Saved. Restarting the API and Website windows...' -ForegroundColor Green
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'GoodsKart (API|Website 3000)' } | ForEach-Object { taskkill /PID $_.ProcessId /T /F | Out-Null }
foreach ($t in @(@('API','dev:api'), @('Website 3000','dev:web'))) {
  $cmd = "`$Host.UI.RawUI.WindowTitle='GoodsKart $($t[0]) - keep open'; Set-Location D:\goodskart; npm run $($t[1])"
  Start-Process powershell.exe -ArgumentList '-NoExit','-Command',$cmd -WorkingDirectory D:\goodskart
}
Write-Host 'Done. Wait one minute, then open http://localhost:3000 and Book a Truck. You can close this window.' -ForegroundColor Green
