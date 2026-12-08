import { useState } from 'react'
import { PilahMark } from '../ui/Mark'
import { demoEntries, DEMO_UNIT } from '../demo/seed'
import { resetUnit } from '../ledger/store'
import { Button, Field } from '../ui/ui'

/** First run: start a real unit or open the labelled demo. */
export function Welcome() {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<'new' | 'demo' | null>(null)
  const start = async () => {
    if (!name.trim()) return
    setBusy('new')
    await resetUnit({ unit_name: name.trim() })
    location.hash = '#/unit'
  }
  const demo = async () => {
    setBusy('demo')
    await resetUnit({ unit_name: DEMO_UNIT, demo: await demoEntries() })
    location.hash = '#/setor'
  }
  return (
    <main className="welcome">
      <div className="welcome-card">
        <div className="welcome-brand"><PilahMark size={40} /><span>Pilah</span></div>
        <h1>Buku tabungan bank sampah yang tidak bisa diubah diam-diam</h1>
        <p className="welcome-lead">Catat setoran per jenis, cetak nota bernomor, dan susun laporan 6 bulanan untuk pemerintah daerah. Semua tersimpan di HP ini, tetap jalan tanpa internet.</p>
        <form className="welcome-form" onSubmit={(e) => { e.preventDefault(); start() }}>
          <Field label="Nama bank sampah" htmlFor="unit-name" hint="Contoh: Bank Sampah Melati RW 05">
            <input id="unit-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" />
          </Field>
          <Button variant="primary" type="submit" block busy={busy === 'new'} disabled={!name.trim() || !!busy}>Mulai unit baru</Button>
        </form>
        <div className="welcome-or"><span>atau</span></div>
        <Button variant="secondary" block onClick={demo} busy={busy === 'demo'} disabled={!!busy}>Lihat dengan data demo</Button>
        <p className="welcome-fine">Data demo berisi unit fiktif dengan 24 nasabah selama 6 bulan, ditandai "Data demo" di setiap layar. Bisa dihapus kapan saja dari menu Unit.</p>
      </div>
    </main>
  )
}
