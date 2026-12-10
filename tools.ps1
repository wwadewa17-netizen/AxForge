# AxForge tools (one file for everything):   tools.ps1 -Mode build | publish | check     (AxForge.cmd shows a menu)
#   build   : portable test copy in the folder "AxForge"         (downloads Electron once)
#   publish : new VERSION. Writes version + date, builds AxForge-Setup.exe, prepares the folder "GitHub_Upload".
#             Everyone gets the update screen and must update.
#   check   : tells you which version GitHub shows to users right now
param([ValidateSet('build', 'publish', 'check')][string]$Mode = 'publish')
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root
$inv  = [Globalization.CultureInfo]::InvariantCulture
$utf8 = New-Object System.Text.UTF8Encoding($false)      # UTF-8 WITHOUT BOM (a BOM would break the update check)
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-Repo {
  $r = 'wwadewa17-netizen/AxForge'
  try { $cs = [IO.File]::ReadAllText((Join-Path $root 'setup\Setup.cs')); if ($cs -match 'Repo\s*=\s*"([^"]+)"') { $r = $Matches[1] } } catch {}
  return $r
}
function Compare-Ver([string]$a, [string]$b) {
  $pa = @($a.Split('.') | ForEach-Object { [int]$_ }); $pb = @($b.Split('.') | ForEach-Object { [int]$_ })
  $n = [Math]::Max($pa.Count, $pb.Count)
  for ($i = 0; $i -lt $n; $i++) {
    $x = 0; $y = 0
    if ($i -lt $pa.Count) { $x = $pa[$i] }
    if ($i -lt $pb.Count) { $y = $pb[$i] }
    if ($x -gt $y) { return 1 }
    if ($x -lt $y) { return -1 }
  }
  return 0
}
# reads a JSON file of the repo as it REALLY is on GitHub now (by commit id, so no cache can show an old file).
# Returns the parsed object, or $null (the reason is then in $script:liveErr)
function Get-LiveJson([string]$repo, [string]$file) {
  $script:liveErr = ''
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
  $ticks = [DateTime]::UtcNow.Ticks
  $url = "https://raw.githubusercontent.com/$repo/main/${file}?t=$ticks"
  try {
    $h = @{ 'User-Agent' = 'AxForge-Publisher'; 'Accept' = 'application/vnd.github.sha' }
    $r = Invoke-WebRequest -UseBasicParsing -Uri "https://api.github.com/repos/$repo/commits/main?t=$ticks" -Headers $h -TimeoutSec 15
    $sha = $r.Content; if ($sha -is [byte[]]) { $sha = [Text.Encoding]::ASCII.GetString($sha) }
    $sha = ([string]$sha).Trim()
    if ($sha -match '^[0-9a-fA-F]{40}$') { $url = "https://raw.githubusercontent.com/$repo/$sha/$file" }
  } catch {}
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri $url -Headers @{ 'User-Agent' = 'AxForge-Publisher'; 'Cache-Control' = 'no-cache' } -TimeoutSec 15
    $t = $r.Content; if ($t -is [byte[]]) { $t = [Text.Encoding]::UTF8.GetString($t) }
    $t = ([string]$t).TrimStart([char]0xFEFF)
    return ($t | ConvertFrom-Json)
  } catch {
    $msg = $_.Exception.Message
    if ($msg -match '404') { $script:liveErr = "$file was NOT FOUND on GitHub (branch main)" } else { $script:liveErr = $msg }
  }
  return $null
}
# the version that is on GitHub now
function Get-LiveVersion([string]$repo) {
  $j = Get-LiveJson $repo 'app/package.json'
  if ($j -and $j.version) { return [string]$j.version }
  if ($j) { $script:liveErr = 'there is no version inside app/package.json on GitHub' }
  return $null
}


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


function Invoke-Build {
  $dl   = Join-Path $root 'downloads'
  $app  = Join-Path $root 'app'
  $dest = Join-Path $root 'AxForge'
  New-Item -ItemType Directory -Force -Path $dl | Out-Null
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
      throw "The Electron ZIP was corrupt and has been deleted. Just run AxForge.cmd (option 1) again to download a fresh copy. ($($_.Exception.Message))"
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
    exit 0
  }
  catch {
    Write-Host ''
    Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  }
}

function Invoke-Publish([bool]$CheckOnly) {
  try {
    Write-Host ''
    Write-Host '==========================================='
    Write-Host '      AxForge - Publish a new version'
    Write-Host '==========================================='

    # ---------- 1) version ----------
    $pkgPath = Join-Path $root 'app\package.json'
    $pkg = [IO.File]::ReadAllText($pkgPath)
    if ($pkg -notmatch '"version"\s*:\s*"([^"]+)"') { throw 'Could not find "version" in app\package.json' }
    $cur = $Matches[1]
    $parts = $cur.Split('.'); $n = 0
    if ([int]::TryParse($parts[$parts.Length - 1], [ref]$n)) { $parts[$parts.Length - 1] = [string]($n + 1); $next = ($parts -join '.') } else { $next = "$cur.1" }
    $repo = Get-Repo
    Write-Host ''
    Write-Host "Repo            : $repo"
    Write-Host "This folder     : $cur"
    $live = Get-LiveVersion $repo
    if ($live) { Write-Host "On GitHub now   : $live" } else { Write-Host "On GitHub now   : (could not read)  $script:liveErr" -ForegroundColor Yellow }
    if ($CheckOnly) {
      Write-Host ''
      if (-not $live) {
        Write-Host '[!] Users CANNOT see updates right now. Fix:' -ForegroundColor Red
        Write-Host '    - the repo must be PUBLIC, branch "main", and the file app/package.json must exist at the TOP of the repo'
        Write-Host '    - upload the CONTENTS of GitHub_Upload (not the folder itself) and press "Commit changes"'
      } elseif ((Compare-Ver $cur $live) -gt 0) {
        Write-Host "[!] GitHub has an OLDER version ($live). Run AxForge.cmd (option 2) and upload GitHub_Upload." -ForegroundColor Yellow
      } elseif ((Compare-Ver $cur $live) -lt 0) {
        Write-Host "[!] GitHub has a NEWER version ($live) than this folder ($cur)." -ForegroundColor Yellow
      } else {
        Write-Host "[OK] GitHub has version $live. Everyone on an older version will get the update screen." -ForegroundColor Green
      }
      exit 0
    }
    $def = $next
    if ($live) { try { if ((Compare-Ver $cur $live) -gt 0) { $def = $cur } } catch {} } else { $def = $cur }
    if ($def -eq $cur) { Write-Host "(version $cur is not on GitHub yet - normal for the first upload - press Enter to publish it as is)" -ForegroundColor DarkGray }
    $in = Read-Host "Version to publish (press Enter for $def)"
    if ([string]::IsNullOrWhiteSpace($in)) { $in = $def }
    $in = $in.Trim()
    if ($in -notmatch '^\d+(\.\d+)*$') { throw "Bad version '$in' - use numbers and dots only, for example 1.2" }
    if ($live -and $in -eq $live) {
      Write-Host 'GitHub already has this version - users will NOT see an update.' -ForegroundColor Yellow
      $a = Read-Host 'Continue anyway? (y/N)'
      if ($a -notmatch '^[yY]') { throw 'Cancelled.' }
    }
    $today = (Get-Date).ToString('yyyy-MM-dd', $inv)

    $pkg = [regex]::Replace($pkg, '"version"\s*:\s*"[^"]*"', ('"version": "' + $in + '"'))
    if ($pkg -match '"releaseDate"') { $pkg = [regex]::Replace($pkg, '"releaseDate"\s*:\s*"[^"]*"', ('"releaseDate": "' + $today + '"')) }
    else { $pkg = [regex]::Replace($pkg, '("version"\s*:\s*"[^"]*")', ('$1,' + "`r`n" + '  "releaseDate": "' + $today + '"')) }
    $null = $pkg | ConvertFrom-Json                         # make sure the JSON is still valid
    [IO.File]::WriteAllText($pkgPath, $pkg, $utf8)
    Write-Host "  -> version $in  ($today)" -ForegroundColor Green

    # ---------- 2) Setup.exe ----------
    Write-Host ''
    Write-Host 'Building AxForge-Setup.exe ...'
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
    if (-not (Test-Path $csc)) { throw 'csc.exe not found. Install .NET Framework 4.x (it ships with Windows 10/11).' }
    $rel = Join-Path $root 'release'
    New-Item -ItemType Directory -Force -Path $rel | Out-Null
    $setupExe = Join-Path $rel 'AxForge-Setup.exe'

    # backup copy of the app files, embedded INSIDE Setup.exe: if GitHub is blocked on the user's network,
    # the first install still finishes (no VPN needed)
    $embZip = Join-Path $rel 'app.zip'
    Remove-Item $embZip -Force -ErrorAction SilentlyContinue
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zfs = [IO.File]::Open($embZip, [IO.FileMode]::Create)
    $za  = New-Object IO.Compression.ZipArchive($zfs, [IO.Compression.ZipArchiveMode]::Create)
    $appRoot = (Join-Path $root 'app').TrimEnd('\') + '\'
    foreach ($f in Get-ChildItem (Join-Path $root 'app') -Recurse -File) {
      $entry = 'app/' + $f.FullName.Substring($appRoot.Length).Replace('\', '/')
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($za, $f.FullName, $entry, [IO.Compression.CompressionLevel]::Optimal)
    }
    $za.Dispose(); $zfs.Dispose()

    # version info (Properties > Details) + manifest (asInvoker, no admin) + real icon: fewer SmartScreen / antivirus warnings
    $v4 = @($in.Split('.')); while ($v4.Count -lt 4) { $v4 += '0' }; $v4 = ($v4[0..3] -join '.')
    $asmInfo = Join-Path $rel 'AssemblyInfo.cs'
    $tpl = [IO.File]::ReadAllText((Join-Path $root 'setup\AssemblyInfo.template.cs')).Replace('@VERSION4@', $v4).Replace('@VERSION@', $in)
    [IO.File]::WriteAllText($asmInfo, $tpl, (New-Object System.Text.UTF8Encoding($true)))
    & $csc /nologo /target:winexe /optimize+ /debug- /codepage:65001 "/out:$setupExe" "/win32icon:app\build\icon.ico" "/win32manifest:setup\Setup.manifest" "/resource:$embZip,app.zip" "/resource:app\renderer\logo.png,logo.png" `
      /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll setup\Setup.cs $asmInfo
    Remove-Item $asmInfo -Force -ErrorAction SilentlyContinue
    Remove-Item $embZip -Force -ErrorAction SilentlyContinue
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $setupExe)) { throw 'Setup build failed.' }

    # ---------- 3) GitHub_Upload folder ----------
    Write-Host ''
    Write-Host 'Preparing the GitHub_Upload folder ...'
    $out = Join-Path $root 'GitHub_Upload'
    if (Test-Path $out) { Remove-Item $out -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $out | Out-Null
    Copy-Item (Join-Path $root 'app')   -Destination $out -Recurse -Force
    Copy-Item (Join-Path $root 'setup') -Destination $out -Recurse -Force
    foreach ($f in 'README.md', 'README_FOR_CLAUDE.md', 'tools.ps1', 'AxForge.cmd', '.gitignore') {
      $p = Join-Path $root $f; if (Test-Path $p) { Copy-Item $p -Destination $out -Force }
    }
    $vc = Join-Path $root 'voice-cloudflare'
    if (Test-Path $vc) { Copy-Item $vc -Destination $out -Recurse -Force }
    Copy-Item $setupExe -Destination $out -Force

    # repo name is read from setup\Setup.cs (Cfg.Repo) so it only lives in one place
    $repo = 'wwadewa17-netizen/AxForge'
    $cs = [IO.File]::ReadAllText((Join-Path $root 'setup\Setup.cs'))
    if ($cs -match 'Repo\s*=\s*"([^"]+)"') { $repo = $Matches[1] }
    $url = "https://github.com/$repo/upload/main"

    Write-Host ''
    Write-Host '==========================================='
    Write-Host "  READY  -  version $in"
    Write-Host '==========================================='
    Write-Host ''
    Write-Host '  Now, in the GitHub page that just opened:'
    Write-Host '   1) In the folder GitHub_Upload: press Ctrl+A (select everything inside it)'
    Write-Host '   2) Drag it into the GitHub page and wait for the upload to finish'
    Write-Host '   3) Press the green "Commit changes" button'
    Write-Host ''
    Write-Host '  That is all. Everyone who opens the app will get the Update page.'
    Write-Host "  (Page: $url)"
    Start-Process explorer.exe $out
    Start-Process $url
    Write-Host ''
    Read-Host '  After you press "Commit changes" on GitHub, come back here and press Enter to VERIFY'
    $ok = $false
    for ($k = 1; $k -le 6; $k++) {
      $v = Get-LiveVersion $repo
      if ($v -eq $in) { $ok = $true; break }
      if ($v) { Write-Host "  GitHub still shows version $v  (attempt $k of 6) ..." -ForegroundColor Yellow }
      else { Write-Host "  Cannot read it yet: $script:liveErr  (attempt $k of 6) ..." -ForegroundColor Yellow }
      if ($k -lt 6) { Start-Sleep -Seconds 10 }
    }
    Write-Host ''
    if ($ok) {
      Write-Host "  [OK] GitHub has version $in - users will now get the update screen." -ForegroundColor Green
    } else {
      Write-Host '  [!] GitHub does NOT show the new version yet. Check:' -ForegroundColor Red
      Write-Host '      1) you pressed the green "Commit changes" button'
      Write-Host '      2) you uploaded the CONTENTS of GitHub_Upload (the folder "app" must be at the top of the repo, not inside another folder)'
      Write-Host '      3) the repo is Public and the branch is main'
      Write-Host '      Then run AxForge.cmd (option 3) to test again.'
    }
    exit 0
  }
  catch {
    Write-Host ''
    Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  }
}

switch ($Mode) {
  'build'   { Invoke-Build }
  'check'   { Invoke-Publish $true }
  default   { Invoke-Publish $false }
}
