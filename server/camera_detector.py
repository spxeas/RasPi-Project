"""
Lightweight camera detector service derived from yolo.py.
Runs YOLO person detection with Picamera2 and streams results as JSON lines.
This script is intended to be launched as a subprocess by the Node.js server.
"""

import argparse
import json
import signal
import sys
import time
from pathlib import Path

try:
    import cv2
    from picamera2 import Picamera2
    from ultralytics import YOLO
    from ultralytics.utils import LOGGER
except ImportError as exc:
    sys.stderr.write(f"[detector] Missing dependency: {exc}\n")
    sys.exit(2)

import logging

LOGGER.setLevel(logging.ERROR)


def parse_args():
    parser = argparse.ArgumentParser(description="Camera detector service")
    parser.add_argument(
        "--model-path",
        default="yolo11n.pt",
        help="Path to YOLO model weights (default: yolo11n.pt)",
    )
    parser.add_argument(
        "--confidence",
        type=float,
        default=0.6,
        help="Detection confidence threshold",
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=160,
        help="Inference image size",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=0.0,
        help="Optional delay (seconds) between inference cycles",
    )
    parser.add_argument(
        "--skip-frames",
        type=int,
        default=5,
        help="Process every Nth frame to reduce load",
    )
    parser.add_argument(
        "--max-idle-seconds",
        type=int,
        default=5,
        help="Emit heartbeat if no detection update within this window",
    )
    parser.add_argument(
        "--preview",
        action="store_true",
        help="Show a live preview window with detection overlays",
    )
    return parser.parse_args()


class CameraDetector:
    def __init__(self, args):
        self.args = args
        self.running = True
        self.picam2 = None
        self.model = None
        self.frame_counter = 0
        self.last_emit = 0.0
        self.last_person_count = None
        self.preview_enabled = bool(args.preview)
        self.preview_window = "Traffic Camera Preview"

    def emit(self, payload):
        """Emit JSON payload to stdout and flush immediately."""
        sys.stdout.write(json.dumps(payload, ensure_ascii=True) + "\n")
        sys.stdout.flush()
        self.last_emit = time.time()

    def shutdown(self):
        """Release hardware resources."""
        self.running = False
        try:
            if self.picam2 is not None:
                self.picam2.stop()
        except Exception as exc:  # pylint: disable=broad-except
            sys.stderr.write(f"[detector] Picamera stop error: {exc}\n")
        if self.preview_enabled:
            try:
                cv2.destroyWindow(self.preview_window)
            except Exception as exc:  # pylint: disable=broad-except
                sys.stderr.write(f"[detector] Preview cleanup error: {exc}\n")

    def handle_signal(self, signum, _frame):
        sys.stderr.write(f"[detector] Received signal {signum}, shutting down\n")
        self.shutdown()

    def setup_camera(self):
        self.picam2 = Picamera2()
        preview = self.picam2.preview_configuration
        preview.main.size = (640, 320)
        preview.main.format = "RGB888"
        preview.align()
        self.picam2.configure("preview")
        self.picam2.start()

    def setup_model(self):
        model_path = Path(self.args.model_path)
        if not model_path.exists():
            raise FileNotFoundError(f"YOLO model not found at {model_path.resolve()}")
        self.model = YOLO(str(model_path))
        self.model.to("cpu")

    def run(self):
        signal.signal(signal.SIGTERM, self.handle_signal)
        signal.signal(signal.SIGINT, self.handle_signal)

        self.setup_camera()
        time.sleep(0.5)  # brief warm-up
        self.setup_model()
        if self.preview_enabled:
            try:
                cv2.namedWindow(self.preview_window, cv2.WINDOW_NORMAL)
                cv2.resizeWindow(self.preview_window, 640, 360)
            except Exception as exc:  # pylint: disable=broad-except
                sys.stderr.write(f"[detector] Unable to open preview window: {exc}\n")
                self.preview_enabled = False

        self.emit({"type": "ready", "timestamp": time.time()})

        while self.running:
            frame = self.picam2.capture_array()
            self.frame_counter += 1

            if self.frame_counter % max(1, self.args.skip_frames) != 0:
                # Maintain heartbeat even when skipping frames
                if time.time() - self.last_emit > self.args.max_idle_seconds:
                    self.emit(
                        {
                            "type": "heartbeat",
                            "timestamp": time.time(),
                            "personCount": self.last_person_count,
                        }
                    )
                if self.args.interval > 0:
                    time.sleep(self.args.interval)
                continue

            detections = self.model(
                frame,
                conf=self.args.confidence,
                imgsz=self.args.imgsz,
                classes=[0],
                verbose=False,
            )

            boxes = getattr(detections[0], "boxes", None)
            person_count = len(boxes) if boxes is not None else 0
            if self.preview_enabled:
                self.render_preview(frame, detections[0])

            payload = {
                "type": "detection",
                "timestamp": time.time(),
                "personCount": person_count,
            }

            if person_count != self.last_person_count or time.time() - self.last_emit > self.args.interval:
                self.emit(payload)
                self.last_person_count = person_count

            # Optional throttle to reduce CPU usage if requested
            if self.args.interval > 0:
                time.sleep(self.args.interval)

        self.emit({"type": "stopped", "timestamp": time.time()})

    def render_preview(self, frame, result):
        if not self.preview_enabled:
            return
        try:
            display = cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)
            boxes = getattr(result, "boxes", None)
            if boxes is not None and boxes.xyxy is not None:
                names = getattr(result, "names", {}) or {}
                xyxy = boxes.xyxy
                confs = boxes.conf
                classes = boxes.cls

                if hasattr(xyxy, "cpu"):
                    xyxy = xyxy.cpu().numpy()
                if hasattr(confs, "cpu"):
                    confs = confs.cpu().numpy()
                if hasattr(classes, "cpu"):
                    classes = classes.cpu().numpy()

                for coords, conf, cls_idx in zip(xyxy, confs, classes):
                    if int(cls_idx) != 0:
                        continue
                    x1, y1, x2, y2 = [int(v) for v in coords]
                    label = names.get(int(cls_idx), "person")
                    cv2.rectangle(display, (x1, y1), (x2, y2), (0, 255, 0), 2)
                    cv2.putText(
                        display,
                        f"{label} {float(conf):.2f}",
                        (x1, max(y1 - 10, 0)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.5,
                        (0, 255, 0),
                        2,
                    )

            cv2.imshow(self.preview_window, display)
            key = cv2.waitKey(1) & 0xFF
            if key == ord("q"):
                self.emit({"type": "preview-quit", "timestamp": time.time()})
                self.running = False
        except Exception as exc:  # pylint: disable=broad-except
            sys.stderr.write(f"[detector] Preview error: {exc}\n")
            self.preview_enabled = False
            try:
                cv2.destroyWindow(self.preview_window)
            except Exception:  # pylint: disable=broad-except
                pass


def main():
    args = parse_args()
    detector = CameraDetector(args)
    try:
        detector.run()
    except Exception as exc:  # pylint: disable=broad-except
        sys.stderr.write(f"[detector] Fatal error: {exc}\n")
        detector.emit({"type": "error", "message": str(exc), "timestamp": time.time()})
    finally:
        detector.shutdown()


if __name__ == "__main__":
    main()
