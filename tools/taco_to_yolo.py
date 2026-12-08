"""Convert TACO (COCO format) to a YOLO detection dataset with Pilah's bank sampah classes.

- Class mapping comes from taxonomy.json (one source of truth for training and the app).
- TACO categories with no Pilah class (unlabeled litter, food waste, battery, shoe, rope) are dropped.
  Their boxes are removed from the labels; the images stay, since other objects in them are still useful.
- Split is by image with a fixed seed: 80% train, 10% val, 10% test. The test split is never used for
  training or model selection, only for the numbers reported in the README.

Usage: python tools/taco_to_yolo.py data/taco data/yolo
"""
import json
import random
import shutil
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
src, dst = Path(sys.argv[1]), Path(sys.argv[2])
tax = json.loads((ROOT / "app" / "src" / "taxonomy.json").read_text(encoding="utf-8"))
coco = json.loads((src / "annotations.json").read_text(encoding="utf-8"))

name_to_pilah = {t: c["id"] for c in tax["detector_classes"] for t in c["taco"]}
cat_to_pilah = {c["id"]: name_to_pilah.get(c["name"]) for c in coco["categories"]}
unmapped = sorted({c["name"] for c in coco["categories"] if cat_to_pilah[c["id"]] is None})

anns_by_img: dict[int, list] = {}
for a in coco["annotations"]:
    anns_by_img.setdefault(a["image_id"], []).append(a)

images = [im for im in coco["images"] if (src / "images" / im["file_name"]).exists()]
random.Random(20261208).shuffle(images)
n = len(images)
splits = {"train": images[: int(n * 0.8)], "val": images[int(n * 0.8): int(n * 0.9)], "test": images[int(n * 0.9):]}

if dst.exists():
    shutil.rmtree(dst)
stats = {}
for split, ims in splits.items():
    (dst / "images" / split).mkdir(parents=True)
    (dst / "labels" / split).mkdir(parents=True)
    counts: Counter = Counter()
    for im in ims:
        stem = im["file_name"].replace("/", "_").rsplit(".", 1)[0]
        shutil.copy(src / "images" / im["file_name"], dst / "images" / split / f"{stem}.jpg")
        W, H = im["width"], im["height"]
        lines = []
        for a in anns_by_img.get(im["id"], []):
            cls = cat_to_pilah[a["category_id"]]
            if cls is None:
                continue
            x, y, w, h = a["bbox"]
            # clip to the image, skip degenerate boxes
            x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
            if x1 - x0 < 2 or y1 - y0 < 2:
                continue
            lines.append(f"{cls} {(x0 + x1) / 2 / W:.6f} {(y0 + y1) / 2 / H:.6f} {(x1 - x0) / W:.6f} {(y1 - y0) / H:.6f}")
            counts[cls] += 1
        (dst / "labels" / split / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
    stats[split] = {"images": len(ims), "boxes": sum(counts.values()),
                    "per_class": {tax["detector_classes"][k]["key"]: counts[k] for k in sorted(counts)}}

names = {c["id"]: c["key"] for c in tax["detector_classes"]}
(dst / "data.yaml").write_text(
    f"path: {dst.resolve().as_posix()}\ntrain: images/train\nval: images/val\ntest: images/test\n"
    f"names:\n" + "".join(f"  {k}: {v}\n" for k, v in names.items()), encoding="utf-8")
(dst / "stats.json").write_text(json.dumps({"dropped_taco_categories": unmapped, "splits": stats}, indent=1), encoding="utf-8")
print(json.dumps({"dropped": unmapped, **{s: {k: v for k, v in d.items() if k != 'per_class'} for s, d in stats.items()}}, indent=1))
print("per-class train boxes:", stats["train"]["per_class"])
