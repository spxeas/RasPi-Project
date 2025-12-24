// 多個伺服器地址配置（按優先順序）
const API_SERVERS = [
  'https://traffic.spxeas.space',
  'http://1.163.20.232:3002',
  'http://1.163.20.232:3001',
  'http://1.163.20.232:3003',
  'http://192.168.68.54:3002',
  'http://192.168.68.54:3001',
  'http://192.168.68.54:3003',
  'http://localhost:3002',
  'http://localhost:3001',
  'http://localhost:3003',
  'http://127.0.0.1:3002',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:3003',
];

let API_BASE_URL = API_SERVERS[0];

const MAX_TEST_RETRIES = 2;
const RETRY_DELAY_MS = 2000;
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const CAMERA_DEFAULTS = {
  baseGreenSeconds: 15.3,
  greenFactor: 0.52,
  minGreenSeconds: 10,
  maxGreenSeconds: 120,
  staleThresholdMs: 5000,
};

const DEFAULT_SERVER_STATUS = {
  host: '0.0.0.0',
  port: 3002,
  defaultPort: 3002,
  candidatePorts: [3002, 3001, 3003],
};

export interface CameraStatus {
  enabled: boolean;
  running: boolean;
  personCount: number;
  lastUpdateTs: number | null;
  lastAdaptiveGreenSeconds: number;
  lastAdaptivePersonCount: number;
  lastComputedAt: number | null;
  lastReason: string | null;
  fromCamera: boolean;
  error: string | null;
  stale: boolean;
  config: typeof CAMERA_DEFAULTS;
  redPhasePersonCount?: number;
  lastGreenPersonCount?: number;
  nextGreenSeconds?: number;
  lastPredictionTs?: number | null;
}

export interface ServerStatus {
  host: string;
  port: number;
  defaultPort: number;
  candidatePorts: number[];
}

export interface TrafficLightStatus {
  currentState: 'green' | 'red' | 'idle';
  countdown: number;
  greenLightSeconds: number;
  redLightSeconds: number;
  manualGreenLightSeconds: number;
  isSimulationRunning: boolean;
  camera: CameraStatus;
  server: ServerStatus;
}

export interface TrafficLightControl {
  action:
    | 'start'
    | 'stop'
    | 'setGreenTime'
    | 'setRedTime'
    | 'addGreenTime'
    | 'setCurrentGreenTime'
    | 'setLight'
    | 'cameraStart'
    | 'cameraStop';
  value?: number | 'green' | 'red';
}

function buildDefaultCameraStatus(): CameraStatus {
  return {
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
    lastPredictionTs: null,
  };
}

function buildDefaultStatus(): TrafficLightStatus {
  return {
    currentState: 'idle',
    countdown: 0,
    greenLightSeconds: 30,
    redLightSeconds: 15,
    manualGreenLightSeconds: 30,
    isSimulationRunning: false,
    camera: buildDefaultCameraStatus(),
    server: { ...DEFAULT_SERVER_STATUS },
  };
}

export class TrafficLightAPI {
  private static instance: TrafficLightAPI;
  private statusUpdateInterval: ReturnType<typeof setInterval> | null = null;
  private onStatusUpdate?: (status: TrafficLightStatus) => void;

  static getInstance(): TrafficLightAPI {
    if (!TrafficLightAPI.instance) {
      TrafficLightAPI.instance = new TrafficLightAPI();
    }
    return TrafficLightAPI.instance;
  }

  async getStatus(): Promise<TrafficLightStatus> {
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('請求超時')), 3000);
      });

      const fetchPromise = fetch(`${API_BASE_URL}/traffic-light/status`);
      const response = (await Promise.race([fetchPromise, timeoutPromise])) as Response;

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = (await response.json()) as TrafficLightStatus;
      return data;
    } catch (error) {
      console.error('獲取交通燈狀態失敗:', error);

      console.log('🔄 嘗試重新連接到可用的伺服器...');
      const connectionTest = await this.testConnection();

      if (connectionTest) {
        try {
          const response = await fetch(`${API_BASE_URL}/traffic-light/status`);
          if (response.ok) {
            const data = (await response.json()) as TrafficLightStatus;
            return data;
          }
        } catch (retryError) {
          console.error('重試後仍然失敗:', retryError);
        }
      }

      return buildDefaultStatus();
    }
  }

  async controlTrafficLight(control: TrafficLightControl): Promise<boolean> {
    try {
      console.log('🚀 發送控制請求:', control);
      console.log('🌐 請求 URL:', `${API_BASE_URL}/traffic-light/control`);

      const response = await fetch(`${API_BASE_URL}/traffic-light/control`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(control),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ HTTP 錯誤:', response.status, response.statusText);
        console.error('錯誤響應內容:', errorText);
        return false;
      }

      const result = await response.json();
      console.log('✅ 交通燈控制成功:', result);
      return true;
    } catch (error: any) {
      console.error('❌ 交通燈控制失敗:', error);
      console.error('錯誤詳情:', {
        message: error.message,
        name: error.name,
      });
      return false;
    }
  }

  async startSimulation(): Promise<boolean> {
    return this.controlTrafficLight({ action: 'start' });
  }

  async stopSimulation(): Promise<boolean> {
    return this.controlTrafficLight({ action: 'stop' });
  }

  async startCamera(): Promise<boolean> {
    return this.controlTrafficLight({ action: 'cameraStart' });
  }

  async stopCamera(): Promise<boolean> {
    return this.controlTrafficLight({ action: 'cameraStop' });
  }

  async setGreenLightTime(seconds: number): Promise<boolean> {
    return this.controlTrafficLight({ action: 'setGreenTime', value: seconds });
  }

  async setRedLightTime(seconds: number): Promise<boolean> {
    return this.controlTrafficLight({ action: 'setRedTime', value: seconds });
  }

  async addGreenLightTime(seconds: number): Promise<boolean> {
    return this.controlTrafficLight({ action: 'addGreenTime', value: seconds });
  }

  async setCurrentGreenTime(seconds: number): Promise<boolean> {
    return this.controlTrafficLight({ action: 'setCurrentGreenTime', value: seconds });
  }

  async setLightState(color: 'green' | 'red'): Promise<boolean> {
    return this.controlTrafficLight({ action: 'setLight', value: color });
  }

  startStatusPolling(callback: (status: TrafficLightStatus) => void, interval: number = 500) {
    this.onStatusUpdate = callback;
    this.statusUpdateInterval = setInterval(async () => {
      const status = await this.getStatus();
      callback(status);
    }, interval);
  }

  stopStatusPolling() {
    if (this.statusUpdateInterval) {
      clearInterval(this.statusUpdateInterval);
      this.statusUpdateInterval = null;
    }
    this.onStatusUpdate = undefined;
  }

  async testConnection(retryAttempt: number = 0): Promise<boolean> {
    if (retryAttempt === 0) {
      console.log('🔍 開始測試伺服器連接...');
    } else {
      console.log(`🔄 重新測試伺服器連接 (第 ${retryAttempt + 1} 次嘗試)...`);
    }

    for (let i = 0; i < API_SERVERS.length; i++) {
      const serverUrl = API_SERVERS[i];
      try {
        console.log(`🔍 測試伺服器 ${i + 1}/${API_SERVERS.length}: ${serverUrl}`);

        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('連接超時')), 5000);
        });

        const fetchPromise = fetch(`${serverUrl}/health`, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        });

        const response = (await Promise.race([fetchPromise, timeoutPromise])) as Response;

        if (response.ok) {
          console.log(`✅ 伺服器可用: ${serverUrl}`);
          API_BASE_URL = serverUrl;
          return true;
        }
      } catch (error) {
        console.error(`❌ 伺服器無法連接: ${serverUrl}`, error);
      }
    }

    if (retryAttempt < MAX_TEST_RETRIES) {
      console.log(`⏳ ${RETRY_DELAY_MS}ms 後重試...`);
      await delay(RETRY_DELAY_MS);
      return this.testConnection(retryAttempt + 1);
    }

    console.error('❌ 所有伺服器均無法連接');
    return false;
  }
}

export const trafficLightAPI = TrafficLightAPI.getInstance();
