import { describe, expect, it } from 'vitest'
import { fold, verify } from '../ledger/ledger'
import { semester } from '../report/report'
import { demoEntries } from './seed'

describe('demo data', () => {
  it('is a valid chain with no negative balances, deterministic', async () => {
    const a = await demoEntries()
    expect(await verify(a)).toEqual([])
    const s = fold(a)
    expect(Object.values(s.members).every((m) => m.balance >= 0)).toBe(true)
    const b = await demoEntries()
    expect(b.map((e) => e.payload)).toEqual(a.map((e) => e.payload))
    const r = semester(a, 'demo', '2026-12', true)
    console.log(a.length, 'entries', r.totals.deposits, 'deposits', (r.totals.accepted_grams / 1000).toFixed(1), 'kg',
      (r.totals.contamination * 100).toFixed(1) + '%', 'Rp', r.totals.paid_in, r.months.map((m) => (m.contamination * 100).toFixed(1)).join(' '))
  })
})
