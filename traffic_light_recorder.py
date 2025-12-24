#!/usr/bin/env python3
"""
交通燈分段錄影系統
根據交通燈狀態（綠燈開始 -> 紅燈結束）進行分段錄影
"""

import cv2
import requests
import time
import os
import threading
from datetime import datetime
from typing import Optional, Dict, Any
import json
import logging

# 設定日誌
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('traffic_recorder.log'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

class TrafficLightRecorder:
    def __init__(self, 
                 api_url: str = "http://192.168.68.54:3002",
                 camera_index: int = 0,
                 output_dir: str = "recordings",
                 fps: int = 30,
                 resolution: tuple = (1920, 1080)):
        """
        初始化交通燈錄影器
        
        Args:
            api_url: 交通燈 API 伺服器地址
            camera_index: 攝像頭索引 (0 為預設攝像頭)
            output_dir: 錄影輸出目錄
            fps: 錄影幀率
            resolution: 錄影解析度 (寬, 高)
        """
        # 構建候選 API 清單（環境變數優先，支援逗號分隔多端點）
        env_urls = os.getenv('TRAFFIC_API_URLS') or ''
        env_url_single = os.getenv('TRAFFIC_API_URL') or ''
        candidate_urls = [u.strip() for u in (env_urls.split(',') if env_urls else []) if u.strip()]
        if env_url_single.strip():
            candidate_urls.insert(0, env_url_single.strip())
        # 追加預設與已提供的 api_url
        candidate_urls.extend([
            api_url,
            "http://1.163.20.232:3002",
            "http://192.168.68.54:3002",
            "http://localhost:3002",
            "http://127.0.0.1:3002",
        ])
        # 去重，保留順序
        seen = set()
        deduped = []
        for u in candidate_urls:
            if u and u not in seen:
                deduped.append(u)
                seen.add(u)

        # 選擇第一個可達的 API，否則回退到傳入的參數
        selected = self._select_best_api_url(deduped)
        self.api_url = selected or api_url
        self.camera_index = camera_index
        self.output_dir = output_dir
        self.fps = fps
        self.resolution = resolution
        
        # 狀態變數
        self.is_recording = False
        self.current_video_writer = None
        self.current_filename = None
        self.last_traffic_state = 'idle'
        self.cycle_start_time = None
        self.recording_thread = None
        self.monitoring_thread = None
        self.should_stop = False
        
        # 創建輸出目錄
        os.makedirs(self.output_dir, exist_ok=True)
        
        # 初始化攝像頭
        self.cap = None
        self.init_camera()
        
        logger.info(f"交通燈錄影器初始化完成")
        logger.info(f"API 地址: {self.api_url}")
        logger.info(f"輸出目錄: {self.output_dir}")
        logger.info(f"解析度: {self.resolution}")
        logger.info(f"幀率: {self.fps}")

    def init_camera(self):
        """初始化攝像頭"""
        try:
            self.cap = cv2.VideoCapture(self.camera_index)
            if not self.cap.isOpened():
                raise Exception(f"無法打開攝像頭 {self.camera_index}")
            
            # 設定攝像頭參數
            self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.resolution[0])
            self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.resolution[1])
            self.cap.set(cv2.CAP_PROP_FPS, self.fps)
            
            # 測試讀取一幀
            ret, frame = self.cap.read()
            if not ret:
                raise Exception("無法從攝像頭讀取畫面")
            
            actual_width = int(self.cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            actual_height = int(self.cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            actual_fps = self.cap.get(cv2.CAP_PROP_FPS)
            
            logger.info(f"攝像頭初始化成功")
            logger.info(f"實際解析度: {actual_width}x{actual_height}")
            logger.info(f"實際幀率: {actual_fps}")
            
        except Exception as e:
            logger.error(f"攝像頭初始化失敗: {e}")
            raise

    def _select_best_api_url(self, candidates):
        """從候選列表中選擇第一個可用的 API URL（/health 200 視為可用）。"""
        for base in candidates:
            try:
                url = base.rstrip('/') + '/health'
                r = requests.get(url, timeout=3)
                if r.status_code == 200:
                    logger.info(f"已選用可用的 API: {base}")
                    return base.rstrip('/')
            except requests.exceptions.RequestException:
                continue
        logger.warning("找不到可用的 API，將使用傳入的 api_url 參數")
        return None

    def get_traffic_light_status(self) -> Optional[Dict[str, Any]]:
        """獲取交通燈狀態"""
        try:
            response = requests.get(f"{self.api_url}/traffic-light/status", timeout=5)
            if response.status_code == 200:
                return response.json()
            else:
                logger.warning(f"API 請求失敗: {response.status_code}")
                return None
        except requests.exceptions.RequestException as e:
            logger.warning(f"無法連接到交通燈 API: {e}")
            return None

    def generate_filename(self, cycle_start: datetime) -> str:
        """生成錄影文件名"""
        timestamp = cycle_start.strftime("%Y%m%d_%H%M%S")
        return f"traffic_cycle_{timestamp}.mp4"

    def start_recording(self, filename: str):
        """開始錄影"""
        if self.is_recording:
            self.stop_recording()
        
        try:
            filepath = os.path.join(self.output_dir, filename)
            
            # 設定視頻編碼器
            fourcc = cv2.VideoWriter_fourcc(*'mp4v')
            self.current_video_writer = cv2.VideoWriter(
                filepath, fourcc, self.fps, self.resolution
            )
            
            if not self.current_video_writer.isOpened():
                raise Exception("無法創建視頻寫入器")
            
            self.current_filename = filename
            self.is_recording = True
            
            # 啟動錄影線程
            self.recording_thread = threading.Thread(target=self._recording_loop)
            self.recording_thread.daemon = True
            self.recording_thread.start()
            
            logger.info(f"開始錄影: {filename}")
            
        except Exception as e:
            logger.error(f"開始錄影失敗: {e}")
            self.is_recording = False

    def stop_recording(self):
        """停止錄影"""
        if not self.is_recording:
            return
        
        self.is_recording = False
        
        # 等待錄影線程結束
        if self.recording_thread and self.recording_thread.is_alive():
            self.recording_thread.join(timeout=5)
        
        # 釋放視頻寫入器
        if self.current_video_writer:
            self.current_video_writer.release()
            self.current_video_writer = None
        
        if self.current_filename:
            filepath = os.path.join(self.output_dir, self.current_filename)
            file_size = os.path.getsize(filepath) if os.path.exists(filepath) else 0
            logger.info(f"錄影完成: {self.current_filename} ({file_size / 1024 / 1024:.1f} MB)")
            self.current_filename = None

    def _recording_loop(self):
        """錄影循環（在獨立線程中運行）"""
        while self.is_recording and not self.should_stop:
            try:
                ret, frame = self.cap.read()
                if not ret:
                    logger.error("無法讀取攝像頭畫面")
                    break
                
                # 調整畫面大小（如果需要）
                if frame.shape[:2][::-1] != self.resolution:
                    frame = cv2.resize(frame, self.resolution)
                
                # 寫入視頻
                if self.current_video_writer:
                    self.current_video_writer.write(frame)
                
                # 控制幀率
                time.sleep(1.0 / self.fps)
                
            except Exception as e:
                logger.error(f"錄影循環錯誤: {e}")
                break

    def monitor_traffic_light(self):
        """監控交通燈狀態"""
        logger.info("開始監控交通燈狀態...")
        
        while not self.should_stop:
            try:
                status = self.get_traffic_light_status()
                
                if status:
                    current_state = status.get('currentState', 'idle')
                    is_running = status.get('isSimulationRunning', False)
                    countdown = status.get('countdown', 0)
                    
                    # 檢查狀態變化
                    if is_running and current_state != self.last_traffic_state:
                        self._handle_state_change(current_state, status)
                    
                    # 如果模擬停止，停止錄影
                    elif not is_running and self.is_recording:
                        logger.info("交通燈模擬停止，結束錄影")
                        self.stop_recording()
                        self.cycle_start_time = None
                    
                    self.last_traffic_state = current_state
                
                time.sleep(0.5)  # 每 0.5 秒檢查一次
                
            except Exception as e:
                logger.error(f"監控交通燈狀態錯誤: {e}")
                time.sleep(2)

    def _handle_state_change(self, new_state: str, status: Dict[str, Any]):
        """處理交通燈狀態變化"""
        logger.info(f"交通燈狀態變化: {self.last_traffic_state} -> {new_state}")
        
        if new_state == 'green' and self.last_traffic_state in ['idle', 'red']:
            # 綠燈開始 - 開始新的錄影週期
            self.cycle_start_time = datetime.now()
            filename = self.generate_filename(self.cycle_start_time)
            self.start_recording(filename)
            
        elif new_state == 'red' and self.last_traffic_state == 'green':
            # 綠燈結束，紅燈開始 - 繼續錄影
            logger.info("綠燈結束，紅燈開始，繼續錄影...")
            
        elif new_state == 'green' and self.last_traffic_state == 'red' and self.is_recording:
            # 紅燈結束，新的綠燈開始 - 結束當前錄影，開始新錄影
            logger.info("完成一個完整週期，結束當前錄影")
            self.stop_recording()
            
            # 開始新週期
            self.cycle_start_time = datetime.now()
            filename = self.generate_filename(self.cycle_start_time)
            self.start_recording(filename)

    def start_monitoring(self):
        """開始監控"""
        if self.monitoring_thread and self.monitoring_thread.is_alive():
            logger.warning("監控已在運行中")
            return
        
        self.should_stop = False
        self.monitoring_thread = threading.Thread(target=self.monitor_traffic_light)
        self.monitoring_thread.daemon = True
        self.monitoring_thread.start()
        
        logger.info("交通燈監控已啟動")

    def stop_monitoring(self):
        """停止監控"""
        logger.info("正在停止監控...")
        self.should_stop = True
        
        # 停止錄影
        if self.is_recording:
            self.stop_recording()
        
        # 等待監控線程結束
        if self.monitoring_thread and self.monitoring_thread.is_alive():
            self.monitoring_thread.join(timeout=10)
        
        logger.info("監控已停止")

    def cleanup(self):
        """清理資源"""
        logger.info("正在清理資源...")
        
        self.stop_monitoring()
        
        # 釋放攝像頭
        if self.cap:
            self.cap.release()
        
        cv2.destroyAllWindows()
        logger.info("資源清理完成")

def main():
    """主函數"""
    recorder = None
    try:
        # 創建錄影器實例
        recorder = TrafficLightRecorder(
            api_url="http://192.168.68.54:3002",
            camera_index=0,
            output_dir="traffic_recordings",
            fps=30,
            resolution=(1280, 720)  # 可以根據需要調整
        )
        
        # 開始監控
        recorder.start_monitoring()
        
        logger.info("交通燈錄影系統已啟動")
        logger.info("按 Ctrl+C 停止錄影")
        
        # 保持程序運行
        while True:
            time.sleep(1)
            
    except KeyboardInterrupt:
        logger.info("收到停止信號")
    except Exception as e:
        logger.error(f"程序錯誤: {e}")
    finally:
        if recorder:
            recorder.cleanup()

if __name__ == "__main__":
    main()
