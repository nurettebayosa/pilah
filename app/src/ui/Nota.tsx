import type { Entry } from '../ledger/ledger'
import { lineValue } from '../ledger/ledger'
import { categoryLabel } from '../app/context'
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
    <article className={`nota ${tearing ? 'is-tearing' : ''}`} aria-label={`Nota setoran nomor ${serial(entry.seq)}`}>
      <div className="nota-stub" aria-hidden>
        <span className="nota-stub-no mono">{serial(entry.seq)}</span>
      </div>
      <div className="nota-perf" aria-hidden />
      <div className="nota-body">
        <header className="nota-head">
          <div>
            <p className="nota-unit">{unitName}</p>
            <h3 className="nota-title">Nota setoran</h3>
          </div>
          <p className="nota-no"><span>No.</span> <span className="mono">{serial(entry.seq)}</span></p>
        </header>
        <dl className="nota-meta">
          <div><dt>Nasabah</dt><dd>{memberName}</dd></div>
          <div><dt>Waktu</dt><dd>{dateTime(entry.ts)}</dd></div>
          <div><dt>Petugas</dt><dd>{entry.by}</dd></div>
        </dl>
        <table className="nota-lines">
          <thead><tr><th scope="col">Jenis</th><th scope="col" className="r">Berat</th><th scope="col" className="r">Rp/kg</th><th scope="col" className="r">Jumlah</th></tr></thead>
          <tbody>
            {p.lines.map((l) => (
              <tr key={l.category}><td>{categoryLabel(l.category)}</td><td className="r">{kg(l.grams)}</td><td className="r">{rupiah(l.price_per_kg)}</td><td className="r">{rupiah(lineValue(l))}</td></tr>
            ))}
            {p.rejected.map((r, i) => (
              <tr key={`r${i}`} className="nota-rejected"><td>Ditolak: {r.reason || categoryLabel(r.category)}</td><td className="r">{kg(r.grams)}</td><td className="r">–</td><td className="r">Rp0</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row">Total diterima</th><td className="r">{kg(grams)}</td><td /><td className="r nota-total">{rupiah(total)}</td></tr>
          </tfoot>
        </table>
        {rejected > 0 && <p className="nota-note">Ditolak {kg(rejected)}. Pilah dari rumah supaya semua bisa dihargai.</p>}
        {balanceAfter !== undefined && <p className="nota-balance"><span>Saldo sekarang</span><strong className="money">{rupiah(balanceAfter)}</strong></p>}
        <footer className="nota-foot">
          <span className="mono" title={entry.hash}>Sidik {entry.hash.slice(0, 8)}</span>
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
  const rej = p.rejected.map((r) => `• Ditolak (${r.reason || categoryLabel(r.category)}) ${kg(r.grams)}`)
  const total = p.lines.reduce((s, l) => s + lineValue(l), 0)
  return [
    `*${unitName}*`, `Nota setoran No. ${serial(entry.seq)}`, `${memberName} · ${dateTime(entry.ts)}`, '',
    ...lines, ...rej, '', `Total: *${rupiah(total)}*`,
    ...(balanceAfter !== undefined ? [`Saldo: ${rupiah(balanceAfter)}`] : []),
    `Sidik: ${entry.hash.slice(0, 8)}`,
  ].join('\n')
}
