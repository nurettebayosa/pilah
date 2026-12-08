import type { Entry } from '../ledger/ledger'
import { lineValue } from '../ledger/ledger'
import { categoryLabel, reasonLabel } from '../app/context'
import { t } from '../i18n'
import { dateTime, kg, rupiah, serial } from './format'

type DepositEntry = Entry & { payload: Extract<Entry['payload'], { type: 'deposit' }> }

/** The receipt. Serial = the entry's sequence on this phone's chain; the hash prefix is its fingerprint. */
export function Nota({ entry, memberName, unitName, balanceAfter, tearing }: {
  entry: DepositEntry; memberName: string; unitName: string; balanceAfter?: number; tearing?: boolean
}) {
  const p = entry.payload
  const total = p.lines.reduce((s, l) => s + lineValue(l), 0)
  const grams = p.lines.reduce((s, l) => s + l.grams, 0)
  const rejected = p.rejected.reduce((s, r) => s + r.grams, 0)
  return (
    <article className={`nota ${tearing ? 'is-tearing' : ''}`} aria-label={`${t('Nota setoran nomor', 'Deposit receipt number')} ${serial(entry.seq)}`}>
      <div className="nota-stub" aria-hidden data-label={t('Arsip unit', 'Unit copy')}>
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
        {rejected > 0 && <p className="nota-note">{t(`Ditolak ${kg(rejected)}. Pilah dari rumah supaya semua bisa dihargai.`, `${kg(rejected)} rejected. Sort at home so all of it can be paid for.`)}</p>}
        {balanceAfter !== undefined && <p className="nota-balance"><span>{t('Saldo sekarang', 'Balance now')}</span><strong className="money">{rupiah(balanceAfter)}</strong></p>}
        <footer className="nota-foot">
          <span className="mono" title={entry.hash}>{t('Sidik', 'Hash')} {entry.hash.slice(0, 8)}</span>
          <span>{entry.device_id}</span>
        </footer>
      </div>
    </article>
  )
}

/** Plain-text receipt for WhatsApp. */
export function notaText(entry: DepositEntry, memberName: string, unitName: string, balanceAfter?: number) {
  const p = entry.payload
  const lines = p.lines.map((l) => `• ${categoryLabel(l.category)} ${kg(l.grams)} = ${rupiah(lineValue(l))}`)
  const rej = p.rejected.map((r) => `• ${t('Ditolak', 'Rejected')} (${r.reason ? reasonLabel(r.reason) : categoryLabel(r.category)}) ${kg(r.grams)}`)
  const total = p.lines.reduce((s, l) => s + lineValue(l), 0)
  return [
    `*${unitName}*`, `${t('Nota setoran', 'Deposit receipt')} No. ${serial(entry.seq)}`, `${memberName} · ${dateTime(entry.ts)}`, '',
    ...lines, ...rej, '', `Total: *${rupiah(total)}*`,
    ...(balanceAfter !== undefined ? [`${t('Saldo', 'Balance')}: ${rupiah(balanceAfter)}`] : []),
    `${t('Sidik', 'Hash')}: ${entry.hash.slice(0, 8)}`,
  ].join('\n')
}
