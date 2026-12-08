import { Download, FlaskConical, Printer, RotateCcw, ShieldAlert, ShieldCheck, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CATEGORIES, categoryLabel, SELLABLE, useApp } from '../app/context'
import { hashEntry, type ChainProblem, type Entry } from '../ledger/ledger'
import { db, deviceKeys, importLog, type ExportFile } from '../ledger/store'
import { saveBackup } from '../ledger/backup'
import { fingerprint } from '../ledger/sign'
import { monthly, semester, toCSV, type MonthRow } from '../report/report'
import { dateLong, dateTime, kg, monthName, percent, rupiah } from '../ui/format'
import { Button, Chip, Empty } from '../ui/ui'
import { usePin } from '../ui/PinGate'
import { getLang, setLang, t } from '../i18n'

const VIEWS = () => [
  { key: '', label: t('Bulanan', 'Monthly') },
  { key: 'cetak', label: t('6 bulan', '6-month') },
  { key: 'buku', label: t('Buku & cadangan', 'Ledger & backup') },
]

export default function Laporan({ view = '' }: { view?: string }) {
  return (
    <div className="screen laporan">
      <header className="screen-head no-print">
        <h1>{t('Laporan', 'Reports')}</h1>
        <nav className="segmented segmented-nav" aria-label={t('Jenis laporan', 'Report type')}>
          {VIEWS().map((v) => (
            <a key={v.key} href={`#/laporan${v.key ? `/${v.key}` : ''}`} aria-current={view === v.key ? 'page' : undefined}>{v.label}</a>
          ))}
        </nav>
      </header>
      {view === 'cetak' ? <Semester /> : view === 'buku' ? <Book /> : <Monthly />}
    </div>
  )
}

const problemText = (p: string) =>
  p === 'content does not match its hash (edited)' ? t('isi diubah setelah dicatat', 'content edited after it was recorded')
  : p === 'link to previous entry is broken' ? t('sambungan ke catatan sebelumnya putus', 'link to the previous record is broken')
  : p === 'signature does not match' ? t('tanda tangan HP tidak cocok', 'the phone’s signature does not match')
  : p === 'entry is not signed' ? t('catatan tanpa tanda tangan', 'record is not signed')
  : p === 'chain does not start with a signing key' ? t('buku HP ini tidak diawali kunci tanda tangan', 'this phone’s chain does not start with a signing key')
  : t('ada catatan hilang atau ganda', 'a record is missing or duplicated')

const no = (seq: number) => String(seq).padStart(6, '0')
/** Consecutive records on one phone with the same problem, as one line: a rewrite from No. 77 onwards reads as one finding, not 105. */
function problemRuns(problems: ChainProblem[]) {
  const runs: { device_id: string; problem: string; from: number; to: number }[] = []
  const sorted = [...problems].sort((a, b) => a.device_id.localeCompare(b.device_id) || a.seq - b.seq)
  for (const p of sorted) {
    const last = runs.find((r) => r.device_id === p.device_id && r.problem === p.problem && r.to === p.seq - 1)
    if (last) last.to = p.seq
    else runs.push({ device_id: p.device_id, problem: p.problem, from: p.seq, to: p.seq })
  }
  return runs.sort((a, b) => a.device_id.localeCompare(b.device_id) || a.from - b.from)
}

/** Short fingerprints of every phone key registered in the ledger, for people to compare by eye. */
function useFingerprints(entries: Entry[] | undefined) {
  const [fps, setFps] = useState<Record<string, string>>({})
  useEffect(() => {
    let alive = true
    const keys = [...deviceKeys(entries ?? []).entries()]
    Promise.all(keys.map(async ([d, k]) => [d, await fingerprint(k)] as const)).then((r) => alive && setFps(Object.fromEntries(r)))
    return () => { alive = false }
  }, [entries])
  return fps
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
  if (!rows.length) return <Empty title={t('Belum ada setoran', 'No deposits yet')}>{t('Laporan muncul setelah setoran pertama disimpan.', 'Reports appear after the first deposit is saved.')}</Empty>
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
          <div><dt>{t('Diterima terpilah', 'Sorted waste accepted')}</dt><dd className="num">{kg(last.accepted_grams)}</dd></div>
          <div><dt>{t('Ditolak', 'Rejected')}</dt><dd className="num">{percent(last.contamination)}
            {rows.length > 1 && <span className={`figs-note ${delta <= 0 ? 'is-ok' : 'is-warn'}`}>{t(`${delta <= 0 ? 'turun' : 'naik'} ${percent(Math.abs(delta)).replace('%', '')} poin sejak ${monthName(first.month)}`, `${delta <= 0 ? 'down' : 'up'} ${percent(Math.abs(delta)).replace('%', '')} points since ${monthName(first.month)}`)}</span>}</dd></div>
          <div><dt>{t('Dibayar ke nasabah', 'Paid to members')}</dt><dd className="num">{rupiah(last.paid_in)}</dd></div>
          <div><dt>{t('Nasabah yang setor', 'Members who deposited')}</dt><dd className="num">{last.active_members} {t('orang', 'people')} · {last.deposits} {t('setoran', 'deposits')}</dd></div>
        </dl>
      </section>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">{t('Per bulan', 'By month')}</h2>
          <Button variant="secondary" icon={<Download size={20} aria-hidden />}
            onClick={() => download(`pilah-${slug(unitName)}-${t('bulanan', 'monthly')}.csv`, '﻿' + toCSV(rows, SELLABLE.map((c) => c.key)), 'text/csv;charset=utf-8')}>{t('Unduh CSV', 'Download CSV')}</Button>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('Tabel, bisa digeser', 'Table, scrolls sideways')}>
          <table className="data">
            <thead><tr>
              <th scope="col">{t('Bulan', 'Month')}</th><th scope="col" className="r">{t('Setoran', 'Deposits')}</th><th scope="col" className="r">{t('Nasabah', 'Members')}</th>
              <th scope="col" className="r">{t('Diterima', 'Accepted')}</th><th scope="col" className="r">{t('Ditolak', 'Rejected')}</th><th scope="col">{t('Kontaminasi', 'Contamination')}</th>
              <th scope="col" className="r">{t('Masuk', 'Paid in')}</th><th scope="col" className="r">{t('Keluar', 'Paid out')}</th>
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
        <h2 className="block-title">{t('Jenis yang diterima', 'Types accepted')}, {monthName(last.month)}</h2>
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
  const fps = useFingerprints(entries)
  if (!months.length) return <Empty title={t('Belum ada data untuk dilaporkan', 'Nothing to report yet')} />
  const cats = CATEGORIES.filter((c) => !c.reject && rep.totals.by_category[c.key])

  return (
    <>
      <div className="toolbar no-print">
        <label className="toolbar-label" htmlFor="rep-end">{t('Periode berakhir', 'Period ending')}</label>
        <select id="rep-end" className="input" value={end} onChange={(e) => setEnd(e.target.value)}>
          {[...months].reverse().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
        </select>
        <Button variant="primary" icon={<Printer size={20} aria-hidden />} onClick={() => print()}>{t('Cetak / simpan PDF', 'Print / save PDF')}</Button>
      </div>
      {getLang() === 'en' && (
        <p className="notice no-print">This is an English preview. The copy handed to the local government must be in Bahasa Indonesia.{' '}
          <button type="button" className="link-inline" onClick={() => setLang('id')}>Switch to Bahasa Indonesia</button> before printing it.</p>
      )}

      <article className="report-doc">
        <header className="report-head">
          <h2>{t('Laporan pemantauan bank sampah', 'Waste bank monitoring report')}</h2>
          <p className="report-unit">{rep.unit_name}</p>
          <p>{t('Periode', 'Period')} {monthName(rep.period.from)} – {monthName(rep.period.to)}</p>
          <p className="report-basis">{t('Disusun untuk memenuhi Pasal 15 Peraturan Menteri LHK Nomor 14 Tahun 2021 tentang Pengelolaan Sampah pada Bank Sampah.', 'Prepared under Article 15 of Indonesian Minister of Environment and Forestry Regulation No. 14 of 2021 on Waste Management at Waste Banks.')}</p>
        </header>

        <section>
          <h3>{t('A. Jumlah dan jenis sampah', 'A. Amount and type of waste')}</h3>
          <dl className="report-figs">
            <div><dt>{t('Sampah terpilah diterima', 'Sorted waste accepted')}</dt><dd className="num">{kg(rep.totals.accepted_grams)}</dd></div>
            <div><dt>{t('Ditolak (tidak terpilah)', 'Rejected (not sorted)')}</dt><dd className="num">{kg(rep.totals.rejected_grams)}</dd></div>
            <div><dt>{t('Tingkat kontaminasi', 'Contamination rate')}</dt><dd className="num">{percent(rep.totals.contamination)}</dd></div>
            <div><dt>{t('Jumlah setoran', 'Deposits')}</dt><dd className="num">{rep.totals.deposits}</dd></div>
            <div><dt>{t('Nasabah aktif', 'Active members')}</dt><dd className="num">{rep.totals.active_members}</dd></div>
            <div><dt>{t('Nilai ke nasabah', 'Value paid to members')}</dt><dd className="num">{rupiah(rep.totals.paid_in)}</dd></div>
          </dl>
          <table className="data report-table">
            <thead><tr><th scope="col">{t('Jenis', 'Type')}</th><th scope="col" className="r">{t('Berat', 'Weight')}</th><th scope="col" className="r">{t('Bagian', 'Share')}</th></tr></thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.key}><th scope="row">{categoryLabel(c.key)}</th><td className="r">{kg(rep.totals.by_category[c.key])}</td>
                  <td className="r">{percent(rep.totals.by_category[c.key] / Math.max(rep.totals.accepted_grams, 1))}</td></tr>
              ))}
            </tbody>
          </table>
          <table className="data report-table">
            <thead><tr><th scope="col">{t('Bulan', 'Month')}</th><th scope="col" className="r">{t('Setoran', 'Deposits')}</th><th scope="col" className="r">{t('Diterima', 'Accepted')}</th><th scope="col" className="r">{t('Ditolak', 'Rejected')}</th><th scope="col" className="r">{t('Kontaminasi', 'Contamination')}</th></tr></thead>
            <tbody>
              {rep.months.map((r: MonthRow) => (
                <tr key={r.month}><th scope="row">{monthName(r.month)}</th><td className="r">{r.deposits}</td><td className="r">{kg(r.accepted_grams)}</td><td className="r">{kg(r.rejected_grams)}</td><td className="r">{percent(r.contamination)}</td></tr>
              ))}
            </tbody>
          </table>
          {rep.contamination_first !== null && rep.contamination_last !== null && rep.months.length > 1 && (
            <p className="report-note">{t(`Kontaminasi ${rep.contamination_last <= rep.contamination_first ? 'turun' : 'naik'} dari ${percent(rep.contamination_first)} (${monthName(rep.months[0].month)}) menjadi ${percent(rep.contamination_last)} (${monthName(rep.months[rep.months.length - 1].month)}).`,
              `Contamination ${rep.contamination_last <= rep.contamination_first ? 'fell' : 'rose'} from ${percent(rep.contamination_first)} (${monthName(rep.months[0].month)}) to ${percent(rep.contamination_last)} (${monthName(rep.months[rep.months.length - 1].month)}).`)}</p>
          )}
        </section>

        {[[t('B. Sarana dan prasarana', 'B. Facilities'), t('Kondisi tempat penimbangan, timbangan, gudang, dan alat angkut.', 'State of the weighing area, scales, storage and transport.')],
          [t('C. Kondisi lingkungan sekitar', 'C. Surroundings'), t('Kebersihan sekitar unit, keluhan warga, sampah yang tercecer.', 'Cleanliness around the unit, complaints from residents, spilled waste.')],
          [t('D. Tata kelola', 'D. Governance'), t('Pengurus, jadwal buka, kerja sama dengan pengepul atau bank sampah induk.', 'Committee, opening hours, agreements with collectors or the parent waste bank.')]].map(([h, help]) => (
          <section key={h} className="report-fill">
            <h3>{h}</h3>
            <p className="report-help no-print">{help} {t('Diisi pengelola.', 'Filled in by the manager.')}</p>
            <div className="report-lines" aria-label={`${h}, ${t('diisi tangan', 'filled in by hand')}`} />
          </section>
        ))}

        <section className="report-proof">
          <h3>{t('Keabsahan data', 'Data integrity')}</h3>
          <p>
            {t(`Angka di bagian A dihitung langsung dari ${rep.entries_count} catatan buku tabungan dalam periode ini. Setiap catatan terkunci dengan sidik (hash SHA-256) catatan sebelumnya. Pemeriksaan rantai saat laporan dibuat: `,
              `The figures in section A are computed directly from the ${rep.entries_count} passbook records in this period. Each record is locked to the SHA-256 hash of the one before it. Chain check when this report was made: `)}
            <strong>{rep.chain_ok ? t('utuh, tidak ada catatan yang diubah', 'intact, no record was changed') : t('ADA catatan yang berubah, lihat menu Buku', 'SOME records were changed, see the Ledger view')}</strong>.
          </p>
          <p className="mono report-hash">{t('Sidik terakhir', 'Last hash')} {lastHash.slice(0, 16)} · {t('dibuat', 'made')} {dateTime(rep.generated_at)}</p>
          {Object.keys(fps).length > 0 && (
            <p>{t('Kunci tanda tangan HP pencatat (cocokkan dengan kunci di nota nasabah):', 'Signing keys of the recording phones (compare with the key on members’ receipts):')}{' '}
              {Object.entries(fps).map(([d, f], i) => <span key={d}>{i > 0 && ', '}<span className="mono">{d} {f}</span></span>)}</p>
          )}
        </section>

        <footer className="report-sign">
          <div><p>{t('Pengelola bank sampah', 'Waste bank manager')}</p><span className="sign-line" /><p className="sign-name">{t('Nama dan tanda tangan', 'Name and signature')}</p></div>
          <div><p>{t('Mengetahui,', 'Acknowledged by,')}</p><span className="sign-line" /><p className="sign-name">{t('Lurah / Dinas Lingkungan Hidup', 'Village head / Environment Agency')}</p></div>
        </footer>
      </article>
    </>
  )
}

function Book() {
  const { entries, problems, unitName, isDemo } = useApp()
  const [msg, setMsg] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null)
  // The original records a lab attack replaced, kept for this tab only so "restore" can put them back.
  const [tampered, setTampered] = useState<Entry[] | null>(() => {
    try { const v = JSON.parse(sessionStorage.getItem('pilah:tamper') ?? 'null'); return v ? [v].flat() : null } catch { return null }
  })
  const [attack, setAttack] = useState<'edit' | 'rehash' | null>(() => (sessionStorage.getItem('pilah:attack') as 'edit' | 'rehash' | null))
  const file = useRef<HTMLInputElement>(null)
  const fps = useFingerprints(entries)
  const askPin = usePin()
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
    const f = await saveBackup(unitName)
    setMsg({ tone: 'ok', text: t(`${f.entries.length} catatan disimpan ke file. Simpan di Google Drive atau kirim ke HP pengurus lain.`, `${f.entries.length} records saved to a file. Keep it in Google Drive or send it to another committee member's phone.`) })
  }
  const doImport = async (fl: File) => {
    if (!(await askPin())) return
    try {
      const r = await importLog(JSON.parse(await fl.text()) as ExportFile)
      if (r.problems.length) setMsg({ tone: 'danger', text: t(`File ditolak: ${r.problems.length} catatan di file itu tidak cocok dengan sidiknya.`, `File refused: ${r.problems.length} records in it do not match their hashes.`) })
      else setMsg({ tone: r.conflicts.length ? 'danger' : 'ok', text: t(`${r.added} catatan baru digabung.${r.conflicts.length ? ` ${r.conflicts.length} catatan bentrok dan tidak ditimpa.` : ' Tidak ada yang bentrok.'}`, `${r.added} new records merged.${r.conflicts.length ? ` ${r.conflicts.length} records conflicted and were not overwritten.` : ' No conflicts.'}`) })
    } catch (e) { setMsg({ tone: 'danger', text: (e as Error).message }) }
  }

  /**
   * Demo only: change one stored deposit behind the app's back, to show what catches it.
   * 'edit' only changes the weight, so the hash gives it away. 'rehash' also recomputes the hash and link of
   * that record and every later one on the same phone, the way someone editing a backup file on a computer
   * would, so the chain looks whole and only the signatures (made with a key that never left the phone) object.
   */
  const tamper = async (kind: 'edit' | 'rehash') => {
    const deposits = (entries ?? []).filter((e) => e.payload.type === 'deposit' && e.payload.lines.length)
    const target = deposits[Math.floor(deposits.length / 3)]
    if (!target || target.payload.type !== 'deposit') return
    const lines = target.payload.lines.map((l, i) => (i === 0 ? { ...l, grams: l.grams + 5000 } : l))
    const changed: Entry = { ...target, payload: { ...target.payload, lines } }
    let originals = [target], replaced = [changed]
    if (kind === 'rehash') {
      originals = (entries ?? []).filter((e) => e.device_id === target.device_id && e.seq >= target.seq).sort((a, b) => a.seq - b.seq)
      replaced = []
      let prev = target.prev_hash
      for (const e of originals) {
        const next = { ...(e.id === target.id ? changed : e), prev_hash: prev }
        next.hash = await hashEntry(next)
        replaced.push(next); prev = next.hash
      }
    }
    sessionStorage.setItem('pilah:tamper', JSON.stringify(originals)); sessionStorage.setItem('pilah:attack', kind)
    setTampered(originals); setAttack(kind)
    await db.entries.bulkPut(replaced)
  }
  const restore = async () => {
    if (!tampered) return
    await db.entries.bulkPut(tampered)
    sessionStorage.removeItem('pilah:tamper'); sessionStorage.removeItem('pilah:attack'); setTampered(null); setAttack(null)
  }

  const ok = problems !== undefined && problems.length === 0
  return (
    <>
      <section className={`verdict ${problems === undefined ? '' : ok ? 'verdict-ok' : 'verdict-bad'}`} aria-live="polite">
        {ok ? <ShieldCheck size={32} aria-hidden /> : <ShieldAlert size={32} aria-hidden />}
        <div>
          <h2>{problems === undefined ? t('Memeriksa…', 'Checking…') : ok ? t('Buku utuh', 'Ledger intact') : t(`${problems.length} catatan tidak cocok`, `${problems.length} ${problems.length === 1 ? 'record does' : 'records do'} not match`)}</h2>
          <p>{ok
            ? t(`${entries?.length ?? 0} catatan dari ${devices.length} HP diperiksa ulang barusan. Tidak ada yang diubah, dihapus, atau disisipkan.`, `${entries?.length ?? 0} records from ${devices.length} ${devices.length === 1 ? 'phone' : 'phones'} were just re-checked. Nothing was changed, deleted or inserted.`)
            : t('Ada catatan yang tidak lolos pemeriksaan sidik atau tanda tangan. Artinya data diubah di luar aplikasi. Catatan lain tetap aman.', 'Some records fail their hash or signature check, which means the data was changed outside the app. The other records are still safe.')}</p>
        </div>
      </section>

      {!ok && problems && problems.length > 0 && (
        <ul className="problems">
          {problemRuns(problems).slice(0, 20).map((r) => (
            <li key={r.device_id + r.from + r.problem}>
              <span className="mono">{r.device_id} · No. {no(r.from)}{r.to > r.from && `–${no(r.to)}`}</span> {problemText(r.problem)}
              {r.to > r.from && ` (${r.to - r.from + 1} ${t('catatan', 'records')})`}
            </li>
          ))}
        </ul>
      )}

      {isDemo && (
        <section className="block demo-lab">
          <div className="block-head">
            <h2 className="block-title"><FlaskConical size={20} aria-hidden /> {t('Uji coba: ubah satu catatan diam-diam', 'Try it: quietly change one record')}</h2>
            <Chip tone="warn">{t('Hanya di data demo', 'Demo data only')}</Chip>
          </div>
          <p className="block-help">{t('Kedua tombol menambah 5 kg ke satu nota lama langsung di penyimpanan HP, melewati aplikasi, seperti orang yang mencoba mengubah data. Lihat status buku di atas berubah merah.', 'Both buttons add 5 kg to one old receipt straight in the phone\'s storage, going around the app, the way someone tampering with the data would. Watch the ledger status at the top turn red.')}</p>
          <ol className="lab-steps">
            <li><strong>{t('Ubah beratnya saja.', 'Change the weight only.')}</strong> {t('Sidik catatan itu tidak cocok lagi dengan isinya.', 'The record no longer matches its hash.')}</li>
            <li><strong>{t('Ubah, lalu hitung ulang semua sidik.', 'Change it, then recompute every hash.')}</strong> {t('Seperti mengedit file cadangan di komputer: rantainya terlihat utuh, tetapi tanda tangan tidak bisa dibuat ulang tanpa kunci yang tersimpan di HP pencatat.', 'Like editing a backup file on a computer: the chain looks whole, but the signatures cannot be redone without the key that stays inside the recording phone.')}</li>
          </ol>
          {tampered
            ? <>
                <p className="notice" role="status">{attack === 'rehash'
                  ? t(`${tampered.length} catatan ditulis ulang dengan sidik baru. Yang menangkapnya: tanda tangan.`, `${tampered.length} records were rewritten with fresh hashes. What catches it: the signatures.`)
                  : t('1 catatan diubah. Yang menangkapnya: sidik SHA-256.', '1 record was changed. What catches it: the SHA-256 hash.')}</p>
                <Button variant="secondary" icon={<RotateCcw size={20} aria-hidden />} onClick={restore}>{t('Kembalikan catatan asli', 'Restore the original records')}</Button>
              </>
            : <div className="row-actions">
                <Button variant="danger" icon={<FlaskConical size={20} aria-hidden />} onClick={() => tamper('edit')}>{t('1. Ubah satu nota', '1. Change one receipt')}</Button>
                <Button variant="danger" icon={<FlaskConical size={20} aria-hidden />} onClick={() => tamper('rehash')}>{t('2. Ubah + hitung ulang sidik', '2. Change + recompute hashes')}</Button>
              </div>}
        </section>
      )}

      <section className="block">
        <h2 className="block-title">{t('HP yang mencatat', 'Recording phones')}</h2>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('Tabel, bisa digeser', 'Table, scrolls sideways')}>
          <table className="data">
            <thead><tr><th scope="col">{t('HP', 'Phone')}</th><th scope="col" className="r">{t('Catatan', 'Records')}</th><th scope="col">{t('Sejak', 'Since')}</th><th scope="col">{t('Terakhir', 'Latest')}</th><th scope="col">{t('Sidik ujung', 'Chain tip')}</th><th scope="col">{t('Kunci', 'Key')}</th></tr></thead>
            <tbody>{devices.map(([d, v]) => (
              <tr key={d}><th scope="row" className="mono">{d}</th><td className="r">{v.n}</td><td>{dateLong(v.first)}</td><td>{dateTime(v.last)}</td><td className="mono">{v.tip.slice(0, 12)}</td><td className="mono">{fps[d] ?? '–'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="block">
        <h2 className="block-title">{t('Cadangan dan gabung HP', 'Backup and merge phones')}</h2>
        <p className="block-help">{t('Simpan buku ke satu file untuk cadangan, atau gabungkan catatan dari HP pengurus lain. Menggabung file yang sama dua kali tidak menggandakan apa pun.', 'Save the ledger to one file as a backup, or merge records from another committee member\'s phone. Merging the same file twice never doubles anything.')}</p>
        <div className="row-actions">
          <Button variant="primary" icon={<Download size={20} aria-hidden />} onClick={doExport}>{t('Simpan ke file', 'Save to file')}</Button>
          <Button variant="secondary" icon={<Upload size={20} aria-hidden />} onClick={() => file.current?.click()}>{t('Gabung dari file', 'Merge from file')}</Button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = '' }} />
        </div>
        {msg && <p className={`notice notice-${msg.tone}`} role="status">{msg.text}</p>}
      </section>
    </>
  )
}
