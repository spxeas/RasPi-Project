import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Alert } from 'react-native';
import { useDensityStore } from '../store';
import { trafficLightAPI } from '../services/trafficLightAPI';

interface GreenLightControllerProps {
  isConnected: boolean;
  isSimulationRunning: boolean;
  currentLightState: 'green' | 'red' | 'idle';
  showTitle?: boolean;
}

export default function GreenLightController({
  isConnected,
  isSimulationRunning,
  currentLightState,
  showTitle = true,
}: GreenLightControllerProps) {
  const {
    greenLightSeconds,
    effectiveGreenLightSeconds,
    countdown,
    updateGreenLightSeconds,
    setEffectiveGreenLightSeconds,
  } = useDensityStore();

  const safeGreenSeconds = Number.isFinite(greenLightSeconds) ? greenLightSeconds : 30;
  const [inputValue, setInputValue] = useState(safeGreenSeconds.toString());
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      setInputValue(safeGreenSeconds.toString());
    }
  }, [safeGreenSeconds, isEditing]);

  const quickAdjustButtons = [
    { label: '-10', value: -10, color: '#e74c3c' },
    { label: '-5', value: -5, color: '#e67e22' },
    { label: '+5', value: 5, color: '#27ae60' },
    { label: '+10', value: 10, color: '#2ecc71' },
  ];

  const handleQuickAdjust = async (adjustValue: number) => {
    if (isConnected) {
      const success = await trafficLightAPI.addGreenLightTime(adjustValue);
      if (!success) {
        Alert.alert('調整失敗', '無法調整綠燈時間');
      }
    } else {
      const newValue = Math.max(1, Math.min(300, greenLightSeconds + adjustValue));
      updateGreenLightSeconds(newValue);
      setEffectiveGreenLightSeconds(newValue);
    }
  };

  const handleDirectSet = async () => {
    const value = parseInt(inputValue, 10);
    if (Number.isNaN(value) || value < 1 || value > 300) {
      Alert.alert('無效輸入', '請輸入 1-300 之間的數字');
      setInputValue(greenLightSeconds.toString());
      return;
    }

    if (isConnected) {
      const success = await trafficLightAPI.setGreenLightTime(value);
      if (success) {
        setIsEditing(false);
      } else {
        Alert.alert('設定失敗', '無法設定綠燈時間');
        setInputValue(greenLightSeconds.toString());
      }
    } else {
      updateGreenLightSeconds(value);
      setEffectiveGreenLightSeconds(value);
      setIsEditing(false);
    }
  };

  const handleCurrentCountdownAdjust = async (adjustValue: number) => {
    if (!isConnected || currentLightState !== 'green' || !isSimulationRunning) {
      Alert.alert('無法調整', '只能在綠燈運行且連接到電腦時調整當前倒數');
      return;
    }

    const newCountdown = Math.max(1, Math.min(300, countdown + adjustValue));
    const success = await trafficLightAPI.setCurrentGreenTime(newCountdown);
    if (!success) {
      Alert.alert('調整失敗', '無法調整當前綠燈倒數');
    }
  };

  const showEffectiveHint = Math.abs(effectiveGreenLightSeconds - greenLightSeconds) > 0.1;

  return (
    <View style={styles.container}>
      {showTitle && <Text style={styles.title}>🟢 綠燈控制</Text>}

      <View style={styles.statusContainer}>
        <Text style={styles.statusText}>設定時間：{greenLightSeconds} 秒</Text>
        {showEffectiveHint && (
          <Text style={styles.statusSubText}>
            自動調整後：約 {effectiveGreenLightSeconds.toFixed(1)} 秒
          </Text>
        )}
        {isSimulationRunning && currentLightState === 'green' && (
          <Text style={styles.countdownText}>當前倒數：{countdown} 秒</Text>
        )}
      </View>

      <View style={styles.quickAdjustContainer}>
        <Text style={styles.sectionTitle}>快速調整設定時間</Text>
        <View style={styles.buttonRow}>
          {quickAdjustButtons.map((button) => (
            <TouchableOpacity
              key={button.label}
              style={[styles.quickButton, { backgroundColor: button.color }]}
              onPress={() => handleQuickAdjust(button.value)}
            >
              <Text style={styles.quickButtonText}>{button.label}秒</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.directSetContainer}>
        <Text style={styles.sectionTitle}>直接設定時間</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={inputValue}
            onChangeText={setInputValue}
            onFocus={() => setIsEditing(true)}
            onBlur={() => setIsEditing(false)}
            keyboardType="numeric"
            placeholder="輸入秒數 (1-300)"
            returnKeyType="done"
            onSubmitEditing={handleDirectSet}
          />
          <TouchableOpacity style={styles.setButton} onPress={handleDirectSet}>
            <Text style={styles.setButtonText}>設定</Text>
          </TouchableOpacity>
        </View>
      </View>

      {isConnected && isSimulationRunning && currentLightState === 'green' && (
        <View style={styles.currentAdjustContainer}>
          <Text style={styles.sectionTitle}>調整當前倒數</Text>
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={[styles.quickButton, { backgroundColor: '#e74c3c' }]}
              onPress={() => handleCurrentCountdownAdjust(-10)}
            >
              <Text style={styles.quickButtonText}>-10秒</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.quickButton, { backgroundColor: '#e67e22' }]}
              onPress={() => handleCurrentCountdownAdjust(-5)}
            >
              <Text style={styles.quickButtonText}>-5秒</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.quickButton, { backgroundColor: '#27ae60' }]}
              onPress={() => handleCurrentCountdownAdjust(5)}
            >
              <Text style={styles.quickButtonText}>+5秒</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.quickButton, { backgroundColor: '#2ecc71' }]}
              onPress={() => handleCurrentCountdownAdjust(10)}
            >
              <Text style={styles.quickButtonText}>+10秒</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.noteText}>💡 即時調整當前綠燈倒數時間</Text>
        </View>
      )}

      <Text style={styles.helpText}>💡 提示：快速調整會立即生效，直接設定需要點擊「設定」按鈕</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 16,
    marginVertical: 10,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 12,
    color: '#2c3e50',
  },
  statusContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2c3e50',
  },
  statusSubText: {
    fontSize: 14,
    color: '#3498db',
    marginTop: 4,
  },
  countdownText: {
    marginTop: 6,
    fontSize: 14,
    color: '#7f8c8d',
  },
  quickAdjustContainer: {
    marginVertical: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
    color: '#2c3e50',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  quickButton: {
    flex: 1,
    marginHorizontal: 4,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  quickButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  directSetContainer: {
    marginVertical: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#dcdde1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 10,
    backgroundColor: '#fff',
  },
  setButton: {
    backgroundColor: '#3498db',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  setButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  currentAdjustContainer: {
    marginTop: 12,
  },
  noteText: {
    marginTop: 8,
    fontSize: 13,
    color: '#7f8c8d',
  },
  helpText: {
    marginTop: 16,
    fontSize: 13,
    color: '#95a5a6',
  },
});
