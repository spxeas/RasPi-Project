// 網路設定檢測和配置工具
const express = require('express');
const cors = require('cors');
const { exec } = require('child_process');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

// 網路信息收集
let networkInfo = {
    localIP: null,
    externalIP: null,
    routerIP: null,
    port: 3002,
    lastUpdate: null,
    interface: {
        index: null,
        alias: null
    }
};

// 解析 ipconfig 取得私有 IPv4（支援 10.x / 172.16-31.x / 192.168.x）
function getLocalIP(interfaceIndexHint) {
    // 若提供 InterfaceIndex，根據該介面抓 IPv4；否則回退到既有的 ipconfig 正則
    if (Number.isInteger(interfaceIndexHint)) {
        return new Promise((resolve, reject) => {
            const ps = `powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex ${interfaceIndexHint} | Select-Object -First 1 -ExpandProperty IPAddress)"`;
            exec(ps, { timeout: 5000, encoding: 'utf8' }, (err, stdout) => {
                if (!err) {
                    const ip = (stdout || '').trim();
                    if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
                        resolve(ip);
                        return;
                    }
                }
                // 後備：ipconfig 正則（任何私網段）
                exec('ipconfig', { encoding: 'utf8' }, (error, stdout2) => {
                    if (error) {
                        reject(error);
                        return;
                    }
                    const regex = /(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2[0-9]|3[0-1])\.\d+\.\d+)/;
                    const match = stdout2.match(regex);
                    if (match) {
                        resolve(match[0]);
                        return;
                    }
                    reject(new Error('找不到本地 IP'));
                });
            });
        });
    }
    return new Promise((resolve, reject) => {
        exec('ipconfig', { encoding: 'utf8' }, (error, stdout) => {
            if (error) {
                reject(error);
                return;
            }
            const regex = /(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2[0-9]|3[0-1])\.\d+\.\d+)/;
            const match = stdout.match(regex);
            if (match) {
                resolve(match[0]);
                return;
            }
            reject(new Error('找不到本地 IP'));
        });
    });
}

// 獲取外部 IP 地址
function getExternalIP() {
    return new Promise((resolve, reject) => {
        const https = require('https');
        
        const options = {
            hostname: 'api.ipify.org',
            port: 443,
            path: '/',
            method: 'GET',
            timeout: 5000
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => {
                data += chunk;
            });
            res.on('end', () => {
                resolve(data.trim());
            });
        });
        
        req.on('error', (error) => {
            reject(error);
        });
        
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('請求超時'));
        });
        
        req.end();
    });
}

// 獲取路由器 IP（閘道）
function getRouterIP() {
    // 輔助：抽出 IPv4
    const extractIPv4 = (text) => {
        if (!text) return null;
        const m = text.match(/\b(\d{1,3})(?:\.(\d{1,3})){3}\b/);
        if (m) return m[0];
        return null;
    };

    // 輔助：解析 `route print -4`，抓取 0.0.0.0 之預設路由的 Gateway 欄位
    const parseRoutePrint = (output) => {
        const lines = output.split(/\r?\n/);
        for (const raw of lines) {
            const line = raw.trim();
            if (line.startsWith('0.0.0.0')) {
                const parts = line.split(/\s+/);
                // 期望欄位: 目的地、網路遮罩、閘道、介面、計量
                if (parts.length >= 3 && /^\d+\.\d+\.\d+\.\d+$/.test(parts[2])) {
                    return parts[2];
                }
            }
        }
        return null;
    };

    // 輔助：解析 `ipconfig`，考慮 IPv4 可能在下一行
    const parseIpconfigGateway = (output) => {
        const lines = output.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (line.includes('預設閘道') || line.includes('Default Gateway')) {
                const sameLine = extractIPv4(line);
                if (sameLine) return sameLine;
                // 有些版本會把 IPv4 閘道放在下一行（或再下一行）
                for (let j = 1; j <= 2 && i + j < lines.length; j++) {
                    const next = extractIPv4(lines[i + j]);
                    if (next) return next;
                }
            }
        }
        return null;
    };

    return new Promise((resolve, reject) => {
        // 1) 優先使用 PowerShell：一次取 NextHop、InterfaceIndex、InterfaceAlias
        const psCmd = 'powershell -NoProfile -Command "$r=Get-NetRoute -DestinationPrefix 0.0.0.0/0 | Sort-Object RouteMetric | Select-Object -First 1 | Select-Object NextHop,InterfaceIndex,InterfaceAlias; $r | ConvertTo-Json -Depth 2"';
        exec(psCmd, { timeout: 5000, encoding: 'utf8' }, (psErr, psStdout) => {
            try {
                if (!psErr && psStdout) {
                    const info = JSON.parse(psStdout);
                    const nextHop = extractIPv4(info?.NextHop || '');
                    if (nextHop) {
                        networkInfo.interface.index = info.InterfaceIndex ?? null;
                        networkInfo.interface.alias = info.InterfaceAlias ?? null;
                        resolve(nextHop);
                        return;
                    }
                }
            } catch (_) {}

            // 2) 後備：route print -4（語系影響小）
            exec('route print -4', { timeout: 5000 }, (rtErr, rtStdout) => {
                const rtIP = parseRoutePrint(rtStdout || '');
                if (!rtErr && rtIP) {
                    resolve(rtIP);
                    return;
                }

                // 3) 最後後備：ipconfig（考慮下一行 IPv4）
                exec('ipconfig', { encoding: 'utf8', timeout: 5000 }, (icErr, icStdout) => {
                    const icIP = parseIpconfigGateway(icStdout || '');
                    if (!icErr && icIP) {
                        resolve(icIP);
                        return;
                    }
                    reject(new Error('找不到路由器 IP'));
                });
            });
        });
    });
}

// 更新網路信息
async function updateNetworkInfo() {
    try {
        // 先抓 router 與介面，再用介面抓對應的 local IP
        networkInfo.routerIP = await getRouterIP();
        networkInfo.localIP = await getLocalIP(networkInfo.interface.index);
        networkInfo.externalIP = await getExternalIP();
        networkInfo.lastUpdate = new Date().toISOString();
        
        console.log('📡 網路信息更新:');
        console.log(`   本地 IP: ${networkInfo.localIP} ${networkInfo.interface.alias ? `(介面: ${networkInfo.interface.alias}#${networkInfo.interface.index})` : ''}`);
        console.log(`   外部 IP: ${networkInfo.externalIP}`);
        console.log(`   路由器 IP: ${networkInfo.routerIP}`);
        
        return networkInfo;
    } catch (error) {
        console.error('❌ 網路信息更新失敗:', error.message);
        throw error;
    }
}

// API 路由

// 獲取網路信息
app.get('/network-info', async (req, res) => {
    try {
        const info = await updateNetworkInfo();
        res.json({
            success: true,
            data: info,
            portForwardingRequired: true,
            instructions: {
                step1: `登入路由器管理界面: http://${info.routerIP}`,
                step2: `設定端口轉發: 外部端口 ${info.port} → 內部 IP ${info.localIP}:${info.port}`,
                step3: `開放防火牆端口: ${info.port}`,
                step4: `外部訪問地址: http://${info.externalIP}:${info.port}`
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// 測試端口連通性
app.get('/test-port/:port', (req, res) => {
    const port = req.params.port;
    const testCommand = `Test-NetConnection -ComputerName ${networkInfo.localIP} -Port ${port}`;
    
    exec(testCommand, (error, stdout, stderr) => {
        const isOpen = stdout.includes('TcpTestSucceeded') && stdout.includes('True');
        
        res.json({
            success: true,
            port: port,
            isOpen: isOpen,
            details: stdout
        });
    });
});

// 生成路由器配置指南
app.get('/router-config', async (req, res) => {
    try {
        await updateNetworkInfo();
        
        const config = {
            routerIP: networkInfo.routerIP,
            localIP: networkInfo.localIP,
            externalIP: networkInfo.externalIP,
            port: networkInfo.port,
            steps: [
                {
                    step: 1,
                    title: "登入路由器管理界面",
                    action: `在瀏覽器中訪問: http://${networkInfo.routerIP}`,
                    note: "通常用戶名和密碼是 admin/admin 或印在路由器標籤上"
                },
                {
                    step: 2,
                    title: "找到端口轉發設定",
                    action: "尋找「端口轉發」、「虛擬伺服器」或「Port Forwarding」選項",
                    note: "通常在「高級設定」或「網路」選單中"
                },
                {
                    step: 3,
                    title: "新增端口轉發規則",
                    action: `外部端口: ${networkInfo.port}, 內部 IP: ${networkInfo.localIP}, 內部端口: ${networkInfo.port}`,
                    note: "協議選擇 TCP 或 TCP/UDP"
                },
                {
                    step: 4,
                    title: "儲存並重啟路由器",
                    action: "儲存設定並重新啟動路由器",
                    note: "某些路由器需要重啟才能生效"
                },
                {
                    step: 5,
                    title: "測試外部連接",
                    action: `使用外部網路訪問: http://${networkInfo.externalIP}:${networkInfo.port}/health`,
                    note: "可以用手機的行動網路測試"
                }
            ]
        };
        
        res.json({
            success: true,
            config: config
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// 生成防火牆配置指令
app.get('/firewall-config', (req, res) => {
    const commands = [
        {
            description: "開放 Windows 防火牆端口（管理員權限）",
            command: `netsh advfirewall firewall add rule name="Traffic Light Server" dir=in action=allow protocol=TCP localport=${networkInfo.port}`
        },
        {
            description: "檢查防火牆規則",
            command: `netsh advfirewall firewall show rule name="Traffic Light Server"`
        },
        {
            description: "刪除防火牆規則（如需要）",
            command: `netsh advfirewall firewall delete rule name="Traffic Light Server"`
        }
    ];
    
    res.json({
        success: true,
        commands: commands,
        note: "請以管理員身份運行 PowerShell 或命令提示字元"
    });
});

// 動態 DNS 建議
app.get('/ddns-options', (req, res) => {
    const ddnsServices = [
        {
            name: "No-IP",
            website: "https://www.noip.com",
            free: true,
            description: "免費動態 DNS 服務，需要每 30 天確認一次"
        },
        {
            name: "DuckDNS",
            website: "https://www.duckdns.org",
            free: true,
            description: "完全免費的動態 DNS 服務"
        },
        {
            name: "Cloudflare",
            website: "https://www.cloudflare.com",
            free: true,
            description: "需要擁有域名，提供免費 DNS 服務"
        }
    ];
    
    res.json({
        success: true,
        currentIP: networkInfo.externalIP,
        services: ddnsServices,
        instructions: "註冊動態 DNS 服務後，可以使用域名而不是 IP 地址訪問"
    });
});

// 啟動配置工具伺服器
const CONFIG_PORT = 3003;
app.listen(CONFIG_PORT, '0.0.0.0', async () => {
    console.log('🔧 網路配置工具啟動成功！');
    console.log(`📡 配置界面: http://localhost:${CONFIG_PORT}`);
    console.log('🌐 可用的 API 端點:');
    console.log(`   GET  /network-info - 獲取網路信息`);
    console.log(`   GET  /router-config - 路由器配置指南`);
    console.log(`   GET  /firewall-config - 防火牆配置指令`);
    console.log(`   GET  /ddns-options - 動態 DNS 選項`);
    console.log(`   GET  /test-port/:port - 測試端口連通性`);
    
    // 初始化網路信息
    try {
        await updateNetworkInfo();
    } catch (error) {
        console.error('初始化網路信息失敗:', error.message);
    }
});
