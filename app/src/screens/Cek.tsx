import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useApp } from '../app/context'
import { checkReceipt, decodeReceipt, type ReceiptPack, type ReceiptVerdict } from '../ledger/receipt'
import { deviceKeys } from '../ledger/store'
import { t } from '../i18n'
import { serial } from '../ui/format'
import { LangSwitch } from '../ui/LangSwitch'
import { PilahMark } from '../ui/Mark'
import { Nota } from '../ui/Nota'

type Local = 'match' | 'differs' | 'other-key' | 'absent' | 'no-ledger'

/**
 * #/cek/<code>: checks a receipt from its QR or WhatsApp link. Works for anyone, offline, with no Pilah data:
 * the receipt carries the signed entry and the phone's public key. On a unit phone it also compares with the book.
 */
export default function Cek({ code }: { code: string }) {
  const { entries } = useApp()
  const [pack, setPack] = useState<ReceiptPack | null>(null)
  const [verdict, setVerdict] = useState<ReceiptVerdict | null>(null)
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    let alive = true
    decodeReceipt(code)
      .then(async (p) => { const v = await checkReceipt(p); if (alive) { setPack(p); setVerdict(v) } })
      .catch(() => alive && setBroken(true))
    return () => { alive = false }
  }, [code])

  let local: Local = 'no-ledger'
  if (pack && entries?.length) {
    const mine = entries.find((e) => e.id === pack.e.id)
    const key = deviceKeys(entries).get(pack.e.device_id)
    local = !mine ? 'absent' : mine.hash !== pack.e.hash ? 'differs' : key && key !== pack.k ? 'other-key' : 'match'
  }

  const dep = pack?.e.payload.type === 'deposit' ? pack.e : null
  const ok = verdict?.ok === true

  return (
    <main className="cek">
      <div className="cek-col">
        <div className="welcome-top">
          <div className="welcome-brand"><PilahMark size={32} /><span>Pilah</span></div>
          <LangSwitch />
        </div>
        {!!entries?.length && <a href="#/nasabah" className="back-link">{t('← Kembali ke Pilah', '← Back to Pilah')}</a>}

        {broken && (
          <section className="verdict verdict-bad" role="alert">
            <ShieldAlert size={32} aria-hidden />
            <div>
              <h1>{t('Kode nota tidak terbaca', 'This receipt code cannot be read')}</h1>
              <p>{t('Tautan terpotong atau bukan nota Pilah. Minta petugas mengirim ulang notanya.', 'The link is cut off or is not a Pilah receipt. Ask the operator to send the receipt again.')}</p>
            </div>
          </section>
        )}

        {pack && verdict && (
          <section className={`verdict ${ok ? 'verdict-ok' : 'verdict-bad'}`} aria-live="polite">
            {ok ? <ShieldCheck size={32} aria-hidden /> : <ShieldAlert size={32} aria-hidden />}
            <div>
              <h1>{ok ? t(`Nota No. ${serial(pack.e.seq)} asli`, `Receipt No. ${serial(pack.e.seq)} is genuine`) : t('Nota ini tidak sah', 'This receipt is not valid')}</h1>
              <p>{ok
                ? t(`Isinya sama persis dengan saat dicatat, dan ditandatangani oleh HP ${pack.e.device_id} dengan kunci ${verdict.fingerprint}.`,
                    `Its content is exactly what was recorded, signed by phone ${pack.e.device_id} with key ${verdict.fingerprint}.`)
                : verdict.reason === 'unsigned'
                  ? t('Nota ini tidak punya tanda tangan.', 'This receipt carries no signature.')
                  : t('Isi nota sudah diubah setelah dicatat, atau tanda tangannya bukan dari HP ini.', 'The receipt was changed after it was recorded, or the signature is not from this phone.')}</p>
            </div>
          </section>
        )}

        {pack && local !== 'no-ledger' && (
          <p className={`notice ${local === 'match' ? 'notice-ok' : 'notice-danger'}`} role="status">
            {local === 'match' && t('Cocok dengan buku tabungan di HP ini.', 'Matches the passbook on this phone.')}
            {local === 'absent' && t('Nota ini tidak ada di buku HP ini. Bisa jadi dicatat di HP petugas lain yang belum digabung.', 'This receipt is not in this phone’s ledger. It may come from another operator’s phone that has not been merged yet.')}
            {local === 'differs' && t('PERHATIAN: buku di HP ini menyimpan isi yang BERBEDA untuk nota yang sama. Nota ini ditandatangani HP unit saat setoran, jadi isinya yang tercatat waktu itu.', 'WARNING: this phone’s ledger holds DIFFERENT content for the same receipt. This receipt was signed by the unit’s phone at the time of the deposit, so it shows what was recorded then.')}
            {local === 'other-key' && t('PERHATIAN: HP pencatat di buku ini memakai kunci lain dari yang menandatangani nota.', 'WARNING: the ledger lists a different key for the recording phone than the one that signed this receipt.')}
          </p>
        )}

        {dep && (
          <Nota entry={dep as never} memberName={pack?.n ?? '–'} unitName={pack?.u ?? ''} pub={pack?.k} verifiable={false} stub={t('Salinan nasabah', 'Member copy')} />
        )}

        {pack && (
          <section className="block">
            <h2 className="block-title">{t('Apa yang dijamin', 'What this proves')}</h2>
            <ul className="cek-list">
              <li>{t('Dijamin tanda tangan: nomor nota, waktu, petugas, jenis, berat, harga per kg dan yang ditolak.', 'Covered by the signature: receipt number, time, operator, types, weights, prices per kg and what was rejected.')}</li>
              <li>{t('Nama nasabah dan nama unit ikut di kode untuk tampilan, tapi tidak ditandatangani.', 'Member and unit names travel with the code for display only; they are not signed.')}</li>
              <li>{t(`Cocokkan kunci ${verdict?.fingerprint ?? ''} dengan kunci yang tercetak di laporan 6 bulan unit. Kalau sama, nota ini memang dari unit itu.`, `Compare key ${verdict?.fingerprint ?? ''} with the key printed on the unit’s 6-month report. If they match, the receipt came from that unit.`)}</li>
            </ul>
            <p className="cek-fine">{t('Pemeriksaan ini berjalan di HP Anda sendiri. Tidak ada data yang dikirim.', 'This check runs on your own phone. Nothing is sent anywhere.')}</p>
          </section>
        )}
      </div>
    </main>
  )
}
