/**
 * On-device detector: YOLO11n exported to ONNX, run with onnxruntime-web (WebGPU when available, WASM otherwise).
 * Nothing leaves the phone. Pure helpers (letterbox math, decode, NMS) are exported for tests.
 */
import type * as ORT from 'onnxruntime-web'

export interface Box { x: number; y: number; w: number; h: number; cls: number; score: number } // source-image pixels

export interface Letterbox { size: number; scale: number; padX: number; padY: number }

/** Fit a srcW x srcH image into size x size keeping aspect, centred, like Ultralytics' letterbox. */
export function letterbox(srcW: number, srcH: number, size: number): Letterbox {
  const scale = Math.min(size / srcW, size / srcH)
  return { size, scale, padX: (size - srcW * scale) / 2, padY: (size - srcH * scale) / 2 }
}

/**
 * Decode a YOLO11 head output of shape [1, 4 + nc, n] (cx, cy, w, h in input pixels, then class scores)
 * into boxes in source-image pixels.
 */
export function decode(out: Float32Array, nc: number, n: number, lb: Letterbox, minScore: number): Box[] {
  const boxes: Box[] = []
  for (let i = 0; i < n; i++) {
    let best = -1, score = minScore
    for (let c = 0; c < nc; c++) {
      const s = out[(4 + c) * n + i]
      if (s > score) { score = s; best = c }
    }
    if (best < 0) continue
    const cx = out[i], cy = out[n + i], w = out[2 * n + i], h = out[3 * n + i]
    boxes.push({
      x: (cx - w / 2 - lb.padX) / lb.scale, y: (cy - h / 2 - lb.padY) / lb.scale,
      w: w / lb.scale, h: h / lb.scale, cls: best, score,
    })
  }
  return boxes
}

export function iou(a: Box, b: Box): number {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y)
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h)
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0)
  const union = a.w * a.h + b.w * b.h - inter
  return union <= 0 ? 0 : inter / union
}

/** Class-aware non-maximum suppression. */
export function nms(boxes: Box[], iouThr = 0.5, maxDet = 50): Box[] {
  const sorted = [...boxes].sort((a, b) => b.score - a.score)
  const keep: Box[] = []
  for (const b of sorted) {
    if (keep.length >= maxDet) break
    if (keep.every((k) => k.cls !== b.cls || iou(k, b) < iouThr)) keep.push(b)
  }
  return keep
}

export interface Detector {
  detect(src: CanvasImageSource & { width?: number; height?: number }, srcW: number, srcH: number): Promise<{ boxes: Box[]; ms: number }>
  backend: string
  size: number
  /** WASM threads in use (1 when the page is not cross-origin isolated). */
  threads: number
  /** Best-of-two ms per engine from the first-run probe, on devices that offer WebGPU. */
  probe?: Record<string, number>
}

/** Loads the model once. `modelUrl` points at the exported .onnx in /public/models. */
export async function loadDetector(modelUrl: string, nc: number, size = 640, minScore = 0.25): Promise<Detector> {
  const ort: typeof ORT = await import('onnxruntime-web')
  // The runtime is served unbundled from /ort/ (see vite.config.ts). Its worker threads re-load the .mjs by URL,
  // and that request does not go through the offline cache, so the page fetches it (cache first) and hands the
  // workers a blob URL instead. The .wasm is compiled once on the page and shared with the workers.
  const mjs = await fetch('/ort/ort-wasm-simd-threaded.jsep.mjs').then((r) => r.blob())
  ort.env.wasm.wasmPaths = {
    mjs: URL.createObjectURL(new Blob([mjs], { type: 'text/javascript' })),
    wasm: '/ort/ort-wasm-simd-threaded.jsep.wasm',
  }
  // Threads need cross-origin isolation (set by the server); without it ORT falls back to one thread by itself.
  const threads = crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1
  ort.env.wasm.numThreads = threads
  const res = await fetch(modelUrl)
  if (!res.ok) throw new Error(`model ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const open = (ep: string) => ort.InferenceSession.create(bytes, { executionProviders: [ep], graphOptimizationLevel: 'all' })
  // Time one engine on a blank frame: one warm-up run (shader compilation, buffer set-up), then the best of two.
  const time = async (s: ORT.InferenceSession) => {
    const feeds = { [s.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * size * size).fill(0.45), [1, 3, size, size]) }
    await s.run(feeds)
    let best = Infinity
    for (let i = 0; i < 2; i++) { const t0 = performance.now(); await s.run(feeds); best = Math.min(best, performance.now() - t0) }
    return best
  }

  // WebGPU is not always the faster engine. On a mid-range Android phone the int8 model took about 1.8 s a frame
  // on WebGPU and a fraction of that on the CPU, so on a device with WebGPU both are timed once and the faster
  // one is kept. The choice is remembered per device and model build, so the probe runs only the first time.
  let session: ORT.InferenceSession | undefined
  let backend = 'wasm'
  let probe: Record<string, number> | undefined
  const key = `pilah-engine:${modelUrl}:${size}`
  const saved = (() => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as { ep: string; probe: Record<string, number> } | null } catch { return null } })()
  if (!('gpu' in navigator)) {
    session = await open('wasm')
  } else if (saved) {
    probe = saved.probe
    try { session = await open(saved.ep); backend = saved.ep } catch { session = await open('wasm'); backend = 'wasm' }
  } else {
    session = await open('wasm')
    probe = { wasm: await time(session) }
    try {
      const gpu = await open('webgpu')
      probe.webgpu = await time(gpu)
      if (probe.webgpu < probe.wasm) { await session.release(); session = gpu; backend = 'webgpu' } else await gpu.release()
    } catch (e) { console.warn('WebGPU not used:', e) /* no usable adapter: stay on the CPU */ }
    try { localStorage.setItem(key, JSON.stringify({ ep: backend, probe })) } catch { /* private mode */ }
  }
  if (!session) throw new Error('Model gagal dimuat')
  // A plain canvas, not OffscreenCanvas: Safari before 16.4 has no OffscreenCanvas.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const input = new Float32Array(3 * size * size)

  return {
    backend, size, threads, probe,
    async detect(src, srcW, srcH) {
      const t0 = performance.now()
      const lb = letterbox(srcW, srcH, size)
      ctx.fillStyle = 'rgb(114,114,114)'
      ctx.fillRect(0, 0, size, size)
      ctx.drawImage(src, lb.padX, lb.padY, srcW * lb.scale, srcH * lb.scale)
      const px = ctx.getImageData(0, 0, size, size).data
      const plane = size * size
      for (let i = 0; i < plane; i++) {
        input[i] = px[i * 4] / 255
        input[plane + i] = px[i * 4 + 1] / 255
        input[2 * plane + i] = px[i * 4 + 2] / 255
      }
      const feeds = { [session!.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, size, size]) }
      const res = await session!.run(feeds)
      const out = res[session!.outputNames[0]]
      const n = out.dims[2]
      const boxes = nms(decode(out.data as Float32Array, nc, n, lb, minScore))
      return { boxes, ms: performance.now() - t0 }
    },
  }
}
