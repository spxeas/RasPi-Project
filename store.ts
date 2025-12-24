import { create } from 'zustand';

// 交通燈狀態類型
export type TrafficLightState = 'green' | 'red' | 'idle';
export interface NextCycleOverride {
  greenSeconds: number;
  redSeconds: number;
}

// 定义状态接口
interface DensityState {
  timeLabels: string[];
  densityValues: number[];
  roadWidth: number;
  greenLightSeconds: number; // 手動設定的綠燈秒數
  effectiveGreenLightSeconds: number; // 攝影機／模擬實際執行的綠燈秒數
  redLightSeconds: number;
  currentLightState: TrafficLightState;
  countdown: number;
  isSimulationRunning: boolean;
  updateTimeLabels: (newLabels: string[]) => void;
  updateDensityValues: (newValues: number[]) => void;
  updateRoadWidth: (width: number) => void;
  updateGreenLightSeconds: (seconds: number) => void;
  setEffectiveGreenLightSeconds: (seconds: number) => void;
  updateRedLightSeconds: (seconds: number) => void;
  setCurrentLightState: (state: TrafficLightState) => void;
  setCountdown: (seconds: number) => void;
  setSimulationRunning: (running: boolean) => void;
  generateRandomRedLightSeconds: () => number;
  setRandomRedLightSeconds: () => number;
  nextCycleOverride: NextCycleOverride | null;
  setNextCycleOverride: (override: NextCycleOverride | null) => void;
  clearNextCycleOverride: () => void;
}

// 创建存储
export const useDensityStore = create<DensityState>((set, get) => ({
  timeLabels: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'],
  densityValues: [4.8, 7.6, 10, 5.4, 7.3, 5, 3.5],
  roadWidth: 3.5,
  greenLightSeconds: 30,
  effectiveGreenLightSeconds: 30,
  redLightSeconds: 15,
  currentLightState: 'idle',
  countdown: 0,
  isSimulationRunning: false,

  updateTimeLabels: (newLabels) => set({ timeLabels: newLabels }),
  updateDensityValues: (newValues) => set({ densityValues: newValues }),
  updateRoadWidth: (width) => set({ roadWidth: width }),
  updateGreenLightSeconds: (seconds) => set({ greenLightSeconds: seconds }),
  setEffectiveGreenLightSeconds: (seconds) => set({ effectiveGreenLightSeconds: seconds }),
  updateRedLightSeconds: (seconds) => set({ redLightSeconds: seconds }),
  setCurrentLightState: (state) => set({ currentLightState: state }),
  setCountdown: (seconds) => set({ countdown: seconds }),
  setSimulationRunning: (running) => set({ isSimulationRunning: running }),

  generateRandomRedLightSeconds: () => {
    return Math.floor(Math.random() * 11) + 10;
  },

  setRandomRedLightSeconds: () => {
    const randomSeconds = Math.floor(Math.random() * 11) + 10;
    set({ redLightSeconds: randomSeconds });
    return randomSeconds;
  },
  nextCycleOverride: null,
  setNextCycleOverride: (override) => set({ nextCycleOverride: override }),
  clearNextCycleOverride: () => set({ nextCycleOverride: null }),
}));
