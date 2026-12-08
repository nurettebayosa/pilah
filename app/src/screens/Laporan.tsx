import { Download, FlaskConical, Printer, RotateCcw, ShieldAlert, ShieldCheck, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { CATEGORIES, categoryLabel, SELLABLE, useApp } from '../app/context'
import type { Entry } from '../ledger/ledger'
import { db, exportLog, importLog, type ExportFile } from '../ledger/store'
import { monthly, semester, toCSV, type MonthRow } from '../report/report'
import { dateLong, dateTime, kg, monthName, percent, rupiah } from '../ui/format'
import { Button, Chip, Empty } from '../ui/ui'

const VIEWS = [
  { key: '', label: 'Bulanan' },
  { key: 'cetak', label: 'Laporan 6 bulan' },
  { key: 'buku', label: 'Buku & cadangan' },
]

export default function Laporan({ view = '' }: { view?: string }) {
  return (
    <div className="screen laporan">
      <header className="screen-head no-print">
        <h1>Laporan</h1>
        <nav className="segmented segmented-nav" aria-label="Jenis laporan">
          {VIEWS.map((v) => (
            <a key={v.key} href={`#/laporan${v.key ? `/${v.key}` : ''}`} aria-current={view === v.key ? 'page' : undefined}>{v.label}</a>
          ))}
        </nav>
      </header>
      {view === 'cetak' ? <Semester /> : view === 'buku' ? <Book /> : <Monthly />}
    </div>
  )
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unit'

function Monthly() {
  const { entries, unitName } = useApp()
  const rows = useMemo(() => monthly(entries ?? []), [entries])
  if (!rows.length) return <Empty title="Belum ada setoran">Laporan muncul setelah setoran pertama disimpan.</Empty>
  const first = rows[0], last = rows[rows.length - 1]
  const maxC = Math.max(...rows.map((r) => r.contamination), 0.01)
  const latest = Object.entries(last.by_category).sort((a, b) => b[1] - a[1])
  const maxCat = latest[0]?.[1] ?? 1
  const delta = last.contamination - first.contamination

  return (
    <>
      <section className="block" aria-labelledby="h-now">
        <h2 id="h-now" className="block-title">{monthName(last.month)}</h2>
        <dl className="figs">
          <div><dt>Diterima terpilah</dt><dd className="num">{kg(last.accepted_grams)}</dd></div>
          <div><dt>Ditolak</dt><dd className="num">{percent(last.contamination)}
            {rows.length > 1 && <span className={`figs-note ${delta <= 0 ? 'is-ok' : 'is-warn'}`}>{delta <= 0 ? 'turun' : 'naik'} {percent(Math.abs(delta)).replace('%', '')} poin sejak {monthName(first.month)}</span>}</dd></div>
          <div><dt>Dibayar ke nasabah</dt><dd className="num">{rupiah(last.paid_in)}</dd></div>
          <div><dt>Nasabah yang setor</dt><dd className="num">{last.active_members} orang · {last.deposits} setoran</dd></div>
        </dl>
      </section>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">Per bulan</h2>
          <Button variant="secondary" icon={<Download size={20} aria-hidden />}
            onClick={() => download(`pilah-${slug(unitName)}-bulanan.csv`, '﻿' + toCSV(rows, SELLABLE.map((c) => c.key)), 'text/csv;charset=utf-8')}>Unduh CSV</Button>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr>
              <th scope="col">Bulan</th><th scope="col" className="r">Setoran</th><th scope="col" className="r">Nasabah</th>
              <th scope="col" className="r">Diterima</th><th scope="col" className="r">Ditolak</th><th scope="col">Kontaminasi</th>
              <th scope="col" className="r">Masuk</th><th scope="col" className="r">Keluar</th>
            </tr></thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.month}>
                  <th scope="row">{monthName(r.month)}</th>
                  <td className="r">{r.deposits}</td><td className="r">{r.active_members}</td>
                  <td className="r">{kg(r.accepted_grams)}</td><td className="r">{kg(r.rejected_grams)}</td>
                  <td><span className="bar-cell"><span className="bar" style={{ inlineSize: `${(r.contamination / maxC) * 100}%` }} /><span className="num">{percent(r.contamination)}</span></span></td>
                  <td className="r">{rupiah(r.paid_in)}</td><td className="r">{rupiah(r.paid_out)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="block">
        <h2 className="block-title">Jenis yang diterima, {monthName(last.month)}</h2>
        <ul className="cat-bars">
          {latest.map(([k, g]) => (
            <li key={k}>
              <span className="cat-bars-label">{categoryLabel(k)}</span>
              <span className="cat-bars-track"><span className="bar bar-carbon" style={{ inlineSize: `${(g / maxCat) * 100}%` }} /></span>
              <span className="num cat-bars-value">{kg(g)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

/** Pasal 15 Permen LHK 14/2021: monitoring report to the local government at least every 6 months. */
function Semester() {
  const { entries, unitName, problems } = useApp()
  const months = useMemo(() => monthly(entries ?? []).map((r) => r.month), [entries])
  const [end, setEnd] = useState(() => months[months.length - 1] ?? new Date().toISOString().slice(0, 7))
  const rep = useMemo(() => semester(entries ?? [], unitName, end, (problems ?? []).length === 0), [entries, unitName, end, problems])
  const lastHash = entries?.length ? entries[entries.length - 1].hash : ''
  if (!months.length) return <Empty title="Belum ada data untuk dilaporkan" />
  const cats = CATEGORIES.filter((c) => !c.reject && rep.totals.by_category[c.key])

  return (
    <>
      <div className="toolbar no-print">
        <label className="toolbar-label" htmlFor="rep-end">Periode berakhir</label>
        <select id="rep-end" className="input" value={end} onChange={(e) => setEnd(e.target.value)}>
          {[...months].reverse().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
        </select>
        <Button variant="primary" icon={<Printer size={20} aria-hidden />} onClick={() => print()}>Cetak / simpan PDF</Button>
      </div>

      <article className="report-doc">
        <header className="report-head">
          <h2>Laporan pemantauan bank sampah</h2>
          <p className="report-unit">{rep.unit_name}</p>
          <p>Periode {monthName(rep.period.from)} – {monthName(rep.period.to)}</p>
          <p className="report-basis">Disusun untuk memenuhi Pasal 15 Peraturan Menteri LHK Nomor 14 Tahun 2021 tentang Pengelolaan Sampah pada Bank Sampah.</p>
        </header>

        <section>
          <h3>A. Jumlah dan jenis sampah</h3>
          <dl className="report-figs">
            <div><dt>Sampah terpilah diterima</dt><dd className="num">{kg(rep.totals.accepted_grams)}</dd></div>
            <div><dt>Ditolak (tidak terpilah)</dt><dd className="num">{kg(rep.totals.rejected_grams)}</dd></div>
            <div><dt>Tingkat kontaminasi</dt><dd className="num">{percent(rep.totals.contamination)}</dd></div>
            <div><dt>Jumlah setoran</dt><dd className="num">{rep.totals.deposits}</dd></div>
            <div><dt>Nasabah aktif</dt><dd className="num">{rep.totals.active_members}</dd></div>
            <div><dt>Nilai ke nasabah</dt><dd className="num">{rupiah(rep.totals.paid_in)}</dd></div>
          </dl>
          <table className="data report-table">
            <thead><tr><th scope="col">Jenis</th><th scope="col" className="r">Berat</th><th scope="col" className="r">Bagian</th></tr></thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.key}><th scope="row">{c.label}</th><td className="r">{kg(rep.totals.by_category[c.key])}</td>
                  <td className="r">{percent(rep.totals.by_category[c.key] / Math.max(rep.totals.accepted_grams, 1))}</td></tr>
              ))}
            </tbody>
          </table>
          <table className="data report-table">
            <thead><tr><th scope="col">Bulan</th><th scope="col" className="r">Setoran</th><th scope="col" className="r">Diterima</th><th scope="col" className="r">Ditolak</th><th scope="col" className="r">Kontaminasi</th></tr></thead>
            <tbody>
              {rep.months.map((r: MonthRow) => (
                <tr key={r.month}><th scope="row">{monthName(r.month)}</th><td className="r">{r.deposits}</td><td className="r">{kg(r.accepted_grams)}</td><td className="r">{kg(r.rejected_grams)}</td><td className="r">{percent(r.contamination)}</td></tr>
              ))}
            </tbody>
          </table>
          {rep.contamination_first !== null && rep.contamination_last !== null && rep.months.length > 1 && (
            <p className="report-note">Kontaminasi {rep.contamination_last <= rep.contamination_first ? 'turun' : 'naik'} dari {percent(rep.contamination_first)} ({monthName(rep.months[0].month)}) menjadi {percent(rep.contamination_last)} ({monthName(rep.months[rep.months.length - 1].month)}).</p>
          )}
        </section>

        {[['B. Sarana dan prasarana', 'Kondisi tempat penimbangan, timbangan, gudang, dan alat angkut.'],
          ['C. Kondisi lingkungan sekitar', 'Kebersihan sekitar unit, keluhan warga, sampah yang tercecer.'],
          ['D. Tata kelola', 'Pengurus, jadwal buka, kerja sama dengan pengepul atau bank sampah induk.']].map(([h, help]) => (
          <section key={h} className="report-fill">
            <h3>{h}</h3>
            <p className="report-help no-print">{help} Diisi pengelola.</p>
            <div className="report-lines" aria-label={`${h}, diisi tangan`} />
          </section>
        ))}

        <section className="report-proof">
          <h3>Keabsahan data</h3>
          <p>
            Angka di bagian A dihitung langsung dari {rep.entries_count} catatan buku tabungan dalam periode ini. Setiap catatan terkunci dengan sidik
            (hash SHA-256) catatan sebelumnya. Pemeriksaan rantai saat laporan dibuat: <strong>{rep.chain_ok ? 'utuh, tidak ada catatan yang diubah' : 'ADA catatan yang berubah, lihat menu Buku'}</strong>.
          </p>
          <p className="mono report-hash">Sidik terakhir {lastHash.slice(0, 16)} · dibuat {dateTime(rep.generated_at)}</p>
        </section>

        <footer className="report-sign">
          <div><p>Pengelola bank sampah</p><span className="sign-line" /><p className="sign-name">Nama dan tanda tangan</p></div>
          <div><p>Mengetahui,</p><span className="sign-line" /><p className="sign-name">Lurah / Dinas Lingkungan Hidup</p></div>
        </footer>
      </article>
    </>
  )
}

function Book() {
  const { entries, problems, unitName, isDemo } = useApp()
  const [msg, setMsg] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null)
  const [tampered, setTampered] = useState<Entry | null>(() => {
    try { return JSON.parse(sessionStorage.getItem('pilah:tamper') ?? 'null') } catch { return null }
  })
  const file = useRef<HTMLInputElement>(null)
  const devices = useMemo(() => {
    const m = new Map<string, { n: number; first: string; last: string; tip: string }>()
    for (const e of entries ?? []) {
      const d = m.get(e.device_id) ?? { n: 0, first: e.ts, last: e.ts, tip: '' }
      d.n++; if (e.ts < d.first) d.first = e.ts; if (e.ts >= d.last) { d.last = e.ts; d.tip = e.hash }
      m.set(e.device_id, d)
    }
    return [...m.entries()]
  }, [entries])

  const doExport = async () => {
    const f = await exportLog()
    download(`pilah-${slug(unitName)}-${f.exported_at.slice(0, 10)}.json`, JSON.stringify(f), 'application/json')
    setMsg({ tone: 'ok', text: `${f.entries.length} catatan disimpan ke file. Simpan di Google Drive atau kirim ke HP pengurus lain.` })
  }
  const doImport = async (fl: File) => {
    try {
      const r = await importLog(JSON.parse(await fl.text()) as ExportFile)
      if (r.problems.length) setMsg({ tone: 'danger', text: `File ditolak: ${r.problems.length} catatan di file itu tidak cocok dengan sidiknya.` })
      else setMsg({ tone: r.conflicts.length ? 'danger' : 'ok', text: `${r.added} catatan baru digabung.${r.conflicts.length ? ` ${r.conflicts.length} catatan bentrok dan tidak ditimpa.` : ' Tidak ada yang bentrok.'}` })
    } catch (e) { setMsg({ tone: 'danger', text: (e as Error).message }) }
  }

  // Demo only: change one stored deposit behind the app's back, to show the chain catching it.
  const tamper = async () => {
    const deposits = (entries ?? []).filter((e) => e.payload.type === 'deposit' && e.payload.lines.length)
    const target = deposits[Math.floor(deposits.length / 3)]
    if (!target || target.payload.type !== 'deposit') return
    sessionStorage.setItem('pilah:tamper', JSON.stringify(target)); setTampered(target)
    const lines = target.payload.lines.map((l, i) => (i === 0 ? { ...l, grams: l.grams + 5000 } : l))
    await db.entries.put({ ...target, payload: { ...target.payload, lines } })
  }
  const restore = async () => {
    if (!tampered) return
    await db.entries.put(tampered); sessionStorage.removeItem('pilah:tamper'); setTampered(null)
  }

  const ok = problems !== undefined && problems.length === 0
  return (
    <>
      <section className={`verdict ${problems === undefined ? '' : ok ? 'verdict-ok' : 'verdict-bad'}`} aria-live="polite">
        {ok ? <ShieldCheck size={32} aria-hidden /> : <ShieldAlert size={32} aria-hidden />}
        <div>
          <h2>{problems === undefined ? 'Memeriksa…' : ok ? 'Buku utuh' : `${problems.length} catatan tidak cocok`}</h2>
          <p>{ok
            ? `${entries?.length ?? 0} catatan dari ${devices.length} HP diperiksa ulang barusan. Tidak ada yang diubah, dihapus, atau disisipkan.`
            : 'Ada catatan yang isinya tidak lagi cocok dengan sidiknya. Artinya data diubah di luar aplikasi. Catatan lain tetap aman.'}</p>
        </div>
      </section>

      {!ok && problems && problems.length > 0 && (
        <ul className="problems">
          {problems.slice(0, 20).map((p) => (
            <li key={p.id + p.problem}><span className="mono">{p.device_id} · No. {String(p.seq).padStart(6, '0')}</span> {p.problem === 'content does not match its hash (edited)' ? 'isi diubah setelah dicatat' : p.problem === 'link to previous entry is broken' ? 'sambungan ke catatan sebelumnya putus' : 'ada catatan hilang atau ganda'}</li>
          ))}
        </ul>
      )}

      {isDemo && (
        <section className="block demo-lab">
          <div className="block-head">
            <h2 className="block-title"><FlaskConical size={20} aria-hidden /> Uji coba: ubah satu catatan diam-diam</h2>
            <Chip tone="warn">Hanya di data demo</Chip>
          </div>
          <p className="block-help">Tombol ini menambah 5 kg ke satu nota lama langsung di penyimpanan HP, melewati aplikasi, seperti orang yang mencoba mengubah data. Lihat lencana di atas berubah merah.</p>
          {tampered
            ? <Button variant="secondary" icon={<RotateCcw size={20} aria-hidden />} onClick={restore}>Kembalikan catatan asli</Button>
            : <Button variant="danger" icon={<FlaskConical size={20} aria-hidden />} onClick={tamper}>Ubah satu nota</Button>}
        </section>
      )}

      <section className="block">
        <h2 className="block-title">HP yang mencatat</h2>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th scope="col">HP</th><th scope="col" className="r">Catatan</th><th scope="col">Sejak</th><th scope="col">Terakhir</th><th scope="col">Sidik ujung</th></tr></thead>
            <tbody>{devices.map(([d, v]) => (
              <tr key={d}><th scope="row" className="mono">{d}</th><td className="r">{v.n}</td><td>{dateLong(v.first)}</td><td>{dateTime(v.last)}</td><td className="mono">{v.tip.slice(0, 12)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="block">
        <h2 className="block-title">Cadangan dan gabung HP</h2>
        <p className="block-help">Simpan buku ke satu file untuk cadangan, atau gabungkan catatan dari HP pengurus lain. Menggabung file yang sama dua kali tidak menggandakan apa pun.</p>
        <div className="row-actions">
          <Button variant="primary" icon={<Download size={20} aria-hidden />} onClick={doExport}>Simpan ke file</Button>
          <Button variant="secondary" icon={<Upload size={20} aria-hidden />} onClick={() => file.current?.click()}>Gabung dari file</Button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = '' }} />
        </div>
        {msg && <p className={`notice notice-${msg.tone}`} role="status">{msg.text}</p>}
      </section>
    </>
  )
}
