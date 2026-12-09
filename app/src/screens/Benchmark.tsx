import { Check, Copy, Gauge } from 'lucide-react'
import { useState } from 'react'
import { sharedDetector } from '../detect/shared'
import { t } from '../i18n'
import { Button } from '../ui/ui'

const WARMUP = 3, RUNS = 15

interface Result { median: number; fastest: number; backend: string; threads: number; size: number; device: string; probe?: Record<string, number> }

/** The phone's model name where the browser will say it (Chrome on Android), else the platform. */
async function deviceName(): Promise<string> {
  const ua = (navigator as Navigator & { userAgentData?: { platform?: string; brands?: { brand: string; version: string }[]; getHighEntropyValues?: (h: string[]) => Promise<{ model?: string }> } }).userAgentData
  const model = await ua?.getHighEntropyValues?.(['model']).then((v) => v.model, () => undefined)
  const browser = ua?.brands?.find((b) => /Chrome|Edge|Opera|Samsung/i.test(b.brand))
  return [model || ua?.platform || navigator.platform, browser && `${browser.brand} ${browser.version}`].filter(Boolean).join(', ')
}

/** A camera-sized frame with some structure in it; inference time does not depend on what the picture shows. */
function testFrame(): OffscreenCanvas {
  const c = new OffscreenCanvas(1280, 960)
  const g = c.getContext('2d')!
  g.fillStyle = '#8a8f7a'; g.fillRect(0, 0, 1280, 960)
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `hsl(${(i * 47) % 360} 45% ${30 + (i * 13) % 50}%)`
    g.fillRect((i * 211) % 1180, (i * 137) % 880, 60 + (i * 29) % 140, 40 + (i * 31) % 120)
  }
  return c
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

/** Runs the shipped detector on this device so anyone, a judge included, can see its speed on their own phone. */
export function Benchmark() {
  const [state, setState] = useState<{ phase: 'idle' | 'loading' | 'running' | 'done' | 'error'; done?: number; result?: Result }>({ phase: 'idle' })
  const [copied, setCopied] = useState(false)

  const run = async () => {
    setCopied(false)
    setState({ phase: 'loading' })
    try {
      const [det, device] = await Promise.all([sharedDetector(), deviceName()])
      const frame = testFrame()
      for (let i = 0; i < WARMUP; i++) await det.detect(frame, 1280, 960)
      const times: number[] = []
      for (let i = 0; i < RUNS; i++) {
        setState({ phase: 'running', done: i })
        times.push((await det.detect(frame, 1280, 960)).ms)
        await new Promise((r) => setTimeout(r, 30)) // let the page paint between runs
      }
      setState({ phase: 'done', result: { median: median(times), fastest: Math.min(...times), backend: det.backend, threads: det.threads, size: det.size, device, probe: det.probe } })
    } catch {
      setState({ phase: 'error' })
    }
  }

  const r = state.result
  const engine = r && (r.backend === 'webgpu' ? 'WebGPU' : t(`CPU, ${r.threads} utas`, `CPU, ${r.threads} thread${r.threads === 1 ? '' : 's'}`))
  const line = r && `Pilah detector ${r.size}px: ${Math.round(r.median)} ms median, ${Math.round(r.fastest)} ms fastest (${RUNS} runs, ${r.backend === 'webgpu' ? 'WebGPU' : `WASM ${r.threads} threads`}) on ${r.device}${r.probe?.webgpu !== undefined ? `; first-load probe: CPU ${Math.round(r.probe.wasm)} ms, WebGPU ${Math.round(r.probe.webgpu)} ms` : ''}`
  const copy = async () => { if (line) { await navigator.clipboard?.writeText(line); setCopied(true) } }

  return (
    <div className="bench" aria-live="polite">
      <h3 className="cara-sub">{t('Ukur di HP ini', 'Measure it on this phone')}</h3>
      <p className="block-help">{t(`Menjalankan model yang sama dengan Pindai, ${WARMUP} kali pemanasan lalu ${RUNS} kali diukur. Tidak ada yang dikirim. Kalau Pindai belum pernah dibuka, model diunduh sekali (sekitar 10 MB).`,
        `Runs the same model as Scan, ${WARMUP} warm-up passes then ${RUNS} timed ones. Nothing is sent anywhere. If Scan has never been opened, the model downloads once (about 10 MB).`)}</p>
      {r && (
        <dl className="figs">
          <div><dt>{t('Waktu per gambar, median', 'Time per frame, median')}</dt><dd className="num">{Math.round(r.median)} ms<span className="figs-note figs-note-plain">{t(`tercepat ${Math.round(r.fastest)} ms`, `fastest ${Math.round(r.fastest)} ms`)}</span></dd></div>
          <div><dt>{t('Mesin', 'Engine')}</dt><dd className="num">{engine}<span className="figs-note figs-note-plain">{r.size} px</span></dd></div>
        </dl>
      )}
      {r?.probe?.webgpu !== undefined && <p className="block-help bench-device">{t(
        `Saat pertama dibuka, Pilah mencoba kedua mesin di HP ini: CPU ${Math.round(r.probe.wasm)} ms, WebGPU ${Math.round(r.probe.webgpu)} ms. Yang lebih cepat dipakai.`,
        `On first load Pilah tried both engines on this device: CPU ${Math.round(r.probe.wasm)} ms, WebGPU ${Math.round(r.probe.webgpu)} ms. It uses the faster one.`)}</p>}
      {r?.device && <p className="block-help bench-device">{t(`Diukur di ${r.device}`, `Measured on ${r.device}`)}</p>}
      {state.phase === 'error' && <p className="block-help is-warn" role="alert">{t('Model tidak bisa dimuat. Periksa internet lalu coba lagi.', 'The model could not be loaded. Check the connection and try again.')}</p>}
      <div className="bench-actions">
        <Button variant={r ? 'secondary' : 'primary'} icon={<Gauge size={20} aria-hidden />} busy={state.phase === 'loading' || state.phase === 'running'} onClick={run}>
          {state.phase === 'loading' ? t('Memuat model…', 'Loading the model…')
            : state.phase === 'running' ? t(`Mengukur ${state.done! + 1}/${RUNS}`, `Measuring ${state.done! + 1}/${RUNS}`)
            : r ? t('Ukur lagi', 'Measure again') : t('Ukur kecepatan', 'Measure speed')}
        </Button>
        {line && <Button variant="ghost" icon={copied ? <Check size={20} aria-hidden /> : <Copy size={20} aria-hidden />} onClick={copy}>{copied ? t('Tersalin', 'Copied') : t('Salin hasil', 'Copy result')}</Button>}
      </div>
    </div>
  )
}
