import { FlaskConical } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useApp } from '../app/context'
import { t } from '../i18n'
import { verify } from '../ledger/ledger'
import { fingerprint } from '../ledger/sign'
import { deviceKeys } from '../ledger/store'
import { Benchmark } from './Benchmark'

/** Written by tools/evaluate.py next to the exported model. Missing until the detector ships. */
interface ModelCard {
  model: string
  classes: number
  train_images: number
  test_images: number
  map50: number
  map50_95: number
  size_mb: number
  /** Set when the shipped file is quantized: the float model's test mAP@50, for comparison. */
  map50_fp32?: number | null
  per_class: { key: string; label_en: string; label_id: string; ap50: number; instances: number }[]
  latency_ms?: { device: string; ms: number }[]
  confusions?: { key: string; label_en: string; label_id: string; found: number; missed: number; mistaken_for: { label_en: string; label_id: string; share: number } | null }[]
}

function useLiveCheck() {
  const { entries } = useApp()
  const [ms, setMs] = useState<number>()
  useEffect(() => {
    if (!entries?.length) return
    let alive = true
    const t0 = performance.now()
    verify(entries).then(() => alive && setMs(performance.now() - t0))
    return () => { alive = false }
  }, [entries])
  return ms
}

function useDevice() {
  const { entries, deviceId } = useApp()
  const [info, setInfo] = useState<{ keys: [string, string][]; persisted?: boolean; usedMb?: number; offline: boolean }>({ keys: [], offline: false })
  useEffect(() => {
    let alive = true
    ;(async () => {
      const [keys, persisted, est] = await Promise.all([
        Promise.all([...deviceKeys(entries ?? []).entries()].map(async ([d, pub]) => [d, await fingerprint(pub)] as [string, string])),
        navigator.storage?.persisted?.(),
        navigator.storage?.estimate?.(),
      ])
      if (alive) setInfo({ keys, persisted, usedMb: est?.usage !== undefined ? est.usage / 1e6 : undefined, offline: !!navigator.serviceWorker?.controller })
    })()
    return () => { alive = false }
  }, [entries, deviceId])
  return info
}

function useModelCard() {
  const [card, setCard] = useState<ModelCard | null | undefined>()
  useEffect(() => {
    fetch('/models/pilah-yolo11n.json').then((r) => (r.ok ? r.json() : null)).then(setCard, () => setCard(null))
  }, [])
  return card
}

const num = (n: number, d = 0) => n.toLocaleString(t('id-ID', 'en-GB'), { maximumFractionDigits: d, minimumFractionDigits: d })

export default function CaraKerja() {
  const { entries, isDemo, problems, deviceId } = useApp()
  const ms = useLiveCheck()
  const dev = useDevice()
  const card = useModelCard()
  const phones = new Set((entries ?? []).map((e) => e.device_id)).size
  const yes = t('ya', 'yes'), no = t('belum', 'not yet')

  return (
    <div className="screen cara">
      <header className="screen-head">
        <h1>{t('Cara kerja Pilah', 'How Pilah works')}</h1>
        <p className="screen-sub">{t('Apa yang menjaga buku tetap jujur, diukur langsung di HP ini.', 'What keeps the book honest, measured on this phone right now.')}</p>
      </header>

      <section className="block" aria-labelledby="h-here">
        <h2 id="h-here" className="block-title">{t('Di HP ini', 'On this phone')}</h2>
        <dl className="figs">
          <div><dt>{t('Catatan di buku', 'Records in the book')}</dt><dd className="num">{num(entries?.length ?? 0)}{phones > 1 && <span className="figs-note">{t(`dari ${phones} HP`, `from ${phones} phones`)}</span>}</dd></div>
          <div><dt>{t('Diperiksa ulang barusan', 'Re-checked just now')}</dt>
            <dd className="num">{!entries?.length ? '–' : ms === undefined ? '…' : `${num(ms)} ms`}
              {!!entries?.length && problems !== undefined && <span className={`figs-note ${problems.length ? 'is-warn' : 'is-ok'}`}>{problems.length ? t(`${problems.length} catatan bermasalah`, `${problems.length} failing`) : t('semua lolos', 'all pass')}</span>}</dd></div>
          <div><dt>{t('Kunci tanda tangan di buku', 'Signing keys in the book')}</dt>
            <dd className="num">{dev.keys.length ? dev.keys.map(([d, fp]) => <span key={d} className="cara-key"><span className="mono">{fp}</span><span className="figs-note">{d === deviceId ? t('HP ini', 'this phone') : d}</span></span>) : '–'}</dd></div>
          <div><dt>{t('Bisa dibuka tanpa internet', 'Opens with no internet')}</dt><dd className="num">{dev.offline ? yes : no}</dd></div>
          <div><dt>{t('Aman dari pembersihan otomatis', 'Safe from automatic clean-up')}</dt><dd className="num">{dev.persisted === undefined ? '–' : dev.persisted ? yes : no}</dd></div>
          {dev.usedMb !== undefined && <div><dt>{t('Tempat terpakai', 'Space used')}</dt><dd className="num">{num(dev.usedMb, 1)} MB</dd></div>}
        </dl>
      </section>

      <section className="block" aria-labelledby="h-layers">
        <h2 id="h-layers" className="block-title">{t('Tiga lapis pengaman', 'Three layers of protection')}</h2>
        <ol className="cara-layers">
          <li>
            <h3>{t('Rantai sidik', 'A hash chain')}</h3>
            <p>{t('Setiap catatan menyimpan sidik SHA-256 dari isinya dan dari catatan sebelumnya. Ubah satu angka, dan sidiknya tidak cocok lagi. Catatan tidak pernah diedit atau dihapus; salah ketik dibetulkan dengan catatan koreksi baru.',
              'Every record stores a SHA-256 hash of its content and of the record before it. Change one number and the hash stops matching. Records are never edited or deleted; a typo is fixed with a new correction record.')}</p>
          </li>
          <li>
            <h3>{t('Tanda tangan HP', 'A signature from the phone')}</h3>
            <p>{t('Setiap HP membuat kunci ECDSA P-256 yang tidak bisa disalin keluar dari browser, lalu menandatangani setiap catatan. Orang yang mengubah file cadangan di komputer bisa menghitung ulang semua sidik, tetapi tidak bisa membuat tanda tangannya.',
              'Each phone makes an ECDSA P-256 key that cannot be copied out of the browser and signs every record with it. Someone editing a backup file on a computer can recompute every hash, but cannot make the signatures.')}</p>
          </li>
          <li>
            <h3>{t('Nota di tangan nasabah', 'A receipt in the member’s hand')}</h3>
            <p>{t('Setiap setoran menghasilkan nota bertanda tangan dengan kode QR. Siapa pun bisa memeriksanya tanpa internet. Kalau buku di HP unit nanti berbeda dari nota itu, pemeriksaan di HP unit langsung menunjukkannya.',
              'Every deposit produces a signed receipt with a QR code that anyone can check without internet. If the unit’s book later differs from that receipt, checking it on the unit’s phone shows it at once.')}</p>
          </li>
        </ol>
        {isDemo && <a className="link-inline cara-lab" href="#/laporan/buku"><FlaskConical size={18} aria-hidden /> {t('Coba palsukan satu nota di data demo', 'Try forging a receipt in the demo data')}</a>}
      </section>

      <section className="block" aria-labelledby="h-limits">
        <h2 id="h-limits" className="block-title">{t('Yang tidak bisa dicegah', 'What it cannot prevent')}</h2>
        <ul className="cek-list">
          <li>{t('Berat yang salah ditulis di timbangan. Pilah mencatat apa yang diketik; nota membuat nasabah bisa melihat beratnya hari itu juga.', 'A wrong weight typed at the scale. Pilah records what it is told; the receipt lets the member see the weight the same day.')}</li>
          <li>{t('Orang yang memegang HP unit yang terbuka dan menyuruh HP itu menandatangani ulang. Buku saja tidak bisa membedakannya; nota nasabah dan cadangan di HP pengurus lain bisa.', 'Someone holding the unlocked unit phone who makes it re-sign a rewrite. The book alone cannot tell; members’ receipts and backups on other committee phones can.')}</li>
          <li>{t('HP hilang tanpa cadangan. Pilah mengingatkan cadangan setelah seminggu.', 'A lost phone with no backup. Pilah asks for a backup after a week.')}</li>
        </ul>
      </section>

      <section className="block" aria-labelledby="h-model">
        <h2 id="h-model" className="block-title">{t('Model kamera', 'The camera model')}</h2>
        {card === undefined ? <p className="block-help">…</p>
          : card === null
            ? <p className="block-help">{t('Model deteksi sedang dilatih dan belum ada di versi ini. Angka uji (AP per jenis, ukuran, kecepatan di HP murah) muncul di sini begitu model dipasang.',
                'The detector is still training and is not in this build. Test numbers (AP per class, size, speed on a cheap phone) appear here once it ships.')}</p>
            : <><ModelCardView card={card} /><Benchmark /></>}
      </section>
    </div>
  )
}

function ModelCardView({ card }: { card: ModelCard }) {
  const pc = [...card.per_class].sort((a, b) => b.ap50 - a.ap50)
  return (
    <>
      <p className="block-help">{t(`${card.model}, ${card.classes} jenis sampah, dilatih dengan ${num(card.train_images)} foto TACO dan diuji dengan ${num(card.test_images)} foto yang tidak pernah dilihatnya.`,
        `${card.model}, ${card.classes} waste classes, trained on ${num(card.train_images)} TACO photos and tested on ${num(card.test_images)} it never saw.`)}</p>
      <dl className="figs">
        <div><dt>mAP@50</dt><dd className="num">{num(card.map50 * 100, 1)}%{card.map50_fp32 != null && <span className="figs-note figs-note-plain">{t(`versi float ${num(card.map50_fp32 * 100, 1)}%`, `float version ${num(card.map50_fp32 * 100, 1)}%`)}</span>}</dd></div>
        <div><dt>mAP@50–95</dt><dd className="num">{num(card.map50_95 * 100, 1)}%</dd></div>
        <div><dt>{t('Ukuran model', 'Model size')}</dt><dd className="num">{num(card.size_mb, 1)} MB</dd></div>
        {card.latency_ms?.map((l) => <div key={l.device}><dt>{t('Waktu per gambar', 'Time per frame')}, {l.device}</dt><dd className="num">{num(l.ms)} ms</dd></div>)}
      </dl>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('Tabel, bisa digeser', 'Table, scrolls sideways')}>
        <table className="data">
          <thead><tr><th scope="col">{t('Jenis', 'Class')}</th><th scope="col" className="r">AP@50</th><th scope="col" className="r">{t('Contoh uji', 'Test boxes')}</th></tr></thead>
          <tbody>{pc.map((c) => <tr key={c.key}><th scope="row">{t(c.label_id, c.label_en)}</th><td className="r">{num(c.ap50 * 100, 1)}%</td><td className="r">{num(c.instances)}</td></tr>)}</tbody>
        </table>
      </div>
      {!!card.confusions?.length && <>
        <h3 className="cara-sub">{t('Paling sering salah', 'Where it goes wrong most')}</h3>
        <ul className="cek-list">
          {[...card.confusions].sort((a, b) => a.found - b.found).slice(0, 5).map((c) => (
            <li key={c.key}><strong>{t(c.label_id, c.label_en)}</strong>: {t(`ditemukan ${pct(c.found)}, terlewat ${pct(c.missed)}`, `found ${pct(c.found)}, missed ${pct(c.missed)}`)}
              {c.mistaken_for && t(`, dikira ${c.mistaken_for.label_id} ${pct(c.mistaken_for.share)}`, `, taken for ${c.mistaken_for.label_en} ${pct(c.mistaken_for.share)}`)}</li>
          ))}
        </ul>
        <p className="block-help">{t('Karena itu Pilah tidak pernah mengisi berat sendiri: deteksi hanya menyarankan jenis, petugas yang memutuskan dan menimbang.', 'That is why Pilah never fills in a weight on its own: detection only suggests a type; the operator decides and weighs.')}</p>
      </>}
      <h3 className="cara-sub">{t('Kredit dan lisensi', 'Credits and licences')}</h3>
      <ul className="cek-list">
        <li>{t('Detektor: YOLO11n dari Ultralytics (AGPL-3.0), dilatih ulang dengan dataset ', 'Detector: YOLO11n by Ultralytics (AGPL-3.0), fine-tuned on the ')}<a href="http://tacodataset.org" target="_blank" rel="noopener noreferrer">TACO</a>{t(' (Proença & Simões, anotasi CC BY 4.0).', ' dataset (Proença & Simões, annotations CC BY 4.0).')}</li>
        <li>{t('Kode sumber Pilah (AGPL-3.0): ', 'Pilah source code (AGPL-3.0): ')}<a href="https://github.com/nurettebayosa/pilah" target="_blank" rel="noopener noreferrer">github.com/nurettebayosa/pilah</a></li>
      </ul>
    </>
  )
}

const pct = (x: number) => `${Math.round(x * 100)}%`
