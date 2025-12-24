#!/usr/bin/env node

/**
 * 外網連接測試工具
 * 用於測試交通燈系統的外網訪問功能
 */

const readline = require('readline');
const https = require('https');
const http = require('http');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// 獲取外部 IP 地址
async function getExternalIP() {
    return new Promise((resolve, reject) => {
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

// 測試 HTTP 連接
async function testConnection(url) {
    return new Promise((resolve, reject) => {
        const parsedUrl = new URL(url);
        const options = {
            hostname: parsedUrl.hostname,
            port: parsedUrl.port || 80,
            path: parsedUrl.pathname,
            method: 'GET',
            timeout: 5000
        };
        
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => {
                data += chunk;
            });
            res.on('end', () => {
                resolve({
                    success: true,
                    statusCode: res.statusCode,
                    data: data
                });
            });
        });
        
        req.on('error', (error) => {
            resolve({
                success: false,
                error: error.message
            });
        });
        
        req.on('timeout', () => {
            req.destroy();
            resolve({
                success: false,
                error: '連接超時'
            });
        });
        
        req.end();
    });
}

// 主要測試流程
async function main() {
    console.log('🌐 交通燈系統外網連接測試工具');
    console.log('==============================\n');
    
    try {
        console.log('📡 正在獲取外部 IP 地址...');
        const externalIP = await getExternalIP();
        console.log(`✅ 外部 IP: ${externalIP}\n`);
        
        // 測試本地連接
        console.log('🔍 測試本地連接...');
        const localResult = await testConnection('http://192.168.68.54:3002/health');
        if (localResult.success) {
            console.log('✅ 本地連接成功');
            try {
                const healthData = JSON.parse(localResult.data);
                console.log(`   狀態: ${healthData.status}`);
                console.log(`   訊息: ${healthData.message}`);
            } catch (e) {
                console.log('   響應數據:', localResult.data);
            }
        } else {
            console.log('❌ 本地連接失敗:', localResult.error);
            console.log('   請確認交通燈伺服器正在運行');
        }
        
        console.log('');
        
        // 詢問是否測試外網連接
        rl.question('是否要測試外網連接？(輸入你的外部 IP 或 y 使用自動檢測的 IP): ', async (answer) => {
            if (answer.toLowerCase() === 'n' || answer.toLowerCase() === 'no') {
                console.log('測試結束。');
                rl.close();
                return;
            }
            
            let testIP = externalIP;
            if (answer !== 'y' && answer !== 'yes' && answer !== '') {
                testIP = answer.trim();
            }
            
            console.log(`🌐 測試外網連接: ${testIP}:3002`);
            const externalResult = await testConnection(`http://${testIP}:3002/health`);
            
            if (externalResult.success) {
                console.log('🎉 外網連接成功！');
                console.log('✅ 你的交通燈系統現在可以從外網訪問了');
                console.log(`📱 外網地址: http://${testIP}:3002`);
                try {
                    const healthData = JSON.parse(externalResult.data);
                    console.log(`   狀態: ${healthData.status}`);
                    console.log(`   訊息: ${healthData.message}`);
                } catch (e) {
                    console.log('   響應數據:', externalResult.data);
                }
            } else {
                console.log('❌ 外網連接失敗:', externalResult.error);
                console.log('\n🔧 故障排除步驟:');
                console.log('1. 確認路由器端口轉發設定正確 (端口 3002)');
                console.log('2. 確認防火牆已開放端口 3002');
                console.log('3. 確認交通燈伺服器正在運行');
                console.log('4. 嘗試用手機行動網路測試（不要用 WiFi）');
                console.log(`5. 使用線上工具檢查端口: https://www.yougetsignal.com/tools/open-ports/`);
            }
            
            rl.close();
        });
        
    } catch (error) {
        console.error('❌ 測試過程中發生錯誤:', error.message);
        rl.close();
    }
}

// 如果直接執行此文件
if (require.main === module) {
    main();
}

module.exports = { getExternalIP, testConnection };
