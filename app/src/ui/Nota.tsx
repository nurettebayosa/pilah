import { useEffect, useMemo, useState } from 'react'
import type { Entry } from '../ledger/ledger'
import { lineValue } from '../ledger/ledger'
import { categoryLabel, reasonLabel, reasonTip, useApp } from '../app/context'
import { nudgeFor, type Nudge } from '../ledger/nudge'
import { encodeReceipt, receiptUrl } from '../ledger/receipt'
import { fingerprint } from '../ledger/sign'
import { deviceKeys } from '../ledger/store'
import { Qr } from './Qr'
import { t } from '../i18n'
import { dateTime, kg, percent, rupiah, serial } from './format'

type DepositEntry = Entry & { payload: Extract<Entry['payload'], { type: 'deposit' }> }

/** Link a member can open to check this receipt, or null while it is being packed / when the entry is unsigned. */
export function useReceiptLink(entry: Entry | null | undefined, memberName: string, unitName: string, pub?: string) {
  const { entries } = useApp()
  const k = pub ?? (entry && entries ? deviceKeys(entries).get(entry.device_id) : undefined)
  const [link, setLink] = useState<{ url: string; fp: string; id: string } | null>(null)
  useEffect(() => {
    let alive = true
    if (!entry?.sig || !k) return
    Promise.all([encodeReceipt({ v: 1, e: entry, k, n: memberName, u: unitName }), fingerprint(k)])
      .then(([code, fp]) => alive && setLink({ url: receiptUrl(code), fp, id: entry.id }))
    return () => { alive = false }
  }, [entry, k, memberName, unitName])
  return entry?.sig && k && link?.id === entry.id ? link : null
}

/** The receipt. Serial = the entry's sequence on this phone's chain; the hash prefix is its fingerprint. */
export function Nota({ entry, memberName, unitName, balanceAfter, tearing, pub, verifiable = true, stub }: {
  entry: DepositEntry; memberName: string; unitName: string; balanceAfter?: number; tearing?: boolean
  /** signing key, when the caller already has it (the verify page) */
  pub?: string
  /** false on the verify page itself: no QR pointing back at the page you are on */
  verifiable?: boolean
  /** label on the tear-off stub; the unit keeps its copy by default */
  stub?: string
}) {
  const link = useReceiptLink(verifiable ? entry : null, memberName, unitName, pub)
  const { entries } = useApp()
  // The trend needs the member's history, which only the unit's phone has; the public check page shows the receipt alone.
  const nudge = useMemo(() => (verifiable && entries ? nudgeFor(entries, entry) : null), [verifiable, entries, entry])
  const p = entry.payload
  const total = p.lines.reduce((s, l) => s + lineValue(l), 0)
  const grams = p.lines.reduce((s, l) => s + l.grams, 0)
  const rejected = p.rejected.reduce((s, r) => s + r.grams, 0)
  return (
    <article className={`nota ${tearing ? 'is-tearing' : ''}`} aria-label={`${t('Nota setoran nomor', 'Deposit receipt number')} ${serial(entry.seq)}`}>
      <div className="nota-stub" aria-hidden data-label={stub ?? t('Arsip unit', 'Unit copy')}>
        <span className="nota-stub-no mono">{serial(entry.seq)}</span>
      </div>
      <div className="nota-perf" aria-hidden />
      <div className="nota-body">
        <header className="nota-head">
          <div>
            <p className="nota-unit">{unitName}</p>
            <h3 className="nota-title">{t('Nota setoran', 'Deposit receipt')}</h3>
          </div>
          <p className="nota-no"><span>No.</span> <span className="mono">{serial(entry.seq)}</span></p>
        </header>
        <dl className="nota-meta">
          <div><dt>{t('Nasabah', 'Member')}</dt><dd>{memberName}</dd></div>
          <div><dt>{t('Waktu', 'Time')}</dt><dd>{dateTime(entry.ts)}</dd></div>
          <div><dt>{t('Petugas', 'Operator')}</dt><dd>{entry.by}</dd></div>
        </dl>
        <table className="nota-lines">
          <thead><tr><th scope="col">{t('Jenis', 'Type')}</th><th scope="col" className="r">{t('Berat', 'Weight')}</th><th scope="col" className="r col-rate">Rp/kg</th><th scope="col" className="r">{t('Jumlah', 'Amount')}</th></tr></thead>
          <tbody>
            {p.lines.map((l) => (
              <tr key={l.category}><td>{categoryLabel(l.category)}<span className="nota-rate num">{rupiah(l.price_per_kg)}/kg</span></td><td className="r">{kg(l.grams)}</td><td className="r col-rate">{rupiah(l.price_per_kg)}</td><td className="r">{rupiah(lineValue(l))}</td></tr>
            ))}
            {p.rejected.map((r, i) => (
              <tr key={`r${i}`} className="nota-rejected"><td>{t('Ditolak', 'Rejected')}: {r.reason ? reasonLabel(r.reason) : categoryLabel(r.category)}</td><td className="r">{kg(r.grams)}</td><td className="r col-rate">–</td><td className="r">Rp0</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row">{t('Total diterima', 'Total accepted')}</th><td className="r">{kg(grams)}</td><td className="col-rate" /><td className="r nota-total">{rupiah(total)}</td></tr>
          </tfoot>
        </table>
        {nudge ? <NudgeNote n={nudge} /> : rejected > 0 && <p className="nota-note">{t(`Ditolak ${kg(rejected)}. Pilah dari rumah supaya semua bisa dihargai.`, `${kg(rejected)} rejected. Sort at home so all of it can be paid for.`)}</p>}
        {balanceAfter !== undefined && <p className="nota-balance"><span>{t('Saldo sekarang', 'Balance now')}</span><strong className="money">{rupiah(balanceAfter)}</strong></p>}
        {link && (
          <div className="nota-verify">
            <Qr text={link.url} label={t('Kode QR untuk cek keaslian nota', 'QR code to verify this receipt')} />
            <p>
              <strong>{t('Pindai untuk cek keaslian', 'Scan to check it is genuine')}</strong>
              {t('Nota ini ditandatangani HP petugas. Siapa pun bisa memeriksanya, tanpa akses ke data unit.', 'This receipt is signed by the operator’s phone. Anyone can check it, without access to the unit’s data.')}
              <span className="mono">{t('Kunci', 'Key')} {link.fp}</span>
            </p>
          </div>
        )}
        <footer className="nota-foot">
          <span className="mono" title={entry.hash}>{t('Sidik', 'Hash')} {entry.hash.slice(0, 8)}</span>
          <span>{entry.device_id}</span>
        </footer>
      </div>
    </article>
  )
}

/** One sentence on how this deposit's sorting compares with the member's own last deposits. */
export function nudgeLine(n: Nudge) {
  const now = percent(n.now), before = n.before === null ? '' : percent(n.before)
  const k = n.count
  switch (n.trend) {
    case 'first': return n.now === 0 ? t('Setoran pertama, semua terpilah. Mantap.', 'First deposit, all of it sorted. Well done.') : t(`Setoran pertama: ${now} ditolak.`, `First deposit: ${now} rejected.`)
    case 'better': return n.now === 0
      ? t(`Tidak ada yang ditolak. Di ${k} setoran sebelumnya ${before}. Pemilahan di rumah makin rapi.`, `Nothing rejected. Your last ${k} deposits averaged ${before}. Sorting at home is paying off.`)
      : t(`Ditolak ${now}, turun dari ${before} di ${k} setoran sebelumnya. Makin rapi.`, `${now} rejected, down from ${before} over your last ${k} deposits. Getting better.`)
    case 'worse': return t(`Ditolak ${now}, naik dari ${before} di ${k} setoran sebelumnya.`, `${now} rejected, up from ${before} over your last ${k} deposits.`)
    default: return n.now === 0 ? t('Semua terpilah, tidak ada yang ditolak.', 'All sorted, nothing rejected.') : t(`Ditolak ${now}, sama seperti ${k} setoran sebelumnya.`, `${now} rejected, about the same as your last ${k} deposits.`)
  }
}

function NudgeNote({ n }: { n: Nudge }) {
  const tip = n.now > 0 || (n.before ?? 0) > 0 ? reasonTip(n.topReason) : null
  return (
    <div className={`nota-nudge is-${n.trend}`}>
      <p>{nudgeLine(n)}</p>
      {tip && <p className="nota-tip"><strong>{t('Tips', 'Tip')}:</strong> {tip}</p>}
    </div>
  )
}

/** Plain-text receipt for WhatsApp. */
export function notaText(entry: DepositEntry, memberName: string, unitName: string, balanceAfter?: number, verifyUrl?: string, nudge?: Nudge | null) {
  const tip = nudge && (nudge.now > 0 || (nudge.before ?? 0) > 0) ? reasonTip(nudge.topReason) : null
  const p = entry.payload
  const lines = p.lines.map((l) => `• ${categoryLabel(l.category)} ${kg(l.grams)} = ${rupiah(lineValue(l))}`)
  const rej = p.rejected.map((r) => `• ${t('Ditolak', 'Rejected')} (${r.reason ? reasonLabel(r.reason) : categoryLabel(r.category)}) ${kg(r.grams)}`)
  const total = p.lines.reduce((s, l) => s + lineValue(l), 0)
  return [
    `*${unitName}*`, `${t('Nota setoran', 'Deposit receipt')} No. ${serial(entry.seq)}`, `${memberName} · ${dateTime(entry.ts)}`, '',
    ...lines, ...rej, '', `Total: *${rupiah(total)}*`,
    ...(balanceAfter !== undefined ? [`${t('Saldo', 'Balance')}: ${rupiah(balanceAfter)}`] : []),
    ...(nudge ? ['', nudgeLine(nudge), ...(tip ? [`${t('Tips', 'Tip')}: ${tip}`] : [])] : []),
    `${t('Sidik', 'Hash')}: ${entry.hash.slice(0, 8)}`,
    ...(verifyUrl ? ['', `${t('Cek keaslian nota', 'Check this receipt')}: ${verifyUrl}`] : []),
  ].join('\n')
}
