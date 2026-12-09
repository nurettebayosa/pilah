import { describe, expect, it } from 'vitest'
import { fold, merge, verify } from '../ledger/ledger'
import { semester } from '../report/report'
import { demoEntries } from './seed'

describe('demo data', () => {
  it('is a valid chain with no negative balances, deterministic', async () => {
    const a = await demoEntries('2026-12', 6, 'hp-demo', Date.UTC(2027, 0, 1))
    expect(await verify(a)).toEqual([])
    const s = fold(a)
    expect(Object.values(s.members).every((m) => m.balance >= 0)).toBe(true)
    const b = await demoEntries('2026-12', 6, 'hp-demo', Date.UTC(2027, 0, 1))
    expect(b.map((e) => e.payload)).toEqual(a.map((e) => e.payload))
    // same ids and hashes on every phone, so two demo phones merge without a single conflict
    expect(b.map((e) => [e.id, e.hash])).toEqual(a.map((e) => [e.id, e.hash]))
    const later = await demoEntries('2026-12', 6, 'hp-demo', Date.UTC(2027, 0, 9))
    expect(merge(a, later)).toMatchObject({ added: later.length - a.length, conflicts: [] })
    const r = semester(a, 'demo', '2026-12', true)
    console.log(a.length, 'entries', r.totals.deposits, 'deposits', (r.totals.accepted_grams / 1000).toFixed(1), 'kg',
      (r.totals.contamination * 100).toFixed(1) + '%', 'Rp', r.totals.paid_in, r.months.map((m) => (m.contamination * 100).toFixed(1)).join(' '))
  })

  it('never dates an entry after now', async () => {
    const now = Date.UTC(2026, 11, 8, 4, 0)
    const a = await demoEntries('2026-12', 6, 'hp-demo', now)
    expect(a.every((e) => Date.parse(e.ts) <= now)).toBe(true)
    expect(await verify(a)).toEqual([])
    expect(a.some((e) => e.ts.startsWith('2026-12-06'))).toBe(true)
  })
})
