# Copies server keys from .env.local to the linked Vercel project without printing them.
# Usage (from the project folder): powershell -ExecutionPolicy Bypass -File .\scripts\push-env.ps1
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$envFile = Join-Path $root '.env.local'
if (-not (Test-Path $envFile)) { Write-Host 'No .env.local found. Run scripts\set-key.ps1 first.' -ForegroundColor Red; exit 1 }

$names = @('GROQ_API_KEY', 'NEBIUS_API_KEY', 'LINQ_API_TOKEN', 'LINQ_WEBHOOK_SECRET')
$sent = 0
foreach ($name in $names) {
  $line = Get-Content $envFile | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -First 1
  if (-not $line) { continue }
  $value = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
  if (-not $value) { continue }
  Write-Host "Sending $name to Vercel..." -ForegroundColor Cyan
  $value | npx vercel env add $name --environment production,preview --sensitive --force --yes
  if ($LASTEXITCODE -eq 0) { $sent++; Write-Host "  OK" -ForegroundColor Green }
  else { Write-Host "  Failed (see message above)" -ForegroundColor Red }
}
if ($sent -gt 0) { Write-Host "Done: $sent key(s) sent. You can go back to Claude now." -ForegroundColor Green }
else { Write-Host 'Nothing was sent.' -ForegroundColor Red }
