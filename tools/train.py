"""Train Pilah's detector: YOLO11n fine-tuned on TACO regrouped into 13 bank sampah classes (CPU).

Usage: python tools/train.py [epochs] [name]
Outputs runs/<name>/weights/best.pt plus Ultralytics' metrics and plots.
"""
import sys
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
epochs = int(sys.argv[1]) if len(sys.argv) > 1 else 60
name = sys.argv[2] if len(sys.argv) > 2 else 'v1'

model = YOLO('yolo11n.pt')  # COCO-pretrained nano, downloaded once
model.train(
    data=str(ROOT / 'data/yolo/data.yaml'),
    epochs=epochs,
    imgsz=640,
    batch=8,          # fits in ~3 GB RAM on CPU
    workers=2,
    device='cpu',
    patience=15,      # stop when val mAP has not improved for 15 epochs
    project=str(ROOT / 'runs'),
    name=name,
    exist_ok=True,
    seed=0,
    deterministic=True,
    plots=True,
)
