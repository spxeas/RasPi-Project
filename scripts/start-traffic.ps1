param(
  [string]$Token = ""
)

$ErrorActionPreference = "Stop"

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverDir = Resolve-Path (Join-Path $here "..\server")

function Start-Cloudflared {
  param([string]$Token)
  $proc = Get-Process -Name "cloudflared" -ErrorAction SilentlyContinue
  if ($proc) { return }
  if ($Token) {
    Start-Process -FilePath "cloudflared" -ArgumentList @("tunnel","run","--token",$Token) -WindowStyle Minimized
  } else {
    Start-Process -FilePath "cloudflared" -ArgumentList @("tunnel","run") -WindowStyle Minimized
  }
}

function Start-Server {
  param([string]$Dir)
  $cmd = $env:ComSpec
  if (-not $cmd) { $cmd = "cmd.exe" }
  Start-Process -FilePath $cmd -ArgumentList '/c','npm','start' -WorkingDirectory $Dir -WindowStyle Minimized
}

Start-Cloudflared -Token $Token
Start-Server -Dir $serverDir.Path

Write-Host "cloudflared (if not already running) and server started in background."

