import { Check, MessageCircle, Plus, Search, UserPlus, X } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { categoryLabel, groupLabel, REASONS, REJECTS, SELLABLE, useApp, type Category } from '../app/context'
import { t } from '../i18n'
import { lineValue, type DepositLine, type Entry, type RejectLine } from '../ledger/ledger'
import { append } from '../ledger/store'
import { gramsToInput, kg, parseKg, percent, rupiah } from '../ui/format'
import { Nota, notaText, useReceiptLink } from '../ui/Nota'
import { nudgeFor } from '../ledger/nudge'
import { Button, Chip, Sheet } from '../ui/ui'
import { BackupReminder } from '../ui/BackupReminder'

const GROUPS = [...new Set(SELLABLE.map((c) => c.group))]

type Draft = Record<string, string> // category -> typed kg

export function Setor() {
  const { state, prices, unitName, entries } = useApp()
  const [memberId, setMemberId] = useState<string | null>(null)
  const [prefill, setPrefill] = useState(readPrefill)
  const [draft, setDraft] = useState<Draft>(prefill)
  const suggested = new Set(Object.keys(prefill))
  const [rejects, setRejects] = useState<{ category: string; text: string; reason: string }[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<Entry | null>(null)
  const [tearing, setTearing] = useState(false)

  const lines: DepositLine[] = useMemo(() => SELLABLE.flatMap((c) => {
    const g = parseKg(draft[c.key] ?? '')
    return g && g > 0 ? [{ category: c.key, grams: g, price_per_kg: prices[c.key] ?? 0 }] : []
  }), [draft, prices])
  const rejected: RejectLine[] = rejects.flatMap((r) => {
    const g = parseKg(r.text)
    return g && g > 0 ? [{ category: r.category, grams: g, reason: r.reason }] : []
  })
  const invalid = SELLABLE.filter((c) => parseKg(draft[c.key] ?? '') === null).map((c) => c.key)
  const total = lines.reduce((s, l) => s + lineValue(l), 0)
  const grams = lines.reduce((s, l) => s + l.grams, 0)
  const rejGrams = rejected.reduce((s, r) => s + r.grams, 0)
  const member = memberId ? state?.members[memberId] : undefined
  const canSave = !!member && (lines.length > 0 || rejected.length > 0) && invalid.length === 0 && !saving

  const save = async () => {
    if (!member) { setError(t('Pilih nasabah dulu.', 'Choose a member first.')); return }
    setSaving(true); setError('')
    try {
      const e = await append({ type: 'deposit', member_id: member.member_id, lines, rejected })
      setSaved(e)
    } catch (err) {
      setError((err as Error).message) // keep everything the operator typed
    } finally {
      setSaving(false)
    }
  }

  const finish = () => {
    setTearing(true)
    setTimeout(() => {
      setSaved(null); setTearing(false); setDraft({}); setPrefill({}); setRejects([]); setMemberId(null)
      window.scrollTo({ top: 0 })
    }, 420)
  }

  const balanceAfter = member && saved ? state?.members[member.member_id]?.balance : undefined
  const link = useReceiptLink(saved, member?.name ?? '', unitName)

  return (
    <div className="screen setor">
      <header className="screen-head">
        <h1>{t('Setoran baru', 'New deposit')}</h1>
        <p className="screen-sub">{t('Timbang per jenis, ketik beratnya, lalu simpan. Nota bernomor langsung jadi.', 'Weigh each type, type in the weight, then save. A numbered receipt is ready at once.')}</p>
      </header>

      <BackupReminder />

      <section className="block" aria-labelledby="h-nasabah">
        <h2 id="h-nasabah" className="block-title">{t('Nasabah', 'Member')}</h2>
        <MemberPicker value={memberId} onChange={setMemberId} />
      </section>

      <section className="block" aria-labelledby="h-timbang">
        <div className="block-head">
          <h2 id="h-timbang" className="block-title">{t('Timbangan', 'Weigh-in')}</h2>
          <a href="#/unit" className="block-link">{t('Ubah harga', 'Edit prices')}</a>
        </div>
        {suggested.size > 0 && <p className="notice">{t(`Dari scan: ${suggested.size} jenis ditandai. Timbang lalu isi beratnya.`, `From the scan: ${suggested.size} types marked. Weigh them and fill in the weight.`)}</p>}
        {GROUPS.map((g) => (
          <fieldset key={g} className="weigh-group">
            <legend>{groupLabel(g)}</legend>
            {SELLABLE.filter((c) => c.group === g).map((c) => (
              <WeighRow key={c.key} cat={c} suggested={suggested.has(c.key)} price={prices[c.key] ?? 0} value={draft[c.key] ?? ''} invalid={invalid.includes(c.key)}
                onChange={(v) => setDraft((d) => ({ ...d, [c.key]: v }))} />
            ))}
          </fieldset>
        ))}
      </section>

      <section className="block" aria-labelledby="h-tolak">
        <h2 id="h-tolak" className="block-title">{t('Ditolak', 'Rejected')}</h2>
        <p className="block-help">{t('Barang yang tidak laku tetap dicatat beratnya. Angka ini yang menunjukkan apakah pemilahan di rumah membaik.', 'Items nobody buys are still weighed and recorded. This number shows whether sorting at home is getting better.')}</p>
        {rejects.map((r, i) => (
          <div className="reject-row" key={i}>
            <select className="input" aria-label={t('Jenis yang ditolak', 'Rejected type')} value={r.category}
              onChange={(e) => setRejects((rs) => rs.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}>
              {REJECTS.map((c) => <option key={c.key} value={c.key}>{categoryLabel(c.key)}</option>)}
            </select>
            <select className="input" aria-label={t('Alasan', 'Reason')} value={r.reason}
              onChange={(e) => setRejects((rs) => rs.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)))}>
              {REASONS.map(([id, en]) => <option key={id} value={id}>{t(id, en)}</option>)}
            </select>
            <KgInput value={r.text} label={t('Berat ditolak', 'Rejected weight')} invalid={parseKg(r.text) === null}
              onChange={(v) => setRejects((rs) => rs.map((x, j) => (j === i ? { ...x, text: v } : x)))} />
            <Button variant="ghost" aria-label={t('Hapus baris ditolak', 'Remove rejected row')} icon={<X size={20} aria-hidden />} onClick={() => setRejects((rs) => rs.filter((_, j) => j !== i))} />
          </div>
        ))}
        <Button variant="secondary" icon={<Plus size={20} aria-hidden />}
          onClick={() => setRejects((rs) => [...rs, { category: 'residu', text: '', reason: REASONS[0][0] }])}>{t('Tambah yang ditolak', 'Add rejected')}</Button>
      </section>

      <div className="totalbar" role="region" aria-label={t('Ringkasan setoran', 'Deposit summary')}>
        <div className="totalbar-draft" aria-hidden>
          <p className="totalbar-draft-head"><span>{t('Draf nota', 'Draft receipt')}</span><span>{member ? member.name : t('Nasabah belum dipilih', 'No member chosen')}</span></p>
          {lines.length + rejected.length === 0
            ? <p className="totalbar-draft-empty">{t('Berat yang diketik muncul di sini.', 'Weights you type show up here.')}</p>
            : <ul>
                {lines.map((l) => <li key={l.category}><span>{categoryLabel(l.category)}</span><span className="num">{kg(l.grams)}</span><span className="num">{rupiah(lineValue(l))}</span></li>)}
                {rejected.map((r, i) => <li key={`r${i}`} className="is-reject"><span>{t('Ditolak', 'Rejected')}</span><span className="num">{kg(r.grams)}</span><span className="num">Rp0</span></li>)}
              </ul>}
        </div>
        <div className="totalbar-figs">
          <p><span className="totalbar-label">{t('Diterima', 'Accepted')}</span> <span className="num">{kg(grams)}</span>
            {rejGrams > 0 && <> · <span className="totalbar-label">{t('ditolak', 'rejected')}</span> <span className="num">{percent(rejGrams / (grams + rejGrams))}</span></>}</p>
          <p className="totalbar-money money" aria-live="polite">{rupiah(total)}</p>
        </div>
        <Button variant="primary" icon={<Check size={22} aria-hidden />} onClick={save} busy={saving} disabled={!canSave}>{t('Simpan setoran', 'Save deposit')}</Button>
        {error && <p className="totalbar-error" role="alert">{error}</p>}
        {!canSave && !saving && !error && <p className="totalbar-hint">{invalid.length > 0 ? t('Ada berat yang belum benar.', 'One of the weights is not a number.') : !member ? t('Pilih nasabah untuk menyimpan.', 'Choose a member to save.') : t('Ketik paling sedikit satu berat untuk menyimpan.', 'Type at least one weight to save.')}</p>}
      </div>

      <Sheet open={!!saved} onClose={finish} title={t('Nota setoran', 'Deposit receipt')} className="nota-sheet">
        {saved && saved.payload.type === 'deposit' && member && (
          <>
            <Nota entry={saved as never} memberName={member.name} unitName={unitName} balanceAfter={balanceAfter} tearing={tearing} />
            <div className="nota-actions">
              <Button variant="secondary" icon={<MessageCircle size={20} aria-hidden />}
                onClick={() => open(`https://wa.me/?text=${encodeURIComponent(notaText(saved as never, member.name, unitName, balanceAfter, link?.url, entries ? nudgeFor(entries, saved) : null))}`, '_blank', 'noopener')}>
                {t('Kirim ke WhatsApp', 'Send to WhatsApp')}</Button>
              <Button variant="primary" onClick={finish}>{t('Setoran berikutnya', 'Next deposit')}</Button>
            </div>
          </>
        )}
      </Sheet>
    </div>
  )
}

function readPrefill(): Draft {
  try {
    const raw = sessionStorage.getItem('pilah:prefill')
    sessionStorage.removeItem('pilah:prefill')
    const cats: string[] = raw ? JSON.parse(raw) : []
    return Object.fromEntries(cats.map((c) => [c, '']))
  } catch { return {} }
}

function WeighRow({ cat, price, value, invalid, suggested, onChange }: { cat: Category; price: number; value: string; invalid: boolean; suggested?: boolean; onChange: (v: string) => void }) {
  const g = parseKg(value) ?? 0
  const id = useId()
  return (
    <div className={`weigh-row ${g > 0 ? 'has-value' : ''} ${suggested ? 'is-suggested' : ''}`}>
      <label htmlFor={id} className="weigh-label">
        <span className="weigh-name">{categoryLabel(cat.key)}</span>
        <span className="weigh-price num">{rupiah(price)}/kg</span>
      </label>
      <KgInput id={id} value={value} onChange={onChange} invalid={invalid} label={`${t('Berat', 'Weight of')} ${categoryLabel(cat.key)}`} />
      <span className="weigh-sub num" aria-live="off">{g > 0 ? rupiah(Math.round((g * price) / 1000)) : ''}</span>
    </div>
  )
}

function KgInput({ id, value, onChange, invalid, label }: { id?: string; value: string; onChange: (v: string) => void; invalid?: boolean; label: string }) {
  return (
    <span className={`kg-input ${invalid ? 'is-invalid' : ''}`}>
      <input id={id} className="input" inputMode="decimal" autoComplete="off" enterKeyHint="next" placeholder="0" value={value}
        aria-label={id ? undefined : label} aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
        onBlur={() => { const g = parseKg(value); if (g !== null) onChange(gramsToInput(g)) }} />
      <span className="kg-unit" aria-hidden>kg</span>
    </span>
  )
}

/** Search-as-you-type member picker with an inline "add new member". */
function MemberPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { state } = useApp()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [adding, setAdding] = useState(false)
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const members = useMemo(() => Object.values(state?.members ?? {}).sort((a, b) => a.name.localeCompare(b.name, 'id')), [state])
  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (needle ? members.filter((m) => m.name.toLowerCase().includes(needle) || (m.rt_rw ?? '').includes(needle)) : members).slice(0, 8)
  }, [q, members])
  const chosen = value ? state?.members[value] : undefined

  const add = async () => {
    const name = q.trim()
    if (!name) return
    setAdding(true)
    const id = `m-${crypto.randomUUID().slice(0, 6)}`
    await append({ type: 'member_add', member_id: id, name })
    setAdding(false); onChange(id); setQ(''); setOpen(false)
  }

  if (chosen) {
    return (
      <div className="member-chosen">
        <div>
          <p className="member-name">{chosen.name}</p>
          <p className="member-meta">{chosen.rt_rw ? `RT/RW ${chosen.rt_rw} · ` : ''}{t('Saldo', 'Balance')} <span className="num">{rupiah(chosen.balance)}</span></p>
        </div>
        <Button variant="ghost" onClick={() => { onChange(null); setTimeout(() => inputRef.current?.focus()) }}>{t('Ganti', 'Change')}</Button>
      </div>
    )
  }

  const total = matches.length + (q.trim() ? 1 : 0)
  return (
    <div className="combo">
      <span className="combo-field">
        <Search size={20} aria-hidden className="combo-icon" />
        <input ref={inputRef} className="input" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && total ? `${listId}-${active}` : undefined} aria-label={t('Cari nasabah', 'Find a member')}
          placeholder={t('Ketik nama atau RT/RW', 'Type a name or RT/RW')} value={q}
          onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true) }} onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, total - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
            if (e.key === 'Enter') { e.preventDefault(); if (active < matches.length) { onChange(matches[active].member_id); setOpen(false) } else add() }
            if (e.key === 'Escape') setOpen(false)
          }} />
      </span>
      {open && total > 0 && (
        <ul id={listId} role="listbox" className="combo-list">
          {matches.map((m, i) => (
            <li key={m.member_id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="combo-option"
              onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(m.member_id); setOpen(false) }}>
              <span>{m.name}</span>
              <span className="combo-meta num">{m.rt_rw ? `${m.rt_rw} · ` : ''}{rupiah(m.balance)}</span>
            </li>
          ))}
          {q.trim() && (
            <li id={`${listId}-${matches.length}`} role="option" aria-selected={active === matches.length} className="combo-option combo-add"
              onMouseDown={(e) => e.preventDefault()} onClick={add}>
              <UserPlus size={20} aria-hidden /><span>{adding ? t('Menambahkan…', 'Adding…') : <>{t('Tambah nasabah baru', 'Add new member')} “{q.trim()}”</>}</span>
            </li>
          )}
        </ul>
      )}
      {members.length === 0 && !q && <p className="field-hint">{t('Belum ada nasabah. Ketik nama untuk menambahkan.', 'No members yet. Type a name to add one.')}</p>}
      {open && q && matches.length === 0 && <Chip>{t('Tidak ada yang cocok', 'No match')}</Chip>}
    </div>
  )
}
