"""Download TACO images (annotations CC BY 4.0, toolkit MIT) and store them upright at <= 1024 px.

Some images only have a full-size URL (OpenLitterMap S3), so we download the original and resize locally.
TACO annotations are in the EXIF-upright frame, so we apply the EXIF orientation before resizing and then
check that the aspect ratio matches the annotation's width/height. Mismatches are listed for review.
"""
import io
import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageOps

root = Path(sys.argv[1] if len(sys.argv) > 1 else "data/taco")
imgs = json.load(open(root / "annotations.json", encoding="utf-8"))["images"]
out = root / "images"
MAX_SIDE = 1024


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "pilah-dataset-fetch"})
    return urllib.request.urlopen(req, timeout=60).read()


def get(im: dict) -> str:
    dst = out / im["file_name"]
    if dst.exists() and dst.stat().st_size > 1000:
        return "skip"
    urls = [u for u in (im.get("flickr_640_url"), im.get("flickr_url")) if u]
    if not urls:
        return f"fail {im['file_name']}: no url"
    err = None
    for url in urls:
        for attempt in range(3):
            try:
                img = ImageOps.exif_transpose(Image.open(io.BytesIO(fetch(url)))).convert("RGB")
                w, h = img.size
                if (w > h) != (im["width"] > im["height"]) and abs(w - h) > 2:
                    return f"orient {im['file_name']}: got {w}x{h}, annotation {im['width']}x{im['height']}"
                img.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
                dst.parent.mkdir(parents=True, exist_ok=True)
                img.save(dst, "JPEG", quality=90)
                return "ok"
            except Exception as e:  # network hiccup or a dead URL: retry, then try the next URL
                err = e
                time.sleep(1.5 * (attempt + 1))
    return f"fail {im['file_name']}: {err}"


with ThreadPoolExecutor(6) as ex:
    res = list(ex.map(get, imgs))
print({k: sum(r.startswith(k) for r in res) for k in ("ok", "skip", "orient", "fail")})
for r in res:
    if not r.startswith(("ok", "skip")):
        print(r)
