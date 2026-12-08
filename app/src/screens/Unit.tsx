import { Check, Download, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { categoryLabel, groupLabel, SELLABLE, useApp } from '../app/context'
import { t } from '../i18n'
import { LangSwitch } from '../ui/LangSwitch'
import { hasPin, setPin, usePin } from '../ui/PinGate'
import { demoEntries, DEMO_UNIT } from '../demo/seed'
import { append, resetUnit } from '../ledger/store'
import { saveBackup } from '../ledger/backup'
import { Button, Field, Sheet } from '../ui/ui'
import taxonomy from '../taxonomy.json'

const GROUPS = [...new Set(SELLABLE.map((c) => c.group))]
const WORD = () => t('HAPUS', 'DELETE')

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
  const askPin = usePin()
  const savePrices = async () => {
    if (!changed.length) return
    if (!(await askPin())) return
    setBusy(true)
    await append({ type: 'price_set', prices: Object.fromEntries(changed) })
    setDraft({}); setBusy(false); flash(t(`${changed.length} harga baru berlaku untuk setoran berikutnya. Nota lama tetap memakai harga lamanya.`, `${changed.length} new prices apply from the next deposit. Old receipts keep their old prices.`))
  }
  const flash = (text: string) => { setSaved(text); setTimeout(() => setSaved(''), 5000) }

  const [danger, setDanger] = useState<null | 'reset' | 'demo'>(null)
  const [confirm, setConfirm] = useState('')
  const doReset = async () => {
    if (!(await askPin())) return
    setBusy(true)
    if (danger === 'demo') await resetUnit({ unit_name: t(DEMO_UNIT, 'Sample Waste Bank (demo data)'), demo: await demoEntries() })
    else await resetUnit({ unit_name: isDemo ? '' : unitName })
    setBusy(false); setDanger(null); setConfirm('')
    location.hash = danger === 'demo' ? '#/setor' : '#/unit'
  }
  const backup = () => saveBackup(unitName)

  return (
    <div className="screen unit">
      <header className="screen-head">
        <h1>{t('Unit & harga', 'Unit & prices')}</h1>
        <p className="screen-sub">{t('Pengaturan ini tersimpan di HP ini.', 'These settings are kept on this phone.')}</p>
      </header>

      <section className="block unit-lang" aria-labelledby="h-lang">
        <h2 id="h-lang" className="block-title">Bahasa / Language</h2>
        <LangSwitch />
      </section>

      <form className="block form-grid" onSubmit={async (e) => {
        e.preventDefault()
        await setUnitName(name.trim()); await setOperator(op.trim() || t('Petugas', 'Operator')); flash(t('Tersimpan.', 'Saved.'))
      }}>
        <h2 className="block-title">{t('Identitas', 'Identity')}</h2>
        <Field label={t('Nama bank sampah', 'Waste bank name')} htmlFor="u-name"><input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" /></Field>
        <Field label={t('Nama petugas di HP ini', 'Operator name on this phone')} htmlFor="u-op" hint={t('Tercetak di setiap nota sebagai petugas yang mencatat.', 'Printed on every receipt as the operator who recorded it.')}><input id="u-op" className="input" value={op} onChange={(e) => setOp(e.target.value)} autoComplete="name" /></Field>
        <p className="field-hint">{t('Kode HP ini:', 'This phone\'s code:')} <span className="mono">{deviceId}</span></p>
        <Button type="submit" variant="secondary" icon={<Check size={20} aria-hidden />} disabled={!name.trim() || (name === unitName && op === operator)}>{t('Simpan identitas', 'Save identity')}</Button>
      </form>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">{t('Harga beli per kg', 'Buying price per kg')}</h2>
        </div>
        <p className="block-help">{t('Isi sesuai harga pengepul atau bank sampah induk. Harga awal hanya contoh dari daftar harga yang terbit di internet, cek sumbernya di bawah.', 'Use the prices your collector or parent waste bank pays. The starting prices are only examples from price lists published online; sources are below.')}</p>
        {GROUPS.map((g) => (
          <fieldset key={g} className="weigh-group">
            <legend>{groupLabel(g)}</legend>
            {SELLABLE.filter((c) => c.group === g).map((c) => (
              <div className="price-row" key={c.key}>
                <label htmlFor={`p-${c.key}`} className="weigh-name">{categoryLabel(c.key)}</label>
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
        {/* Appears once a price is edited, so an idle bar never covers the list. */}
        {changed.length > 0 && (
          <div className="sticky-save">
            <Button variant="primary" icon={<Check size={20} aria-hidden />} onClick={savePrices} busy={busy}>
              {t(`Simpan ${changed.length} harga`, `Save ${changed.length} prices`)}
            </Button>
          </div>
        )}
        <details className="sources">
          <summary>{t('Sumber harga contoh', 'Sources for the example prices')}</summary>
          <ul>{(taxonomy.price_sources as string[]).map((s) => {
            const at = s.indexOf(': http'); const name = at > 0 ? s.slice(0, at) : s; const url = at > 0 ? s.slice(at + 2) : ''
            return <li key={s}>{url ? <a href={url} target="_blank" rel="noreferrer">{name}</a> : name}</li>
          })}</ul>
        </details>
      </section>

      <PinSettings />

      <section className="block">
        <h2 className="block-title">{t('Cara kerja Pilah', 'How Pilah works')}</h2>
        <p className="block-help">{t('Rantai sidik, tanda tangan HP, nota yang bisa dicek, dan angka uji model kamera, diukur di HP ini.', 'The hash chain, phone signatures, checkable receipts and the camera model’s test numbers, measured on this phone.')}</p>
        <a className="link-inline" href="#/cara-kerja">{t('Buka penjelasannya', 'Open the explanation')}</a>
      </section>

      <section className="block">
        <h2 className="block-title">Data</h2>
        <p className="block-help">{t(`${entries?.length ?? 0} catatan di HP ini${isDemo ? ', termasuk data demo' : ''}. Simpan cadangan sebelum menghapus.`, `${entries?.length ?? 0} records on this phone${isDemo ? ', including demo data' : ''}. Save a backup before deleting.`)}</p>
        <div className="row-actions">
          <Button variant="secondary" icon={<Download size={20} aria-hidden />} onClick={backup}>{t('Simpan cadangan', 'Save backup')}</Button>
          <Button variant="ghost" onClick={() => setDanger('demo')}>{t('Muat data demo', 'Load demo data')}</Button>
          <Button variant="danger" icon={<Trash2 size={20} aria-hidden />} onClick={() => setDanger('reset')}>{t('Hapus semua catatan', 'Delete all records')}</Button>
        </div>
      </section>

      <Sheet open={!!danger} onClose={() => { setDanger(null); setConfirm('') }} title={t('Konfirmasi hapus', 'Confirm delete')}>
        <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); if (confirm.trim().toUpperCase() === WORD()) doReset() }}>
          <h2 className="sheet-title">{danger === 'demo' ? t('Ganti dengan data demo?', 'Replace with demo data?') : t('Hapus semua catatan?', 'Delete all records?')}</h2>
          <p className="sheet-lead">{t(`${entries?.length ?? 0} catatan di HP ini akan hilang dan tidak bisa dikembalikan, kecuali Anda punya file cadangan.${danger === 'demo' ? ' Setelah itu unit demo berisi 24 nasabah fiktif dimuat.' : ''}`, `${entries?.length ?? 0} records on this phone will be gone for good unless you have a backup file.${danger === 'demo' ? ' Then a demo unit with 24 fictional members is loaded.' : ''}`)}</p>
          <Field label={t('Ketik "HAPUS" untuk melanjutkan', 'Type "DELETE" to continue')} htmlFor="confirm"><input id="confirm" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></Field>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => { setDanger(null); setConfirm('') }}>{t('Batal', 'Cancel')}</Button>
            <Button type="submit" variant="danger" busy={busy} disabled={confirm.trim().toUpperCase() !== WORD()}>{t('Hapus catatan', 'Delete records')}</Button>
          </div>
        </form>
      </Sheet>
      {saved && <p className="toast" role="status">{saved}</p>}
    </div>
  )
}

function PinSettings() {
  const askPin = usePin()
  const [has, setHas] = useState<boolean | null>(null)
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => { hasPin().then(setHas) }, [])
  const valid = /^\d{4,6}$/.test(a) && a === b
  const save = async () => {
    if (!valid || (has && !(await askPin()))) return
    await setPin(a); setHas(true); setA(''); setB(''); setMsg(t('PIN dipasang.', 'PIN set.'))
  }
  const remove = async () => {
    if (!(await askPin())) return
    await setPin(null); setHas(false); setMsg(t('PIN dihapus.', 'PIN removed.'))
  }
  if (has === null) return null
  return (
    <form className="block form-grid" onSubmit={(e) => { e.preventDefault(); save() }}>
      <h2 className="block-title">{t('PIN petugas', 'Operator PIN')}</h2>
      <p className="block-help">{has
        ? t('PIN aktif. Tarik saldo, koreksi, ubah harga, gabung file dan hapus data meminta PIN.', 'PIN is on. Withdrawals, corrections, price changes, merges and deleting data ask for it.')
        : t('Belum ada PIN. Pasang 4–6 angka supaya tarik saldo dan koreksi tidak bisa dilakukan siapa saja yang memegang HP.', 'No PIN yet. Set 4–6 digits so not just anyone holding the phone can withdraw or correct balances.')}</p>
      <Field label={has ? t('PIN baru', 'New PIN') : 'PIN'} htmlFor="pin-a">
        <input id="pin-a" className="input input-pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Field label={t('Ulangi PIN', 'Repeat PIN')} htmlFor="pin-b" error={b && a !== b ? t('PIN tidak sama.', 'PINs do not match.') : undefined}>
        <input id="pin-b" className="input input-pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <div className="row-actions">
        <Button type="submit" variant="secondary" disabled={!valid}>{has ? t('Ganti PIN', 'Change PIN') : t('Pasang PIN', 'Set PIN')}</Button>
        {has && <Button type="button" variant="ghost" onClick={remove}>{t('Hapus PIN', 'Remove PIN')}</Button>}
      </div>
      {msg && <p className="notice notice-ok" role="status">{msg}</p>}
    </form>
  )
}
