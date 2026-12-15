# Saves an API key into .env.local without showing it on screen, checks it,
# and (if the project is linked to Vercel) sends it to Vercel too.
# Usage: powershell -ExecutionPolicy Bypass -File .\scripts\set-key.ps1            (Groq, the default)
#        powershell -ExecutionPolicy Bypass -File .\scripts\set-key.ps1 NEBIUS_API_KEY
param([string]$Name = 'GROQ_API_KEY')

$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $root '.env.local'
Write-Host ''
Write-Host "Paste your $Name and press Enter (it stays hidden):" -ForegroundColor Magenta
$secure = Read-Host -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) -replace '\s', '' }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }

if (-not $key) { Write-Host 'Nothing was pasted. Run it again.' -ForegroundColor Red; exit 1 }

if ($Name -eq 'GROQ_API_KEY') {
  try {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://api.groq.com/openai/v1/models' -Headers @{ Authorization = "Bearer $key" } | Out-Null
    Write-Host 'Groq accepted this key.' -ForegroundColor Green
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    Write-Host "Groq rejected this key (HTTP $code). Create a new key at console.groq.com/keys, copy all of it, and run this again." -ForegroundColor Red
    exit 1
  }
}

if ($Name -eq 'LINQ_API_TOKEN') {
  try {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://api.linqapp.com/api/partner/v3/chats?limit=1' -Headers @{ Authorization = "Bearer $key" } | Out-Null
    Write-Host 'Linq accepted this key.' -ForegroundColor Green
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -eq 401 -or $code -eq 403) {
      Write-Host "Linq rejected this key (HTTP $code). Copy the full API token from your Linq dashboard and run this again." -ForegroundColor Red
      exit 1
    }
    Write-Host "Linq answered HTTP $code. Saving the key anyway; Claude will check it." -ForegroundColor Yellow
  }
}

if ($Name -eq 'RESEND_API_KEY') {
  if (-not $key.StartsWith('re_')) { Write-Host 'Resend keys start with re_. Copy the full key from resend.com/api-keys and run this again.' -ForegroundColor Red; exit 1 }
  try {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://api.resend.com/domains' -Headers @{ Authorization = "Bearer $key" } | Out-Null
    Write-Host 'Resend accepted this key.' -ForegroundColor Green
  } catch {
    Write-Host 'Saved. Claude will check this key with a test email.' -ForegroundColor Yellow
  }
}

$lines = @()
if (Test-Path $envFile) { $lines = @(Get-Content $envFile | Where-Object { $_ -notmatch "^\s*$Name\s*=" }) }
$lines += "$Name=$key"
Set-Content -Path $envFile -Value $lines -Encoding ascii
Write-Host "Saved $Name ($($key.Length) characters)." -ForegroundColor Green

if (Test-Path (Join-Path $root '.vercel\project.json')) {
  Write-Host 'Sending it to Vercel...' -ForegroundColor Cyan
  Push-Location $root
  $key | npx vercel env add $Name -e production -e preview --sensitive --force --yes
  $ok = $LASTEXITCODE -eq 0
  Pop-Location
  if ($ok) { Write-Host 'Vercel updated. You can go back to Claude now.' -ForegroundColor Green }
  else { Write-Host 'Saved locally, but sending to Vercel failed (see above).' -ForegroundColor Red }
} else {
  Write-Host 'You can go back to Claude now.' -ForegroundColor Green
}
