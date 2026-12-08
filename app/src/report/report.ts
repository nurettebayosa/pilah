/**
 * Reports derived from the ledger. Nothing here is stored: every figure is recomputed from entries,
 * so a report always matches the buku tabungan it came from (and carries the chain's verification result).
 *
 * Permen LHK 14/2021: Pasal 12 asks each unit to record waste type and volume; Pasal 15 asks for a
 * monitoring report to the partner government at least once every 6 months; Pasal 16(2)(a) evaluates
 * "jumlah dan jenis Sampah" sorted, collected and reused. The 6-month report below covers exactly that
 * quantitative part. Facilities, surroundings and governance (Pasal 16(2)(b-d)) stay as fields the
 * operator fills in, because software cannot know them.
 */
import { contaminationRate, order, type Entry } from '../ledger/ledger'

export interface MonthRow {
  month: string // YYYY-MM, in the unit's local time
  deposits: number
  active_members: number
  accepted_grams: number
  rejected_grams: number
  contamination: number // 0..1
  paid_in: number // rupiah credited to members
  paid_out: number // rupiah withdrawn
  by_category: Record<string, number> // accepted grams
  rejected_by_reason: Record<string, number> // rejected grams per category
}

/** Month key in a fixed UTC offset (WIB = +7 by default), so reports do not depend on the phone's timezone. */
export const monthKey = (iso: string, offsetHours = 7) => new Date(Date.parse(iso) + offsetHours * 3_600_000).toISOString().slice(0, 7)

export function monthly(entries: Entry[], offsetHours = 7): MonthRow[] {
  const rows = new Map<string, MonthRow & { _members: Set<string> }>()
  const row = (m: string) => {
    let r = rows.get(m)
    if (!r) {
      r = { month: m, deposits: 0, active_members: 0, accepted_grams: 0, rejected_grams: 0, contamination: 0, paid_in: 0,
            paid_out: 0, by_category: {}, rejected_by_reason: {}, _members: new Set() }
      rows.set(m, r)
    }
    return r
  }
  for (const e of order(entries)) {
    const p = e.payload
    const r = row(monthKey(e.ts, offsetHours))
    if (p.type === 'deposit') {
      r.deposits++
      r._members.add(p.member_id)
      for (const l of p.lines) {
        r.accepted_grams += l.grams
        r.paid_in += Math.round((l.grams * l.price_per_kg) / 1000)
        r.by_category[l.category] = (r.by_category[l.category] ?? 0) + l.grams
      }
      for (const x of p.rejected) {
        r.rejected_grams += x.grams
        r.rejected_by_reason[x.category] = (r.rejected_by_reason[x.category] ?? 0) + x.grams
      }
    } else if (p.type === 'withdraw') r.paid_out += p.amount
    else if (p.type === 'correction') {
      r.paid_in += p.amount
      if (p.grams) r.accepted_grams += p.grams
    }
  }
  return [...rows.values()]
    .filter((r) => r.deposits || r.paid_out || r.paid_in)
    .map(({ _members, ...r }) => ({ ...r, active_members: _members.size, contamination: contaminationRate(r.accepted_grams, r.rejected_grams) }))
    .sort((a, b) => a.month.localeCompare(b.month))
}

export interface SemesterReport {
  unit_name: string
  period: { from: string; to: string } // YYYY-MM inclusive
  months: MonthRow[]
  totals: Omit<MonthRow, 'month' | 'active_members'> & { active_members: number }
  contamination_first: number | null
  contamination_last: number | null
  chain_ok: boolean
  entries_count: number
  generated_at: string
}

/** The 6-month report for the local government: the 6 months ending at `endMonth` (YYYY-MM). */
export function semester(entries: Entry[], unit_name: string, endMonth: string, chain_ok: boolean, offsetHours = 7): SemesterReport {
  const [y, m] = endMonth.split('-').map(Number)
  const start = new Date(Date.UTC(y, m - 6, 1)).toISOString().slice(0, 7)
  const inRange = entries.filter((e) => { const k = monthKey(e.ts, offsetHours); return k >= start && k <= endMonth })
  const months = monthly(inRange, offsetHours)
  const members = new Set(inRange.flatMap((e) => (e.payload.type === 'deposit' ? [e.payload.member_id] : [])))
  const sum = (f: (r: MonthRow) => number) => months.reduce((s, r) => s + f(r), 0)
  const merge = (f: (r: MonthRow) => Record<string, number>) =>
    months.reduce<Record<string, number>>((acc, r) => { for (const [k, v] of Object.entries(f(r))) acc[k] = (acc[k] ?? 0) + v; return acc }, {})
  const accepted = sum((r) => r.accepted_grams), rejected = sum((r) => r.rejected_grams)
  return {
    unit_name, period: { from: start, to: endMonth }, months,
    totals: {
      deposits: sum((r) => r.deposits), active_members: members.size, accepted_grams: accepted, rejected_grams: rejected,
      contamination: contaminationRate(accepted, rejected), paid_in: sum((r) => r.paid_in), paid_out: sum((r) => r.paid_out),
      by_category: merge((r) => r.by_category), rejected_by_reason: merge((r) => r.rejected_by_reason),
    },
    contamination_first: months.length ? months[0].contamination : null,
    contamination_last: months.length ? months[months.length - 1].contamination : null,
    chain_ok, entries_count: inRange.length, generated_at: new Date().toISOString(),
  }
}

/** CSV with a header row, Indonesian decimal comma for kg, quoted fields. */
export function toCSV(rows: MonthRow[], categories: string[]): string {
  const kg = (g: number) => (g / 1000).toFixed(2).replace('.', ',')
  const head = ['bulan', 'jumlah_setoran', 'nasabah_aktif', 'diterima_kg', 'ditolak_kg', 'kontaminasi_persen', 'rupiah_masuk', 'rupiah_keluar',
    ...categories.map((c) => `${c}_kg`)]
  const lines = rows.map((r) => [r.month, r.deposits, r.active_members, kg(r.accepted_grams), kg(r.rejected_grams),
    (r.contamination * 100).toFixed(1).replace('.', ','), r.paid_in, r.paid_out, ...categories.map((c) => kg(r.by_category[c] ?? 0))])
  return [head, ...lines].map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')
}
