// 網路配置診斷工具
const { exec } = require('child_process');
const fs = require('fs');

class NetworkDiagnostic {
    constructor() {
        this.localIP = null;
        this.gatewayIP = null;
        this.externalIP = null;
    }

    // 獲取本地 IP 地址
    async getLocalIP() {
        return new Promise((resolve, reject) => {
            exec('ipconfig', (error, stdout, stderr) => {
                if (error) {
                    reject(error);
                    return;
                }
                
                const lines = stdout.split('\n');
                for (let line of lines) {
                    if (line.includes('IPv4 位址') && line.includes('192.168')) {
                        const match = line.match(/(\d+\.\d+\.\d+\.\d+)/);
                        if (match) {
                            this.localIP = match[1];
                            resolve(match[1]);
                            return;
                        }
                    }
                }
                reject(new Error('找不到本地 IP'));
            });
        });
    }

    // 測試連接到指定 IP 和端口
    async testConnection(ip, port = 3000) {
        return new Promise((resolve) => {
            exec(`telnet ${ip} ${port}`, { timeout: 5000 }, (error, stdout, stderr) => {
                if (error) {
                    resolve(false);
                } else {
                    resolve(true);
                }
            });
        });
    }

    // 掃描本地網路中的活動設備
    async scanLocalNetwork() {
        const baseIP = this.localIP.substring(0, this.localIP.lastIndexOf('.'));
        const activeIPs = [];
        
        console.log(`掃描網路 ${baseIP}.1-254...`);
        
        const promises = [];
        for (let i = 1; i <= 254; i++) {
            const ip = `${baseIP}.${i}`;
            promises.push(this.pingIP(ip));
        }
        
        const results = await Promise.all(promises);
        results.forEach((result, index) => {
            if (result) {
                activeIPs.push(`${baseIP}.${index + 1}`);
            }
        });
        
        return activeIPs;
    }

    // Ping 指定 IP
    async pingIP(ip) {
        return new Promise((resolve) => {
            exec(`ping -n 1 -w 1000 ${ip}`, (error, stdout, stderr) => {
                if (error) {
                    resolve(false);
                } else {
                    resolve(stdout.includes('TTL='));
                }
            });
        });
    }

    // 生成 API 配置建議
    generateAPIConfig(serverIP, port = 3000) {
        const configs = {
            local: `http://${this.localIP}:${port}/api/`,
            server: `http://${serverIP}:${port}/GX_api/`,
            external: `http://39.15.8.154:${port}/GX_api/`
        };

        return configs;
    }

    // 主要診斷流程
    async diagnose() {
        console.log('開始網路診斷...\n');
        
        try {
            // 1. 獲取本地 IP
            await this.getLocalIP();
            console.log(`✓ 本地 IP: ${this.localIP}`);
            
            // 2. 測試常見的伺服器配置
            const testIPs = [
                '192.168.68.100',  // 從 ARP 表中發現的設備
                '140.138.150.20',  // 原始配置（猜測）
                '140.138.150.21',
                '140.138.150.22',
                this.localIP       // 本地
            ];
            
            console.log('\n測試伺服器連接...');
            for (let ip of testIPs) {
                const isReachable = await this.pingIP(ip);
                console.log(`${isReachable ? '✓' : '✗'} ${ip} - ${isReachable ? '可達' : '不可達'}`);
            }
            
            // 3. 生成配置建議
            console.log('\n建議的 API 配置:');
            const configs = this.generateAPIConfig('140.138.150.20');
            Object.entries(configs).forEach(([key, value]) => {
                console.log(`${key}: ${value}`);
            });
            
        } catch (error) {
            console.error('診斷過程中發生錯誤:', error.message);
        }
    }
}

// 執行診斷
if (require.main === module) {
    const diagnostic = new NetworkDiagnostic();
    diagnostic.diagnose();
}

module.exports = NetworkDiagnostic;
