#!/usr/bin/env python3
"""
測試分段錄影功能的簡化版本
用於驗證錄影邏輯是否正確
"""

import os
import time
import cv2

# 模擬錄影設定
VIDEO_DIR = "test_traffic_videos"
VIDEO_FOURCC = cv2.VideoWriter_fourcc(*'mp4v')
VIDEO_FPS = 5.0
frame_width, frame_height = 640, 320

# 創建測試資料夾
if not os.path.exists(VIDEO_DIR):
    os.makedirs(VIDEO_DIR)
    print(f"Created test video directory: {VIDEO_DIR}")

# 全域變數
video_writer = None
current_video_filename = None
current_cycle_start_time = None

def start_new_video_segment(cycle_type, cycle_number, duration_info=""):
    """開始新的錄影片段"""
    global video_writer, current_video_filename, current_cycle_start_time
    
    # 停止當前錄影
    if video_writer is not None and video_writer.isOpened():
        video_writer.release()
        if current_video_filename:
            print(f"✅ Video segment saved: {current_video_filename}")
    
    # 創建新的錄影檔案名稱
    timestamp = time.strftime("%Y%m%d_%H%M%S")
    duration_suffix = f"_{duration_info}s" if duration_info else ""
    current_video_filename = os.path.join(VIDEO_DIR, f"cycle_{cycle_number:03d}_{cycle_type}{duration_suffix}_{timestamp}.mp4")
    
    # 創建新的錄影寫入器
    video_writer = cv2.VideoWriter(current_video_filename, VIDEO_FOURCC, VIDEO_FPS, (frame_width, frame_height))
    current_cycle_start_time = time.time()
    
    if video_writer.isOpened():
        print(f"🎬 Started new video segment: {os.path.basename(current_video_filename)}")
    else:
        print(f"❌ Error: Could not start video recording for {current_video_filename}")

def stop_current_video_segment():
    """停止當前錄影片段"""
    global video_writer, current_video_filename
    
    if video_writer is not None and video_writer.isOpened():
        video_writer.release()
        if current_video_filename:
            duration = time.time() - current_cycle_start_time if current_cycle_start_time else 0
            print(f"🏁 Video segment completed: {os.path.basename(current_video_filename)} (Duration: {duration:.1f}s)")
        video_writer = None
        current_video_filename = None

def simulate_traffic_cycle():
    """模擬交通燈週期"""
    RED_TIME = 3    # 縮短時間用於測試
    GREEN_BASE = 4  # 縮短時間用於測試
    
    traffic_cycle_count = 0
    
    print("🚦 開始交通燈分段錄影測試")
    print("=" * 50)
    
    try:
        for cycle in range(3):  # 測試3個週期
            traffic_cycle_count += 1
            
            # 紅燈階段
            print(f"\n🔴 週期 {traffic_cycle_count} - 紅燈階段開始")
            start_new_video_segment("red", traffic_cycle_count, str(RED_TIME))
            
            # 模擬紅燈時間（寫入一些測試幀）
            for i in range(RED_TIME * 2):  # 每秒2幀
                if video_writer and video_writer.isOpened():
                    # 創建紅色測試幀
                    test_frame = create_test_frame("RED", i, RED_TIME * 2)
                    video_writer.write(test_frame)
                time.sleep(0.5)  # 0.5秒間隔
            
            stop_current_video_segment()
            
            # 綠燈階段
            green_time = GREEN_BASE + (cycle * 0.5)  # 模擬不同的綠燈時間
            print(f"\n🟢 週期 {traffic_cycle_count} - 綠燈階段開始")
            start_new_video_segment("green", traffic_cycle_count, f"{green_time:.1f}")
            
            # 模擬綠燈時間
            for i in range(int(green_time * 2)):  # 每秒2幀
                if video_writer and video_writer.isOpened():
                    # 創建綠色測試幀
                    test_frame = create_test_frame("GREEN", i, int(green_time * 2))
                    video_writer.write(test_frame)
                time.sleep(0.5)  # 0.5秒間隔
            
            stop_current_video_segment()
            
            print(f"✅ 週期 {traffic_cycle_count} 完成")
    
    except KeyboardInterrupt:
        print("\n⏹️  測試被用戶中斷")
    
    finally:
        # 清理
        stop_current_video_segment()
        print(f"\n📁 所有測試影片已儲存在: {VIDEO_DIR}")
        
        # 列出生成的檔案
        if os.path.exists(VIDEO_DIR):
            files = sorted([f for f in os.listdir(VIDEO_DIR) if f.endswith('.mp4')])
            print("\n📋 生成的影片檔案:")
            for i, filename in enumerate(files, 1):
                file_path = os.path.join(VIDEO_DIR, filename)
                file_size = os.path.getsize(file_path) / 1024  # KB
                print(f"  {i}. {filename} ({file_size:.1f} KB)")

def create_test_frame(light_color, frame_num, total_frames):
    """創建測試用的彩色幀"""
    import numpy as np
    
    # 創建空白幀
    frame = np.zeros((frame_height, frame_width, 3), dtype=np.uint8)
    
    # 設定背景顏色
    if light_color == "RED":
        frame[:, :] = [0, 0, 100]  # 深紅色背景
        text_color = (0, 0, 255)   # 紅色文字
    else:
        frame[:, :] = [0, 100, 0]  # 深綠色背景
        text_color = (0, 255, 0)   # 綠色文字
    
    # 添加文字
    font = cv2.FONT_HERSHEY_SIMPLEX
    cv2.putText(frame, f"{light_color} LIGHT", (50, 100), font, 1, text_color, 2)
    cv2.putText(frame, f"Frame: {frame_num+1}/{total_frames}", (50, 150), font, 0.7, (255, 255, 255), 2)
    cv2.putText(frame, f"Time: {time.strftime('%H:%M:%S')}", (50, 200), font, 0.7, (255, 255, 255), 2)
    
    return frame

if __name__ == "__main__":
    print("🎥 交通燈分段錄影測試程式")
    print("這個程式會模擬交通燈週期並生成測試影片")
    print("按 Ctrl+C 可以隨時停止測試")
    input("按 Enter 開始測試...")
    
    simulate_traffic_cycle()
    
    print("\n🎉 測試完成！")
    print("你可以檢查生成的影片檔案來驗證分段錄影功能。")
