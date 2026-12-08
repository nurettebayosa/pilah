/**
 * The feedback loop that is meant to move the impact metric: each receipt tells the member how this
 * deposit's sorting compares with their own recent deposits, and gives one tip for the thing they most
 * often get rejected for. Computed from the ledger only; nothing is stored.
 */
import { contaminationRate, type Entry } from './ledger'

export interface Nudge {
  /** rejected share of this deposit, 0..1 */
  now: number
  /** rejected share over the member's previous deposits (up to `window`), or null on a first deposit */
  before: number | null
  /** how many earlier deposits `before` covers */
  count: number
  trend: 'better' | 'same' | 'worse' | 'first'
  /** most frequent reject reason over this and the earlier deposits, by weight */
  topReason: string | null
}

const share = (e: Entry) => {
  if (e.payload.type !== 'deposit') return { acc: 0, rej: 0 }
  return { acc: e.payload.lines.reduce((s, l) => s + l.grams, 0), rej: e.payload.rejected.reduce((s, r) => s + r.grams, 0) }
}

/** `entries` in ledger order. Differences under 2 points count as "same", so noise is not praised or blamed. */
export function nudgeFor(entries: Entry[], target: Entry, window = 3): Nudge | null {
  if (target.payload.type !== 'deposit') return null
  const member = target.payload.member_id
  const earlier: Entry[] = []
  for (const e of entries) {
    if (e.id === target.id) break
    if (e.payload.type === 'deposit' && e.payload.member_id === member) earlier.push(e)
  }
  const prev = earlier.slice(-window)
  const cur = share(target)
  const now = contaminationRate(cur.acc, cur.rej)
  const sum = prev.map(share).reduce((a, b) => ({ acc: a.acc + b.acc, rej: a.rej + b.rej }), { acc: 0, rej: 0 })
  const before = prev.length ? contaminationRate(sum.acc, sum.rej) : null

  const byReason = new Map<string, number>()
  for (const e of [...prev, target]) if (e.payload.type === 'deposit')
    for (const r of e.payload.rejected) if (r.reason) byReason.set(r.reason, (byReason.get(r.reason) ?? 0) + r.grams)
  const topReason = [...byReason.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

  const d = before === null ? 0 : now - before
  const trend = before === null ? 'first' : d <= -0.02 ? 'better' : d >= 0.02 ? 'worse' : 'same'
  return { now, before, count: prev.length, trend, topReason }
}
