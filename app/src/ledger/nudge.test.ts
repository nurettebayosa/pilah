import { describe, expect, it } from 'vitest'
import { makeEntry, type Entry, type Payload } from './ledger'
import { nudgeFor } from './nudge'

async function log(payloads: Payload[]) {
  const out: Entry[] = []
  for (const [i, payload] of payloads.entries())
    out.push(await makeEntry({ unit_id: 'u', device_id: 'hp', by: 'op', payload, last: out.at(-1), ts: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }))
  return out
}
const dep = (member: string, acc: number, rej: number, reason = 'Sachet / kemasan berlapis'): Payload => ({
  type: 'deposit', member_id: member,
  lines: [{ category: 'kardus', grams: acc, price_per_kg: 1000 }],
  rejected: rej ? [{ category: 'residu', grams: rej, reason }] : [],
})

describe('nudge', () => {
  it('compares a deposit with the member’s own previous three, ignoring other members', async () => {
    const l = await log([dep('a', 800, 200), dep('b', 100, 900), dep('a', 900, 100), dep('a', 850, 150), dep('a', 950, 50)])
    const n = nudgeFor(l, l[4])!
    expect(n.count).toBe(3)
    expect(n.before).toBeCloseTo(450 / 3000, 6)
    expect(n.now).toBeCloseTo(0.05, 6)
    expect(n.trend).toBe('better')
    expect(n.topReason).toBe('Sachet / kemasan berlapis')
  })

  it('says nothing about a trend on a first deposit and treats small moves as the same', async () => {
    const l = await log([dep('a', 900, 100), dep('a', 890, 110)])
    expect(nudgeFor(l, l[0])!.trend).toBe('first')
    expect(nudgeFor(l, l[1])!.trend).toBe('same')
  })

  it('names the reason with the most rejected weight', async () => {
    const l = await log([dep('a', 500, 100, 'Styrofoam'), dep('a', 500, 300, 'Kresek berminyak')])
    expect(nudgeFor(l, l[1])!.topReason).toBe('Kresek berminyak')
  })
})
