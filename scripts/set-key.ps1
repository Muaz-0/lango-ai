# Saves an API key into .env.local without showing it on screen.
# Usage: .\scripts\set-key.ps1            (Groq, the default)
#        .\scripts\set-key.ps1 NEBIUS_API_KEY
param([string]$Name = 'GROQ_API_KEY')

$envFile = Join-Path (Split-Path $PSScriptRoot -Parent) '.env.local'
Write-Host ''
Write-Host "Paste your $Name and press Enter (it stays hidden):" -ForegroundColor Magenta
$secure = Read-Host -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }

if (-not $key) { Write-Host 'Nothing was pasted. Run it again.' -ForegroundColor Red; exit 1 }

$lines = @()
if (Test-Path $envFile) { $lines = @(Get-Content $envFile | Where-Object { $_ -notmatch "^\s*$Name\s*=" }) }
$lines += "$Name=$key"
Set-Content -Path $envFile -Value $lines -Encoding ascii
Write-Host "Saved $Name ($($key.Length) characters). You can go back to Claude now." -ForegroundColor Green
