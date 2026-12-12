# Copies server keys from .env.local to the linked Vercel project without printing them.
# Usage: .\scripts\push-env.ps1
$envFile = Join-Path (Split-Path $PSScriptRoot -Parent) '.env.local'
$names = @('GROQ_API_KEY', 'NEBIUS_API_KEY', 'LINQ_API_TOKEN', 'LINQ_WEBHOOK_SECRET')

foreach ($name in $names) {
  $line = Get-Content $envFile | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -First 1
  if (-not $line) { continue }
  $value = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
  if (-not $value) { continue }
  foreach ($target in @('production', 'preview')) {
    npx vercel env rm $name $target --yes 2>$null | Out-Null
    $value | npx vercel env add $name $target | Out-Null
  }
  Write-Host "Sent $name to Vercel (production and preview)." -ForegroundColor Green
}
Write-Host 'Done. You can go back to Claude now.' -ForegroundColor Green
