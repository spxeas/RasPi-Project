import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { useDensityStore, TrafficLightState, NextCycleOverride } from '../store';
import { trafficLightAPI, TrafficLightStatus, CameraStatus, ServerStatus } from '../services/trafficLightAPI';

interface TrafficLightSimulatorProps {
  isAutoMode: boolean;
  onConnectionChange?: (isConnected: boolean) => void;
  showTitle?: boolean;
}

const statusTextMap: Record<TrafficLightState, string> = {
  green: '綠燈通行',
  red: '紅燈等待',
  idle: '系統待機',
};

const initialCameraState: CameraStatus = {
  enabled: false,
  running: false,
  personCount: 0,
  lastUpdateTs: null,
  lastAdaptiveGreenSeconds: 15.3,
  lastAdaptivePersonCount: 0,
  lastComputedAt: null,
  lastReason: null,
  fromCamera: false,
  error: null,
  stale: true,
  config: {
    baseGreenSeconds: 15.3,
    greenFactor: 0.52,
    minGreenSeconds: 10,
    maxGreenSeconds: 120,
    staleThresholdMs: 5000,
  },
  redPhasePersonCount: 0,
  lastGreenPersonCount: 0,
  nextGreenSeconds: 15.3,
  lastPredictionTs: null,
};

const initialServerStatus: ServerStatus = {
  host: '0.0.0.0',
  port: 3002,
  defaultPort: 3002,
  candidatePorts: [3002, 3001, 3003],
};

const formatTimestamp = (timestamp: number | null) => {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  return `${date.getHours().toString().padStart(2, '0')}:${date
    .getMinutes()
    .toString()
    .padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;
};

export default function TrafficLightSimulator({
  isAutoMode,
  onConnectionChange,
  showTitle = true,
}: TrafficLightSimulatorProps) {
  const {
    greenLightSeconds,
    effectiveGreenLightSeconds,
    redLightSeconds,
    currentLightState,
    countdown,
    isSimulationRunning,
    setCurrentLightState,
    setCountdown,
    setSimulationRunning,
    updateRedLightSeconds,
    updateGreenLightSeconds,
    setEffectiveGreenLightSeconds,
    setRandomRedLightSeconds,
    nextCycleOverride,
    clearNextCycleOverride,
  } = useDensityStore();

  const canControl = !isAutoMode;
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('檢查連接中...');
  const [selectedLight, setSelectedLight] = useState<'red' | 'green'>('red');
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [isTogglingLight, setIsTogglingLight] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>(initialCameraState);
  const [isTogglingCamera, setIsTogglingCamera] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus>(initialServerStatus);
  const [isSimulationBusy, setIsSimulationBusy] = useState(false);
  const simulationActionRef = useRef<'starting' | 'stopping' | null>(null);
  const autoStartAttemptRef = useRef(false);
  const localSimulationActiveRef = useRef(false);
  const currentPhaseRef = useRef<TrafficLightState>('idle');
  const phaseEndTimeRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const phaseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const redPhasePersonCountRef = useRef(0);
  const manualOverrideRef = useRef<NextCycleOverride | null>(null);
  const manualOverrideStageRef = useRef<'idle' | 'waitingRed' | 'waitingGreen'>('idle');

  const clearLocalTimers = useCallback(() => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (phaseTimeoutRef.current) {
      clearTimeout(phaseTimeoutRef.current);
      phaseTimeoutRef.current = null;
    }
  }, []);

  const getPhaseDurationWithOverride = (phase: 'red' | 'green', duration: number) => {
    const override = manualOverrideRef.current;
    if (!override) {
      return duration;
    }

    if (phase === 'red' && manualOverrideStageRef.current === 'waitingRed') {
      manualOverrideStageRef.current = 'waitingGreen';
      return override.redSeconds;
    }

    if (phase === 'green' && manualOverrideStageRef.current === 'waitingGreen') {
      manualOverrideStageRef.current = 'idle';
      manualOverrideRef.current = null;
      return override.greenSeconds;
    }

    return duration;
  };

  const updateCountdownFromPhase = useCallback(() => {
    if (!localSimulationActiveRef.current || phaseEndTimeRef.current == null) {
      return;
    }
    const secondsRemaining = Math.max(0, Math.ceil((phaseEndTimeRef.current - Date.now()) / 1000));
    setCountdown(secondsRemaining);
  }, [setCountdown]);

  useEffect(() => {
    if (nextCycleOverride) {
      manualOverrideRef.current = nextCycleOverride;
      manualOverrideStageRef.current = 'waitingRed';
      clearNextCycleOverride();
    }
  }, [nextCycleOverride, clearNextCycleOverride]);

  useEffect(() => {
    if (!isAutoMode) {
      manualOverrideRef.current = null;
      manualOverrideStageRef.current = 'idle';
    }
  }, [isAutoMode]);

  const computeNextGreenPhase = useCallback(() => {
    const config = cameraStatus?.config ?? initialCameraState.config;
    const manualBase =
      Number.isFinite(greenLightSeconds) && greenLightSeconds > 0
        ? greenLightSeconds
        : config.baseGreenSeconds;

    const cameraActive = cameraStatus.enabled && cameraStatus.running && !cameraStatus.stale;

    const detectedCount = cameraActive
      ? Math.max(
          0,
          typeof cameraStatus.redPhasePersonCount === 'number'
            ? cameraStatus.redPhasePersonCount
            : redPhasePersonCountRef.current,
        )
      : 0;

    const rawSeconds = cameraActive ? config.baseGreenSeconds + config.greenFactor * detectedCount : manualBase;
    const clampedSeconds = Math.min(config.maxGreenSeconds, Math.max(config.minGreenSeconds, rawSeconds));
    const roundedSeconds = Number(clampedSeconds.toFixed(1));

    const now = Date.now();
    setCameraStatus((prev) => ({
      ...prev,
      lastAdaptiveGreenSeconds: roundedSeconds,
      lastAdaptivePersonCount: detectedCount,
      lastComputedAt: now,
      lastReason: cameraActive ? '紅燈偵測' : '手動設定',
      fromCamera: cameraActive,
      stale: cameraActive ? false : prev.stale,
      nextGreenSeconds: roundedSeconds,
      redPhasePersonCount: cameraActive ? detectedCount : prev.redPhasePersonCount,
    }));

    return {
      seconds: roundedSeconds,
      personCount: detectedCount,
      fromCamera: cameraActive,
    };
  }, [cameraStatus, greenLightSeconds, setCameraStatus]);

  const setHardwareState = useCallback(
    (state: 'red' | 'green') => {
      if (!isConnected) return;

      trafficLightAPI
        .setLightState(state)
        .then((success) => {
          if (!success) {
            console.warn(`無法同步交通燈狀態為 ${state}`);
          }
        })
        .catch((error) => {
          console.error('同步交通燈狀態失敗:', error);
        });
    },
    [isConnected],
  );

  const beginLocalPhase = useCallback(
    (state: 'red' | 'green', durationSeconds: number) => {
      localSimulationActiveRef.current = true;
      currentPhaseRef.current = state;
      const appliedDuration = getPhaseDurationWithOverride(state, durationSeconds);
      const totalMs = Math.max(0, Math.round(appliedDuration * 1000));
      phaseEndTimeRef.current = Date.now() + totalMs;

      clearLocalTimers();

      setSimulationRunning(true);
      setCurrentLightState(state);
      setCountdown(Math.max(0, Math.ceil(appliedDuration)));

      if (state === 'red') {
        redPhasePersonCountRef.current = 0;
        updateRedLightSeconds(Math.max(1, Math.round(appliedDuration)));
      } else {
        setEffectiveGreenLightSeconds(Number(appliedDuration.toFixed(1)));
      }

      updateCountdownFromPhase();
      countdownIntervalRef.current = setInterval(updateCountdownFromPhase, 1000);

      phaseTimeoutRef.current = setTimeout(() => {
        if (!localSimulationActiveRef.current) {
          return;
        }

        if (currentPhaseRef.current === 'red') {
          const adaptive = computeNextGreenPhase();
          redPhasePersonCountRef.current = adaptive.personCount;
          beginLocalPhase('green', adaptive.seconds);
        } else if (currentPhaseRef.current === 'green') {
          if (!isConnected) {
            setCameraStatus((prev) => ({
              ...prev,
              lastGreenPersonCount: redPhasePersonCountRef.current,
              redPhasePersonCount: 0,
            }));
          }
          redPhasePersonCountRef.current = 0;
          const nextRed = setRandomRedLightSeconds();
          beginLocalPhase('red', nextRed);
        }
      }, totalMs);

      setHardwareState(state);
    },
    [
      clearLocalTimers,
      setSimulationRunning,
      setCurrentLightState,
      setCountdown,
      updateRedLightSeconds,
      setEffectiveGreenLightSeconds,
      updateCountdownFromPhase,
      computeNextGreenPhase,
      setRandomRedLightSeconds,
      setHardwareState,
      isConnected,
      setCameraStatus,
    ],
  );

  const startLocalSimulation = useCallback(() => {
    if (localSimulationActiveRef.current) return;

    const initialRed = setRandomRedLightSeconds();
    if (!isConnected) {
      setCameraStatus((prev) => ({
        ...prev,
        redPhasePersonCount: 0,
        nextGreenSeconds: prev.nextGreenSeconds ?? prev.lastAdaptiveGreenSeconds,
        fromCamera: false,
      }));
    }
    beginLocalPhase('red', initialRed);
  }, [beginLocalPhase, setRandomRedLightSeconds, isConnected, setCameraStatus]);

  const stopLocalSimulation = useCallback(() => {
    if (!localSimulationActiveRef.current) return;

    localSimulationActiveRef.current = false;
    clearLocalTimers();
    phaseEndTimeRef.current = null;
    currentPhaseRef.current = 'idle';
    redPhasePersonCountRef.current = 0;

    setSimulationRunning(false);
    setCountdown(0);
    setCurrentLightState('idle');
    setEffectiveGreenLightSeconds(greenLightSeconds);

    if (!isConnected) {
      setCameraStatus((prev) => ({
        ...prev,
        redPhasePersonCount: 0,
        lastReason: '已停止',
        fromCamera: false,
        stale: true,
      }));
    }
  }, [
    clearLocalTimers,
    setSimulationRunning,
    setCountdown,
    setCurrentLightState,
    setEffectiveGreenLightSeconds,
    greenLightSeconds,
    isConnected,
    setCameraStatus,
  ]);

  const applyStatusFromServer = useCallback(
    (status: TrafficLightStatus) => {
      if (!localSimulationActiveRef.current) {
        setSimulationRunning(status.isSimulationRunning);
        setCurrentLightState(status.currentState);
        setCountdown(status.countdown);
        updateRedLightSeconds(status.redLightSeconds);
        updateGreenLightSeconds(status.manualGreenLightSeconds);
        setEffectiveGreenLightSeconds(status.greenLightSeconds);

        if (status.currentState === 'green' || status.currentState === 'red') {
          setSelectedLight(status.currentState);
        }
      }

      setCameraStatus((prev) => {
        if (!status.camera) {
          return initialCameraState;
        }
        if (!localSimulationActiveRef.current) {
          return { ...status.camera };
        }
        const merged = {
          ...status.camera,
        };
        merged.lastAdaptiveGreenSeconds =
          prev.lastAdaptiveGreenSeconds ??
          status.camera.lastAdaptiveGreenSeconds ??
          prev.config.baseGreenSeconds;
        merged.lastAdaptivePersonCount =
          prev.lastAdaptivePersonCount ?? status.camera.lastAdaptivePersonCount ?? 0;
        merged.lastComputedAt = prev.lastComputedAt ?? status.camera.lastComputedAt;
        merged.lastReason = prev.lastReason ?? status.camera.lastReason;
        merged.fromCamera =
          typeof prev.fromCamera === 'boolean' ? prev.fromCamera : status.camera.fromCamera;
        merged.stale = merged.fromCamera ? false : status.camera.stale;
        merged.nextGreenSeconds =
          prev.nextGreenSeconds ?? status.camera.nextGreenSeconds ?? merged.lastAdaptiveGreenSeconds;
        merged.redPhasePersonCount =
          status.camera.redPhasePersonCount ?? prev.redPhasePersonCount ?? status.camera.personCount ?? 0;
        return merged;
      });

      if (status.server) {
        setServerStatus({ ...status.server });
      } else {
        setServerStatus(initialServerStatus);
      }
    },
    [
      setSimulationRunning,
      setCurrentLightState,
      setCountdown,
      updateRedLightSeconds,
      updateGreenLightSeconds,
      setEffectiveGreenLightSeconds,
    ],
  );

  const testConnection = useCallback(async () => {
    setIsTestingConnection(true);
    setConnectionStatus('測試連接中...');
    trafficLightAPI.stopStatusPolling();
    try {
      const connected = await trafficLightAPI.testConnection();
      setIsConnected(connected);
      setConnectionStatus(connected ? '✅ 已連接到交通燈伺服器' : '❌ 無法連接到交通燈伺服器');
      onConnectionChange?.(connected);
    } finally {
      setIsTestingConnection(false);
    }
  }, [onConnectionChange]);

  useEffect(() => {
    testConnection();
    return () => {
      trafficLightAPI.stopStatusPolling();
    };
  }, [testConnection]);

  useEffect(() => {
    if (isConnected) {
      trafficLightAPI.stopStatusPolling();
      trafficLightAPI.startStatusPolling(applyStatusFromServer, 800);
      return () => {
        trafficLightAPI.stopStatusPolling();
      };
    }
    trafficLightAPI.stopStatusPolling();
    return undefined;
  }, [isConnected, applyStatusFromServer]);

  useEffect(() => {
    if (currentLightState === 'green' || currentLightState === 'red') {
      setSelectedLight(currentLightState);
    }
  }, [currentLightState]);

  useEffect(() => {
    if (isAutoMode) {
      handleStartSimulation(true);
    } else {
      handleStopSimulation(true);
    }
  }, [isAutoMode, handleStartSimulation, handleStopSimulation]);

  useEffect(() => {
    if (!isAutoMode && cameraStatus.enabled) {
      let cancelled = false;

      const disableCamera = async () => {
        if (isConnected) {
          try {
            await trafficLightAPI.stopCamera();
          } catch (error) {
            console.warn('手動模式停用攝影機失敗：', error);
          }
        }
        if (cancelled) {
          return;
        }
        setCameraStatus((prev) => ({
          ...prev,
          enabled: false,
          running: false,
          stale: true,
          fromCamera: false,
          personCount: 0,
          redPhasePersonCount: 0,
          lastGreenPersonCount: 0,
          nextGreenSeconds: prev.config.baseGreenSeconds,
          lastAdaptiveGreenSeconds: prev.config.baseGreenSeconds,
          lastAdaptivePersonCount: 0,
          lastReason: '手動模式',
        }));
      };

      disableCamera();

      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [isAutoMode, isConnected, cameraStatus.enabled, setCameraStatus]);

  useEffect(() => {
    if (!localSimulationActiveRef.current) return;
    if (currentPhaseRef.current !== 'red') return;
    if (cameraStatus.stale) return;
    if (!cameraStatus.enabled || !cameraStatus.running) return;

    const detected =
      typeof cameraStatus.redPhasePersonCount === 'number'
        ? cameraStatus.redPhasePersonCount
        : typeof cameraStatus.personCount === 'number'
        ? cameraStatus.personCount
        : redPhasePersonCountRef.current;

    const previous = redPhasePersonCountRef.current;
    redPhasePersonCountRef.current = detected;

    const alreadyComputed =
      typeof cameraStatus.lastAdaptivePersonCount === 'number'
        ? cameraStatus.lastAdaptivePersonCount
        : null;

    if (detected !== previous || alreadyComputed !== detected) {
      computeNextGreenPhase();
    }
  }, [
    cameraStatus.enabled,
    cameraStatus.running,
    cameraStatus.personCount,
    cameraStatus.redPhasePersonCount,
    cameraStatus.stale,
    cameraStatus.lastAdaptivePersonCount,
    computeNextGreenPhase,
  ]);

  useEffect(() => {
    return () => {
      localSimulationActiveRef.current = false;
      clearLocalTimers();
    };
  }, [clearLocalTimers]);

  const handleSelectLight = async (target: 'green' | 'red') => {
    if (!canControl || isTogglingLight) return;
    if (!isSimulationRunning && selectedLight === target) return;

    setIsTogglingLight(true);
    try {
      if (isConnected) {
        const success = await trafficLightAPI.setLightState(target);
        if (!success) {
          Alert.alert('切換失敗', '無法切換燈號，請稍後再試。');
          return;
        }
      }

      setSimulationRunning(false);
      setCurrentLightState(target);
      setCountdown(0);
      setSelectedLight(target);
    } finally {
      setIsTogglingLight(false);
    }
  };

  const handleStartSimulation = useCallback(
    async (silent = false) => {
      if (!isConnected) {
        if (!silent) {
          Alert.alert('尚未連線', '請先連線至交通燈伺服器再啟動自動循環。');
        }
        return;
      }
      if (!isAutoMode) {
        if (!silent) {
          Alert.alert('切換為自動模式', '請先切換為自動模式才能啟動自動循環。');
        }
        return;
      }
      if (isSimulationBusy || localSimulationActiveRef.current) return;

      setIsSimulationBusy(true);
      simulationActionRef.current = 'starting';
      try {
        try {
          await trafficLightAPI.stopSimulation();
        } catch (error) {
          console.warn('停止伺服器模擬失敗:', error);
        }

        let cameraReady = cameraStatus.enabled && cameraStatus.running;
        let attemptedCamera = false;
        if (!cameraStatus.enabled) {
          attemptedCamera = true;
          const startCameraSuccess = await trafficLightAPI.startCamera();
          if (!startCameraSuccess && !silent) {
            Alert.alert('攝影機啟動失敗', '無法啟動攝影機偵測，綠燈秒數將使用預設值。');
          } else if (startCameraSuccess) {
            cameraReady = true;
          }
        }

        if (!cameraReady && attemptedCamera && !silent) {
          Alert.alert('偵測未啟用', '自動循環已啟動，但目前未啟用攝影機偵測。');
        }

        startLocalSimulation();
      } finally {
        setIsSimulationBusy(false);
        simulationActionRef.current = null;
      }
    },
    [
      cameraStatus.enabled,
      cameraStatus.running,
      isAutoMode,
      isConnected,
      isSimulationBusy,
      startLocalSimulation,
    ],
  );

  const handleStopSimulation = useCallback(
    async (silent = false) => {
      if (isSimulationBusy) return;
      if (!localSimulationActiveRef.current) {
        if (!silent) {
          Alert.alert('尚未啟動', '目前沒有進行中的交通燈倒數。');
        }
        return;
      }

      setIsSimulationBusy(true);
      simulationActionRef.current = 'stopping';
      try {
        stopLocalSimulation();
        if (isConnected) {
          const stopSuccess = await trafficLightAPI.stopSimulation();
          if (!stopSuccess && !silent) {
            Alert.alert('停止失敗', '無法停止交通燈自動循環，請稍後再試。');
          }
        }
      } finally {
        setIsSimulationBusy(false);
        simulationActionRef.current = null;
      }
    },
    [isConnected, isSimulationBusy, stopLocalSimulation],
  );

  const handleCameraToggle = async () => {
    if (!isConnected) {
      Alert.alert('尚未連線', '請先連線至交通燈伺服器再啟用攝影機偵測。');
      return;
    }

    setIsTogglingCamera(true);
    try {
      const success = cameraStatus.enabled
        ? await trafficLightAPI.stopCamera()
        : await trafficLightAPI.startCamera();
      if (!success) {
        Alert.alert('操作失敗', cameraStatus.enabled ? '無法停止攝影機偵測' : '無法啟動攝影機偵測');
      } else if (!cameraStatus.enabled) {
        autoStartAttemptRef.current = false;
        if (isAutoMode) {
          await handleStartSimulation(true);
        }
      }
    } finally {
      setIsTogglingCamera(false);
    }
  };

  const getStatusText = () => {
    if (isSimulationRunning) {
      return `${statusTextMap[currentLightState]}（自動模式）`;
    }
    if (!isConnected) {
      return '請先連接交通燈伺服器';
    }
    return statusTextMap[currentLightState];
  };

  const toggleDisabled = isAutoMode || isTogglingLight;
  const cameraButtonDisabled = isTogglingCamera || !isAutoMode;
  const cameraButtonLabel = !isAutoMode
    ? '手動模式下停用攝影機'
    : cameraStatus.enabled
    ? '停止攝影機偵測'
    : '啟動攝影機偵測';
  const personCountDisplay = cameraStatus.stale ? '—' : cameraStatus.personCount.toString();
  const adaptiveLabel = cameraStatus.fromCamera
    ? `${cameraStatus.lastAdaptiveGreenSeconds.toFixed(1)} 秒`
    : '未啟用';
  const nextGreenSeconds =
    cameraStatus.nextGreenSeconds ?? cameraStatus.lastAdaptiveGreenSeconds ?? cameraStatus.config.baseGreenSeconds;
  const lastCyclePersons =
    typeof cameraStatus.lastGreenPersonCount === 'number' ? cameraStatus.lastGreenPersonCount : null;
  const portChanged = serverStatus.port !== serverStatus.defaultPort;

  return (
    <View style={styles.container}>
      {showTitle && <Text style={styles.title}>交通燈控制</Text>}

      <View style={styles.connectionBar}>
        <View style={styles.connectionInfo}>
          <Text style={[styles.connectionText, { color: isConnected ? '#27ae60' : '#e74c3c' }]}>
            {connectionStatus}
          </Text>
          <Text style={styles.connectionDetail}>
            端口：{serverStatus.port}
            {portChanged ? `（預設 ${serverStatus.defaultPort} 已被占用）` : ''}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.testButton, isTestingConnection && { opacity: 0.7 }]}
          onPress={testConnection}
          disabled={isTestingConnection}
        >
          <Text style={styles.testButtonText}>{isTestingConnection ? '測試中...' : '重新測試'}</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.controlCard, !canControl && styles.controlCardDisabled]}>
        <View style={styles.controlHeader}>
          <Text style={styles.sectionTitle}>燈號切換</Text>
          <View style={[styles.modeBadge, { backgroundColor: isAutoMode ? '#3498db' : '#f39c12' }]}>
            <Text style={styles.modeBadgeText}>{isAutoMode ? '自動模式' : '手動模式'}</Text>
          </View>
        </View>

        <View style={[styles.toggleContainer, toggleDisabled && styles.toggleContainerDisabled]}>
          <TouchableOpacity
            style={[
              styles.toggleOption,
              styles.toggleOptionLeft,
              selectedLight === 'red' && styles.toggleOptionActiveRed,
            ]}
            onPress={() => handleSelectLight('red')}
            disabled={toggleDisabled}
          >
            <Text style={[styles.toggleText, selectedLight === 'red' && styles.toggleTextActive]}>🔴 紅燈</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.toggleOption,
              styles.toggleOptionRight,
              selectedLight === 'green' && styles.toggleOptionActiveGreen,
            ]}
            onPress={() => handleSelectLight('green')}
            disabled={toggleDisabled}
          >
            <Text style={[styles.toggleText, selectedLight === 'green' && styles.toggleTextActive]}>🟢 綠燈</Text>
          </TouchableOpacity>
        </View>

        {isTogglingLight && (
          <View style={styles.toggleLoading}>
            <ActivityIndicator size="small" color="#2c3e50" />
            <Text style={styles.toggleLoadingText}>切換燈號中...</Text>
          </View>
        )}

        {isAutoMode && <Text style={styles.disabledHint}>目前為自動模式，無法手動切換燈號。</Text>}
      </View>

      <View style={styles.cameraCard}>
        <View style={styles.controlHeader}>
          <Text style={styles.sectionTitle}>攝影機偵測</Text>
          <View
            style={[
              styles.modeBadge,
              { backgroundColor: cameraStatus.enabled ? '#27ae60' : '#95a5a6' },
            ]}
          >
            <Text style={styles.modeBadgeText}>{cameraStatus.enabled ? '已啟用' : '未啟用'}</Text>
          </View>
        </View>
        <Text style={styles.cameraStatusText}>
          {cameraStatus.error
            ? `⚠️ ${cameraStatus.error}`
            : cameraStatus.enabled
            ? cameraStatus.running
              ? '運行中'
              : '啟動中...'
            : '尚未啟用'}
        </Text>
        <View style={styles.cameraInfoRow}>
          <View style={styles.cameraInfoItem}>
            <Text style={styles.cameraInfoLabel}>偵測人數</Text>
            <Text style={styles.cameraInfoValue}>{personCountDisplay}</Text>
          </View>
          <View style={styles.cameraInfoItem}>
            <Text style={styles.cameraInfoLabel}>自動綠燈</Text>
            <Text style={[styles.cameraInfoValue, cameraStatus.fromCamera && styles.highlightValue]}> 
              {adaptiveLabel}
            </Text>
          </View>
        </View>
        <View style={styles.cameraInfoRow}>
          <View style={styles.cameraInfoItem}>
            <Text style={styles.cameraInfoLabel}>最近更新</Text>
            <Text style={styles.cameraInfoValue}>{formatTimestamp(cameraStatus.lastUpdateTs)}</Text>
          </View>
          <View style={styles.cameraInfoItem}>
            <Text style={styles.cameraInfoLabel}>計算時間</Text>
            <Text style={styles.cameraInfoValue}>{formatTimestamp(cameraStatus.lastComputedAt)}</Text>
          </View>
        </View>
        <View style={styles.cameraInfoRow}>
          <View style={styles.cameraInfoItem}>
            <Text style={styles.cameraInfoLabel}>預估下一個綠燈</Text>
            <Text style={styles.cameraInfoValue}>{nextGreenSeconds.toFixed(1)} 秒</Text>
          </View>
          <View style={styles.cameraInfoItem}>
            <Text style={styles.cameraInfoLabel}>上一輪偵測</Text>
            <Text style={styles.cameraInfoValue}>
              {lastCyclePersons !== null ? `${lastCyclePersons} 人` : '—'}
            </Text>
          </View>
        </View>
        <TouchableOpacity
          style={[styles.cameraActionButton, cameraButtonDisabled && { opacity: 0.7 }]}
          onPress={handleCameraToggle}
          disabled={cameraButtonDisabled}
        >
          {isTogglingCamera ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.cameraActionText}>{cameraButtonLabel}</Text>
          )}
        </TouchableOpacity>
        {cameraStatus.enabled && !cameraStatus.error && cameraStatus.stale && (
          <Text style={styles.cameraHintText}>等待最新畫面...</Text>
        )}
      </View>

      <View style={styles.statusCard}>
        <Text style={styles.statusTitle}>目前狀態</Text>
        <Text style={styles.statusText}>{getStatusText()}</Text>
        <View style={styles.previewRow}>
          <View
            style={[
              styles.lightPreview,
              { backgroundColor: selectedLight === 'red' ? '#e74c3c' : '#2c3e50' },
            ]}
          />
          <View
            style={[
              styles.lightPreview,
              { backgroundColor: selectedLight === 'green' ? '#27ae60' : '#2c3e50' },
            ]}
          />
        </View>
        {isSimulationRunning && countdown > 0 && (
          <Text style={styles.countdownText}>倒數：{countdown} 秒</Text>
        )}
      </View>

      <View style={styles.timingCard}>
        <Text style={styles.sectionTitle}>燈號時間設定</Text>
        <View style={styles.timingRow}>
          <Text style={styles.timingLabel}>綠燈設定</Text>
          <Text style={styles.timingValue}>{greenLightSeconds} 秒</Text>
        </View>
        <View style={styles.timingRow}>
          <Text style={styles.timingLabel}>綠燈實際</Text>
          <Text style={[styles.timingValue, cameraStatus.fromCamera && styles.highlightValue]}>
            {effectiveGreenLightSeconds.toFixed(1)} 秒
          </Text>
        </View>
        <View style={styles.timingRow}>
          <Text style={styles.timingLabel}>紅燈時間</Text>
          <Text style={styles.timingValue}>{redLightSeconds} 秒</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 20,
    marginVertical: 10,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 16,
    color: '#2c3e50',
  },
  connectionBar: {
    backgroundColor: '#ecf0f1',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  connectionInfo: {
    flex: 1,
  },
  connectionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  connectionDetail: {
    fontSize: 12,
    color: '#2c3e50',
    marginTop: 2,
  },
  testButton: {
    backgroundColor: '#3498db',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginLeft: 12,
  },
  testButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  controlCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  controlCardDisabled: {
    opacity: 0.7,
  },
  controlHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2c3e50',
  },
  modeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  modeBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  toggleContainer: {
    flexDirection: 'row',
    backgroundColor: '#ecf0f1',
    borderRadius: 999,
    padding: 4,
  },
  toggleContainerDisabled: {
    opacity: 0.5,
  },
  toggleOption: {
    flex: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  toggleOptionLeft: {
    marginRight: 4,
  },
  toggleOptionRight: {
    marginLeft: 4,
  },
  toggleOptionActiveRed: {
    backgroundColor: '#e74c3c',
  },
  toggleOptionActiveGreen: {
    backgroundColor: '#27ae60',
  },
  toggleText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#34495e',
  },
  toggleTextActive: {
    color: '#fff',
  },
  toggleLoading: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleLoadingText: {
    fontSize: 12,
    color: '#2c3e50',
    marginLeft: 8,
  },
  disabledHint: {
    marginTop: 12,
    fontSize: 12,
    color: '#7f8c8d',
    textAlign: 'center',
  },
  cameraCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  cameraStatusText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 12,
  },
  cameraInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cameraInfoItem: {
    flex: 1,
  },
  cameraInfoLabel: {
    fontSize: 12,
    color: '#7f8c8d',
  },
  cameraInfoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
  },
  cameraActionButton: {
    marginTop: 12,
    backgroundColor: '#3498db',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cameraActionText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  cameraHintText: {
    marginTop: 8,
    fontSize: 12,
    color: '#7f8c8d',
  },
  statusCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2c3e50',
    marginBottom: 6,
  },
  statusText: {
    fontSize: 15,
    color: '#34495e',
    fontWeight: '600',
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginVertical: 16,
  },
  lightPreview: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: '#ffffff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3,
  },
  countdownText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#e74c3c',
    textAlign: 'center',
  },
  timingCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
  },
  timingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  timingLabel: {
    fontSize: 14,
    color: '#7f8c8d',
  },
  timingValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
  },
  highlightValue: {
    color: '#27ae60',
  },
});
