import { describe, expect, it } from 'vitest'
import { makeEntry, type Entry, type Payload } from '../ledger/ledger'
import { monthKey, monthly, semester, toCSV } from './report'

async function log(items: [string, Payload][]) {
  const out: Entry[] = []
  for (const [ts, payload] of items) out.push(await makeEntry({ unit_id: 'u', device_id: 'hp', by: 'op', payload, last: out.at(-1), ts }))
  return out
}
const dep = (member_id: string, grams: number, rejected = 0): Payload => ({
  type: 'deposit', member_id, lines: [{ category: 'botol_pet', grams, price_per_kg: 5000 }],
  rejected: rejected ? [{ category: 'residu', grams: rejected, reason: 'sachet' }] : [],
})

describe('reports', () => {
  it('buckets by WIB month, not UTC', () => {
    expect(monthKey('2026-06-30T18:30:00Z')).toBe('2026-07') // 01:30 WIB on 1 July
  })

  it('monthly rows carry contamination and active members', async () => {
    const e = await log([
      ['2026-07-02T02:00:00Z', dep('a', 1000, 1000)],
      ['2026-07-09T02:00:00Z', dep('b', 2000)],
      ['2026-08-03T02:00:00Z', dep('a', 3000, 300)],
    ])
    const rows = monthly(e)
    expect(rows.map((r) => r.month)).toEqual(['2026-07', '2026-08'])
    expect(rows[0].active_members).toBe(2)
    expect(rows[0].contamination).toBeCloseTo(0.25)
    expect(rows[1].contamination).toBeCloseTo(300 / 3300)
  })

  it('semester covers exactly 6 months and totals them', async () => {
    const e = await log([
      ['2026-06-15T02:00:00Z', dep('x', 9000)], // outside (Jul-Dec window)
      ['2026-07-02T02:00:00Z', dep('a', 1000, 500)],
      ['2026-12-20T02:00:00Z', dep('b', 2000, 100)],
    ])
    const r = semester(e, 'Unit Demo', '2026-12', true)
    expect(r.period).toEqual({ from: '2026-07', to: '2026-12' })
    expect(r.totals.accepted_grams).toBe(3000)
    expect(r.totals.active_members).toBe(2)
    expect(r.contamination_first).toBeCloseTo(500 / 1500)
    expect(r.contamination_last).toBeCloseTo(100 / 2100)
  })

  it('CSV uses decimal commas and escapes quotes', async () => {
    const e = await log([['2026-07-02T02:00:00Z', dep('a', 1250)]])
    const csv = toCSV(monthly(e), ['botol_pet'])
    expect(csv.split('\r\n')[1]).toBe('"2026-07";"1";"1";"1,25";"0,00";"0,0";"6250";"0";"1,25"')
  })
})
