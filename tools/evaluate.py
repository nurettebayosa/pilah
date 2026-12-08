"""Evaluate the trained detector on the held-out test split, export it for the browser, and write its model card.

Usage: python tools/evaluate.py [run name, default v1] [imgsz, default 640] [int8]

With `int8`, the exported model is quantized (static QDQ, int8 per-channel weights, calibrated on 96 training
images; the first layer and the detection head stay float) and every test number on the card is measured on that
quantized file, the one the app ships. The float model's test mAP is kept on the card for comparison.

Reads   runs/<name>/weights/best.pt
Writes  app/public/models/pilah-yolo11n.onnx   (what Scan loads)
        app/public/models/pilah-yolo11n.json   (what "How Pilah works" shows)
        runs/<name>/test/                      (Ultralytics plots: PR curve, confusion matrix, sample predictions)

The test split (150 images) was never used for training or for choosing the checkpoint; best.pt is picked on val.
Latency here is measured on this laptop's CPU with one thread, as a floor for comparison; the number that matters,
on a cheap phone in the browser, is added to the card by hand after measuring it there.
"""
import hashlib
import json
import os
import shutil
import statistics
import sys
import time
from pathlib import Path

import numpy as np
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
name = sys.argv[1] if len(sys.argv) > 1 else 'v1'
imgsz = int(sys.argv[2]) if len(sys.argv) > 2 else 640
int8 = 'int8' in sys.argv[3:]
run = ROOT / 'runs' / name
# PILAH_WEIGHTS / PILAH_OUT let a dry run use a mid-training checkpoint without touching the app's files.
best = Path(os.environ.get('PILAH_WEIGHTS', run / 'weights' / 'best.pt'))
out_dir = Path(os.environ.get('PILAH_OUT', ROOT / 'app' / 'public' / 'models'))
out_dir.mkdir(parents=True, exist_ok=True)

tax = json.loads((ROOT / 'app' / 'src' / 'taxonomy.json').read_text(encoding='utf-8'))
classes = tax['detector_classes']
stats = json.loads((ROOT / 'data' / 'yolo' / 'stats.json').read_text(encoding='utf-8'))

model = YOLO(str(best))
data_yaml = str(ROOT / 'data/yolo/data.yaml')
val_dir = dict(project=str(out_dir if 'PILAH_OUT' in os.environ else run), exist_ok=True, verbose=False, device='cpu')

# 1. Export for onnxruntime-web (optionally quantized to int8)
onnx_path = Path(model.export(format='onnx', imgsz=imgsz, opset=17, simplify=True, dynamic=False, device='cpu'))
dest = out_dir / 'pilah-yolo11n.onnx'
map50_fp32 = None
if int8:
    import onnx
    from PIL import Image
    from onnxruntime.quantization import CalibrationDataReader, CalibrationMethod, QuantFormat, QuantType, quantize_static
    from onnxruntime.quantization.shape_inference import quant_pre_process

    def letterbox(path):
        im = Image.open(path).convert('RGB'); r = imgsz / max(im.size)
        im = im.resize((max(1, round(im.width * r)), max(1, round(im.height * r))))
        canvas = Image.new('RGB', (imgsz, imgsz), (114, 114, 114))
        canvas.paste(im, ((imgsz - im.width) // 2, (imgsz - im.height) // 2))
        return (np.asarray(canvas, np.float32) / 255).transpose(2, 0, 1)[None]

    calib = sorted((ROOT / 'data/yolo/images/train').glob('*.jpg'))[::12][:96]  # an even spread, never test images

    class Reader(CalibrationDataReader):
        def __init__(self): self.it = ({'images': letterbox(p)} for p in calib)
        def get_next(self): return next(self.it, None)

    pre = onnx_path.with_suffix('.pre.onnx')
    quant_pre_process(str(onnx_path), str(pre))
    keep_float = [n.name for n in onnx.load(str(pre)).graph.node if '/model.0/' in n.name or '/model.23/' in n.name]
    # MinMax keeps memory flat; Percentile/Entropy hold every activation and ran this laptop out of memory.
    quantize_static(str(pre), str(dest), Reader(), quant_format=QuantFormat.QDQ, per_channel=True,
                    weight_type=QuantType.QInt8, activation_type=QuantType.QUInt8, nodes_to_exclude=keep_float,
                    calibrate_method=CalibrationMethod.MinMax)
    map50_fp32 = round(float(model.val(data=data_yaml, split='test', imgsz=imgsz, batch=8, plots=False, name='test_fp32', **val_dir).box.map50), 4)
else:
    shutil.copyfile(onnx_path, dest)

# 2. Test split metrics, on the file the app will load when it is quantized
evaluated = YOLO(str(dest), task='detect') if int8 else model
m = evaluated.val(data=data_yaml, split='test', imgsz=imgsz, batch=1 if int8 else 8, plots=True, name='test', **val_dir)
ap50 = dict(zip((int(i) for i in m.box.ap_class_index), (float(a) for a in m.box.ap50)))
test_counts = stats['splits']['test']['per_class']
per_class = [{
    'key': c['key'], 'label_en': c['label_en'], 'label_id': c['label'],
    'ap50': round(ap50.get(c['id'], 0.0), 4),
    'instances': int(test_counts.get(c['key'], 0)),
} for c in classes]

# Where it goes wrong, from the confusion matrix (rows = predicted, columns = true; the last index is background).
# For each true class: how often its boxes were missed entirely, and the class it was most often mistaken for.
cm = np.asarray(m.confusion_matrix.matrix)
nc = len(classes)
confusions = []
for c in classes:
    j = c['id']
    total = cm[:, j].sum()
    if total == 0:
        continue
    missed = cm[nc, j] / total
    wrong = [(cm[i, j] / total, i) for i in range(nc) if i != j]
    share, i = max(wrong) if wrong else (0.0, None)
    confusions.append({'key': c['key'], 'label_en': c['label_en'], 'label_id': c['label'],
                       'found': round(float(cm[j, j] / total), 3), 'missed': round(float(missed), 3),
                       'mistaken_for': None if i is None or share < 0.05 else {'key': classes[i]['key'], 'label_en': classes[i]['label_en'], 'label_id': classes[i]['label'], 'share': round(float(share), 3)}})


# 3. CPU latency floor (one thread, after warm-up)
latency = []
try:
    import onnxruntime as ort
    so = ort.SessionOptions(); so.intra_op_num_threads = 1; so.inter_op_num_threads = 1
    sess = ort.InferenceSession(str(dest), so, providers=['CPUExecutionProvider'])
    x = np.random.rand(1, 3, imgsz, imgsz).astype(np.float32)
    inp = sess.get_inputs()[0].name
    for _ in range(3): sess.run(None, {inp: x})
    times = []
    for _ in range(20):
        t0 = time.perf_counter(); sess.run(None, {inp: x}); times.append((time.perf_counter() - t0) * 1000)
    latency.append({'device': 'laptop CPU, 1 thread', 'ms': round(statistics.median(times))})
except Exception as e:  # latency is a nice-to-have; the card is still written
    print('latency skipped:', e)

card = {
    'model': f'YOLO11n, {imgsz}×{imgsz}' + (', int8' if int8 else ''),
    'precision': 'int8 (static QDQ, per-channel; first layer and head in float)' if int8 else 'fp32',
    'map50_fp32': map50_fp32,
    'imgsz': imgsz,
    'classes': len(classes),
    'train_images': stats['splits']['train']['images'],
    'test_images': stats['splits']['test']['images'],
    'map50': round(float(m.box.map50), 4),
    'map50_95': round(float(m.box.map), 4),
    'size_mb': round(dest.stat().st_size / 1e6, 2),
    'sha256': hashlib.sha256(dest.read_bytes()).hexdigest(),  # the app loads the model as ?v=<hash>, so caches never serve a stale one
    'per_class': per_class,
    'confusions': confusions,
    'latency_ms': latency,
    'dataset': 'TACO (tacodataset.org), annotations CC BY 4.0, regrouped into bank sampah classes',
    'checkpoint': f'runs/{name}/weights/best.pt, chosen on the validation split',
}
(out_dir / 'pilah-yolo11n.json').write_text(json.dumps(card, indent=1, ensure_ascii=False), encoding='utf-8')

print(f"test mAP50 {card['map50']:.3f}  mAP50-95 {card['map50_95']:.3f}  size {card['size_mb']} MB  latency {latency}")
for c in sorted(per_class, key=lambda c: -c['ap50']):
    print(f"  {c['ap50']*100:5.1f}%  n={c['instances']:4d}  {c['label_en']}")
print('where it goes wrong:')
for c in sorted(confusions, key=lambda c: c['found']):
    mf = c['mistaken_for']
    print(f"  {c['label_en']}: found {c['found']*100:.0f}%, missed {c['missed']*100:.0f}%" + (f", taken for {mf['label_en']} {mf['share']*100:.0f}%" if mf else ''))
