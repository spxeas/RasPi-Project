// 交通燈伺服器（含攝影機偵測整合與自動端口偵測）
const express = require('express');
const cors = require('cors');
const { networkInterfaces } = require('os');
const net = require('net');
const hardware = require('./hardware-controller');
const cameraController = require('./camera-controller');

const app = express();
app.use(cors());
app.use(express.json());

const DEFAULT_PORT = Number(process.env.PORT) || 3002;
const portFallbackEnv = process.env.PORT_FALLBACKS
  ? process.env.PORT_FALLBACKS.split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isFinite(value) && value > 0)
  : [];
const candidatePorts = buildCandidatePorts(DEFAULT_PORT, portFallbackEnv);

let activePort = DEFAULT_PORT;
let httpServer = null;

const CAMERA_DEFAULTS = cameraController.defaults;

let trafficLightState = {
  currentState: 'idle',
  countdown: 0,
  greenLightSeconds: CAMERA_DEFAULTS.baseGreenSeconds,
  redLightSeconds: 15,
  manualGreenLightSeconds: CAMERA_DEFAULTS.baseGreenSeconds,
  isSimulationRunning: false,
  lastError: null,
  lastErrorStack: null,
  camera: {
    enabled: false,
    running: false,
    personCount: 0,
    lastUpdateTs: null,
    lastAdaptiveGreenSeconds: CAMERA_DEFAULTS.baseGreenSeconds,
    lastAdaptivePersonCount: 0,
    lastComputedAt: null,
    lastReason: null,
    fromCamera: false,
    error: null,
    stale: true,
    config: { ...CAMERA_DEFAULTS },
    redPhasePersonCount: 0,
    lastGreenPersonCount: 0,
    nextGreenSeconds: CAMERA_DEFAULTS.baseGreenSeconds,
  },
  server: {
    host: '0.0.0.0',
    port: activePort,
    defaultPort: DEFAULT_PORT,
    candidatePorts,
  },
};

let simulationInterval = null;

function getManualBaseSeconds() {
  const manual = Number(trafficLightState.manualGreenLightSeconds);
  if (Number.isFinite(manual) && manual > 0) {
    return manual;
  }
  return CAMERA_DEFAULTS.baseGreenSeconds;
}

function calculateGreenSeconds(personCount) {
  const config = trafficLightState.camera.config;
  const unclamped = config.baseGreenSeconds + config.greenFactor * personCount;
  const clamped = Math.max(config.minGreenSeconds, Math.min(config.maxGreenSeconds, unclamped));
  return Number(clamped.toFixed(1));
}

function determineGreenPhaseSeconds(reason) {
  const manualBase = getManualBaseSeconds();
  const cameraActive =
    trafficLightState.camera.enabled &&
    trafficLightState.camera.running &&
    !trafficLightState.camera.stale;

  const personCount = cameraActive
    ? Math.max(0, trafficLightState.camera.redPhasePersonCount ?? trafficLightState.camera.personCount ?? 0)
    : 0;

  const seconds = cameraActive ? calculateGreenSeconds(personCount) : manualBase;
  const now = Date.now();

  trafficLightState.camera.lastAdaptiveGreenSeconds = seconds;
  trafficLightState.camera.lastAdaptivePersonCount = personCount;
  trafficLightState.camera.lastComputedAt = now;
  trafficLightState.camera.lastReason = reason;
  trafficLightState.camera.fromCamera = cameraActive;
  trafficLightState.camera.stale = !cameraActive;
  trafficLightState.camera.nextGreenSeconds = seconds;
  trafficLightState.camera.redPhasePersonCount = 0;

  return { seconds, personCount, fromCamera: cameraActive };
}

function clampGreen(seconds) {
  return Math.max(1, Math.min(300, seconds));
}

function syncCameraState(snapshot = cameraController.getState()) {
  const now = Date.now();
  trafficLightState.camera.enabled = Boolean(snapshot.enabled);
  trafficLightState.camera.running = Boolean(snapshot.running);
  trafficLightState.camera.personCount = snapshot.personCount ?? 0;
  trafficLightState.camera.lastUpdateTs = snapshot.lastUpdateTs ?? null;
  trafficLightState.camera.error = snapshot.error ?? null;
  trafficLightState.camera.stale = snapshot.lastUpdateTs
    ? now - snapshot.lastUpdateTs > CAMERA_DEFAULTS.staleThresholdMs
    : true;
  trafficLightState.camera.config.previewWindowEnabled =
    snapshot.previewWindowEnabled ?? CAMERA_DEFAULTS.previewWindowEnabled;
  if (typeof snapshot.personCount === 'number') {
    if (trafficLightState.currentState === 'red') {
      trafficLightState.camera.redPhasePersonCount = snapshot.personCount;
    }
  }
  if (!trafficLightState.camera.enabled) {
    const manualBase = getManualBaseSeconds();
    trafficLightState.camera.nextGreenSeconds = manualBase;
    trafficLightState.camera.redPhasePersonCount = 0;
    trafficLightState.camera.lastReason = '未啟用';
    trafficLightState.camera.lastAdaptivePersonCount = 0;
    trafficLightState.camera.lastAdaptiveGreenSeconds = manualBase;
    trafficLightState.camera.fromCamera = false;
    trafficLightState.camera.stale = true;
  }
  return trafficLightState.camera;
}

function applyAdaptiveGreenTime(reason) {
  const result = determineGreenPhaseSeconds(reason);
  trafficLightState.greenLightSeconds = result.seconds;
  trafficLightState.camera.lastGreenPersonCount = result.personCount;
  return result;
}

function logGreenPhase(reason, adaptive) {
  if (adaptive.fromCamera) {
    console.log(`🟢 綠燈 (${reason}) - ${adaptive.seconds.toFixed(1)}s，偵測到 ${adaptive.personCount} 人`);
  } else {
    console.log(
      `🟢 綠燈 (${reason}) - ${trafficLightState.greenLightSeconds.toFixed(1)}s（手動/預設值）`,
    );
  }
}

function setCountdownFromGreenSeconds() {
  trafficLightState.countdown = Math.max(1, Math.round(trafficLightState.greenLightSeconds));
}

function generateRandomRedLightSeconds() {
  return Math.floor(Math.random() * 11) + 10;
}

cameraController.subscribe((event, snapshot) => {
  const camera = syncCameraState(snapshot);
  if (event.type === 'detection') {
    if (trafficLightState.currentState === 'red') {
      trafficLightState.camera.redPhasePersonCount = camera.personCount;
    }
    console.log(`📷 偵測到 ${camera.personCount} 人`);
  }
  if (event.type === 'error') {
    console.error('📷 攝影機錯誤:', camera.error);
  }
});

function startSimulation() {
  if (simulationInterval) return;

  trafficLightState.isSimulationRunning = true;
  syncCameraState();

  trafficLightState.currentState = 'red';
  const initialRed = generateRandomRedLightSeconds();
  trafficLightState.redLightSeconds = initialRed;
  trafficLightState.countdown = initialRed;
  trafficLightState.camera.redPhasePersonCount = trafficLightState.camera.personCount ?? 0;
  trafficLightState.camera.nextGreenSeconds = getManualBaseSeconds();
  trafficLightState.greenLightSeconds = getManualBaseSeconds();
  trafficLightState.camera.lastAdaptiveGreenSeconds = trafficLightState.greenLightSeconds;
  trafficLightState.camera.lastAdaptivePersonCount = 0;
  trafficLightState.camera.lastReason = '等待偵測';
  trafficLightState.camera.fromCamera = false;
  trafficLightState.camera.stale = true;
  hardware.setRed();

  console.log(`🚦 交通燈模擬開始，紅燈 ${trafficLightState.countdown} 秒`);

  simulationInterval = setInterval(() => {
    trafficLightState.countdown = Math.max(0, trafficLightState.countdown - 1);

    if (trafficLightState.countdown <= 0) {
      if (trafficLightState.currentState === 'green') {
        trafficLightState.currentState = 'red';
        trafficLightState.camera.lastGreenPersonCount =
          trafficLightState.camera.lastAdaptivePersonCount ?? trafficLightState.camera.personCount;
        trafficLightState.camera.redPhasePersonCount = trafficLightState.camera.personCount;
        const newRedTime = generateRandomRedLightSeconds();
        trafficLightState.redLightSeconds = newRedTime;
        trafficLightState.countdown = newRedTime;
        trafficLightState.camera.fromCamera = false;
        trafficLightState.camera.nextGreenSeconds = getManualBaseSeconds();
        hardware.setRed();
        console.log(`🔴 紅燈 - ${trafficLightState.countdown} 秒 (隨機)`);
      } else if (trafficLightState.currentState === 'red') {
        trafficLightState.currentState = 'green';
        syncCameraState();
        const adaptiveGreen = applyAdaptiveGreenTime('紅燈結束');
        setCountdownFromGreenSeconds();
        hardware.setGreen();
        logGreenPhase('切換', adaptiveGreen);
      }
    }

    if (trafficLightState.countdown > 0) {
      process.stdout.write(`\r${trafficLightState.currentState === 'green' ? '🟢' : '🔴'} ${trafficLightState.countdown} 秒`);
    }
  }, 1000);
}

function stopSimulation() {
  if (simulationInterval) {
    clearInterval(simulationInterval);
    simulationInterval = null;
  }

  trafficLightState.isSimulationRunning = false;
  trafficLightState.currentState = 'idle';
  trafficLightState.greenLightSeconds = trafficLightState.manualGreenLightSeconds;
  trafficLightState.countdown = 0;
  trafficLightState.camera.fromCamera = false;
  trafficLightState.camera.lastReason = '停止';
  trafficLightState.camera.redPhasePersonCount = 0;
  trafficLightState.camera.nextGreenSeconds = getManualBaseSeconds();
  trafficLightState.camera.lastAdaptiveGreenSeconds = getManualBaseSeconds();
  trafficLightState.camera.lastAdaptivePersonCount = 0;
  trafficLightState.camera.stale = true;

  hardware.setIdle();
  console.log('\n🛑 交通燈模擬停止');
}

app.get('/', (req, res) => {
  res.type('text/plain').send('Traffic light server OK. Try /health or /traffic-light/status');
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: '交通燈伺服器運行正常' });
});

app.get('/traffic-light/status', (req, res) => {
  res.json(trafficLightState);
});

app.post('/traffic-light/control', (req, res) => {
  console.log('📨 收到控制請求:', req.body);
  trafficLightState.lastError = null;
  trafficLightState.lastErrorStack = null;
  const { action, value } = req.body;

  if (!action) {
    console.log('❌ 缺少 action 參數');
    return res.status(400).json({ success: false, message: '缺少 action 參數' });
  }

  try {
    switch (action) {
      case 'start': {
        startSimulation();
        res.json({ success: true, message: '模擬已開始' });
        break;
      }
      case 'stop': {
        stopSimulation();
        res.json({ success: true, message: '模擬已停止' });
        break;
      }
      case 'setGreenTime': {
        const seconds = Number(value);
        if (Number.isFinite(seconds) && seconds > 0 && seconds <= 300) {
          trafficLightState.manualGreenLightSeconds = seconds;
          const cameraActive = trafficLightState.camera.enabled && trafficLightState.camera.running;
          if (!cameraActive || !trafficLightState.camera.fromCamera) {
            trafficLightState.greenLightSeconds = seconds;
            if (trafficLightState.currentState === 'green' && trafficLightState.isSimulationRunning) {
              trafficLightState.countdown = Math.max(1, Math.round(seconds));
            }
          }
          trafficLightState.camera.nextGreenSeconds = trafficLightState.greenLightSeconds;
          trafficLightState.camera.lastAdaptiveGreenSeconds = trafficLightState.greenLightSeconds;
          trafficLightState.camera.lastAdaptivePersonCount = 0;
          trafficLightState.camera.lastReason = '手動設定綠燈';
          trafficLightState.camera.fromCamera = false;
          trafficLightState.camera.stale = true;
          console.log(`⚙️ 綠燈時間設定為 ${seconds} 秒`);
          res.json({ success: true, message: `綠燈時間已設定為 ${seconds} 秒` });
        } else {
          res.status(400).json({ success: false, message: '綠燈時間必須在 1-300 秒之間' });
        }
        break;
      }
      case 'addGreenTime': {
        const delta = Number(value);
        if (Number.isFinite(delta)) {
          const base = trafficLightState.manualGreenLightSeconds;
          const newTime = clampGreen(base + delta);
          trafficLightState.manualGreenLightSeconds = newTime;
          const cameraActive = trafficLightState.camera.enabled && trafficLightState.camera.running;
          if (!cameraActive || !trafficLightState.camera.fromCamera) {
            trafficLightState.greenLightSeconds = newTime;
            if (trafficLightState.currentState === 'green' && trafficLightState.isSimulationRunning) {
              trafficLightState.countdown = clampGreen(trafficLightState.countdown + delta);
            }
          }
          trafficLightState.camera.nextGreenSeconds = trafficLightState.greenLightSeconds;
          trafficLightState.camera.lastAdaptiveGreenSeconds = trafficLightState.greenLightSeconds;
          trafficLightState.camera.lastAdaptivePersonCount = 0;
          trafficLightState.camera.lastReason = '手動調整綠燈';
          trafficLightState.camera.fromCamera = false;
          trafficLightState.camera.stale = true;
          console.log(`⚙️ 綠燈時間調整為 ${newTime} 秒 (${delta > 0 ? '+' : ''}${delta})`);
          res.json({ success: true, message: `綠燈時間已調整為 ${newTime} 秒` });
        } else {
          res.status(400).json({ success: false, message: '無效的時間調整值' });
        }
        break;
      }
      case 'setCurrentGreenTime': {
        const seconds = Number(value);
        if (Number.isFinite(seconds) && seconds > 0 && seconds <= 300) {
          if (trafficLightState.currentState === 'green' && trafficLightState.isSimulationRunning) {
            trafficLightState.countdown = Math.max(1, Math.round(seconds));
            trafficLightState.greenLightSeconds = Math.max(1, Math.round(seconds));
            console.log(`⚙️ 當前綠燈倒數調整為 ${seconds} 秒`);
            res.json({ success: true, message: `當前綠燈倒數已調整為 ${seconds} 秒` });
          } else {
            res.status(400).json({ success: false, message: '只能在綠燈運行時調整當前倒數' });
          }
        } else {
          res.status(400).json({ success: false, message: '倒數時間必須在 1-300 秒之間' });
        }
        break;
      }
      case 'setRedTime': {
        const seconds = Number(value);
        if (Number.isFinite(seconds) && seconds >= 10 && seconds <= 60) {
          trafficLightState.redLightSeconds = seconds;
          console.log(`⚙️ 紅燈時間設定為 ${seconds} 秒`);
          res.json({ success: true, message: `紅燈時間已設定為 ${seconds} 秒` });
        } else {
          res.status(400).json({ success: false, message: '紅燈時間必須在 10-60 秒之間' });
        }
        break;
      }
      case 'setLight': {
        if (value === 'green' || value === 'red') {
          if (simulationInterval) {
            clearInterval(simulationInterval);
            simulationInterval = null;
          }
          trafficLightState.isSimulationRunning = false;
          trafficLightState.currentState = value;
          trafficLightState.countdown = 0;
          trafficLightState.camera.fromCamera = false;
          if (value === 'green') {
            hardware.setGreen();
          } else {
            hardware.setRed();
          }
          console.log(`🎯 手動切換為${value === 'green' ? '綠燈' : '紅燈'}`);
          res.json({ success: true, message: `燈號已切換為 ${value === 'green' ? '綠燈' : '紅燈'}` });
        } else {
          res.status(400).json({ success: false, message: '燈號必須在 red 或 green' });
        }
        break;
      }
      case 'cameraStart': {
        const snapshot = syncCameraState(cameraController.start());
        if (snapshot.error) {
          res.status(500).json({ success: false, message: snapshot.error, camera: snapshot });
        } else {
          trafficLightState.camera.redPhasePersonCount = snapshot.personCount ?? 0;
          trafficLightState.camera.nextGreenSeconds = getManualBaseSeconds();
          res.json({ success: true, message: '攝影機偵測已啟動', camera: snapshot });
        }
        break;
      }
      case 'cameraStop': {
        const snapshot = syncCameraState(cameraController.stop());
        trafficLightState.camera.nextGreenSeconds = getManualBaseSeconds();
        trafficLightState.camera.redPhasePersonCount = 0;
        trafficLightState.greenLightSeconds = getManualBaseSeconds();
        trafficLightState.camera.lastAdaptiveGreenSeconds = getManualBaseSeconds();
        trafficLightState.camera.lastAdaptivePersonCount = 0;
        trafficLightState.camera.fromCamera = false;
        trafficLightState.camera.stale = true;
        res.json({ success: true, message: '攝影機偵測已關閉', camera: snapshot });
        break;
      }
      default:
        res.status(400).json({ success: false, message: '未知的控制動作' });
    }
  } catch (error) {
    console.error('控制錯誤:', error);
    trafficLightState.lastError = error && error.message ? error.message : String(error);
    trafficLightState.lastErrorStack = error && error.stack ? error.stack : null;
    res.status(500).json({ success: false, message: '伺服器錯誤', error: trafficLightState.lastError });
  }
});

function isPrivateIPv4(address) {
  return (
    /^10\./.test(address) ||
    /^192\.168\./.test(address) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(address)
  );
}

function getLocalIP() {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal && isPrivateIPv4(net.address)) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

async function startHttpServer() {
  const availablePort = await findAvailablePort(candidatePorts);
  if (!availablePort) {
    console.error('❌ 找不到可用端口。請釋放既有進程 (例如 `sudo fuser -k 3002/tcp`) 或設定 PORT 變數後重試。');
    process.exit(1);
    return;
  }

  if (availablePort !== DEFAULT_PORT) {
    console.warn(`⚠️ 端口 ${DEFAULT_PORT} 已被占用，改用端口 ${availablePort}。如需固定端口請設定 PORT 環境變數。`);
  }

  activePort = availablePort;
  trafficLightState.server.port = availablePort;
  trafficLightState.server.defaultPort = DEFAULT_PORT;
  trafficLightState.server.candidatePorts = candidatePorts;

  httpServer = app.listen(availablePort, '0.0.0.0', () => {
    const localIP = getLocalIP();
    trafficLightState.server.host = localIP;

    console.log('🚦 交通燈伺服器啟動成功！');
    console.log(`📡 本地地址: http://localhost:${availablePort}`);
    console.log(`🏠 內網地址: http://${localIP}:${availablePort}`);
    console.log('🌐 外網地址: 需要設定端口轉發後才能使用');
    console.log('');
    console.log('📱 手機可以通過以下 API 控制交通燈:');
    console.log('   GET  /health - 健康檢查');
    console.log('   GET  /traffic-light/status - 獲取狀態');
    console.log('   POST /traffic-light/control - 控制交通燈');
    console.log('     • start/stop - 開始/停止模擬');
    console.log('     • cameraStart/cameraStop - 啟用或關閉攝影機偵測');
    console.log('     • setGreenTime / addGreenTime - 調整綠燈秒數');
    console.log('     • setCurrentGreenTime - 調整當前綠燈倒數');
    console.log('     • setRedTime - 設定紅燈時間');
    console.log('     • setLight - 手動切換紅/綠燈');
    console.log('');
    console.log('🔧 如需外網訪問，請運行網路配置工具:');
    console.log('   node network-setup-tool.js');
    console.log('   然後訪問 http://localhost:3003/network-info');
    console.log('\n等待連接...');
  });

  httpServer.on('error', (error) => {
    console.error('❌ HTTP 伺服器錯誤:', error);
    process.exit(1);
  });
}

startHttpServer().catch((error) => {
  console.error('❌ 無法啟動伺服器:', error);
  process.exit(1);
});

process.on('SIGINT', () => {
  console.log('\n🛑 正在關閉伺服器...');
  stopSimulation();
  cameraController.stop();
  if (httpServer) {
    httpServer.close(() => {
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
});

function buildCandidatePorts(basePort, extraPorts) {
  const fallbackDefaults = [
    basePort === 3002 ? 3001 : 3002,
    basePort + 1,
    3003,
  ];
  const combined = [basePort, ...fallbackDefaults, ...extraPorts];
  return Array.from(new Set(combined.filter((port) => Number.isFinite(port) && port > 0)));
}

async function findAvailablePort(ports) {
  for (const port of ports) {
    const available = await isPortAvailable(port);
    if (available) {
      return port;
    }
  }
  return null;
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer()
      .once('error', (error) => {
        if (error.code !== 'EADDRINUSE') {
          console.error(`⚠️ 無法檢查端口 ${port}:`, error.message);
        }
        resolve(false);
      })
      .once('listening', () => {
        tester.close(() => resolve(true));
      })
      .listen(port, '0.0.0.0');
  });
}
