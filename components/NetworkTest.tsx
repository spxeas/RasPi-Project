import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { trafficLightAPI } from '../services/trafficLightAPI';

export default function NetworkTest() {
  const [testResults, setTestResults] = useState<string[]>([]);

  const addResult = (result: string) => {
    setTestResults(prev => [...prev.slice(-4), result]); // 只保留最後5條
  };

  const testBasicFetch = async () => {
    try {
      addResult('🔍 測試狀態 API...');
      const success = await trafficLightAPI.testConnection();
      if (!success) {
        addResult('❌ 伺服器連接失敗');
        return;
      }
      const data = await trafficLightAPI.getStatus();
      addResult(`✅ 狀態成功: ${JSON.stringify(data)}`);
    } catch (error: any) {
      addResult(`❌ fetch 失敗: ${error.message}`);
    }
  };

  const testKyClient = async () => {
    try {
      addResult('🔍 測試 ky 客戶端...');
      const success = await trafficLightAPI.testConnection();
      addResult(`${success ? '✅' : '❌'} ky 測試: ${success ? '成功' : '失敗'}`);
    } catch (error: any) {
      addResult(`❌ ky 錯誤: ${error.message}`);
    }
  };

  const testControlAPI = async () => {
    try {
      addResult('🔍 測試控制 API...');
      const success = await trafficLightAPI.startSimulation();
      addResult(`${success ? '✅' : '❌'} 控制測試: ${success ? '成功' : '失敗'}`);
    } catch (error: any) {
      addResult(`❌ 控制錯誤: ${error.message}`);
    }
  };

  const testDirectPost = async () => {
    try {
      addResult('🔍 測試設定綠燈時間 (POST)...');
      const ok = await trafficLightAPI.setGreenLightTime(30);
      addResult(`${ok ? '✅' : '❌'} 設定綠燈時間 ${ok ? '成功' : '失敗'}`);
    } catch (error: any) {
      addResult(`❌ 直接 POST 錯誤: ${error.message}`);
    }
  };

  const clearResults = () => {
    setTestResults([]);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>🔧 網路測試工具</Text>
      
      <View style={styles.buttonContainer}>
        <TouchableOpacity style={styles.button} onPress={testBasicFetch}>
          <Text style={styles.buttonText}>測試 Fetch</Text>
        </TouchableOpacity>
        
        <TouchableOpacity style={styles.button} onPress={testKyClient}>
          <Text style={styles.buttonText}>測試 Ky</Text>
        </TouchableOpacity>
        
        <TouchableOpacity style={styles.button} onPress={testControlAPI}>
          <Text style={styles.buttonText}>測試控制</Text>
        </TouchableOpacity>
        
        <TouchableOpacity style={styles.button} onPress={testDirectPost}>
          <Text style={styles.buttonText}>直接 POST</Text>
        </TouchableOpacity>
        
        <TouchableOpacity style={[styles.button, styles.clearButton]} onPress={clearResults}>
          <Text style={styles.buttonText}>清除</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.resultsContainer}>
        <Text style={styles.resultsTitle}>測試結果：</Text>
        {testResults.map((result, index) => (
          <Text key={index} style={styles.resultText}>
            {result}
          </Text>
        ))}
        {testResults.length === 0 && (
          <Text style={styles.noResults}>點擊按鈕開始測試</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 16,
    margin: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 15,
    color: '#2c3e50',
  },
  buttonContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 15,
  },
  button: {
    backgroundColor: '#3498db',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    flex: 1,
    minWidth: 80,
    alignItems: 'center',
  },
  clearButton: {
    backgroundColor: '#e74c3c',
  },
  buttonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
  },
  resultsContainer: {
    backgroundColor: '#ecf0f1',
    borderRadius: 8,
    padding: 12,
    minHeight: 100,
  },
  resultsTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
    color: '#2c3e50',
  },
  resultText: {
    fontSize: 12,
    marginBottom: 4,
    color: '#34495e',
    fontFamily: 'monospace',
  },
  noResults: {
    fontSize: 12,
    color: '#7f8c8d',
    fontStyle: 'italic',
    textAlign: 'center',
  },
});
