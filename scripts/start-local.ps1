<#
.SYNOPSIS
    Starts DropBridge for local, home-network use.

.DESCRIPTION
    Detects this machine's LAN address, points the web client and the CORS
    allow-list at it, and starts both servers.

    The address is detected on every launch rather than written down once,
    because it comes from DHCP and will eventually change — usually after a
    router reboot, always at the least convenient moment.

    Nothing here reaches the internet. Both servers run on this machine and
    only devices on your own network can talk to them.
#>

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$webPort = 3000
$signalPort = 4000

function Write-Step($text) { Write-Host "  $text" -ForegroundColor DarkGray }
function Write-Good($text) { Write-Host "  $text" -ForegroundColor Green }
function Write-Warn($text) { Write-Host "  $text" -ForegroundColor Yellow }

Write-Host ""
Write-Host "  DropBridge" -ForegroundColor Cyan
Write-Host "  Local mode - nothing leaves your network" -ForegroundColor DarkGray
Write-Host ""

# --- Find the LAN address ---------------------------------------------------
# Skip loopback, APIPA and virtual adapters. Hyper-V, WSL and VPN clients all
# add IPv4 addresses that look plausible but are unreachable from a phone.
$candidates = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object {
        $_.IPAddress -notlike '127.*' -and
        $_.IPAddress -notlike '169.254.*' -and
        $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|VirtualBox|VMware|Hyper-V'
    } |
    Sort-Object -Property InterfaceMetric

if (-not $candidates) {
    Write-Warn "No network connection found."
    Write-Warn "Connect to Wi-Fi or Ethernet and run this again."
    Read-Host "`n  Press Enter to close"
    exit 1
}

$lanIp = ($candidates | Select-Object -First 1).IPAddress
$adapter = ($candidates | Select-Object -First 1).InterfaceAlias

Write-Step "Network address: $lanIp ($adapter)"

# --- Point the app at it ----------------------------------------------------
# NEXT_PUBLIC_* values are read when the dev server boots, so writing them
# before launch is enough. Your phone cannot reach "localhost" - it has to be
# given this machine's actual address.
$webEnv = @"
# Written by scripts/start-local.ps1 on every launch. Edit that, not this.
NEXT_PUBLIC_SIGNAL_URL=http://${lanIp}:${signalPort}
NEXT_PUBLIC_APP_URL=http://${lanIp}:${webPort}
NEXT_PUBLIC_ENABLE_RELAY_FALLBACK=true
"@

$serverEnv = @"
# Written by scripts/start-local.ps1 on every launch. Edit that, not this.
PORT=${signalPort}
HOST=0.0.0.0
CORS_ORIGIN=http://${lanIp}:${webPort},http://localhost:${webPort}
LOG_LEVEL=info
"@

# Written without a byte-order mark. Windows PowerShell's `-Encoding utf8`
# emits one, and dotenv treats it as part of the first line — which would
# silently corrupt the first variable the moment the leading comment is
# removed. UTF8Encoding($false) is the only reliable way to suppress it here.
$noBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $repoRoot 'apps\web\.env.local'), $webEnv, $noBom)
[System.IO.File]::WriteAllText((Join-Path $repoRoot '.env'), $serverEnv, $noBom)
Write-Step "Configuration updated"

# --- Firewall check (read-only) ---------------------------------------------
# Reported, never changed: opening a port is the user's decision to make.
$rule = Get-NetFirewallRule -DisplayName 'DropBridge*' -ErrorAction SilentlyContinue
if (-not $rule) {
    Write-Warn "Firewall rule not found - Windows may block your phone."
    Write-Warn "If the phone cannot connect, run PowerShell as Administrator once:"
    Write-Host ""
    Write-Host "    New-NetFirewallRule -DisplayName 'DropBridge' -Direction Inbound ``" -ForegroundColor DarkCyan
    Write-Host "      -LocalPort $webPort,$signalPort -Protocol TCP -Action Allow -Profile Private" -ForegroundColor DarkCyan
    Write-Host ""
}

# --- Go ---------------------------------------------------------------------
Write-Host ""
Write-Host "  On this PC:    " -NoNewline -ForegroundColor DarkGray
Write-Host "http://localhost:$webPort" -ForegroundColor White
Write-Host "  On your phone: " -NoNewline -ForegroundColor DarkGray
Write-Good "http://${lanIp}:${webPort}"
Write-Host ""
Write-Step "The phone must be on the same Wi-Fi as this PC."
Write-Step "Type the 6-digit code - QR scanning needs HTTPS, which local mode has not got."
Write-Host ""
Write-Host "  Starting servers, first launch takes ~20s..." -ForegroundColor DarkGray
Write-Host "  Close this window or press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

Set-Location $repoRoot
& pnpm dev
