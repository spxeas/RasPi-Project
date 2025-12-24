import cv2
from picamera2 import Picamera2
from ultralytics import YOLO
import time
from gpiozero import LED
import json
import threading
from flask import Flask, jsonify, request, send_file
from flask_cors import CORS
import os

# Flask application setup
app = Flask(__name__)
CORS(app)  # Enable Cross-Origin Resource Sharing

# Global variables for control and state sharing
global_state = {
    "is_red_light": True,
    "person_count": 0,
    "green_time_seconds": 15.30,
    "remaining_time": 10,
    "manual_control": False,
    "green_light_final_counts": []
}

# Setup GPIO pins
RED_LED = LED(18)    # Red light connected to GPIO 18
GREEN_LED = LED(14)  # Green light connected to GPIO 14

# Turn off LEDs at startup
RED_LED.off()
GREEN_LED.off()

# Setup camera
picam2 = Picamera2()
picam2.preview_configuration.main.size = (640, 320)
picam2.preview_configuration.main.format = "RGB888"
picam2.preview_configuration.align()
picam2.configure("preview")
picam2.start()
print("Camera initialized")

# Load YOLO model
model = YOLO("yolo11n.pt")
model.to('cpu')
print("YOLO model loaded")

# Video recording setup - 分段錄影
VIDEO_FOURCC = cv2.VideoWriter_fourcc(*'mp4v')
VIDEO_FPS = 5.0  # FPS for the output video
# Frame size should match the camera configuration
frame_width = picam2.preview_configuration.main.size[0]
frame_height = picam2.preview_configuration.main.size[1]

# 創建錄影資料夾
VIDEO_DIR = "traffic_videos"
if not os.path.exists(VIDEO_DIR):
    os.makedirs(VIDEO_DIR)
    print(f"Created video directory: {VIDEO_DIR}")

# 分段錄影變數
video_writer = None
current_video_filename = None
video_segment_count = 0
current_cycle_start_time = None

print(f"Video recording setup: Segmented recording at {VIDEO_FPS} FPS, size {(frame_width, frame_height)}")
print(f"Videos will be saved in: {VIDEO_DIR}")

# Settings
RED_TIME = 10      # Red light seconds
GREEN_TIME = 10    # Base green light seconds
EXTRA_TIME = 2     # Seconds to add per person
MAX_PERSONS = 10   # Maximum persons to count
SKIP_FRAMES = 5    # Process every Nth frame

# New green light time calculation formula parameters
GREEN_LIGHT_BASE = 15.30  # Base green light time (constant term)
GREEN_LIGHT_FACTOR = 0.52  # Time factor per person (coefficient)

# Flask API route definitions
@app.route('/api', methods=['GET'])
def api_docs():
    """API Documentation"""
    api_endpoints = {
        "endpoints": [
            {
                "path": "/api/status",
                "method": "GET",
                "description": "Get current traffic light status, person count and remaining time",
                "response_example": {
                    "is_red_light": True,
                    "person_count": 3,
                    "remaining_time": 7.5,
                    "manual_control": False
                }
            },
            {
                "path": "/api/params",
                "methods": ["GET", "POST"],
                "description": "Get or set green light time calculation parameters",
                "request_example": {
                    "base": 15.30,
                    "factor": 0.52
                },
                "response_example": {
                    "status": "success"
                }
            },
            {
                "path": "/api/light",
                "method": "POST",
                "description": "Manually set traffic light state (manual control must be enabled first)",
                "request_example": {
                    "color": "red"  # or "green"
                },
                "response_example": {
                    "status": "success"
                }
            },
            {
                "path": "/api/manual",
                "method": "POST",
                "description": "Enable or disable manual control mode",
                "request_example": {
                    "manual": True  # or False
                },
                "response_example": {
                    "status": "success"
                }
            },
            {
                "path": "/api/data",
                "method": "GET",
                "description": "Get historical data of person counts detected before green light ends",
                "response_example": {
                    "counts": [3, 5, 2, 7, 4]
                }
            },
            {
                "path": "/api/data/raw",
                "method": "GET",
                "description": "Download raw data file (JSON format)"
            }
        ]
    }
    return jsonify(api_endpoints)

@app.route('/api/status', methods=['GET'])
def get_status():
    """Get current status"""
    return jsonify({
        "is_red_light": global_state["is_red_light"],
        "person_count": global_state["person_count"],
        "remaining_time": global_state["remaining_time"],
        "manual_control": global_state["manual_control"]
    })

@app.route('/api/params', methods=['GET', 'POST'])
def handle_params():
    """Get or set parameters"""
    global GREEN_LIGHT_BASE, GREEN_LIGHT_FACTOR
    
    if request.method == 'POST':
        data = request.json
        if 'base' in data:
            GREEN_LIGHT_BASE = float(data['base'])
        if 'factor' in data:
            GREEN_LIGHT_FACTOR = float(data['factor'])
        return jsonify({"status": "success"})
    else:
        return jsonify({
            "base": GREEN_LIGHT_BASE,
            "factor": GREEN_LIGHT_FACTOR
        })

@app.route('/api/light', methods=['POST'])
def set_light():
    """Manually set traffic light"""
    global global_state
    
    if not global_state["manual_control"]:
        return jsonify({"error": "Manual control is not enabled"}), 400
    
    data = request.json
    if 'color' in data:
        if data['color'] == 'red':
            RED_LED.on()
            GREEN_LED.off()
            global_state["is_red_light"] = True
        elif data['color'] == 'green':
            RED_LED.off()
            GREEN_LED.on()
            global_state["is_red_light"] = False
        return jsonify({"status": "success"})
    return jsonify({"error": "Invalid request"}), 400

@app.route('/api/manual', methods=['POST'])
def set_manual():
    """Set manual control mode"""
    global global_state
    
    data = request.json
    if 'manual' in data:
        global_state["manual_control"] = bool(data['manual'])
        return jsonify({"status": "success"})
    return jsonify({"error": "Invalid request"}), 400

@app.route('/api/data', methods=['GET'])
def get_data():
    """Get historical data"""
    return jsonify({
        "counts": global_state["green_light_final_counts"]
    })

@app.route('/api/data/raw', methods=['GET'])
def get_raw_data():
    """Provide raw data file"""
    if os.path.exists("green_light_final_counts.json"):
        return send_file("green_light_final_counts.json", as_attachment=True)
    else:
        return jsonify({"error": "Data file not generated yet"}), 404

# 分段錄影函數
def start_new_video_segment(cycle_type, cycle_number, duration_info=""):
    """開始新的錄影片段"""
    global video_writer, current_video_filename, current_cycle_start_time

    # 停止當前錄影
    if video_writer is not None and video_writer.isOpened():
        video_writer.release()
        if current_video_filename:
            print(f"Video segment saved: {current_video_filename}")

    # 創建新的錄影檔案名稱
    timestamp = time.strftime("%Y%m%d_%H%M%S")
    duration_suffix = f"_{duration_info}s" if duration_info else ""
    current_video_filename = os.path.join(VIDEO_DIR, f"cycle_{cycle_number:03d}_{cycle_type}{duration_suffix}_{timestamp}.mp4")

    # 創建新的錄影寫入器
    video_writer = cv2.VideoWriter(current_video_filename, VIDEO_FOURCC, VIDEO_FPS, (frame_width, frame_height))
    current_cycle_start_time = time.time()

    if video_writer.isOpened():
        print(f"Started new video segment: {current_video_filename}")
    else:
        print(f"Error: Could not start video recording for {current_video_filename}")

def stop_current_video_segment():
    """停止當前錄影片段"""
    global video_writer, current_video_filename

    if video_writer is not None and video_writer.isOpened():
        video_writer.release()
        if current_video_filename:
            duration = time.time() - current_cycle_start_time if current_cycle_start_time else 0
            print(f"Video segment completed: {current_video_filename} (Duration: {duration:.1f}s)")
        video_writer = None
        current_video_filename = None

# Function to start Flask server
def start_flask_server():
    app.run(host='0.0.0.0', port=8080, debug=False)

# Variables
frame_count = 0
is_red_light = True
person_count = 0
green_time_seconds = GREEN_TIME  # Store actual green time
start_time = time.time()
traffic_cycle_count = 0  # 交通燈週期計數器

# For logging and video
last_detected_persons_for_log = 0 # Stores the number of persons from the last processed frame
person_log_data = []
last_log_timestamp = time.time() # For per-second logging
LOG_INTERVAL_SECONDS = 1.0
# Record the last detected person count before each green light ends
green_light_final_counts = []
last_green_light_person_count = 0

# Start with red light
RED_LED.on()
print(f"RED light ON - {RED_TIME}s")

# 開始第一個錄影片段（紅燈）
traffic_cycle_count += 1
start_new_video_segment("red", traffic_cycle_count, str(RED_TIME))

# Start Flask server
flask_thread = threading.Thread(target=start_flask_server, daemon=True)
flask_thread.start()
print("API server started, accessible at:")
print("- API docs: http://RaspberryPi_IP:8080/api")
print("- Status API: http://RaspberryPi_IP:8080/api/status")
print("- See documentation for other APIs")

try:
    while True:
        # Get time elapsed
        elapsed = time.time() - start_time
        current_time_for_loop = time.time() # More general current time
        
        # Update global state
        global_state["is_red_light"] = is_red_light
        global_state["person_count"] = person_count
        global_state["remaining_time"] = RED_TIME - elapsed if is_red_light else green_time_seconds - elapsed
        
        # Log person count every second using the last known detection
        if current_time_for_loop - last_log_timestamp >= LOG_INTERVAL_SECONDS:
            log_entry = {
                "timestamp": current_time_for_loop,
                "persons_detected": last_detected_persons_for_log
            }
            person_log_data.append(log_entry)
            last_log_timestamp = current_time_for_loop
            # print(f"Logged to JSON: {log_entry}") # For debugging
        
        # Check if in manual control mode
        if not global_state["manual_control"]:
            # Handle traffic light state
            if is_red_light:
                # Red light phase
                remaining = RED_TIME - elapsed
                if remaining <= 0:
                    # 停止紅燈錄影片段
                    stop_current_video_segment()

                    # Switch to green light
                    RED_LED.off()
                    GREEN_LED.on()
                    is_red_light = False
                    start_time = time.time()

                    # Use new formula to calculate green light time: y = 0.52 * x + 15.30
                    green_time_seconds = GREEN_LIGHT_FACTOR * person_count + GREEN_LIGHT_BASE

                    # 開始綠燈錄影片段
                    start_new_video_segment("green", traffic_cycle_count, f"{green_time_seconds:.1f}")

                    # Print detailed information
                    if person_count > 0:
                        print(f"GREEN light ON - {green_time_seconds:.2f}s")
                        print(f"Formula: {GREEN_LIGHT_BASE}s + {GREEN_LIGHT_FACTOR} * {person_count} persons")
                        print(f"Detected {person_count} persons, green light time is {green_time_seconds:.2f}s")
                    else:
                        print(f"GREEN light ON - {green_time_seconds:.2f}s (no persons)")

                    # Reset counter for next cycle
                    person_count = 0
            else:
                # Green light phase - use the stored green_time_seconds
                remaining = green_time_seconds - elapsed
                if remaining <= 0:
                    # 停止綠燈錄影片段
                    stop_current_video_segment()

                    # Switch to red light
                    GREEN_LED.off()
                    RED_LED.on()
                    is_red_light = True

                    # Record the last detected person count before green light ends
                    green_light_final_counts.append(last_green_light_person_count)
                    # Update historical data in global state
                    global_state["green_light_final_counts"] = green_light_final_counts.copy()
                    print(f"Green light ended, last detected {last_green_light_person_count} persons")

                    # 開始新的交通燈週期和紅燈錄影片段
                    traffic_cycle_count += 1
                    start_new_video_segment("red", traffic_cycle_count, str(RED_TIME))

                    start_time = time.time()
                    # Reset counters for new cycle
                    person_count = 0
                    green_time_seconds = GREEN_LIGHT_BASE  # Use new base green light time
                    print(f"RED light ON - {RED_TIME}s")
        
        # Capture frame
        frame = picam2.capture_array()
        frame_count += 1
          # Only process some frames to reduce computation
        if frame_count % SKIP_FRAMES == 0:
            # Detect only persons (class 0 in COCO dataset)
            results = model(frame, conf=0.6, imgsz=160, classes=[0])
            
            # Get current person count in frame
            persons_in_current_frame = len(results[0].boxes)
            last_detected_persons_for_log = persons_in_current_frame # Update for logging
            
            # If in red light, update the count for traffic light logic
            if is_red_light:
                # Always update to current person count
                previous_count_for_tl = person_count # person_count is for traffic light
                person_count = persons_in_current_frame # Update traffic light person count
                
                # Only print if the count has changed
                if person_count != previous_count_for_tl:
                    extra_time = person_count * EXTRA_TIME
                    print(f"Detected {person_count} persons - will add {extra_time}s to next green light")
            else:
                # If green light, update the last detected person count
                last_green_light_person_count = persons_in_current_frame
            
            # Create annotated frame
            annotated_frame = results[0].plot()
            
            # Add simple text overlay
            font = cv2.FONT_HERSHEY_SIMPLEX
            color = (0, 0, 255) if is_red_light else (0, 255, 0)
            
            # Traffic light status
            if is_red_light:
                status_text = f"RED: {remaining:.1f}s left"
            else:
                status_text = f"GREEN: {remaining:.1f}s left of {green_time_seconds:.1f}s"
            
            cv2.putText(annotated_frame, status_text, (10, 30), font, 0.7, color, 2)
            
            # Current persons in frame
            cv2.putText(annotated_frame, 
                       f"Persons in frame: {persons_in_current_frame}", # Use new variable name
                       (10, 60), font, 0.7, (0, 255, 0), 2)
                        # Display additional information based on traffic light state
            if is_red_light:
                # Use new formula to calculate next green light time
                next_green = GREEN_LIGHT_FACTOR * person_count + GREEN_LIGHT_BASE
                cv2.putText(annotated_frame, 
                          f"Next GREEN: {next_green:.2f}s (Formula: {GREEN_LIGHT_BASE} + {GREEN_LIGHT_FACTOR} * {person_count})", 
                          (10, 90), font, 0.6, (0, 255, 255), 2)
            else:
                cv2.putText(annotated_frame, 
                          f"GREEN time: {green_time_seconds:.2f}s (Formula: {GREEN_LIGHT_BASE} + {GREEN_LIGHT_FACTOR} * persons)", 
                          (10, 90), font, 0.6, (0, 255, 255), 2)
            
            # Show frame
            cv2.imshow("Traffic Lights", annotated_frame)

            # Write frame to current video segment
            if video_writer is not None and video_writer.isOpened():
                video_writer.write(annotated_frame)
        
        # Exit if 'q' is pressed
        if cv2.waitKey(1) == ord("q"):
            break

except KeyboardInterrupt:
    print("Program terminated by user")
except Exception as e:
    # Add error handling to catch and print syntax errors
    print(f"ERROR: {e}")
    
finally:
    # Cleanup - 停止當前錄影片段
    stop_current_video_segment()
    print(f"All video segments saved in directory: {VIDEO_DIR}")

    # Save person log data
    if person_log_data:
        LOG_FILENAME = "traffic_person_log.json"
        try:
            with open(LOG_FILENAME, 'w') as f:
                json.dump(person_log_data, f, indent=4)
            print(f"Person log saved to {LOG_FILENAME}")
        except IOError as e:
            print(f"Error saving person log: {e}")
    
    # Save the last person count detected before each green light ends
    if green_light_final_counts:
        GREEN_LIGHT_LOG_FILENAME = "green_light_final_counts.json"
        try:
            green_light_log = {
                "green_light_final_counts": green_light_final_counts,
                "timestamp": time.time(),
                "parameters": {
                    "base": GREEN_LIGHT_BASE,
                    "factor": GREEN_LIGHT_FACTOR
                }
            }
            with open(GREEN_LIGHT_LOG_FILENAME, 'w') as f:
                json.dump(green_light_log, f, indent=4)
            print(f"Green light final person counts saved to {GREEN_LIGHT_LOG_FILENAME}")
        except IOError as e:
            print(f"Error saving green light final person counts: {e}")
    
    # Wait for Flask server to shut down properly (wait max 2 seconds)
    print("Shutting down web server...")
    time.sleep(2)
            
    RED_LED.off()
    GREEN_LED.off()
    if 'picam2' in locals() and hasattr(picam2, 'stop') and callable(picam2.stop):
        picam2.stop()
    cv2.destroyAllWindows()
    print("Program ended")




