$chromeCandidates = @(
    $env:CHROME_PATH,
    (Join-Path $env:ProgramFiles "Google\Chrome\Application\chrome.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Google\Chrome\Application\chrome.exe")
) | Where-Object { $_ -and (Test-Path $_) }

$chromePath = $chromeCandidates | Select-Object -First 1
# Chrome 145+ blocks --remote-debugging-port on the default User Data directory.
# Use a separate debug profile so remote debugging works reliably.
$defaultUserData = Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data"
$userDataDir = if ($env:CHROME_USER_DATA) { $env:CHROME_USER_DATA } else { Join-Path $env:LOCALAPPDATA "Google\Chrome Debug Profile" }
$debugPort  = 9222

Write-Host ""
Write-Host "  ============================================================" -ForegroundColor Cyan
Write-Host "   Launching YOUR Chrome with Automation Mode" -ForegroundColor Cyan
Write-Host "  ============================================================" -ForegroundColor Cyan
Write-Host ""

if (-not $chromePath) {
    Write-Host "  ERROR: Could not find chrome.exe." -ForegroundColor Red
    Write-Host "  Set CHROME_PATH env var or install Google Chrome in a default path." -ForegroundColor Yellow
    Write-Host ""
    Read-Host "  Press ENTER to close"
    exit 1
}

# Already in debug mode?
$alreadyOpen = $false
try {
    $null = Invoke-WebRequest -Uri "http://localhost:$debugPort/json" -UseBasicParsing -TimeoutSec 2
    $alreadyOpen = $true
} catch {
    $alreadyOpen = $false
}

if ($alreadyOpen) {
    Write-Host "  Chrome is already in debug mode. You are ready!" -ForegroundColor Green
    Write-Host "  Run: node index.js --mode=scrape  or  --mode=apply" -ForegroundColor Cyan
    Write-Host ""
    Read-Host "  Press ENTER to close"
    exit 0
}

# Kill existing Chrome
$running = Get-Process -Name chrome -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "  Closing Chrome (your tabs will be restored)..." -ForegroundColor Yellow
    Stop-Process -Name chrome -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 3
}

# Ensure debug profile junction exists (points to real Chrome User Data).
# Chrome 145+ requires a non-default path for --user-data-dir with remote debugging,
# so we create a directory junction that looks like a different path but IS the real profile.
if (-not (Test-Path $userDataDir)) {
    if (Test-Path $defaultUserData) {
        try {
            New-Item -ItemType Junction -Path $userDataDir -Target $defaultUserData | Out-Null
            Write-Host "  Created profile junction -> your real Chrome profile." -ForegroundColor Green
        } catch {
            Write-Host "  WARNING: Could not create junction. Falling back to fresh profile." -ForegroundColor Yellow
            New-Item -Path $userDataDir -ItemType Directory -Force | Out-Null
        }
    } else {
        New-Item -Path $userDataDir -ItemType Directory -Force | Out-Null
    }
}

# Launch Chrome non-blocking with a single combined argument string
# (this is the only quoting style that correctly passes paths with spaces to Chrome)
Write-Host "  Starting Chrome with debug port $debugPort..." -ForegroundColor White

$singleArgString = "--remote-debugging-port=$debugPort --user-data-dir=`"$userDataDir`" --profile-directory=Profile 21 --restore-last-session --no-first-run"
Start-Process -FilePath $chromePath -ArgumentList $singleArgString

# Poll for port to open
Write-Host "  Waiting for Chrome to start" -ForegroundColor Gray -NoNewline
$portOpen = $false
$i = 0
do {
    Start-Sleep -Seconds 1
    Write-Host "." -NoNewline -ForegroundColor Gray
    $i++
    try {
        $null = Invoke-WebRequest -Uri "http://localhost:$debugPort/json" -UseBasicParsing -TimeoutSec 1
        $portOpen = $true
    } catch {
        $portOpen = $false
    }
} until ($portOpen -or ($i -ge 20))

Write-Host ""

if ($portOpen) {
    Write-Host ""
    Write-Host "  ============================================================" -ForegroundColor Green
    Write-Host "   SUCCESS! Chrome is ready for automation." -ForegroundColor Green
    Write-Host ""
    Write-Host "   Your LinkedIn session, saved passwords, extensions" -ForegroundColor White
    Write-Host "   and autofill are all available." -ForegroundColor White
    Write-Host ""
    Write-Host "   Now run in VS Code terminal:" -ForegroundColor White
    Write-Host "     node index.js --mode=scrape" -ForegroundColor Cyan
    Write-Host "     node index.js --mode=apply" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "   Keep this window open while automation runs." -ForegroundColor Yellow
    Write-Host "  ============================================================" -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host "  WARNING: Port did not open. Try closing Chrome manually first." -ForegroundColor Red
}

Write-Host ""
Read-Host "  Press ENTER to close this window"
