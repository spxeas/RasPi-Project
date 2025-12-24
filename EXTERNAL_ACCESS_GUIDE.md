# 🌐 外網訪問設定指南

## 📋 概述

這個指南將幫你設定交通燈系統的外網訪問功能，讓你可以從任何地方通過網際網路控制交通燈系統。

## 🏗️ 網路架構

```
外網用戶 → 網際網路 → ISP → 你的浮動IP → 路由器 → 電腦(交通燈伺服器)
```

## 🚀 快速設定步驟

### 步驟 1：啟動網路配置工具

```bash
# 在專案根目錄執行
node network-setup-tool.js
```

這會啟動一個配置工具伺服器在端口 3003，提供網路信息和配置指南。

### 步驟 2：執行自動化設定腳本

以**管理員身份**運行 PowerShell：

```powershell
# 執行自動化設定腳本
.\setup-external-access.ps1
```

這個腳本會：
- ✅ 自動設定 Windows 防火牆規則
- 📡 獲取網路信息（本地IP、外部IP、路由器IP）
- 🔍 測試端口連通性
- 📋 提供路由器配置指南

### 步驟 3：設定路由器端口轉發

1. **訪問路由器管理界面**：
   - 在瀏覽器中輸入路由器 IP（通常是 192.168.1.1 或 192.168.68.1）
   - 使用管理員帳號登入

2. **找到端口轉發設定**：
   - 尋找「端口轉發」、「虛擬伺服器」或「Port Forwarding」
   - 通常在「高級設定」→「網路」選單中

3. **新增轉發規則**：
   ```
   服務名稱: Traffic Light Server
   外部端口: 3002
   內部 IP: [你的電腦內網IP]
   內部端口: 3002
   協議: TCP
   ```

4. **儲存並重啟路由器**

### 步驟 4：測試外網連接

1. **使用手機行動網路**（不要用 WiFi）
2. **訪問健康檢查端點**：
   ```
   http://[你的外部IP]:3002/health
   ```
3. **如果成功**，會看到：
   ```json
   {
     "status": "ok",
     "message": "交通燈伺服器運行正常"
   }
   ```

## 🔧 詳細配置

### 網路配置工具 API

啟動配置工具後，可以訪問以下端點：

```bash
# 獲取網路信息
curl http://localhost:3003/network-info

# 獲取路由器配置指南
curl http://localhost:3003/router-config

# 獲取防火牆配置指令
curl http://localhost:3003/firewall-config

# 獲取動態 DNS 選項
curl http://localhost:3003/ddns-options

# 測試端口連通性
curl http://localhost:3003/test-port/3002
```

### 手動防火牆設定

如果自動化腳本失敗，可以手動設定：

```powershell
# 新增防火牆規則
netsh advfirewall firewall add rule name="Traffic Light Server" dir=in action=allow protocol=TCP localport=3002

# 檢查規則
netsh advfirewall firewall show rule name="Traffic Light Server"

# 刪除規則（如需要）
netsh advfirewall firewall delete rule name="Traffic Light Server"
```

### 常見路由器設定位置

| 路由器品牌 | 設定位置 |
|------------|----------|
| TP-Link | 高級設定 → NAT轉發 → 虛擬伺服器 |
| ASUS | 高級設定 → WAN → 虛擬伺服器/端口轉發 |
| D-Link | 高級 → 端口轉發 |
| Netgear | 動態DNS → 端口轉發/端口觸發 |
| 小米/紅米 | 高級設定 → 端口轉發 |

## 🌐 動態 DNS 設定（推薦）

由於使用浮動 IP，建議設定動態 DNS：

### 1. No-IP（免費）
- 網站：https://www.noip.com
- 免費方案：最多 3 個主機名
- 需要每 30 天確認一次

### 2. DuckDNS（免費）
- 網站：https://www.duckdns.org
- 完全免費
- 簡單易用

### 3. Cloudflare（需要域名）
- 網站：https://www.cloudflare.com
- 需要擁有域名
- 提供免費 DNS 服務

## 📱 手機端設定

### 在應用中設定外網地址

1. **打開應用**
2. **找到「外網訪問設定」區域**
3. **輸入外部 IP 地址**
4. **點擊「測試外網連接」**
5. **如果成功，應用會自動使用外網地址**

### 手動添加外網伺服器

```typescript
// 在應用中添加外網伺服器
trafficLightAPI.addExternalServer('你的外部IP', 3002);
```

## 🔍 故障排除

### 問題 1：無法訪問路由器管理界面

**解決方法**：
- 確認路由器 IP 地址：`ipconfig` 查看「預設閘道」
- 嘗試常見地址：192.168.1.1、192.168.0.1、192.168.68.1
- 重置路由器到出廠設定

### 問題 2：端口轉發不生效

**檢查項目**：
- ✅ 路由器設定是否正確儲存
- ✅ 路由器是否已重啟
- ✅ 內網 IP 是否正確
- ✅ 防火牆是否開放端口
- ✅ 伺服器是否正在運行

### 問題 3：外網無法連接

**診斷步驟**：
1. **內網測試**：`curl http://內網IP:3002/health`
2. **本地測試**：`curl http://localhost:3002/health`
3. **外網測試**：用手機行動網路測試
4. **端口掃描**：使用線上工具檢查端口是否開放

### 問題 4：IP 地址經常變化

**解決方法**：
- 設定動態 DNS 服務
- 使用路由器的 DDNS 功能
- 定期更新應用中的 IP 地址

## 📊 網路測試工具

### 線上端口檢查工具
- https://www.yougetsignal.com/tools/open-ports/
- https://portchecker.co/
- https://www.portchecktool.com/

### IP 地址查詢
- https://whatismyipaddress.com/
- https://www.whatismyip.com/
- https://ipinfo.io/

## 🔒 安全考量

### 1. 防火牆設定
- 只開放必要的端口（3002）
- 定期檢查防火牆規則

### 2. 路由器安全
- 更改預設管理員密碼
- 啟用 WPA3 WiFi 加密
- 定期更新路由器韌體

### 3. 應用安全
- 考慮添加 API 金鑰驗證
- 使用 HTTPS（需要 SSL 憑證）
- 限制 API 訪問頻率

## ✅ 成功指標

當一切設定正確時，你應該能夠：

- 📱 **手機行動網路**：訪問 `http://外部IP:3002/health`
- 🌐 **任何外網設備**：控制交通燈系統
- 🔄 **自動切換**：應用自動選擇最佳伺服器
- 📊 **實時同步**：外網控制與本地顯示同步

## 🎯 下一步

設定完成後，你可以：
1. 🏠 **在家中**：使用內網地址
2. 🏢 **在辦公室**：使用外網地址
3. 📱 **在任何地方**：通過手機控制交通燈
4. 🌐 **分享給他人**：提供外網地址讓他人測試

恭喜！你的交通燈系統現在可以從全世界任何地方訪問了！🎉

---

## 🧭 進階：雙 NAT（兩段轉發）與驗證

若你的環境同時有「家用路由器」與「上游數據機/路由器」（常見於光世代數據機），就屬於雙 NAT。此時需做兩段轉發：

- 範例（你目前的網段）
  - 電腦：`192.168.68.54`
  - 家用路由器（你的預設閘道）：`192.168.68.1`
  - 上游數據機/路由器：`192.168.1.138`
  - 公網 IP：`1.163.20.232`

兩段轉發設定：
- 在 `192.168.68.1`（家用路由器）：TCP 3002 → `192.168.68.54:3002`
- 在 `192.168.1.138`（上游數據機）：TCP 3002 → 你路由器的 WAN IP:3002（通常是 `192.168.1.x`，請在路由器 WAN 狀態頁查詢）

替代方案：把 `192.168.1.138` 設為 Bridge/純數據機模式，則只需在 `192.168.68.1` 做一次轉發。

驗證（請用手機 4G 測試）：
- 瀏覽健康檢查端點：`http://1.163.20.232:3002/health`
- 期望回應：`{"status":"ok","message":"交通燈伺服器運行正常"}`（你先前已成功，參考連結：[`http://1.163.20.232:3002/health`](http://1.163.20.232:3002/health)）

提示：已內建的 `network-setup-tool.js` 會以系統預設路由對齊 `localIP`，避免誤選 VPN 介面（例如 NordVPN 的 `10.x`）。

## 📱 手機 App 外網載入（兩種方式）

### 方式 A：開發期連線（LAN 或 Tunnel）

- LAN 模式（同一個 `192.168.68.x` 網段）
  1. 開放 Windows 防火牆：`TCP 8081`、`TCP/UDP 19000-19002`
  2. 啟動：
     ```powershell
     npx expo start --lan --clear
     ```
  3. 在 Expo Go 掃描 QR，或手動輸入 `exp://192.168.68.54:19000`

- Tunnel 模式（不同網段/4G）
  1. 安裝 ngrok 支援：
     ```powershell
     npm i -g @expo/ngrok@^4.1.0 --force
     # 重新開啟 PowerShell 讓 PATH 生效，或將 (npm bin -g) 加入 PATH
     ```
  2. 啟動：
     ```powershell
     npx expo start --tunnel --clear
     ```
  3. 用手機掃描隧道 QR。若公司/校園網阻擋隧道，請改用方式 B。

### 方式 B：發佈更新（EAS Update，最穩定）

1. 安裝並登入：
   ```powershell
   npm i -g eas-cli
   eas login
   ```
2. 你的專案已完成 `eas update:configure`。直接發佈：
   ```powershell
   # 先發到 preview 分支測試
   eas update --branch preview --message "preview"

   # 驗證後再發到 production
   eas update --branch production --message "release"
   ```
3. 在手機 Expo Go 登入專案 owner（`app.json` 的 `owner`），進入 Projects 清單即可打開；或用 CLI 輸出的連結/QR 開啟。

優點：不用依賴本機 Metro 或隧道；只要後端外網通（例如 [`http://1.163.20.232:3002/health`](http://1.163.20.232:3002/health) 正常），App 即可在外網使用。

## 🎥 Python 錄影程式外網自動切換

`traffic_light_recorder.py` 已支援啟動時自動挑選可用 API（依序嘗試外網/內網/本機）。你也可以用環境變數指定候選清單：

```powershell
# 指定單一端點
$env:TRAFFIC_API_URL = "http://1.163.20.232:3002"
python traffic_light_recorder.py

# 或指定多個候選（逗號分隔，從左到右優先）
$env:TRAFFIC_API_URLS = "http://1.163.20.232:3002,http://192.168.68.54:3002,http://127.0.0.1:3002"
python traffic_light_recorder.py
```

程式會請求每個候選的 `/health`，選擇第一個回傳 200 的作為 `api_url`。

## 🧪 快速自我檢查清單

- 本機健康檢查：`http://localhost:3002/health`
- 內網健康檢查：`http://192.168.68.54:3002/health`
- 外網健康檢查（4G）：[`http://1.163.20.232:3002/health`](http://1.163.20.232:3002/health)
- 端口 3002 已在 Windows 防火牆放行
- 雙 NAT 時，兩段轉發皆已設定正確
