/**
 * Raspberry Pi 5+ GPIO controller using onoff.
 * Automatically maps BCM pin numbers to sysfs line numbers under pinctrl-rp1.
 * Falls back to no-op mode if GPIO 不可用或 onoff 缺失。
 */

const fs = require('fs');
const path = require('path');

function findRp1Base() {
  const gpioPath = '/sys/class/gpio';
  try {
    const entries = fs.readdirSync(gpioPath);
    for (const entry of entries) {
      if (!entry.startsWith('gpiochip')) continue;
      const chipPath = path.join(gpioPath, entry);
      const labelPath = path.join(chipPath, 'label');
      const basePath = path.join(chipPath, 'base');
      if (!fs.existsSync(labelPath) || !fs.existsSync(basePath)) continue;
      const label = fs.readFileSync(labelPath, 'utf8').trim();
      if (label === 'pinctrl-rp1') {
        const base = parseInt(fs.readFileSync(basePath, 'utf8'), 10);
        if (!Number.isNaN(base)) {
          return base;
        }
      }
    }
  } catch (error) {
    console.warn('⚠️ 無法讀取 GPIO chip 資訊:', error.message);
  }
  return null;
}

const rp1Base = findRp1Base();
const BCM_TO_LINE = (bcmPin) => (rp1Base != null ? rp1Base + bcmPin : bcmPin);

let controller;

try {
  const { Gpio } = require('onoff');
  const redLine = BCM_TO_LINE(18);
  const greenLine = BCM_TO_LINE(14);
  const redLed = new Gpio(redLine, 'out');
  const greenLed = new Gpio(greenLine, 'out');

  const setRed = () => {
    redLed.writeSync(1);
    greenLed.writeSync(0);
  };

  const setGreen = () => {
    redLed.writeSync(0);
    greenLed.writeSync(1);
  };

  const setIdle = () => {
    redLed.writeSync(0);
    greenLed.writeSync(0);
  };

  controller = {
    enabled: true,
    setRed,
    setGreen,
    setIdle,
    shutdown: () => {
      try {
        setIdle();
        redLed.unexport();
        greenLed.unexport();
      } catch (error) {
        console.warn('⚠️ GPIO cleanup failed:', error.message);
      }
    },
  };

  setIdle();
  if (rp1Base != null) {
    console.log(`🛠️ GPIO 控制器已啟用 (red line=${redLine}, green line=${greenLine})。`);
  } else {
    console.log('🛠️ GPIO 控制器已啟用 (使用傳統編號)。');
  }

  const handleExit = () => {
    controller.shutdown();
    process.exit(0);
  };

  process.once('SIGINT', handleExit);
  process.once('SIGTERM', handleExit);
} catch (error) {
  controller = {
    enabled: false,
    setRed: () => {},
    setGreen: () => {},
    setIdle: () => {},
    shutdown: () => {},
  };
  console.warn('⚠️ 無法初始化 GPIO 控制器，改為模擬模式:', error.message);
}

module.exports = controller;
