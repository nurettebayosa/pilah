import { ArrowLeft, Banknote, ChevronRight, PenLine, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApp } from '../app/context'
import { t } from '../i18n'
import { contaminationRate, lineValue, type Entry, type MemberState } from '../ledger/ledger'
import { append, withdraw } from '../ledger/store'
import { dateTime, kg, percent, rupiah, serial } from '../ui/format'
import { Nota } from '../ui/Nota'
import { Button, Empty, Field, Pager, paginate, Sheet } from '../ui/ui'
import { usePin } from '../ui/PinGate'

const PAGE = 20

export default function Nasabah({ id }: { id?: string }) {
  return id ? <Detail id={id} /> : <List />
}

type Sort = 'nama' | 'saldo' | 'kontaminasi' | 'terakhir'

function List() {
  const { state, entries } = useApp()
  const [q, setQ] = useState('')
  const [rt, setRt] = useState('')
  const [sort, setSort] = useState<Sort>('nama')
  const [page, setPage] = useState(1)

  const last = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of entries ?? []) if (e.payload.type === 'deposit') {
      const prev = m.get(e.payload.member_id)
      if (!prev || e.ts > prev) m.set(e.payload.member_id, e.ts)
    }
    return m
  }, [entries])
  const members = Object.values(state?.members ?? {})
  const rts = [...new Set(members.map((m) => m.rt_rw).filter(Boolean) as string[])].sort()
  const needle = q.trim().toLowerCase()
  const rows = members
    .filter((m) => (!needle || m.name.toLowerCase().includes(needle)) && (!rt || m.rt_rw === rt))
    .sort((a, b) => {
      if (sort === 'saldo') return b.balance - a.balance
      if (sort === 'kontaminasi') return rate(b) - rate(a)
      if (sort === 'terakhir') return (last.get(b.member_id) ?? '').localeCompare(last.get(a.member_id) ?? '')
      return a.name.localeCompare(b.name, 'id')
    })
  const pg = paginate(rows, page, PAGE)
  const reset = () => setPage(1)

  return (
    <div className="screen nasabah">
      <header className="screen-head">
        <h1>{t('Nasabah', 'Members')}</h1>
        <p className="screen-sub num">{members.length} {t('nasabah · saldo beredar', 'members · balances held')} {rupiah(members.reduce((s, m) => s + m.balance, 0))}</p>
      </header>

      <div className="toolbar" role="search">
        <span className="combo-field toolbar-search">
          <Search size={20} aria-hidden className="combo-icon" />
          <input className="input" type="search" aria-label={t('Cari nama nasabah', 'Search member name')} placeholder={t('Cari nama', 'Search name')} value={q} onChange={(e) => { setQ(e.target.value); reset() }} />
        </span>
        {rts.length > 0 && (
          <select className="input" aria-label={t('Saring RT/RW', 'Filter by RT/RW')} value={rt} onChange={(e) => { setRt(e.target.value); reset() }}>
            <option value="">{t('Semua RT/RW', 'All RT/RW')}</option>
            {rts.map((r) => <option key={r} value={r}>RT/RW {r}</option>)}
          </select>
        )}
        <select className="input" aria-label={t('Urutkan', 'Sort')} value={sort} onChange={(e) => { setSort(e.target.value as Sort); reset() }}>
          <option value="nama">{t('Urut nama', 'By name')}</option>
          <option value="saldo">{t('Saldo terbesar', 'Highest balance')}</option>
          <option value="kontaminasi">{t('Paling banyak ditolak', 'Most rejected')}</option>
          <option value="terakhir">{t('Setor terakhir', 'Latest deposit')}</option>
        </select>
      </div>

      {rows.length === 0 ? (
        <Empty title={members.length ? t('Tidak ada yang cocok', 'No match') : t('Belum ada nasabah', 'No members yet')}>
          {members.length ? t('Coba nama lain atau hapus saringan RT/RW.', 'Try another name or clear the RT/RW filter.') : t('Nasabah ditambahkan langsung dari layar Setor saat setoran pertama.', 'Members are added from the Deposit screen at their first deposit.')}
        </Empty>
      ) : (
        <ul className="member-list">
          {pg.rows.map((m) => (
            <li key={m.member_id}>
              <a className="member-row" href={`#/nasabah/${m.member_id}`}>
                <span className="member-row-main">
                  <span className="member-name">{m.name}</span>
                  <span className="member-meta">
                    {m.rt_rw ? `RT/RW ${m.rt_rw} · ` : ''}{m.deposits} {t('setoran', 'deposits')}
                    {last.get(m.member_id) ? ` · ${t('terakhir', 'last')} ${dateTime(last.get(m.member_id)!)}` : ''}
                  </span>
                </span>
                <span className="member-row-figs">
                  <span className="money">{rupiah(m.balance)}</span>
                  <ContaminationTag m={m} />
                </span>
                <ChevronRight size={20} aria-hidden className="member-row-go" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <Pager page={pg.page} pages={pg.pages} onPage={setPage} total={rows.length} label={t('nasabah', 'members')} />
    </div>
  )
}

const rate = (m: MemberState) => contaminationRate(m.deposited_grams, m.rejected_grams)

function ContaminationTag({ m }: { m: MemberState }) {
  if (m.deposited_grams + m.rejected_grams === 0) return <span className="member-meta">{t('belum setor', 'no deposits yet')}</span>
  const r = rate(m)
  return <span className={`tag ${r >= 0.15 ? 'tag-warn' : 'tag-ok'}`}>{percent(r)} {t('ditolak', 'rejected')}</span>
}

interface BookRow { e: Entry; label: string; credit: number; debit: number; balance: number }

function Detail({ id }: { id: string }) {
  const { state, entries, unitName } = useApp()
  const m = state?.members[id]
  const [page, setPage] = useState(1)
  const [kind, setKind] = useState<'semua' | 'setor' | 'tarik'>('semua')
  const [sheet, setSheet] = useState<null | 'tarik' | 'koreksi' | Entry>(null)

  const book = useMemo(() => {
    const rows: BookRow[] = []
    let bal = 0
    for (const e of entries ?? []) {
      const p = e.payload
      if (!('member_id' in p) || p.member_id !== id) continue
      if (p.type === 'deposit') {
        const v = p.lines.reduce((s, l) => s + lineValue(l), 0); bal += v
        rows.push({ e, label: `${t('Setoran', 'Deposit')} ${kg(p.lines.reduce((s, l) => s + l.grams, 0))}${p.rejected.length ? `, ${t('ditolak', 'rejected')} ${kg(p.rejected.reduce((s, r) => s + r.grams, 0))}` : ''}`, credit: v, debit: 0, balance: bal })
      } else if (p.type === 'withdraw') {
        bal -= p.amount
        rows.push({ e, label: `${t('Tarik saldo', 'Withdrawal')}${p.note ? `: ${p.note}` : ''}`, credit: 0, debit: p.amount, balance: bal })
      } else if (p.type === 'correction') {
        bal += p.amount
        rows.push({ e, label: `${t('Koreksi', 'Correction')} No. ${p.fixes}: ${p.reason}`, credit: Math.max(p.amount, 0), debit: Math.max(-p.amount, 0), balance: bal })
      }
    }
    return rows.reverse()
  }, [entries, id])

  if (!m) return <Empty title={t('Nasabah tidak ditemukan', 'Member not found')} action={<a className="btn btn-secondary" href="#/nasabah">{t('Kembali ke daftar', 'Back to the list')}</a>} />

  const shown = book.filter((r) => kind === 'semua' || (kind === 'setor' ? r.e.payload.type === 'deposit' : r.e.payload.type !== 'deposit'))
  const pg = paginate(shown, page, 15)

  return (
    <div className="screen nasabah-detail">
      <a href="#/nasabah" className="back-link"><ArrowLeft size={20} aria-hidden />{t('Semua nasabah', 'All members')}</a>
      <header className="passbook">
        <div>
          <h1>{m.name}</h1>
          <p className="member-meta">{t('Buku tabungan', 'Passbook')} · {m.rt_rw ? `RT/RW ${m.rt_rw} · ` : ''}{m.deposits} {t('setoran', 'deposits')} · {t('diterima', 'accepted')} {kg(m.deposited_grams)}</p>
        </div>
        <div className="passbook-balance">
          <span>{t('Saldo', 'Balance')}</span>
          <strong className="money">{rupiah(m.balance)}</strong>
          <ContaminationTag m={m} />
        </div>
        <div className="passbook-actions">
          <Button variant="primary" icon={<Banknote size={20} aria-hidden />} onClick={() => setSheet('tarik')} disabled={m.balance <= 0}>{t('Tarik saldo', 'Withdraw')}</Button>
          <Button variant="ghost" icon={<PenLine size={20} aria-hidden />} onClick={() => setSheet('koreksi')}>{t('Koreksi', 'Correct')}</Button>
        </div>
      </header>

      <div className="block-head">
        <h2 className="block-title">{t('Riwayat', 'History')}</h2>
        <div className="segmented" role="group" aria-label={t('Jenis catatan', 'Record type')}>
          {(['semua', 'setor', 'tarik'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setPage(1) }}>
              {k === 'semua' ? t('Semua', 'All') : k === 'setor' ? t('Setoran', 'Deposits') : t('Tarik & koreksi', 'Payouts & fixes')}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? <Empty title={t('Belum ada catatan', 'No records yet')} /> : (
        <ol className="book" aria-label={t('Riwayat buku tabungan, terbaru di atas', 'Passbook history, newest first')}>
          {pg.rows.map((r) => {
            const dep = r.e.payload.type === 'deposit'
            const Row = dep ? 'button' : 'div'
            return (
              <li key={r.e.id}>
                <Row className="book-row" {...(dep ? { type: 'button' as const, onClick: () => setSheet(r.e) } : {})}>
                  {dep && <span className="visually-hidden">{t('Lihat nota', 'View receipt')} </span>}
                  <span className="book-when"><span className="mono serial">{serial(r.e.seq)}</span><span>{dateTime(r.e.ts)}</span></span>
                  <span className="book-what">{r.label}</span>
                  <span className={`book-amount money ${r.debit ? 'is-out' : 'is-in'}`}>{r.debit ? `−${rupiah(r.debit)}` : `+${rupiah(r.credit)}`}</span>
                  <span className="book-bal num">{t('Saldo', 'Balance')} {rupiah(r.balance)}</span>
                </Row>
              </li>
            )
          })}
        </ol>
      )}
      <Pager page={pg.page} pages={pg.pages} onPage={setPage} total={shown.length} label={t('catatan', 'records')} />

      <Sheet open={sheet === 'tarik'} onClose={() => setSheet(null)} title={t('Tarik saldo', 'Withdraw')}>
        <WithdrawForm m={m} onDone={() => setSheet(null)} />
      </Sheet>
      <Sheet open={sheet === 'koreksi'} onClose={() => setSheet(null)} title={t('Koreksi', 'Correction')}>
        <CorrectionForm m={m} book={book} onDone={() => setSheet(null)} />
      </Sheet>
      <Sheet open={typeof sheet === 'object' && sheet !== null} onClose={() => setSheet(null)} title={t('Nota setoran', 'Deposit receipt')} className="nota-sheet">
        {typeof sheet === 'object' && sheet !== null && sheet.payload.type === 'deposit' && (
          <>
            <Nota entry={sheet as never} memberName={m.name} unitName={unitName} />
            <div className="nota-actions"><Button variant="secondary" onClick={() => setSheet(null)}>{t('Tutup', 'Close')}</Button></div>
          </>
        )}
      </Sheet>
    </div>
  )
}

function parseRupiah(text: string) {
  const s = text.replace(/[^\d-]/g, '')
  if (!s || s === '-') return null
  const n = Number(s)
  return Number.isInteger(n) ? n : null
}

function WithdrawForm({ m, onDone }: { m: MemberState; onDone: () => void }) {
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const amount = parseRupiah(text)
  const over = amount !== null && amount > m.balance
  const askPin = usePin()
  const submit = async () => {
    if (!amount || amount <= 0 || over) return
    if (!(await askPin())) return
    setBusy(true); setError('')
    try { await withdraw(m.member_id, amount, note.trim() || undefined); onDone() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); submit() }}>
      <h2 className="sheet-title">{t('Tarik saldo', 'Withdraw for')} {m.name}</h2>
      <p className="sheet-lead">{t('Saldo sekarang', 'Balance now')} <strong className="money">{rupiah(m.balance)}</strong>. {t('Penarikan tercatat permanen dan tidak bisa dihapus.', 'A withdrawal is recorded for good and cannot be deleted.')}</p>
      <Field label={t('Jumlah (Rp)', 'Amount (Rp)')} htmlFor="wd-amount" error={over ? `${t('Melebihi saldo', 'More than the balance of')} ${rupiah(m.balance)}` : error || undefined}>
        <input id="wd-amount" className="input input-money" inputMode="numeric" autoComplete="off" value={text}
          onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))} placeholder="0" autoFocus />
      </Field>
      <div className="quick-amounts">
        {[10000, 25000, 50000].filter((v) => v <= m.balance).map((v) => (
          <button type="button" key={v} className="chip chip-plain chip-btn" onClick={() => setText(String(v))}>{rupiah(v)}</button>
        ))}
        <button type="button" className="chip chip-plain chip-btn" onClick={() => setText(String(m.balance))}>{t('Semua', 'All')}</button>
      </div>
      <Field label={t('Catatan (boleh kosong)', 'Note (optional)')} htmlFor="wd-note"><input id="wd-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Contoh: bayar listrik', 'For example: electricity bill')} /></Field>
      <div className="sheet-actions">
        <Button type="button" variant="ghost" onClick={onDone}>{t('Batal', 'Cancel')}</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={!amount || amount <= 0 || over}>{t('Tarik', 'Withdraw')} {amount ? rupiah(amount) : ''}</Button>
      </div>
    </form>
  )
}

/** A correction never edits the old nota: it adds a new entry that points at it, with a reason. */
function CorrectionForm({ m, book, onDone }: { m: MemberState; book: BookRow[]; onDone: () => void }) {
  const deposits = book.filter((r) => r.e.payload.type === 'deposit')
  const [fixes, setFixes] = useState(deposits[0] ? serial(deposits[0].e.seq) : '')
  const [dir, setDir] = useState<'kurang' | 'tambah'>('kurang')
  const [text, setText] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abs = parseRupiah(text)
  const amount = abs ? (dir === 'kurang' ? -abs : abs) : 0
  const ok = !!fixes && !!abs && abs > 0 && reason.trim().length >= 5 && m.balance + amount >= 0
  const askPin = usePin()
  const submit = async () => {
    if (!ok) return
    if (!(await askPin())) return
    setBusy(true); setError('')
    try { await append({ type: 'correction', member_id: m.member_id, fixes, amount, reason: reason.trim() }); onDone() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); submit() }}>
      <h2 className="sheet-title">{t('Koreksi untuk', 'Correction for')} {m.name}</h2>
      <p className="sheet-lead">{t('Nota lama tidak diubah. Koreksi dicatat sebagai baris baru yang menunjuk nomor nota, lengkap dengan alasan, jadi pemeriksa bisa melihat keduanya.', 'The old receipt is never edited. A correction is a new line that points at the receipt number, with a reason, so an auditor sees both.')}</p>
      <Field label={t('Nota yang dikoreksi', 'Receipt being corrected')} htmlFor="cr-fix">
        <select id="cr-fix" className="input" value={fixes} onChange={(e) => setFixes(e.target.value)}>
          {deposits.length === 0 && <option value="">{t('Belum ada nota', 'No receipts yet')}</option>}
          {deposits.slice(0, 50).map((r) => <option key={r.e.id} value={serial(r.e.seq)}>No. {serial(r.e.seq)} · {dateTime(r.e.ts)} · {rupiah(r.credit)}</option>)}
        </select>
      </Field>
      <div className="segmented" role="group" aria-label={t('Arah koreksi', 'Direction')}>
        <button type="button" aria-pressed={dir === 'kurang'} onClick={() => setDir('kurang')}>{t('Kurangi saldo', 'Reduce balance')}</button>
        <button type="button" aria-pressed={dir === 'tambah'} onClick={() => setDir('tambah')}>{t('Tambah saldo', 'Add to balance')}</button>
      </div>
      <Field label={t('Jumlah (Rp)', 'Amount (Rp)')} htmlFor="cr-amount" error={m.balance + amount < 0 ? t('Saldo jadi minus', 'Balance would go below zero') : undefined}>
        <input id="cr-amount" className="input input-money" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))} placeholder="0" />
      </Field>
      <Field label={t('Alasan', 'Reason')} htmlFor="cr-reason" hint={t('Wajib, minimal 5 huruf. Contoh: salah ketik berat kardus.', 'Required, at least 5 letters. For example: typo in the cardboard weight.')} error={error || undefined}>
        <input id="cr-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="sheet-actions">
        <Button type="button" variant="ghost" onClick={onDone}>{t('Batal', 'Cancel')}</Button>
        <Button type="submit" variant={dir === 'kurang' ? 'danger' : 'primary'} busy={busy} disabled={!ok}>{t('Catat koreksi', 'Record correction')}</Button>
      </div>
    </form>
  )
}
