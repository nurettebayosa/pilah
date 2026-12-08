import { describe, expect, it } from 'vitest'
import { decode, iou, letterbox, nms, type Box } from './yolo'

describe('yolo helpers', () => {
  it('letterboxes a portrait photo into a centred square', () => {
    const lb = letterbox(480, 640, 640)
    expect(lb.scale).toBe(1)
    expect(lb.padX).toBe(80)
    expect(lb.padY).toBe(0)
  })

  it('decodes a box back to source pixels', () => {
    // one anchor, 2 classes: box centred at (320, 320) size 64x32 in a 640 input, class 1 score 0.9
    const n = 1, nc = 2
    const out = new Float32Array((4 + nc) * n)
    out.set([320, 320, 64, 32, 0.1, 0.9])
    const lb = letterbox(1280, 1280, 640) // scale 0.5, no padding
    const [b] = decode(out, nc, n, lb, 0.25)
    expect(b.cls).toBe(1)
    expect(b.x).toBeCloseTo(576)
    expect(b.w).toBeCloseTo(128)
  })

  it('drops low scores and suppresses overlaps per class only', () => {
    const a: Box = { x: 0, y: 0, w: 10, h: 10, cls: 0, score: 0.9 }
    const b: Box = { ...a, x: 1, score: 0.8 }
    const c: Box = { ...a, x: 1, cls: 1, score: 0.7 }
    expect(iou(a, b)).toBeGreaterThan(0.5)
    expect(nms([a, b, c]).map((k) => k.score)).toEqual([0.9, 0.7])
  })
})
