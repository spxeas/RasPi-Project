# 自動化外網訪問設定腳本
# 需要以管理員身份運行

param(
    [int]$Port = 3002,
    [string]$RuleName = "Traffic Light Server"
)

Write-Host "🔧 開始設定外網訪問..." -ForegroundColor Green
Write-Host ""

# 檢查管理員權限
if (-NOT ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole] "Administrator")) {
    Write-Host "❌ 此腳本需要管理員權限！" -ForegroundColor Red
    Write-Host "請以管理員身份運行 PowerShell 並重新執行此腳本。" -ForegroundColor Yellow
    pause
    exit 1
}

# 1. 獲取網路信息
Write-Host "📡 獲取網路信息..." -ForegroundColor Cyan

# 獲取本地 IP
$LocalIP = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {$_.IPAddress -like "192.168.*" -and $_.PrefixOrigin -eq "Dhcp"}).IPAddress
if (-not $LocalIP) {
    $LocalIP = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {$_.IPAddress -like "192.168.*"}).IPAddress | Select-Object -First 1
}

# 獲取閘道 IP
$GatewayIP = (Get-NetRoute -DestinationPrefix "0.0.0.0/0").NextHop | Select-Object -First 1

# 獲取外部 IP
try {
    $ExternalIP = (Invoke-RestMethod -Uri "https://api.ipify.org" -TimeoutSec 10).Trim()
} catch {
    $ExternalIP = "無法獲取"
}

Write-Host "   本地 IP: $LocalIP" -ForegroundColor White
Write-Host "   路由器 IP: $GatewayIP" -ForegroundColor White
Write-Host "   外部 IP: $ExternalIP" -ForegroundColor White
Write-Host ""

# 2. 設定防火牆規則
Write-Host "🛡️ 設定防火牆規則..." -ForegroundColor Cyan

# 檢查是否已存在規則
$ExistingRule = Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue

if ($ExistingRule) {
    Write-Host "   規則 '$RuleName' 已存在，正在更新..." -ForegroundColor Yellow
    Remove-NetFirewallRule -DisplayName $RuleName
}

# 新增防火牆規則
try {
    New-NetFirewallRule -DisplayName $RuleName -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any
    Write-Host "   ✅ 防火牆規則新增成功！" -ForegroundColor Green
} catch {
    Write-Host "   ❌ 防火牆規則新增失敗: $($_.Exception.Message)" -ForegroundColor Red
}

# 3. 測試端口
Write-Host "🔍 測試端口連通性..." -ForegroundColor Cyan

try {
    $TestResult = Test-NetConnection -ComputerName $LocalIP -Port $Port -WarningAction SilentlyContinue
    if ($TestResult.TcpTestSucceeded) {
        Write-Host "   ✅ 端口 $Port 可以連接！" -ForegroundColor Green
    } else {
        Write-Host "   ⚠️ 端口 $Port 無法連接，請確認伺服器正在運行。" -ForegroundColor Yellow
    }
} catch {
    Write-Host "   ⚠️ 無法測試端口連通性。" -ForegroundColor Yellow
}

Write-Host ""

# 4. 顯示配置指南
Write-Host "📋 路由器端口轉發設定指南:" -ForegroundColor Green
Write-Host "=" * 50
Write-Host "1. 在瀏覽器中訪問路由器管理界面:" -ForegroundColor White
Write-Host "   http://$GatewayIP" -ForegroundColor Cyan
Write-Host ""
Write-Host "2. 登入路由器 (通常用戶名/密碼是 admin/admin)" -ForegroundColor White
Write-Host ""
Write-Host "3. 找到「端口轉發」或「虛擬伺服器」設定" -ForegroundColor White
Write-Host ""
Write-Host "4. 新增端口轉發規則:" -ForegroundColor White
Write-Host "   外部端口: $Port" -ForegroundColor Cyan
Write-Host "   內部 IP: $LocalIP" -ForegroundColor Cyan
Write-Host "   內部端口: $Port" -ForegroundColor Cyan
Write-Host "   協議: TCP" -ForegroundColor Cyan
Write-Host ""
Write-Host "5. 儲存設定並重啟路由器" -ForegroundColor White
Write-Host ""
Write-Host "6. 測試外部連接:" -ForegroundColor White
if ($ExternalIP -ne "無法獲取") {
    Write-Host "   http://$ExternalIP`:$Port/health" -ForegroundColor Cyan
} else {
    Write-Host "   http://[你的外部IP]:$Port/health" -ForegroundColor Cyan
}
Write-Host ""

# 5. 生成測試指令
Write-Host "🧪 測試指令:" -ForegroundColor Green
Write-Host "內網測試: curl http://$LocalIP`:$Port/health" -ForegroundColor White
if ($ExternalIP -ne "無法獲取") {
    Write-Host "外網測試: curl http://$ExternalIP`:$Port/health" -ForegroundColor White
}
Write-Host ""

# 6. 動態 DNS 建議
Write-Host "🌐 動態 DNS 建議:" -ForegroundColor Green
Write-Host "由於使用浮動 IP，建議註冊動態 DNS 服務:" -ForegroundColor White
Write-Host "• No-IP (https://www.noip.com) - 免費" -ForegroundColor Cyan
Write-Host "• DuckDNS (https://www.duckdns.org) - 免費" -ForegroundColor Cyan
Write-Host "• Cloudflare (https://www.cloudflare.com) - 需要域名" -ForegroundColor Cyan
Write-Host ""

Write-Host "✅ 設定完成！" -ForegroundColor Green
Write-Host "請按照上述指南設定路由器端口轉發。" -ForegroundColor Yellow

# 詢問是否開啟路由器管理界面
$OpenRouter = Read-Host "是否要開啟路由器管理界面? (y/N)"
if ($OpenRouter -eq "y" -or $OpenRouter -eq "Y") {
    Start-Process "http://$GatewayIP"
}

Write-Host ""
Write-Host "按任意鍵結束..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
