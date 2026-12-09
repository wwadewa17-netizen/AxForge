# AxForge - puts the shared voice server on Cloudflare Workers (free plan, no credit card, never sleeps).
# Run it through deploy.cmd (double-click). Needs Node.js (https://nodejs.org, the LTS installer) - nothing else.
$ErrorActionPreference = 'Continue'
Set-Location $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '[X] Node.js is not installed. Install the LTS version from https://nodejs.org , then run deploy.cmd again.' -ForegroundColor Red
  Start-Process 'https://nodejs.org'
  exit 1
}

Write-Host ''
Write-Host '==========================================='
Write-Host '   AxForge - voice server on Cloudflare'
Write-Host '==========================================='
Write-Host ''
Write-Host 'Step 1/3: log in to Cloudflare. A browser page opens: sign in (or create a FREE account - no credit card) and press Allow.'
& npx --yes wrangler@4 login
if ($LASTEXITCODE -ne 0) { Write-Host '[X] Login failed - run deploy.cmd again.' -ForegroundColor Red; exit 1 }

Write-Host ''
Write-Host 'Step 2/3: uploading the voice server. (If it asks for a workers.dev name, type any name you like, letters and numbers.)'
& npx --yes wrangler@4 deploy
if ($LASTEXITCODE -ne 0) { Write-Host '[X] Upload failed - read the message above.' -ForegroundColor Red; exit 1 }

Write-Host ''
Write-Host 'Step 3/3: connect the app to it.'
Write-Host 'Look at the lines above: copy the address that looks like  https://axforge-voice.YOURNAME.workers.dev'
$u = (Read-Host 'Paste it here and press Enter').Trim().TrimEnd('/')
$wss = $null
if ($u -match '^https?://([^/\s]+)$') { $wss = 'wss://' + $Matches[1] }
elseif ($u -match '^wss://[^/\s]+$') { $wss = $u }
if (-not $wss) { Write-Host '[X] That does not look like an address. Put it in app\package.json yourself: "voiceServer": "wss://..."' -ForegroundColor Yellow; exit 1 }

try {
  $h = $wss -replace '^wss://', 'https://'
  $r = Invoke-WebRequest -UseBasicParsing -Uri ($h + '/health') -TimeoutSec 20
  Write-Host ('  server answers: ' + $r.Content) -ForegroundColor Green
} catch { Write-Host '  (could not test it right now - it may need a minute after the first upload)' -ForegroundColor Yellow }

$pkgPath = Join-Path $PSScriptRoot '..\app\package.json'
if (Test-Path $pkgPath) {
  $t = [IO.File]::ReadAllText($pkgPath)
  if ($t -match '"voiceServer"\s*:') {
    $t = [regex]::Replace($t, '"voiceServer"\s*:\s*"[^"]*"', ('"voiceServer": "' + $wss + '"'))
    [IO.File]::WriteAllText($pkgPath, $t, $utf8)
    Write-Host ''
    Write-Host ('  app\package.json updated:  "voiceServer": "' + $wss + '"') -ForegroundColor Green
    Write-Host '  Last step: run AxForge.cmd, choose 2 (publish) and upload GitHub_Upload to GitHub. Everyone gets the new server within 10 minutes, no app update needed.'
  }
} else {
  Write-Host ''
  Write-Host ('  Put this in app\package.json:   "voiceServer": "' + $wss + '"')
}
