/**
 * One detector per page. Scan and the on-device benchmark share it, so the model is fetched and compiled once.
 * The model ships as two static files written together by tools/evaluate.py: the .onnx and its card (.json).
 * The card is tiny, cached for offline use, and says which input size and build to load.
 */
import taxonomy from '../taxonomy.json'
import { loadDetector, type Detector } from './yolo'

export const MODEL_URL = '/models/pilah-yolo11n.onnx'
export interface ShippedCard { imgsz?: number; sha256?: string }

let card: Promise<ShippedCard | null> | undefined
let detector: Promise<Detector> | undefined

/** The model card, or null when no model ships. The dev server answers unknown paths with index.html. */
export function modelCard(): Promise<ShippedCard | null> {
  card ??= fetch(MODEL_URL.replace(/\.onnx$/, '.json'))
    .then(async (r) => (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html') ? ((await r.json()) as ShippedCard) : null))
    .catch(() => null)
  return card
}

export function sharedDetector(): Promise<Detector> {
  detector ??= modelCard().then((c) => {
    if (!c) throw new Error('no model card')
    const { imgsz = 640, sha256 } = c
    return loadDetector(sha256 ? `${MODEL_URL}?v=${sha256.slice(0, 12)}` : MODEL_URL, taxonomy.detector_classes.length, imgsz)
  })
  // A failed load (offline on first visit, say) may be retried later.
  detector.catch(() => { detector = undefined })
  return detector
}
