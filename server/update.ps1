# ============================================================
#  server/update.ps1 - installs the version the dashboard asked for (update-request.json, server/update.js).
#  Run by start.ps1 / start_zh.ps1 after the server stops; they then start the app again.
#
#  1. Downloads the release's zip from GitHub and unblocks it (and the old version's zip, see 4)
#  2. Saves every file it will replace to backup\<old version>\
#  3. Copies the new files over the app folder. Settings, keys, logs and media aren't in the zip, so they stay.
#  4. Moves the files the old version came with and the new one doesn't into the same backup. The old version's
#     zip tells which files came with the app; anything else in the folder is the user's and is never touched.
#     This step is optional: if it can't run (no zip for the old version, a locked file), the leftovers stay.
#  If steps 1-3 fail, the old files are put back and the old version starts.
# ============================================================

param(
    [Parameter(Mandatory = $true)][string]$AppDir,
    [string]$Lang = 'en'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow in Windows PowerShell with the bar
$zh = $Lang -eq 'zh-TW'
function Write-Log($text) {
    Add-Content -LiteralPath $logFile -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + " $text") -Encoding UTF8
}
function Say($zhText, $enText, $color = 'Cyan') {
    $text = if ($zh) { $zhText } else { $enText }
    Write-Host "  >> $text" -ForegroundColor $color
    Write-Log $enText
}
# Downloads a GitHub zip into $work\<name> and returns the one folder inside (owner-repo-commit), after checking
# its package.json says $expect
function Get-Release($url, $name, $expect) {
    # Only an immutable commit of our integration repo can be installed.
    if ($url -notmatch '^https://github\.com/samael-leung/twitch-song-request-system/archive/[a-f0-9]{40}\.zip$') {
        throw "unexpected integration download address"
    }
    $zipFile = Join-Path $work "$name.zip"
    Invoke-WebRequest -Uri $url -OutFile $zipFile -UseBasicParsing -Headers @{ 'User-Agent' = 'song-queue-updater' } -TimeoutSec 300
    Unblock-File -LiteralPath $zipFile
    $x = Join-Path $work $name
    Expand-Archive -LiteralPath $zipFile -DestinationPath $x
    $inside = @(Get-ChildItem -LiteralPath $x -Force)
    if ($inside.Count -ne 1 -or -not $inside[0].PSIsContainer) { throw "unexpected zip layout" }
    $dir = $inside[0].FullName
    $pkgFile = Join-Path $dir 'package.json'
    if (-not (Test-Path -LiteralPath $pkgFile) -or -not (Test-Path -LiteralPath (Join-Path $dir 'server\index.js'))) { throw "the zip isn't this app" }
    $pkg = Get-Content -LiteralPath $pkgFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pkg.version -ne $expect) { throw "the zip is version $($pkg.version), not $expect" }
    if ($pkg.name -ne 'vtuber-song-queue' -or $pkg.integration.repository -ne 'samael-leung/twitch-song-request-system' -or $pkg.integration.branch -ne 'leihu-song-request-sync') {
        throw "the zip is not the Leihu integration branch"
    }
    foreach ($required in @('server\leihu-selection-compat.js', 'server\alerts.js', 'server\reward-effects.js')) {
        if (-not (Test-Path -LiteralPath (Join-Path $dir $required) -PathType Leaf)) { throw "integration file is missing: $required" }
    }
    return $dir
}

$logDir = Join-Path $AppDir 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$logFile = Join-Path $logDir 'update.log'

$reqFile = Join-Path $AppDir 'update-request.json'
$req = Get-Content -LiteralPath $reqFile -Raw -Encoding UTF8 | ConvertFrom-Json
Remove-Item -LiteralPath $reqFile -Force
$ver = [string]$req.version
$from = [string]$req.from
if ($ver -notmatch '^\d{4}\.\d{2}-\d+(\.\d+)?$' -or $from -notmatch '^\d{4}\.\d{2}-\d+(\.\d+)?$') {
    Say "更新要求看不懂，略過。" "The update request isn't readable; skipped." 'Yellow'
    return
}

Write-Host ""
Say "更新：$from → $ver" "Updating: $from → $ver" 'Magenta'

$work = Join-Path ([IO.Path]::GetTempPath()) ('song-queue-update-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$root = (Resolve-Path -LiteralPath $AppDir).Path.TrimEnd('\')
$backup = Join-Path $root "backup\$from"
if (Test-Path -LiteralPath $backup) { $backup = $backup + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss') }
$copying = $false
$added = @()   # files the old version didn't have, removed again if the copy fails

try {
    New-Item -ItemType Directory $work | Out-Null
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    Say "下載中⋯" "Downloading..."
    $src = Get-Release $req.zip 'new' $ver

    # The old version's zip, only to know which of its files the new one dropped. Not having it is fine.
    $oldSrc = $null
    try {
        $stampFile = Join-Path $root '.integration-installed.json'
        if (Test-Path -LiteralPath $stampFile) {
            $stamp = Get-Content -LiteralPath $stampFile -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($stamp.version -ne $from) { throw "no source recorded for $from" }
            $oldUrl = [string]$stamp.zip
        } else {
            $oldUrl = $req.zip -replace ([regex]::Escape($ver) + '$'), $from
        }
        if ($oldUrl -eq $req.zip) { throw "no address for it" }
        $oldSrc = Get-Release $oldUrl 'old' $from
    } catch {
        Write-Log "No list of $from's files, so files it no longer uses stay: $($_.Exception.Message)"
    }

    Say "備份目前的檔案到 backup\$(Split-Path $backup -Leaf)⋯" "Backing up the current files to backup\$(Split-Path $backup -Leaf)..."
    $files = Get-ChildItem -LiteralPath $src -Recurse -File -Force
    foreach ($f in $files) {
        $rel = $f.FullName.Substring($src.Length + 1)
        $old = Join-Path $root $rel
        if (Test-Path -LiteralPath $old -PathType Leaf) {
            $dest = Join-Path $backup $rel
            New-Item -ItemType Directory -Force (Split-Path $dest -Parent) | Out-Null
            Copy-Item -LiteralPath $old -Destination $dest -Force
        } else { $added += $old }
    }

    Say "複製新版本的檔案⋯" "Copying the new version's files..."
    $copying = $true
    robocopy $src $root /E /R:3 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "copying failed (robocopy $LASTEXITCODE)" }
    $copying = $false

    if ($oldSrc) {
        try {
            # Compared without case: Windows paths ignore it, so a file renamed only in case isn't removed
            $keep = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
            foreach ($f in $files) { [void]$keep.Add($f.FullName.Substring($src.Length + 1)) }
            $moved = 0
            foreach ($f in Get-ChildItem -LiteralPath $oldSrc -Recurse -File -Force) {
                $rel = $f.FullName.Substring($oldSrc.Length + 1)
                if ($keep.Contains($rel) -or $rel -ieq '.env' -or $rel -match '^(node_modules|backup|logs)\\') { continue }
                $old = Join-Path $root $rel
                if (-not (Test-Path -LiteralPath $old -PathType Leaf)) { continue }
                $dest = Join-Path $backup $rel
                New-Item -ItemType Directory -Force (Split-Path $dest -Parent) | Out-Null
                Move-Item -LiteralPath $old -Destination $dest -Force
                $moved++
                $dir = Split-Path $old -Parent   # folders left empty go too
                while ($dir.Length -gt $root.Length -and -not (Get-ChildItem -LiteralPath $dir -Force | Select-Object -First 1)) {
                    Remove-Item -LiteralPath $dir -Force
                    $dir = Split-Path $dir -Parent
                }
            }
            if ($moved) { Say "新版本不再用的 $moved 個檔案移到了 backup。" "Moved $moved file(s) the new version no longer uses to the backup." }
        } catch {
            Say "沒能整理不再用的檔案（$($_.Exception.Message)），留著也沒關係。" "Couldn't tidy up unused files ($($_.Exception.Message)); leaving them is harmless." 'Yellow'
        }
    }

    # Remember the immutable source for the next update's optional unused-file cleanup.
    @{ version = $ver; zip = [string]$req.zip } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root '.integration-installed.json') -Encoding UTF8
    Say "更新完成：$ver。舊的檔案在 backup\$(Split-Path $backup -Leaf)。" "Updated to $ver. The old files are in backup\$(Split-Path $backup -Leaf)." 'Green'
    Write-Host ""
} catch {
    $why = $_.Exception.Message
    Say "更新失敗：$why" "The update failed: $why" 'Red'
    if ($copying) {
        Say "放回原本的檔案⋯" "Putting the old files back..." 'Yellow'
        robocopy $backup $root /E /R:3 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
        foreach ($a in $added) { Remove-Item -LiteralPath $a -Force -ErrorAction SilentlyContinue }
    }
    Say "會照常啟動目前的版本（$from）。也可以手動更新：" "Starting the current version ($from) as usual. You can also update by hand:" 'Yellow'
    if ($zh) {
        Write-Host "     https://github.com/samael-leung/twitch-song-request-system/blob/leihu-song-request-sync/docs/STARTER_GUIDE_zh_TW.md#12-更新到新版本" -ForegroundColor Yellow
    } else {
        Write-Host "     https://github.com/samael-leung/twitch-song-request-system/blob/leihu-song-request-sync/docs/STARTER_GUIDE.md#12-updating-to-a-new-version" -ForegroundColor Yellow
    }
    Write-Host ""
    if ($zh) { Read-Host "  按 Enter 繼續" | Out-Null } else { Read-Host "  Press Enter to go on" | Out-Null }
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
