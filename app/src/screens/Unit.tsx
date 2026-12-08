import { Check, Download, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SELLABLE, useApp } from '../app/context'
import { demoEntries, DEMO_UNIT } from '../demo/seed'
import { append, exportLog, resetUnit } from '../ledger/store'
import { Button, Field, Sheet } from '../ui/ui'
import taxonomy from '../taxonomy.json'

const GROUPS = [...new Set(SELLABLE.map((c) => c.group))]

export default function Unit() {
  const { unitName, operator, deviceId, prices, entries, isDemo, setUnitName, setOperator } = useApp()
  const [name, setName] = useState(unitName)
  const [op, setOp] = useState(operator)
  const [saved, setSaved] = useState('')
  useEffect(() => setName(unitName), [unitName])
  useEffect(() => setOp(operator), [operator])

  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const changed = Object.entries(draft).flatMap(([k, v]) => {
    const n = Number(v.replace(/[^\d]/g, ''))
    return v !== '' && Number.isInteger(n) && n !== prices[k] ? [[k, n] as const] : []
  })
  const savePrices = async () => {
    if (!changed.length) return
    setBusy(true)
    await append({ type: 'price_set', prices: Object.fromEntries(changed) })
    setDraft({}); setBusy(false); flash(`${changed.length} harga baru berlaku untuk setoran berikutnya. Nota lama tetap memakai harga lamanya.`)
  }
  const flash = (t: string) => { setSaved(t); setTimeout(() => setSaved(''), 5000) }

  const [danger, setDanger] = useState<null | 'reset' | 'demo'>(null)
  const [confirm, setConfirm] = useState('')
  const doReset = async () => {
    setBusy(true)
    if (danger === 'demo') await resetUnit({ unit_name: DEMO_UNIT, demo: await demoEntries() })
    else await resetUnit({ unit_name: isDemo ? '' : unitName })
    setBusy(false); setDanger(null); setConfirm('')
    location.hash = danger === 'demo' ? '#/setor' : '#/unit'
  }
  const backup = async () => {
    const f = await exportLog()
    const url = URL.createObjectURL(new Blob([JSON.stringify(f)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: `pilah-cadangan-${f.exported_at.slice(0, 10)}.json` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="screen unit">
      <header className="screen-head">
        <h1>Unit &amp; harga</h1>
        <p className="screen-sub">Pengaturan ini tersimpan di HP ini.</p>
      </header>

      <form className="block form-grid" onSubmit={async (e) => {
        e.preventDefault()
        await setUnitName(name.trim()); await setOperator(op.trim() || 'Petugas'); flash('Tersimpan.')
      }}>
        <h2 className="block-title">Identitas</h2>
        <Field label="Nama bank sampah" htmlFor="u-name"><input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" /></Field>
        <Field label="Nama petugas di HP ini" htmlFor="u-op" hint="Tercetak di setiap nota sebagai petugas yang mencatat."><input id="u-op" className="input" value={op} onChange={(e) => setOp(e.target.value)} autoComplete="name" /></Field>
        <p className="field-hint">Kode HP ini: <span className="mono">{deviceId}</span></p>
        <Button type="submit" variant="secondary" icon={<Check size={20} aria-hidden />} disabled={!name.trim() || (name === unitName && op === operator)}>Simpan identitas</Button>
      </form>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">Harga beli per kg</h2>
        </div>
        <p className="block-help">Isi sesuai harga pengepul atau bank sampah induk. Harga awal hanya contoh dari daftar harga yang terbit di internet, cek sumbernya di bawah.</p>
        {GROUPS.map((g) => (
          <fieldset key={g} className="weigh-group">
            <legend>{g}</legend>
            {SELLABLE.filter((c) => c.group === g).map((c) => (
              <div className="price-row" key={c.key}>
                <label htmlFor={`p-${c.key}`} className="weigh-name">{c.label}</label>
                <span className="kg-input">
                  <span className="kg-unit kg-unit-lead" aria-hidden>Rp</span>
                  <input id={`p-${c.key}`} className="input input-money" inputMode="numeric" value={draft[c.key] ?? String(prices[c.key] ?? 0)}
                    onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value.replace(/[^\d]/g, '') }))} />
                  <span className="kg-unit" aria-hidden>/kg</span>
                </span>
              </div>
            ))}
          </fieldset>
        ))}
        <div className="sticky-save">
          <Button variant="primary" icon={<Check size={20} aria-hidden />} onClick={savePrices} busy={busy} disabled={!changed.length}>
            {changed.length ? `Simpan ${changed.length} harga` : 'Harga belum diubah'}
          </Button>
        </div>
        <details className="sources">
          <summary>Sumber harga contoh</summary>
          <ul>{(taxonomy.price_sources as string[]).map((s) => {
            const at = s.indexOf(': http'); const name = at > 0 ? s.slice(0, at) : s; const url = at > 0 ? s.slice(at + 2) : ''
            return <li key={s}>{url ? <a href={url} target="_blank" rel="noreferrer">{name}</a> : name}</li>
          })}</ul>
        </details>
      </section>

      <section className="block">
        <h2 className="block-title">Data</h2>
        <p className="block-help">{entries?.length ?? 0} catatan di HP ini{isDemo ? ', termasuk data demo' : ''}. Simpan cadangan sebelum menghapus.</p>
        <div className="row-actions">
          <Button variant="secondary" icon={<Download size={20} aria-hidden />} onClick={backup}>Simpan cadangan</Button>
          <Button variant="ghost" onClick={() => setDanger('demo')}>Muat data demo</Button>
          <Button variant="danger" icon={<Trash2 size={20} aria-hidden />} onClick={() => setDanger('reset')}>Hapus semua catatan</Button>
        </div>
      </section>

      <Sheet open={!!danger} onClose={() => { setDanger(null); setConfirm('') }} title="Konfirmasi hapus">
        <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); if (confirm.trim().toUpperCase() === 'HAPUS') doReset() }}>
          <h2 className="sheet-title">{danger === 'demo' ? 'Ganti dengan data demo?' : 'Hapus semua catatan?'}</h2>
          <p className="sheet-lead">{entries?.length ?? 0} catatan di HP ini akan hilang dan tidak bisa dikembalikan, kecuali Anda punya file cadangan.{danger === 'demo' ? ' Setelah itu unit demo berisi 24 nasabah fiktif dimuat.' : ''}</p>
          <Field label='Ketik "HAPUS" untuk melanjutkan' htmlFor="confirm"><input id="confirm" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></Field>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => { setDanger(null); setConfirm('') }}>Batal</Button>
            <Button type="submit" variant="danger" busy={busy} disabled={confirm.trim().toUpperCase() !== 'HAPUS'}>Hapus catatan</Button>
          </div>
        </form>
      </Sheet>
      {saved && <p className="toast" role="status">{saved}</p>}
    </div>
  )
}
