# GoodsKart: paste your Razorpay TEST keys here. They are saved only in apps\api\.env on this laptop.
$Host.UI.RawUI.WindowTitle = 'GoodsKart - add Razorpay test keys'
function Set-EnvLine($file, $name, $value) {
  $lines = @(); if (Test-Path $file) { $lines = @(Get-Content $file) }
  $found = $false
  $lines = @($lines | ForEach-Object { if ($_ -match "^$name=") { $found = $true; "$name=$value" } else { $_ } })
  if (-not $found) { $lines += "$name=$value" }
  Set-Content -Path $file -Value $lines -Encoding utf8
}
Write-Host ''
Write-Host 'Paste the Razorpay Key Id (starts with rzp_test_), then press Enter:' -ForegroundColor Cyan
$id = (Read-Host).Trim()
Write-Host 'Paste the Razorpay Key Secret, then press Enter:' -ForegroundColor Cyan
$secret = (Read-Host).Trim()
if (-not $id.StartsWith('rzp_test_')) {
  Write-Host 'The Key Id must start with rzp_test_ (Test Mode keys). Nothing was saved. Close this window and try again.' -ForegroundColor Red
  return
}
if ($secret.Length -lt 10) { Write-Host 'The secret looks too short. Nothing was saved.' -ForegroundColor Red; return }
Set-EnvLine 'D:\goodskart\apps\api\.env' 'RAZORPAY_KEY_ID' $id
Set-EnvLine 'D:\goodskart\apps\api\.env' 'RAZORPAY_KEY_SECRET' $secret
Write-Host ''
Write-Host 'Saved. Restarting the API window...' -ForegroundColor Green
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'GoodsKart API' } | ForEach-Object { taskkill /PID $_.ProcessId /T /F | Out-Null }
$cmd = "`$Host.UI.RawUI.WindowTitle='GoodsKart API - keep open'; Set-Location D:\goodskart; npm run dev:api"
Start-Process powershell.exe -ArgumentList '-NoExit','-Command',$cmd -WorkingDirectory D:\goodskart
Write-Host 'Done. You can close this window and tell Claude "razorpay done".' -ForegroundColor Green
