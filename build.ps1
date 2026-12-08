$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$dl   = Join-Path $root 'downloads'
$app  = Join-Path $root 'app'
$dest = Join-Path $root 'AxForge'
New-Item -ItemType Directory -Force -Path $dl | Out-Null
try { Start-Transcript -Path (Join-Path $root 'build.log') -Force | Out-Null } catch {}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

# Returns $true only if the file is a complete, readable ZIP (has a valid "End of Central Directory").
function Test-Zip([string]$path) {
  try {
    $z = [IO.Compression.ZipFile]::OpenRead($path)
    try { return ($z.Entries.Count -gt 0) } finally { $z.Dispose() }
  } catch { return $false }
}

function Get-File([string[]]$urls, [string]$out, [int]$minMB, [bool]$isZip = $false) {
  if (Test-Path $out) {
    $ok = ((Get-Item $out).Length -gt ($minMB * 1MB))
    if ($ok -and $isZip) { $ok = Test-Zip $out }
    if ($ok) { Write-Host "  Using cached file: $out"; return $true }
    Write-Host "  Cached file is incomplete or corrupt - deleting it and downloading again"
    Remove-Item $out -Force -ErrorAction SilentlyContinue
  }
  foreach ($u in $urls) {
    $part = "$out.part"
    try {
      Write-Host "  Downloading: $u"
      Remove-Item $part -Force -ErrorAction SilentlyContinue
      Invoke-WebRequest -Uri $u -OutFile $part -UseBasicParsing -TimeoutSec 600
      $ok = ((Get-Item $part).Length -gt ($minMB * 1MB))
      if (-not $ok) { Write-Host "     file too small, skipping" }
      elseif ($isZip -and -not (Test-Zip $part)) { Write-Host "     downloaded ZIP is corrupt (incomplete download), skipping"; $ok = $false }
      if ($ok) { Move-Item $part $out -Force; return $true }
    } catch {
      Write-Host "     failed: $($_.Exception.Message)"
    }
    Remove-Item $part -Force -ErrorAction SilentlyContinue
  }
  return $false
}

try {
  Write-Host ''
  Write-Host '==========================================='
  Write-Host '      AxForge - Building the app'
  Write-Host '==========================================='

  # ---------- 1) Electron ----------
  Write-Host ''
  Write-Host '[1/2] Getting Electron ...'
  $electronZip = $null
  $manual = Get-ChildItem $dl -Filter 'electron-v*-win32-x64.zip' -ErrorAction SilentlyContinue | Where-Object { $_.Length -gt 50MB } | Select-Object -First 1
  if ($manual -and -not (Test-Zip $manual.FullName)) {
    Write-Host "  $($manual.Name) in 'downloads' is corrupt/incomplete - deleting it, will download a fresh copy"
    Remove-Item $manual.FullName -Force -ErrorAction SilentlyContinue
    $manual = $null
  }
  if ($manual) { $electronZip = $manual.FullName; Write-Host "  Using: $electronZip" }
  else {
    foreach ($v in @('33.4.11', '33.3.2', '32.3.3')) {
      $f = "electron-v$v-win32-x64.zip"
      $out = Join-Path $dl $f
      $urls = @(
        "https://cdn.npmmirror.com/binaries/electron/v$v/$f",
        "https://github.com/electron/electron/releases/download/v$v/$f",
        "https://registry.npmmirror.com/-/binary/electron/v$v/$f"
      )
      if (Get-File $urls $out 50 $true) { $electronZip = $out; break }
    }
  }
  if (-not $electronZip) {
    throw "Could not download Electron. Try a VPN, or download electron-v33.4.11-win32-x64.zip manually and put it in the 'downloads' folder next to this file."
  }

  # ---------- 2) Build app ----------
  Write-Host ''
  Write-Host '[2/2] Building AxForge.exe ...'
  Get-Process -Name 'AxForge' -ErrorAction SilentlyContinue | Stop-Process -Force
  Write-Host '  (Your saved settings in %AppData%\AxForge are kept - only the AxForge folder next to this file is replaced.)'
  Start-Sleep -Milliseconds 800
  if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  try { Expand-Archive -Path $electronZip -DestinationPath $dest -Force }
  catch {
    Remove-Item $electronZip -Force -ErrorAction SilentlyContinue
    throw "The Electron ZIP was corrupt and has been deleted. Just run Build_AxForge.cmd again to download a fresh copy. ($($_.Exception.Message))"
  }
  Rename-Item (Join-Path $dest 'electron.exe') 'AxForge.exe'
  Remove-Item (Join-Path $dest 'resources\default_app.asar') -Force -ErrorAction SilentlyContinue
  $appDest = Join-Path $dest 'resources\app'
  New-Item -ItemType Directory -Force -Path $appDest | Out-Null
  Copy-Item (Join-Path $app '*') $appDest -Recurse -Force        # package.json, main, preload, renderer, server (with its bundled ws), build
  Copy-Item (Join-Path $app 'build\icon.ico') (Join-Path $dest 'icon.ico') -Force

  Write-Host ''
  Write-Host 'Done!  Open:  AxForge\AxForge.exe  (no setup, no install - just double-click it).'
  Write-Host "Folder: $dest"
  Start-Process (Join-Path $dest 'AxForge.exe')
  try { Stop-Transcript | Out-Null } catch {}
  exit 0
}
catch {
  Write-Host ''
  Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
  try { Stop-Transcript | Out-Null } catch {}
  exit 1
}
