"""Train Pilah's detector: YOLO11n fine-tuned on TACO regrouped into 13 bank sampah classes (CPU).

Usage: python tools/train.py [epochs] [name] [--resume]
Outputs runs/<name>/weights/best.pt plus Ultralytics' metrics and plots.
"""
import sys
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
args = [a for a in sys.argv[1:] if not a.startswith('--')]
epochs = int(args[0]) if len(args) > 0 else 60
name = args[1] if len(args) > 1 else 'v1'

last = ROOT / 'runs' / name / 'weights' / 'last.pt'
if '--resume' in sys.argv and last.exists():
    # Picks up from the last finished epoch with the same settings, optimiser state included.
    YOLO(str(last)).train(resume=True)
    sys.exit(0)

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
