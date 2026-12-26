import { Camera, CameraOff, ImageUp, MessageCircleQuestion, Pause, Play, PlusCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { categoryLabel } from '../app/context'
import { modelCard, sharedDetector } from '../detect/shared'
import type { Box, Detector } from '../detect/yolo'
import taxonomy from '../taxonomy.json'
import { Button, Chip } from '../ui/ui'
import { getLang, t } from '../i18n'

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
  // A laptop or selfie camera faces the operator, so show it like a mirror; a phone's back camera must not be flipped.
  const [mirror, setMirror] = useState(false)
  const [boxes, setBoxes] = useState<Box[]>([])
  const [ms, setMs] = useState<number | null>(null)
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null)
  const [ask, setAsk] = useState<{ busy: boolean; items?: AskItem[]; note?: string; error?: string }>({ busy: false })

  useEffect(() => {
    let alive = true
    modelCard().then((c) => alive && setModel(c ? 'loading' : 'missing'))
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (model !== 'loading') return
    sharedDetector().then((d) => { detector.current = d; setBackend(d.backend); setModel('ready') }).catch(() => setModel('error'))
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
      setMirror(s.getVideoTracks()[0]?.getSettings().facingMode !== 'environment')
      setLive(true); setPaused(false)
    } catch (e) {
      setCamError((e as Error).name === 'NotAllowedError'
        ? t('Izin kamera ditolak. Buka pengaturan situs di browser, izinkan kamera, lalu coba lagi. Atau pakai foto dari galeri.',
            'Camera permission was refused. Allow the camera in the browser\'s site settings and try again, or use a photo from the gallery.')
        : t('Kamera tidak bisa dibuka di perangkat ini. Pakai foto dari galeri.', 'The camera cannot be opened on this device. Use a photo from the gallery.'))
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

  const flip = live && mirror
  useEffect(() => { draw(canvas.current, frame, boxes, flip) }, [boxes, frame, flip])

  const fromFile = async (f: File) => {
    stop(); setAsk({ busy: false }); setCamError('')
    let bmp: ImageBitmap
    try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }) } catch {
      setCamError(t('Foto ini tidak bisa dibuka di browser ini. Pakai JPEG atau PNG.', 'This browser cannot open that photo. Use a JPEG or PNG.'))
      return
    }
    setFrame({ w: bmp.width, h: bmp.height })
    photo.current = bmp
    setBoxes([]); setMs(null)
    setPhotoUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(f) })
  }
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const photo = useRef<ImageBitmap | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // A photo picked while the model is still downloading (the first visit) is detected as soon as it is ready.
  useEffect(() => {
    const bmp = photo.current
    if (live || !photoUrl || !bmp || model !== 'ready' || !detector.current) return
    let alive = true
    detector.current.detect(bmp, bmp.width, bmp.height).then((r) => { if (alive) { setBoxes(r.boxes); setMs(r.ms) } }).catch(() => { if (alive) setModel('error') })
    return () => { alive = false }
  }, [photoUrl, model, live])

  const askPilah = async () => {
    setAsk({ busy: true })
    try {
      const src: CanvasImageSource | null = live ? video.current : photo.current
      if (!src || !frame) throw new Error(t('Ambil foto dulu.', 'Take a photo first.'))
      const scale = Math.min(1, 768 / Math.max(frame.w, frame.h))
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(frame.w * scale), height: Math.round(frame.h * scale) })
      c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)
      const image = c.toDataURL('image/jpeg', 0.72)
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image, lang: getLang() }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? (r.status === 429 ? t('Terlalu sering. Tunggu satu menit.', 'Too many requests. Wait a minute.') : t('Tanya Pilah sedang tidak bisa dipakai.', 'Ask Pilah is not available right now.')))
      setAsk({ busy: false, items: j.items, note: j.catatan })
    } catch (e) {
      setAsk({ busy: false, error: navigator.onLine ? (e as Error).message : t('Tanya Pilah butuh internet. Deteksi di HP tetap jalan tanpa internet.', 'Ask Pilah needs internet. Detection on the phone keeps working offline.') })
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
        <h1>{t('Scan sampah', 'Scan waste')}</h1>
        <p className="screen-sub">{t('Arahkan kamera ke tumpukan setoran. Pilah menandai jenisnya langsung di HP, tanpa internet.', 'Point the camera at the deposit. Pilah marks each type of waste right on the phone, with no internet.')}</p>
      </header>

      <div className={`viewfinder ${frame ? 'has-frame' : ''}`} style={frame ? { aspectRatio: `${frame.w} / ${frame.h}` } : undefined}>
        <video ref={video} className={flip ? 'is-mirrored' : undefined} playsInline muted aria-hidden hidden={!live} />
        {!live && photoUrl && <img src={photoUrl} alt="" />}
        <canvas ref={canvas} className="viewfinder-overlay" width={frame?.w ?? 0} height={frame?.h ?? 0}
          role="img" aria-label={tally.length ? `${t('Terdeteksi', 'Detected')}: ${tally.map((x) => `${x.n} ${x.label}`).join(', ')}` : t('Belum ada barang terdeteksi', 'Nothing detected yet')} />
        {!frame && (
          <div className="viewfinder-empty">
            <Camera size={40} aria-hidden />
            <p>{t('Kamera belum menyala', 'Camera is off')}</p>
          </div>
        )}
        {frame && <span className="viewfinder-stat mono">{model === 'ready' ? `${backend === 'webgpu' ? 'WebGPU' : 'CPU'} · ${ms ? Math.round(ms) : '–'} ms · ${t('di HP ini', 'on this device')}` : t('model belum siap', 'model not ready')}</span>}
      </div>

      <div className="row-actions scan-actions">
        {!live
          ? <Button variant="primary" icon={<Camera size={20} aria-hidden />} onClick={start}>{t('Nyalakan kamera', 'Turn on camera')}</Button>
          : <>
              <Button variant="primary" icon={paused ? <Play size={20} aria-hidden /> : <Pause size={20} aria-hidden />} onClick={() => setPaused((p) => !p)}>{paused ? t('Lanjut', 'Resume') : t('Tahan gambar', 'Freeze frame')}</Button>
              <Button variant="ghost" icon={<CameraOff size={20} aria-hidden />} onClick={stop}>{t('Matikan', 'Turn off')}</Button>
            </>}
        <Button variant="secondary" icon={<ImageUp size={20} aria-hidden />} onClick={() => fileInput.current?.click()}>{t('Pakai foto', 'Use a photo')}</Button>
        <input ref={fileInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) fromFile(f); e.target.value = '' }} />
      </div>
      {camError && <p className="notice notice-danger" role="alert">{camError}</p>}

      {model === 'missing' && <p className="notice">{t('Model deteksi belum terpasang di versi ini. Foto tetap bisa ditanyakan ke Tanya Pilah.', 'The detection model is not installed in this build. You can still send a photo to Ask Pilah.')}</p>}
      {model === 'error' && <p className="notice notice-danger">{t('Model deteksi gagal dimuat di browser ini. Coba Chrome terbaru, atau pakai Tanya Pilah.', 'The detection model failed to load in this browser. Try the latest Chrome, or use Ask Pilah.')}</p>}
      {model === 'loading' && <p className="notice">{t('Menyiapkan model deteksi (sekali saja, sekitar 10 MB)…', 'Preparing the detection model (once only, about 10 MB)…')}</p>}

      {!live && photoUrl && ms !== null && tally.length === 0 && <p className="notice" role="status">{t('Tidak ada barang yang dikenali di foto ini. Coba lebih dekat dengan cahaya terang, atau pakai Tanya Pilah di bawah.', 'Nothing recognised in this photo. Try closer in bright light, or use Ask Pilah below.')}</p>}
      {tally.length > 0 && (
        <section className="block" aria-labelledby="h-found">
          <div className="block-head">
            <h2 id="h-found" className="block-title">{t('Terlihat di kamera', 'Seen by the camera')}</h2>
            <Button variant="primary" icon={<PlusCircle size={20} aria-hidden />} onClick={() => toSetor(tally.map((x) => x.ledger))}>{t('Isi setoran', 'Fill in deposit')}</Button>
          </div>
          <ul className="found">
            {tally.map((x) => (
              <li key={x.key} className={x.reject ? 'is-reject' : ''}>
                <span className="found-count num">{x.n}×</span>
                <span className="found-main">
                  <span className="found-name">{x.label} {x.reject && <Chip tone="danger">{t('Ditolak', 'Rejected')}</Chip>}</span>
                  <span className="found-tip">{x.tip}</span>
                </span>
                <span className="found-ledger">{x.reject ? t('Residu', 'Residue') : categoryLabel(x.ledger)}</span>
              </li>
            ))}
          </ul>
          <p className="block-help">{t('Deteksi bisa salah. Petugas tetap yang memutuskan dan menimbang.', 'Detection can be wrong. The operator still decides and weighs.')}</p>
        </section>
      )}

      <section className="block ask" aria-labelledby="h-ask">
        <div className="block-head">
          <h2 id="h-ask" className="block-title">{t('Ragu? Tanya Pilah', 'Not sure? Ask Pilah')}</h2>
          <Button variant="secondary" icon={<MessageCircleQuestion size={20} aria-hidden />} onClick={askPilah} busy={ask.busy} disabled={!frame}>{t('Tanya', 'Ask')}</Button>
        </div>
        <p className="block-help">{t('Foto dikirim ke server untuk dibaca AI, lalu dicocokkan dengan daftar jenis unit ini. Butuh internet. Jangan memotret wajah atau dokumen.', 'The photo goes to a server for an AI to read, then is matched against this unit\'s list of types. Needs internet. Do not photograph faces or documents.')}</p>
        {ask.error && <p className="notice notice-danger" role="alert">{ask.error}</p>}
        {ask.items && (ask.items.length === 0
          ? <p className="notice">{t('Tidak ada barang yang dikenali. Coba foto lebih dekat dengan cahaya terang.', 'Nothing recognised. Try a closer photo in bright light.')}</p>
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
              <Button variant="primary" icon={<PlusCircle size={20} aria-hidden />} onClick={() => toSetor(ask.items!.map((x) => x.kategori))}>{t('Isi setoran', 'Fill in deposit')}</Button>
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
    return { key: c.key, label: t(c.label, c.label_en), tip: t(c.tip, c.tip_en), ledger: c.ledger, n, reject: isReject(cls) }
  })
}

function draw(c: HTMLCanvasElement | null, frame: { w: number; h: number } | null, boxes: Box[], mirror: boolean) {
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
    // The video is flipped with CSS; flip the box, never the text, so labels stay readable.
    const x = mirror ? frame.w - b.x - b.w : b.x
    ctx.strokeRect(x, b.y, b.w, b.h)
    const c = CLASSES[b.cls]
    const label = `${c ? t(c.label, c.label_en) : b.cls} ${Math.round(b.score * 100)}%`
    const tw = ctx.measureText(label).width + 10 * unit
    const th = 22 * unit
    const ty = b.y - th < 0 ? b.y : b.y - th
    ctx.setLineDash([])
    ctx.fillStyle = col
    ctx.fillRect(x - ctx.lineWidth / 2, ty, tw, th)
    ctx.fillStyle = '#fff'
    ctx.fillText(label, x + 5 * unit, ty + 4 * unit)
  }
}
