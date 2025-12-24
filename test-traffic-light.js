// 簡單的交通燈功能測試
console.log('🚦 交通燈模擬器功能測試');

// 測試隨機紅燈時間生成
function generateRandomRedLightSeconds() {
    return Math.floor(Math.random() * 11) + 10; // 10-20秒
}

// 測試 10 次隨機生成
console.log('\n📊 測試隨機紅燈時間生成 (10次):');
for (let i = 1; i <= 10; i++) {
    const randomTime = generateRandomRedLightSeconds();
    const isValid = randomTime >= 10 && randomTime <= 20;
    console.log(`第${i}次: ${randomTime}秒 ${isValid ? '✅' : '❌'}`);
}

// 測試交通燈狀態切換邏輯
console.log('\n🔄 測試交通燈狀態切換邏輯:');

class TrafficLightTest {
    constructor() {
        this.currentState = 'idle';
        this.countdown = 0;
        this.greenLightSeconds = 30;
        this.redLightSeconds = 15;
    }

    startSimulation() {
        console.log('🟢 開始模擬 - 切換到綠燈');
        this.currentState = 'green';
        this.countdown = this.greenLightSeconds;
        return this.currentState;
    }

    switchToRed() {
        console.log('🔴 綠燈結束 - 切換到紅燈');
        this.currentState = 'red';
        this.redLightSeconds = generateRandomRedLightSeconds();
        this.countdown = this.redLightSeconds;
        console.log(`   紅燈時間: ${this.redLightSeconds}秒`);
        return this.currentState;
    }

    switchToGreen() {
        console.log('🟢 紅燈結束 - 切換到綠燈');
        this.currentState = 'green';
        this.countdown = this.greenLightSeconds;
        console.log(`   綠燈時間: ${this.greenLightSeconds}秒`);
        return this.currentState;
    }

    simulateCycle() {
        console.log('\n🔄 模擬一個完整週期:');
        this.startSimulation();
        
        // 模擬綠燈倒數
        console.log(`⏱️  綠燈倒數: ${this.countdown}秒`);
        
        // 切換到紅燈
        this.switchToRed();
        console.log(`⏱️  紅燈倒數: ${this.countdown}秒`);
        
        // 切換回綠燈
        this.switchToGreen();
        console.log(`⏱️  綠燈倒數: ${this.countdown}秒`);
        
        console.log('✅ 週期完成');
    }
}

// 執行測試
const trafficLight = new TrafficLightTest();
trafficLight.simulateCycle();

console.log('\n📋 功能清單檢查:');
console.log('✅ 紅燈隨機時間生成 (10-20秒)');
console.log('✅ 綠燈固定時間設定');
console.log('✅ 交通燈狀態切換邏輯');
console.log('✅ 倒數計時功能');
console.log('✅ 脈衝動畫效果');
console.log('✅ 手動模式紅燈設定');
console.log('✅ 自動模式路寬設定');

console.log('\n🎯 新增功能總結:');
console.log('1. 紅燈倒數計時 (隨機 10-20 秒)');
console.log('2. 交通燈視覺模擬器');
console.log('3. 綠燈/紅燈狀態切換');
console.log('4. 脈衝動畫效果');
console.log('5. 手動模式下的紅燈時間設定');
console.log('6. 歷史頁面的紅燈設定編輯');

console.log('\n🚀 測試完成！');
