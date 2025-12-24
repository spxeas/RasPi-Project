import React, { useState, useEffect } from "react";
import {
  Text,
  View,
  StyleSheet,
  TouchableOpacity,
  Switch,
  TextInput,
  StatusBar,
  ScrollView,
  Alert,
} from "react-native";
import { useDensityStore } from "../store";
import TrafficLightSimulator from "../components/TrafficLightSimulator";
import GreenLightController from "../components/GreenLightController";

export default function Index() {
  const [isEnabled, setIsEnabled] = useState(false);
  // 从共享存储获取数据
  const {
    roadWidth,
    greenLightSeconds,
    redLightSeconds,
    currentLightState,
    isSimulationRunning,
    updateRoadWidth,
    setNextCycleOverride,
  } = useDensityStore();
  
  const safeRoadWidth = Number.isFinite(roadWidth) ? roadWidth : 3.5;
  const safeGreenSeconds = Number.isFinite(greenLightSeconds) ? greenLightSeconds : 30;
  const safeRedSeconds = Number.isFinite(redLightSeconds) ? redLightSeconds : 15;

  const [roadWidthInput, setRoadWidthInput] = useState(safeRoadWidth.toString());
  const [greenLightInput, setGreenLightInput] = useState(safeGreenSeconds.toString());
  const [redLightInput, setRedLightInput] = useState(safeRedSeconds.toString());
  const [isConnectedToServer, setIsConnectedToServer] = useState(false);

  // 当模式切换时，确保输入框显示正确的值
  useEffect(() => {
    setRoadWidthInput(safeRoadWidth.toString());
    setGreenLightInput(safeGreenSeconds.toString());
    setRedLightInput(safeRedSeconds.toString());
  }, [isEnabled, safeRoadWidth, safeGreenSeconds, safeRedSeconds]);

  const toggleSwitch = () => setIsEnabled(previousState => !previousState);

  // 处理路宽变化
  const handleRoadWidthChange = (text: string) => {
    setRoadWidthInput(text);
  };

  // 当输入完成后更新路宽
  const handleRoadWidthSubmit = () => {
    const numValue = parseFloat(roadWidthInput);
    if (!isNaN(numValue) && numValue > 0) {
      updateRoadWidth(numValue);
    }
  };

  // 处理绿灯秒数变化
  const handleGreenLightChange = (text: string) => {
    setGreenLightInput(text);
  };

  // 当输入完成后更新绿灯秒数
  const handleGreenLightSubmit = (): number | null => {
    const numValue = parseInt(greenLightInput, 10);
    if (Number.isNaN(numValue) || numValue <= 0) {
      setGreenLightInput(safeGreenSeconds.toString());
      return null;
    }

    setGreenLightInput(numValue.toString());
    return numValue;
  };

  // 处理红灯秒数变化
  const handleRedLightChange = (text: string) => {
    setRedLightInput(text);
  };

  // 当输入完成后更新红灯秒数
  const handleRedLightSubmit = (): number => {
    let numValue = parseInt(redLightInput, 10);
    if (Number.isNaN(numValue) || numValue < 10 || numValue > 20) {
      numValue = Math.floor(Math.random() * 11) + 10;
    }

    setRedLightInput(numValue.toString());
    return numValue;
  };

  const handleApplySettings = () => {
    const greenSeconds = handleGreenLightSubmit();
    if (greenSeconds === null) {
      Alert.alert("無效輸入", "綠燈秒數應為正整數");
      return;
    }

    const redSeconds = handleRedLightSubmit();

    setNextCycleOverride({
      greenSeconds,
      redSeconds,
    });

    Alert.alert("設定完成", `下一輪綠燈 ${greenSeconds} 秒、紅燈 ${redSeconds} 秒`);
  };
  const modeStatus = isEnabled ? "自動模式" : "手動模式";

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#2c3e50" />
      <ScrollView style={styles.scrollContainer}>
        <View style={styles.container}>
        <Text style={styles.pageTitle}>模式切換</Text>
        <View style={styles.header}>
          <View style={styles.modeInfoSection}>
            <View style={styles.modeInfoHeader}>
              <Text style={styles.modeLabel}>目前模式</Text>
              <View
                style={[
                  styles.modeBadge,
                  isEnabled ? styles.modeBadgeAuto : styles.modeBadgeManual,
                ]}
              >
                <Text style={styles.modeBadgeText}>{modeStatus}</Text>
              </View>
            </View>
          </View>
          <View style={styles.modeToggleSection}>
            <Switch
              trackColor={{ false: "#bfcbd9", true: "#3498db" }}
              thumbColor={isEnabled ? "#f5dd4b" : "#f4f3f4"}
              ios_backgroundColor="#d0d7e2"
              onValueChange={toggleSwitch}
              value={isEnabled}
            />
          </View>
        </View>
        <Text style={styles.sectionHeading}>交通燈設置</Text>
        {isEnabled ? (
          <>
            <View style={styles.settingContainer}>
              <Text style={styles.sectionTitle}>路寬設置</Text>
              <View style={styles.settingContent}>
                <Text style={styles.settingLabel}>當前路寬：</Text>
                <TextInput
                  style={styles.settingInput}
                  value={roadWidthInput}
                  onChangeText={handleRoadWidthChange}
                  onEndEditing={handleRoadWidthSubmit}
                  keyboardType="numeric"
                  placeholder="輸入路寬"
                  returnKeyType="done"
                  clearButtonMode="while-editing"
                />
                <Text style={styles.settingUnit}>米</Text>
              </View>
              <TouchableOpacity style={styles.applyButton} onPress={handleRoadWidthSubmit}>
                <Text style={styles.applyButtonText}>應用設置</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.settingContainer}>
              <Text style={styles.sectionTitle}>下一輪紅綠燈時間</Text>
              <View style={styles.settingContent}>
                <Text style={styles.settingLabel}>綠燈秒數：</Text>
                <TextInput
                  style={styles.settingInput}
                  value={greenLightInput}
                  onChangeText={handleGreenLightChange}
                  onEndEditing={handleGreenLightSubmit}
                  keyboardType="numeric"
                  placeholder="輸入秒數"
                  returnKeyType="done"
                  clearButtonMode="while-editing"
                />
                <Text style={styles.settingUnit}>秒</Text>
              </View>
              <View style={styles.settingContent}>
                <Text style={styles.settingLabel}>紅燈秒數：</Text>
                <TextInput
                  style={styles.settingInput}
                  value={redLightInput}
                  onChangeText={handleRedLightChange}
                  onEndEditing={handleRedLightSubmit}
                  keyboardType="numeric"
                  placeholder="10-20秒"
                  returnKeyType="done"
                  clearButtonMode="while-editing"
                />
                <Text style={styles.settingUnit}>秒</Text>
              </View>
              <Text style={styles.noteText}>
                這些值會被用於下一個完整紅綠燈循環，之後會回到自動預設。
              </Text>
              <TouchableOpacity style={styles.applyButton} onPress={handleApplySettings}>
                <Text style={styles.applyButtonText}>應用設置</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <View style={styles.settingContainer}>
            <Text style={styles.sectionTitle}>目前為手動模式</Text>
            <Text style={styles.noteText}>
              手動模式下紅綠燈不會自動倒數，請使用下方紅/綠按鈕直接切換燈號。設定秒數僅在自動模式中生效。
            </Text>
          </View>
        )}

        <Text style={styles.sectionHeading}>交通燈控制</Text>
        {/* 交通燈模擬器 */}
        <TrafficLightSimulator
          isAutoMode={isEnabled}
          onConnectionChange={setIsConnectedToServer}
          showTitle={false}
        />

        <Text style={styles.sectionHeading}>綠燈控制</Text>
        {/* 綠燈控制器 */}
        <GreenLightController
          isConnected={isConnectedToServer}
          isSimulationRunning={isSimulationRunning}
          currentLightState={currentLightState}
          showTitle={false}
        />
        </View>
      </ScrollView>
    </>
  );
}

let styles = StyleSheet.create({
  scrollContainer: {
    flex: 1,
    backgroundColor: "#f0f2f5",
  },
  container: {
    justifyContent: "flex-start",
    alignItems: "center",
    padding: 20,
    backgroundColor: "#f0f2f5",
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 10,
    color: "#2c3e50",
    alignSelf: 'flex-start',
  },
  sectionHeading: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 12,
    color: "#2c3e50",
    alignSelf: 'flex-start',
    marginTop: 10,
  },
  header: {
    width: '100%',
    backgroundColor: 'white',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    marginBottom: 20,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
    rowGap: 16,
  },
  modeInfoSection: {
    alignItems: 'center',
  },
  modeInfoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  modeLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#4a5568',
    marginRight: 12,
  },
  modeBadge: {
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  modeBadgeAuto: {
    backgroundColor: 'rgba(52, 152, 219, 0.15)',
  },
  modeBadgeManual: {
    backgroundColor: 'rgba(243, 156, 18, 0.18)',
  },
  modeBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2c3e50',
  },
  modeToggleSection: {
    alignItems: 'center',
  },
  settingContainer: {
    width: '100%',
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 15,
    color: "#2c3e50",
  },
  settingContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: "#4a5568",
  },
  settingInput: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e4e8',
    width: '40%',
    fontSize: 16,
    textAlign: 'center',
  },
  settingUnit: {
    fontSize: 16,
    fontWeight: '500',
    color: "#4a5568",
  },
  applyButton: {
    backgroundColor: '#3498db',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 4,
  },
  applyButtonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
  },
  noteText: {
    fontSize: 12,
    color: '#7f8c8d',
    fontStyle: 'italic',
    marginTop: 5,
    marginBottom: 10,
    textAlign: 'center',
  },
});
