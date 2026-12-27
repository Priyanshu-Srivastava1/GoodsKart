# GoodsKart: switches on your WhatsApp number (docs/whatsapp-login.md, step 5).
# Asks Meta to register the number and to send its messages to your app. Nothing is saved on this computer.
$ErrorActionPreference = 'Stop'
$graph = 'https://graph.facebook.com/v24.0'
Write-Host 'Open your Meta app > WhatsApp > API Setup and copy these from that page.' -ForegroundColor Cyan
$secure = Read-Host 'Access token' -AsSecureString
$token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
$phoneId = (Read-Host 'Phone number ID (of your own number, not the test number)').Trim()
$accountId = (Read-Host 'WhatsApp Business Account ID').Trim()
$pin = (Read-Host 'Choose a 6-digit PIN for this number and write it down').Trim()
if ($phoneId -notmatch '^\d+$' -or $accountId -notmatch '^\d+$' -or $pin -notmatch '^\d{6}$') {
  Write-Host 'The two IDs must be digits only, and the PIN exactly 6 digits. Nothing was changed. Run this again.' -ForegroundColor Red
  return
}
$headers = @{ Authorization = "Bearer $token" }
function Invoke-Meta($what, $url, $body) {
  try {
    Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body ($body | ConvertTo-Json) | Out-Null
    Write-Host "OK: $what" -ForegroundColor Green
    return $true
  } catch {
    Write-Host "Failed: $what" -ForegroundColor Red
    Write-Host $(if ($_.ErrorDetails.Message) { $_.ErrorDetails.Message } else { $_.Exception.Message })
    return $false
  }
}
$registered = Invoke-Meta 'number registered' "$graph/$phoneId/register" @{ messaging_product = 'whatsapp'; pin = $pin }
$connected = Invoke-Meta 'messages go to your app' "$graph/$accountId/subscribed_apps" @{}
if ($registered -and $connected) { Write-Host 'Done. Publish the app if you have not, then try signing in on the website.' -ForegroundColor Green }
