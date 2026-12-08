import { Camera, CameraOff, ImageUp, MessageCircleQuestion, Pause, Play, PlusCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { categoryLabel } from '../app/context'
import { loadDetector, type Box, type Detector } from '../detect/yolo'
import taxonomy from '../taxonomy.json'
import { Button, Chip } from '../ui/ui'

const MODEL_URL = '/models/pilah-yolo11n.onnx'
const CLASSES = taxonomy.detector_classes
const isReject = (cls: number) => CLASSES[cls]?.ledger === 'residu'

type ModelState = 'checking' | 'missing' | 'loading' | 'ready' | 'error'
interface AskItem { nama: string; kategori: string; yakin: number; persiapan: string }

export default function Scan() {
  const [model, setModel] = useState<ModelState>('checking')
  const [backend, setBackend] = useState('')
  const detector = useRef<Detector | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [live, setLive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [camError, setCamError] = useState('')
  const [boxes, setBoxes] = useState<Box[]>([])
  const [ms, setMs] = useState<number | null>(null)
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null)
  const [ask, setAsk] = useState<{ busy: boolean; items?: AskItem[]; note?: string; error?: string }>({ busy: false })

  // The model ships as a static file; the dev server answers unknown paths with index.html, so check the type.
  useEffect(() => {
    let alive = true
    fetch(MODEL_URL, { method: 'HEAD' })
      .then((r) => { if (alive) setModel(r.ok && !(r.headers.get('content-type') ?? '').includes('text/html') ? 'loading' : 'missing') })
      .catch(() => alive && setModel('missing'))
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (model !== 'loading') return
    loadDetector(MODEL_URL, CLASSES.length).then((d) => { detector.current = d; setBackend(d.backend); setModel('ready') }).catch(() => setModel('error'))
  }, [model])

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    setLive(false); setPaused(false); setBoxes([])
  }, [])
  useEffect(() => stop, [stop])

  const start = async () => {
    setCamError(''); setAsk({ busy: false }); setPhotoUrl(null); photo.current = null
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      stream.current = s
      const v = video.current!
      v.srcObject = s
      await v.play()
      setFrame({ w: v.videoWidth, h: v.videoHeight })
      setLive(true); setPaused(false)
    } catch (e) {
      setCamError((e as Error).name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Buka pengaturan situs di browser, izinkan kamera, lalu coba lagi. Atau pakai foto dari galeri.'
        : 'Kamera tidak bisa dibuka di perangkat ini. Pakai foto dari galeri.')
    }
  }

  // Detection loop: one frame at a time, never queueing work faster than the phone can finish it.
  useEffect(() => {
    if (!live || paused || model !== 'ready') return
    let alive = true
    const tick = async () => {
      const v = video.current
      if (!alive || !v || !detector.current) return
      if (v.readyState >= 2) {
        const r = await detector.current.detect(v, v.videoWidth, v.videoHeight)
        if (!alive) return
        setBoxes(r.boxes); setMs(r.ms)
      }
      setTimeout(tick, 60)
    }
    tick()
    return () => { alive = false }
  }, [live, paused, model])

  useEffect(() => { draw(canvas.current, frame, boxes) }, [boxes, frame])

  const fromFile = async (f: File) => {
    stop(); setAsk({ busy: false })
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' })
    setFrame({ w: bmp.width, h: bmp.height })
    photo.current = bmp
    setPhotoUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(f) })
    if (detector.current) {
      const r = await detector.current.detect(bmp, bmp.width, bmp.height)
      setBoxes(r.boxes); setMs(r.ms)
    } else setBoxes([])
  }
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const photo = useRef<ImageBitmap | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const askPilah = async () => {
    setAsk({ busy: true })
    try {
      const src: CanvasImageSource | null = live ? video.current : photo.current
      if (!src || !frame) throw new Error('Ambil foto dulu.')
      const scale = Math.min(1, 768 / Math.max(frame.w, frame.h))
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(frame.w * scale), height: Math.round(frame.h * scale) })
      c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)
      const image = c.toDataURL('image/jpeg', 0.72)
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? (r.status === 429 ? 'Terlalu sering. Tunggu satu menit.' : 'Tanya Pilah sedang tidak bisa dipakai.'))
      setAsk({ busy: false, items: j.items, note: j.catatan })
    } catch (e) {
      setAsk({ busy: false, error: navigator.onLine ? (e as Error).message : 'Tanya Pilah butuh internet. Deteksi di HP tetap jalan tanpa internet.' })
    }
  }

  const tally = summarize(boxes)
  const toSetor = (cats: string[]) => {
    sessionStorage.setItem('pilah:prefill', JSON.stringify([...new Set(cats)].filter((c) => c !== 'residu' && c !== 'b3' && c !== 'organik')))
    location.hash = '#/setor'
  }

  return (
    <div className="screen scan">
      <header className="screen-head">
        <h1>Scan sampah</h1>
        <p className="screen-sub">Arahkan kamera ke tumpukan setoran. Pilah menandai jenisnya langsung di HP, tanpa internet.</p>
      </header>

      <div className={`viewfinder ${frame ? 'has-frame' : ''}`} style={frame ? { aspectRatio: `${frame.w} / ${frame.h}` } : undefined}>
        <video ref={video} playsInline muted aria-hidden hidden={!live} />
        {!live && photoUrl && <img src={photoUrl} alt="" />}
        <canvas ref={canvas} className="viewfinder-overlay" width={frame?.w ?? 0} height={frame?.h ?? 0}
          role="img" aria-label={tally.length ? `Terdeteksi: ${tally.map((t) => `${t.n} ${t.label}`).join(', ')}` : 'Belum ada barang terdeteksi'} />
        {!frame && (
          <div className="viewfinder-empty">
            <Camera size={40} aria-hidden />
            <p>Kamera belum menyala</p>
          </div>
        )}
        {frame && <span className="viewfinder-stat mono">{model === 'ready' ? `${backend === 'webgpu' ? 'WebGPU' : 'CPU'} · ${ms ? Math.round(ms) : '–'} ms · di HP ini` : 'model belum siap'}</span>}
      </div>

      <div className="row-actions scan-actions">
        {!live
          ? <Button variant="primary" icon={<Camera size={20} aria-hidden />} onClick={start}>Nyalakan kamera</Button>
          : <>
              <Button variant="primary" icon={paused ? <Play size={20} aria-hidden /> : <Pause size={20} aria-hidden />} onClick={() => setPaused((p) => !p)}>{paused ? 'Lanjut' : 'Tahan gambar'}</Button>
              <Button variant="ghost" icon={<CameraOff size={20} aria-hidden />} onClick={stop}>Matikan</Button>
            </>}
        <Button variant="secondary" icon={<ImageUp size={20} aria-hidden />} onClick={() => fileInput.current?.click()}>Pakai foto</Button>
        <input ref={fileInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) fromFile(f); e.target.value = '' }} />
      </div>
      {camError && <p className="notice notice-danger" role="alert">{camError}</p>}

      {model === 'missing' && <p className="notice">Model deteksi belum terpasang di versi ini. Foto tetap bisa ditanyakan ke Tanya Pilah.</p>}
      {model === 'error' && <p className="notice notice-danger">Model deteksi gagal dimuat di browser ini. Coba Chrome terbaru, atau pakai Tanya Pilah.</p>}
      {model === 'loading' && <p className="notice">Menyiapkan model deteksi (sekali saja, sekitar 10 MB)…</p>}

      {tally.length > 0 && (
        <section className="block" aria-labelledby="h-found">
          <div className="block-head">
            <h2 id="h-found" className="block-title">Terlihat di kamera</h2>
            <Button variant="primary" icon={<PlusCircle size={20} aria-hidden />} onClick={() => toSetor(tally.map((t) => t.ledger))}>Isi setoran</Button>
          </div>
          <ul className="found">
            {tally.map((t) => (
              <li key={t.key} className={t.reject ? 'is-reject' : ''}>
                <span className="found-count num">{t.n}×</span>
                <span className="found-main">
                  <span className="found-name">{t.label} {t.reject && <Chip tone="danger">Ditolak</Chip>}</span>
                  <span className="found-tip">{t.tip}</span>
                </span>
                <span className="found-ledger">{t.reject ? 'Residu' : categoryLabel(t.ledger)}</span>
              </li>
            ))}
          </ul>
          <p className="block-help">Deteksi bisa salah. Petugas tetap yang memutuskan dan menimbang.</p>
        </section>
      )}

      <section className="block ask" aria-labelledby="h-ask">
        <div className="block-head">
          <h2 id="h-ask" className="block-title">Ragu? Tanya Pilah</h2>
          <Button variant="secondary" icon={<MessageCircleQuestion size={20} aria-hidden />} onClick={askPilah} busy={ask.busy} disabled={!frame}>Tanya</Button>
        </div>
        <p className="block-help">Foto dikirim ke server untuk dibaca AI, lalu dicocokkan dengan daftar jenis unit ini. Butuh internet. Jangan memotret wajah atau dokumen.</p>
        {ask.error && <p className="notice notice-danger" role="alert">{ask.error}</p>}
        {ask.items && (ask.items.length === 0
          ? <p className="notice">Tidak ada barang yang dikenali. Coba foto lebih dekat dengan cahaya terang.</p>
          : <>
              <ul className="found">
                {ask.items.map((it, i) => (
                  <li key={i} className={['residu', 'b3'].includes(it.kategori) ? 'is-reject' : ''}>
                    <span className="found-count num">{Math.round(it.yakin * 100)}%</span>
                    <span className="found-main"><span className="found-name">{it.nama}</span><span className="found-tip">{it.persiapan}</span></span>
                    <span className="found-ledger">{categoryLabel(it.kategori)}</span>
                  </li>
                ))}
              </ul>
              {ask.note && <p className="block-help">{ask.note}</p>}
              <Button variant="primary" icon={<PlusCircle size={20} aria-hidden />} onClick={() => toSetor(ask.items!.map((x) => x.kategori))}>Isi setoran</Button>
            </>)}
      </section>
    </div>
  )
}

function summarize(boxes: Box[]) {
  const m = new Map<number, number>()
  for (const b of boxes) m.set(b.cls, (m.get(b.cls) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([cls, n]) => {
    const c = CLASSES[cls]
    return { key: c.key, label: c.label, tip: c.tip, ledger: c.ledger, n, reject: isReject(cls) }
  })
}

function draw(c: HTMLCanvasElement | null, frame: { w: number; h: number } | null, boxes: Box[]) {
  if (!c || !frame) return
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, c.width, c.height)
  const unit = Math.max(frame.w, frame.h) / 640
  ctx.lineWidth = 3 * unit
  ctx.font = `600 ${15 * unit}px "Atkinson Hyperlegible Next", system-ui, sans-serif`
  ctx.textBaseline = 'top'
  for (const b of boxes) {
    const reject = isReject(b.cls)
    const col = reject ? '#b8241c' : '#23308c'
    ctx.strokeStyle = col
    ctx.setLineDash(reject ? [8 * unit, 5 * unit] : [])
    ctx.strokeRect(b.x, b.y, b.w, b.h)
    const label = `${CLASSES[b.cls]?.label ?? b.cls} ${Math.round(b.score * 100)}%`
    const tw = ctx.measureText(label).width + 10 * unit
    const th = 22 * unit
    const ty = b.y - th < 0 ? b.y : b.y - th
    ctx.setLineDash([])
    ctx.fillStyle = col
    ctx.fillRect(b.x - ctx.lineWidth / 2, ty, tw, th)
    ctx.fillStyle = '#fff'
    ctx.fillText(label, b.x + 5 * unit, ty + 4 * unit)
  }
}
