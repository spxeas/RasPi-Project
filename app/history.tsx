import React, { useState } from 'react';
import { View, Text, StyleSheet, Dimensions, ScrollView, TextInput, TouchableOpacity, StatusBar } from 'react-native';
import { LineChart } from 'react-native-chart-kit';
import { useDensityStore } from '../store';

export default function History() {
  // 从存储中获取时间、密度、路宽和绿灯秒数数据
  const {
    timeLabels,
    densityValues,
    roadWidth,
    greenLightSeconds,
    redLightSeconds,
    updateTimeLabels,
    updateDensityValues,
    updateRoadWidth,
    updateGreenLightSeconds,
    updateRedLightSeconds
  } = useDensityStore();
  
  // 创建用于编辑的临时状态
  const [editableTimeLabels, setEditableTimeLabels] = useState([...timeLabels]);
  const [editableDensityValues, setEditableDensityValues] = useState([...densityValues]);
  const [editableRoadWidth, setEditableRoadWidth] = useState(roadWidth.toString());
  const [editableGreenLight, setEditableGreenLight] = useState(greenLightSeconds.toString());
  const [editableRedLight, setEditableRedLight] = useState(redLightSeconds.toString());
  const [isEditing, setIsEditing] = useState(false);
  const [activeTab, setActiveTab] = useState('density'); // 'density', 'settings'

  // 构建图表数据，确保Y轴范围从0到10
  const data = {
    labels: timeLabels,
    datasets: [
      {
        data: densityValues.map(value => Math.min(value, 10)),
        color: (opacity = 1) => `rgba(51, 153, 255, ${opacity})`, // 更鲜明的蓝色
        strokeWidth: 4, // 增加线条宽度，更加醒目
        withDots: true, // 启用数据点显示
      } as any,
    ],
    legend: ["人流密度"] // 优化图例文本
  };

  // 如果最大值不到10，添加隐藏的参考点确保Y轴范围
  if (Math.max(...densityValues) < 10) {
    const invisibleData: (number | null)[] = [...timeLabels].map(() => null);
    invisibleData[invisibleData.length - 1] = 10;
    
    data.datasets.push({
      data: invisibleData,
      color: () => 'rgba(0,0,0,0)', // 完全透明
      strokeWidth: 0, // 无线条
      withDots: false, // 无点
    } as any);
  }

  // 定义渐变色彩
  const gradientFrom = '#2c3e50'; // 深蓝色调整为更专业的颜色
  const gradientTo = '#3498db'; // 蓝色调整为更鲜亮的色调

  // 处理时间标签变化
  const handleTimeChange = (text: string, index: number) => {
    const newLabels = [...editableTimeLabels];
    newLabels[index] = text;
    setEditableTimeLabels(newLabels);
  };

  // 处理密度值变化
  const handleDensityChange = (text: string, index: number) => {
    const newValues = [...editableDensityValues];
    const numValue = parseFloat(text) || 0;
    newValues[index] = numValue;
    setEditableDensityValues(newValues);
  };

  // 处理路宽变化
  const handleRoadWidthChange = (text: string) => {
    setEditableRoadWidth(text);
  };

  // 处理绿灯秒数变化
  const handleGreenLightChange = (text: string) => {
    setEditableGreenLight(text);
  };

  // 处理红灯秒数变化
  const handleRedLightChange = (text: string) => {
    setEditableRedLight(text);
  };

  // 保存更改到全局存储
  const saveChanges = () => {
    // 保存密度数据
    if (activeTab === 'density') {
      updateTimeLabels(editableTimeLabels);
      updateDensityValues(editableDensityValues);
    } 
    // 保存设置
    else if (activeTab === 'settings') {
      // 更新路宽
      const numWidth = parseFloat(editableRoadWidth);
      if (!isNaN(numWidth) && numWidth > 0) {
        updateRoadWidth(numWidth);
      }
      
      // 更新绿灯秒数
      const numSeconds = parseInt(editableGreenLight);
      if (!isNaN(numSeconds) && numSeconds > 0) {
        updateGreenLightSeconds(numSeconds);
      }

      // 更新红灯秒数
      const numRedSeconds = parseInt(editableRedLight);
      if (!isNaN(numRedSeconds) && numRedSeconds >= 10 && numRedSeconds <= 20) {
        updateRedLightSeconds(numRedSeconds);
      }
    }
    
    setIsEditing(false);
  };

  // 取消编辑
  const cancelEdit = () => {
    setEditableTimeLabels([...timeLabels]);
    setEditableDensityValues([...densityValues]);
    setEditableRoadWidth(roadWidth.toString());
    setEditableGreenLight(greenLightSeconds.toString());
    setEditableRedLight(redLightSeconds.toString());
    setIsEditing(false);
  };

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#2c3e50" />
      <ScrollView style={styles.container}>
        <Text style={styles.title}>人流密度分析</Text>
        
        {/* 图表容器，添加阴影效果 */}
        <View style={styles.chartWrapper}>
          <LineChart
            data={data}
            width={Dimensions.get('window').width - 40}
            height={300}
            yAxisSuffix=""
            fromZero={true}
            segments={5}
            chartConfig={{
              backgroundColor: gradientFrom,
              backgroundGradientFrom: gradientFrom,
              backgroundGradientTo: gradientTo,
              decimalPlaces: 1,
              color: (opacity = 1) => `rgba(255, 255, 255, ${opacity})`,
              labelColor: (opacity = 1) => `rgba(255, 255, 255, ${opacity + 0.1})`,
              fillShadowGradient: 'rgba(51, 153, 255, 0.3)', // 更明显的填充区域渐变
              fillShadowGradientOpacity: 0.5,
              style: {
                borderRadius: 16,
              },
              propsForDots: {
                r: '5', // 缩小点的半径
                strokeWidth: '1.5', // 略微减小描边宽度
                stroke: '#ffffff', // 保持白色描边
                fill: '#3498db', // 保持填充颜色不变
              },
              propsForBackgroundLines: {
                strokeDasharray: '', // 实线
                strokeWidth: 1,
                stroke: 'rgba(255, 255, 255, 0.2)', // 更明显的网格线
              },
              formatYLabel: (yValue: string) => {
                const value = parseFloat(yValue);
                if (value % 1 !== 0) return '';
                return value % 2 === 0 ? yValue : '';
              },
              formatXLabel: (label: string) => {
                // 缩短X轴标签，只显示关键部分
                return label.length > 5 ? label.substring(0, 5) : label;
              }
            }}
            style={{
              marginVertical: 8,
              borderRadius: 16,
            }}
            bezier
            withShadow={true} // 启用阴影效果
            withInnerLines={true}
            withOuterLines={false} // 移除外边框，更现代
            withVerticalLines={false}
            withHorizontalLines={true}
            withVerticalLabels={true}
            withHorizontalLabels={true}
          />
        </View>

        {/* 设置信息区域 - 改进样式 */}
        <View style={styles.settingsInfo}>
          <Text style={styles.sectionTitle}>當前参數設置</Text>
          <View style={styles.infoItem}>
            <Text style={styles.infoTitle}>當前路寬：</Text>
            <Text style={styles.infoValue}>{roadWidth} 公尺</Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoTitle}>綠燈秒數：</Text>
            <Text style={styles.infoValue}>{greenLightSeconds} 秒</Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoTitle}>紅燈秒數：</Text>
            <Text style={styles.infoValue}>{redLightSeconds} 秒 (範圍: 10-20秒)</Text>
          </View>
        </View>

        <View style={styles.controlPanel}>
          <TouchableOpacity 
            style={styles.editButton} 
            onPress={() => setIsEditing(!isEditing)}
          >
            <Text style={styles.buttonText}>{isEditing ? '完成' : '編輯數據'}</Text>
          </TouchableOpacity>
        </View>

        {isEditing && (
          <View style={styles.editContainer}>
            {/* 编辑选项卡 */}
            <View style={styles.tabContainer}>
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'density' && styles.activeTab]} 
                onPress={() => setActiveTab('density')}
              >
                <Text style={[styles.tabText, activeTab === 'density' && styles.activeTabText]}>密度數據</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'settings' && styles.activeTab]} 
                onPress={() => setActiveTab('settings')}
              >
                <Text style={[styles.tabText, activeTab === 'settings' && styles.activeTabText]}>交通設置</Text>
              </TouchableOpacity>
            </View>
            
            {activeTab === 'density' && (
              <>
                <Text style={styles.editTitle}>編輯時間和密度數據</Text>
                
                {editableTimeLabels.map((time, index) => (
                  <View key={index} style={styles.dataRow}>
                    <TextInput
                      style={styles.input}
                      value={time}
                      onChangeText={(text) => handleTimeChange(text, index)}
                      placeholder="時間"
                      returnKeyType="done"
                    />
                    <TextInput
                      style={styles.input}
                      value={editableDensityValues[index].toString()}
                      onChangeText={(text) => handleDensityChange(text, index)}
                      keyboardType="numeric"
                      placeholder="密度"
                      returnKeyType="done"
                    />
                  </View>
                ))}
              </>
            )}
            
            {activeTab === 'settings' && (
              <>
                <Text style={styles.editTitle}>編輯交通設置</Text>
                
                {/* 路宽设置 */}
                <View style={styles.settingRow}>
                  <Text style={styles.settingLabel}>路寬 (米):</Text>
                  <TextInput
                    style={styles.settingInput}
                    value={editableRoadWidth}
                    onChangeText={handleRoadWidthChange}
                    keyboardType="numeric"
                    placeholder="輸入路寬"
                    returnKeyType="done"
                    clearButtonMode="while-editing"
                  />
                </View>
                
                {/* 绿灯秒数设置 */}
                <View style={styles.settingRow}>
                  <Text style={styles.settingLabel}>綠燈秒數:</Text>
                  <TextInput
                    style={styles.settingInput}
                    value={editableGreenLight}
                    onChangeText={handleGreenLightChange}
                    keyboardType="numeric"
                    placeholder="輸入秒數"
                    returnKeyType="done"
                    clearButtonMode="while-editing"
                  />
                </View>

                {/* 红灯秒数设置 */}
                <View style={styles.settingRow}>
                  <Text style={styles.settingLabel}>紅燈秒數:</Text>
                  <TextInput
                    style={styles.settingInput}
                    value={editableRedLight}
                    onChangeText={handleRedLightChange}
                    keyboardType="numeric"
                    placeholder="10-20秒"
                    returnKeyType="done"
                    clearButtonMode="while-editing"
                  />
                </View>

                <Text style={styles.noteText}>註：紅燈時間範圍為 10-20 秒</Text>
              </>
            )}
            
            <View style={styles.actionButtons}>
              <TouchableOpacity style={styles.saveButton} onPress={saveChanges}>
                <Text style={styles.buttonText}>保存</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelButton} onPress={cancelEdit}>
                <Text style={styles.buttonText}>取消</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        <View style={styles.footer}></View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    backgroundColor: '#f0f2f5', // 更柔和的背景色
  },
  title: {
    fontSize: 30, // 增大标题
    fontWeight: 'bold',
    marginBottom: 20,
    color: '#2c3e50', // 深色标题
    textAlign: 'center', // 居中对齐
    letterSpacing: 1,
  },
  chartWrapper: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 8, // 增加Android阴影
    backgroundColor: 'white',
    padding: 5, // 添加内边距
    marginBottom: 20,
  },
  controlPanel: {
    marginTop: 10,
    alignItems: 'center',
    marginBottom: 20,
  },
  editButton: {
    backgroundColor: '#3498db',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 10,
    width: 180,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 4,
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
  },
  editContainer: {
    marginTop: 10,
    padding: 20,
    backgroundColor: 'white',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
    marginBottom: 20,
  },
  editTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 18,
    marginTop: 10,
    color: '#2c3e50',
  },
  dataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  input: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e4e8',
    width: '48%',
    fontSize: 16,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 30,
    marginBottom: 10,
  },
  saveButton: {
    backgroundColor: '#4caf50',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    width: 140,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 4,
  },
  cancelButton: {
    backgroundColor: '#f44336',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    width: 140,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 4,
  },
  settingsInfo: {
    marginTop: 0,
    padding: 20,
    backgroundColor: 'white',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 14,
  },
  infoItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#4a5568',
  },
  infoValue: {
    fontSize: 16,
    color: '#2d3748',
    fontWeight: '500',
  },
  tabContainer: {
    flexDirection: 'row',
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e9ecef',
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  activeTab: {
    borderBottomWidth: 3,
    borderBottomColor: '#3498db',
  },
  tabText: {
    fontSize: 16,
    color: '#666',
  },
  activeTabText: {
    color: '#3498db',
    fontWeight: 'bold',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#4a5568',
  },
  settingInput: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e4e8',
    width: '48%',
    fontSize: 16,
  },
  footer: {
    height: 20,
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