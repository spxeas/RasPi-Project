// 簡單的 API 測試腳本
const SERVER_URL = 'http://192.168.68.102:3001';

async function testAPI() {
  console.log('🔍 開始 API 測試...');
  
  // 測試 1: 健康檢查
  try {
    console.log('\n1️⃣ 測試健康檢查...');
    const healthResponse = await fetch(`${SERVER_URL}/health`);
    const healthData = await healthResponse.json();
    console.log('✅ 健康檢查成功:', healthData);
  } catch (error) {
    console.log('❌ 健康檢查失敗:', error.message);
    return;
  }

  // 測試 2: 獲取狀態
  try {
    console.log('\n2️⃣ 測試獲取狀態...');
    const statusResponse = await fetch(`${SERVER_URL}/traffic-light/status`);
    const statusData = await statusResponse.json();
    console.log('✅ 獲取狀態成功:', statusData);
  } catch (error) {
    console.log('❌ 獲取狀態失敗:', error.message);
  }

  // 測試 3: 控制 API - 開始
  try {
    console.log('\n3️⃣ 測試控制 API (開始)...');
    const controlResponse = await fetch(`${SERVER_URL}/traffic-light/control`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'start' }),
    });
    
    if (controlResponse.ok) {
      const controlData = await controlResponse.json();
      console.log('✅ 控制 API 成功:', controlData);
    } else {
      console.log('❌ 控制 API 失敗:', controlResponse.status, controlResponse.statusText);
      const errorText = await controlResponse.text();
      console.log('錯誤內容:', errorText);
    }
  } catch (error) {
    console.log('❌ 控制 API 錯誤:', error.message);
  }

  // 測試 4: 控制 API - 設定綠燈時間
  try {
    console.log('\n4️⃣ 測試設定綠燈時間...');
    const setGreenResponse = await fetch(`${SERVER_URL}/traffic-light/control`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'setGreenTime', value: 45 }),
    });
    
    if (setGreenResponse.ok) {
      const setGreenData = await setGreenResponse.json();
      console.log('✅ 設定綠燈時間成功:', setGreenData);
    } else {
      console.log('❌ 設定綠燈時間失敗:', setGreenResponse.status, setGreenResponse.statusText);
    }
  } catch (error) {
    console.log('❌ 設定綠燈時間錯誤:', error.message);
  }

  // 測試 5: 控制 API - 停止
  try {
    console.log('\n5️⃣ 測試控制 API (停止)...');
    const stopResponse = await fetch(`${SERVER_URL}/traffic-light/control`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'stop' }),
    });
    
    if (stopResponse.ok) {
      const stopData = await stopResponse.json();
      console.log('✅ 停止控制成功:', stopData);
    } else {
      console.log('❌ 停止控制失敗:', stopResponse.status, stopResponse.statusText);
    }
  } catch (error) {
    console.log('❌ 停止控制錯誤:', error.message);
  }

  console.log('\n🎯 API 測試完成！');
}

// 如果是在 Node.js 環境中運行
if (typeof window === 'undefined') {
  // Node.js 環境，需要 node-fetch
  const fetch = require('node-fetch');
  testAPI();
} else {
  // 瀏覽器環境
  testAPI();
}

module.exports = { testAPI };
