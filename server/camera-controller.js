const fs = require('fs');
const { spawn } = require('child_process');
const path = require('path');

function parseBoolean(value) {
  if (value === undefined || value === null) {
    return false;
  }
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function resolvePreviewPreference() {
  if ('CAMERA_PREVIEW' in process.env) {
    return parseBoolean(process.env.CAMERA_PREVIEW);
  }
  if ('CAMERA_PREVIEW_WINDOW' in process.env) {
    return parseBoolean(process.env.CAMERA_PREVIEW_WINDOW);
  }
  return false;
}

const CAMERA_LOG_PATH = path.join(__dirname, '..', 'camera-detector.log');

const CAMERA_VENV_DIR = path.join(__dirname, '.camera-venv');
const CAMERA_VENV_PYTHON =
  process.platform === 'win32'
    ? path.join(CAMERA_VENV_DIR, 'Scripts', 'python.exe')
    : path.join(CAMERA_VENV_DIR, 'bin', 'python3');

function appendLog(message) {
  const timestamp = new Date().toISOString();
  try {
    fs.appendFileSync(CAMERA_LOG_PATH, `[${timestamp}] ${message}
`);
  } catch (error) {
    console.error('📷 無法寫入偵測日誌:', error.message);
  }
}

const PYTHON_EXEC =
  (process.env.CAMERA_PYTHON && process.env.CAMERA_PYTHON.trim()) ||
  (fs.existsSync(CAMERA_VENV_PYTHON) ? CAMERA_VENV_PYTHON : 'python3');
const DETECTOR_SCRIPT = path.join(__dirname, 'camera_detector.py');

const DEFAULTS = {
  baseGreenSeconds: Number(process.env.CAMERA_GREEN_BASE || 15.3),
  greenFactor: Number(process.env.CAMERA_GREEN_FACTOR || 0.52),
  minGreenSeconds: Number(process.env.CAMERA_GREEN_MIN || 10),
  maxGreenSeconds: Number(process.env.CAMERA_GREEN_MAX || 120),
  staleThresholdMs: Number(process.env.CAMERA_STALE_MS || 5000),
  previewWindowEnabled: resolvePreviewPreference(),
};

const CAMERA_STATE = {
  enabled: false,
  running: false,
  personCount: 0,
  lastUpdateTs: null,
  lastEventTs: null,
  lastEventType: null,
  error: null,
  previewWindowEnabled: DEFAULTS.previewWindowEnabled,
};

const listeners = new Set();
let child = null;
let stdoutBuffer = '';

function cloneState() {
  return { ...CAMERA_STATE };
}

function notify(event) {
  listeners.forEach((listener) => {
    try {
      listener(event, cloneState());
    } catch (error) {
      console.error('📷 cameraController listener error:', error);
    }
  });
}

function resetState() {
  CAMERA_STATE.enabled = false;
  CAMERA_STATE.running = false;
  CAMERA_STATE.personCount = 0;
  CAMERA_STATE.lastUpdateTs = null;
  CAMERA_STATE.lastEventTs = null;
  CAMERA_STATE.lastEventType = null;
  CAMERA_STATE.error = null;
  CAMERA_STATE.previewWindowEnabled = resolvePreviewPreference();
}

function ensureScriptPresent() {
  if (!fs.existsSync(DETECTOR_SCRIPT)) {
    throw new Error(`找不到攝影機偵測腳本: ${DETECTOR_SCRIPT}`);
  }
}

function setError(message) {
  CAMERA_STATE.error = message;
  notify({ type: 'error', message });
}

function handleDetectorEvent(event) {
  CAMERA_STATE.lastEventTs = Date.now();
  CAMERA_STATE.lastEventType = event.type;

  switch (event.type) {
    case 'ready':
      CAMERA_STATE.running = true;
      CAMERA_STATE.error = null;
      notify({ type: 'ready' });
      break;
    case 'detection':
      CAMERA_STATE.personCount = event.personCount ?? 0;
      CAMERA_STATE.lastUpdateTs = Date.now();
      notify({ type: 'detection', personCount: CAMERA_STATE.personCount });
      break;
    case 'heartbeat':
      CAMERA_STATE.lastUpdateTs = Date.now();
      notify({ type: 'heartbeat' });
      break;
    case 'stopped':
      CAMERA_STATE.running = false;
      notify({ type: 'stopped' });
      break;
    case 'preview-quit':
      notify({ type: 'preview-quit' });
      break;
    case 'error':
      setError(event.message || 'unknown camera error');
      break;
    default:
      console.log('📷 未知的相機事件:', event);
  }
}

function start() {
  if (CAMERA_STATE.enabled) {
    return cloneState();
  }

  try {
    ensureScriptPresent();
  } catch (error) {
    setError(error.message);
    return cloneState();
  }

  try {
    const previewEnabled = resolvePreviewPreference();
    CAMERA_STATE.previewWindowEnabled = previewEnabled;

    const args = [DETECTOR_SCRIPT];
    if (previewEnabled) {
      args.push('--preview');
    }

    child = spawn(PYTHON_EXEC, args, {
      cwd: path.join(__dirname, '..'),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    appendLog('🚀 啟動攝影機偵測服務');
  } catch (error) {
    setError(`無法啟動攝影機服務: ${error.message}`);
    return cloneState();
  }

  CAMERA_STATE.enabled = true;
  CAMERA_STATE.running = false;
  CAMERA_STATE.error = null;
  stdoutBuffer = '';

  child.stdout.on('data', (data) => {
    appendLog(`stdout: ${data.toString().trim()}`);
    stdoutBuffer += data.toString();
    let newlineIndex = stdoutBuffer.indexOf('\n');
    while (newlineIndex >= 0) {
      const rawLine = stdoutBuffer.slice(0, newlineIndex).trim();
      stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
      if (rawLine.length === 0) {
        newlineIndex = stdoutBuffer.indexOf('\n');
        continue;
      }
      try {
        const event = JSON.parse(rawLine);
        handleDetectorEvent(event);
      } catch (error) {
        console.error('📷 解析相機輸出失敗:', rawLine, error);
      }
      newlineIndex = stdoutBuffer.indexOf('\n');
    }
  });

  child.stderr.on('data', (chunk) => {
    const message = chunk.toString();
    console.error('📷 detector stderr:', message.trim());
    appendLog(`stderr: ${message.trim()}`);
  });

  child.once('exit', (code, signal) => {
    CAMERA_STATE.running = false;
    CAMERA_STATE.enabled = false;
    child = null;
    appendLog(`❌ 偵測服務結束 (code=${code}, signal=${signal})`);
    if (code !== 0 && !CAMERA_STATE.error) {
      setError(`攝影機服務意外結束 (code=${code}, signal=${signal || 'null'})`);
    }
    notify({ type: 'exit', code, signal });
  });

  notify({ type: 'starting' });
  return cloneState();
}

function stop() {
  if (!CAMERA_STATE.enabled) {
    return cloneState();
  }

  if (child) {
    child.kill('SIGTERM');
  }
  resetState();
  notify({ type: 'stopped' });
  return cloneState();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getState() {
  return cloneState();
}

function isFresh() {
  if (!CAMERA_STATE.lastUpdateTs) {
    return false;
  }
  return Date.now() - CAMERA_STATE.lastUpdateTs <= DEFAULTS.staleThresholdMs;
}

function computeAdaptiveGreen(baseSeconds) {
  const fallback = baseSeconds ?? DEFAULTS.baseGreenSeconds;
  if (!CAMERA_STATE.enabled || !CAMERA_STATE.running || !isFresh()) {
    return {
      seconds: Math.max(
        DEFAULTS.minGreenSeconds,
        Math.min(DEFAULTS.maxGreenSeconds, fallback),
      ),
      personCount: 0,
      fromCamera: false,
    };
  }

  const persons = Math.max(0, CAMERA_STATE.personCount || 0);
  const adaptive = DEFAULTS.baseGreenSeconds + DEFAULTS.greenFactor * persons;
  const limited = Math.max(
    DEFAULTS.minGreenSeconds,
    Math.min(DEFAULTS.maxGreenSeconds, adaptive),
  );

  return {
    seconds: Number(limited.toFixed(2)),
    personCount: persons,
    fromCamera: true,
  };
}

module.exports = {
  start,
  stop,
  subscribe,
  getState,
  computeAdaptiveGreen,
  defaults: { ...DEFAULTS },
};
