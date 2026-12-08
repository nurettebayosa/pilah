import { useState } from 'react'
import { PilahMark } from '../ui/Mark'
import { demoEntries, DEMO_UNIT } from '../demo/seed'
import { resetUnit } from '../ledger/store'
import { Button, Field } from '../ui/ui'
import { LangSwitch } from '../ui/LangSwitch'
import { t } from '../i18n'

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
    await resetUnit({ unit_name: t(DEMO_UNIT, 'Sample Waste Bank (demo data)'), demo: await demoEntries() })
    location.hash = '#/setor'
  }
  return (
    <main className="welcome">
      <div className="welcome-card">
        <div className="welcome-top">
          <div className="welcome-brand"><PilahMark size={40} /><span>Pilah</span></div>
          <LangSwitch />
        </div>
        <h1>{t('Buku tabungan bank sampah yang tidak bisa diubah diam-diam', 'A waste bank passbook nobody can quietly rewrite')}</h1>
        <p className="welcome-lead">{t('Catat setoran per jenis, cetak nota bernomor, dan susun laporan 6 bulanan untuk pemerintah daerah. Semua tersimpan di HP ini, tetap jalan tanpa internet.',
          'Record each deposit by type of waste, hand out numbered receipts, and build the 6-monthly report Indonesian law asks of every waste bank. Everything stays on this phone and works without internet.')}</p>
        <form className="welcome-form" onSubmit={(e) => { e.preventDefault(); start() }}>
          <Field label={t('Nama bank sampah', 'Waste bank name')} htmlFor="unit-name" hint={t('Contoh: Bank Sampah Melati RW 05', 'For example: Bank Sampah Melati RW 05')}>
            <input id="unit-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" />
          </Field>
          <Button variant="primary" type="submit" block busy={busy === 'new'} disabled={!name.trim() || !!busy}>{t('Mulai unit baru', 'Start a new unit')}</Button>
        </form>
        <div className="welcome-or"><span>{t('atau', 'or')}</span></div>
        <Button variant="secondary" block onClick={demo} busy={busy === 'demo'} disabled={!!busy}>{t('Lihat dengan data demo', 'Explore with demo data')}</Button>
        <p className="welcome-fine">{t('Data demo berisi unit fiktif dengan 24 nasabah selama 6 bulan, ditandai "Data demo" di setiap layar. Bisa dihapus kapan saja dari menu Unit.',
          'The demo is a fictional unit with 24 members over 6 months, marked "Demo data" on every screen. Remove it any time from the Unit menu.')}</p>
        <p className="welcome-fine"><a className="link-inline" href="#/cara-kerja">{t('Cara kerja Pilah: keamanan, offline, model kamera', 'How Pilah works: security, offline, the camera model')}</a></p>
      </div>
    </main>
  )
}
