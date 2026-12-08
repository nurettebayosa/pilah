import { describe, expect, it } from 'vitest'
import { contaminationRate, fold, makeEntry, merge, verify, type Entry, type Payload } from './ledger'

const U = 'unit-demo'

async function chain(device: string, payloads: Payload[], t0 = Date.UTC(2026, 11, 1)) {
  const out: Entry[] = []
  for (const [i, payload] of payloads.entries()) {
    out.push(await makeEntry({ unit_id: U, device_id: device, by: 'op', payload, last: out.at(-1), ts: new Date(t0 + i * 60_000).toISOString() }))
  }
  return out
}

const prices: Payload = { type: 'price_set', prices: { botol_pet: 4000, kardus: 1500 } }
const siti: Payload = { type: 'member_add', member_id: 'm1', name: 'Bu Siti', rt_rw: '03/05' }
const deposit: Payload = {
  type: 'deposit', member_id: 'm1',
  lines: [{ category: 'botol_pet', grams: 1250, price_per_kg: 4000 }, { category: 'kardus', grams: 3333, price_per_kg: 1500 }],
  rejected: [{ category: 'sachet', grams: 400, reason: 'multilayer, tidak laku' }],
}

describe('ledger', () => {
  it('derives balances in integer rupiah, rounding once per line', async () => {
    const log = await chain('hp-1', [prices, siti, deposit, { type: 'withdraw', member_id: 'm1', amount: 5000 }])
    const s = fold(log)
    // 1250 g x 4000 = 5000; 3333 g x 1500 = 4999.5 -> 5000
    expect(s.members.m1.balance).toBe(5000)
    expect(s.totals.paid_in).toBe(10000)
    expect(s.members.m1.rejected_grams).toBe(400)
    expect(contaminationRate(s.totals.accepted_grams, s.totals.rejected_grams)).toBeCloseTo(400 / 4983, 6)
  })

  it('an intact chain verifies clean', async () => {
    expect(await verify(await chain('hp-1', [prices, siti, deposit]))).toEqual([])
  })

  it('detects an edited old entry, even if the editor recomputes its hash', async () => {
    const log = await chain('hp-1', [prices, siti, deposit])
    const tampered = structuredClone(log)
    ;(tampered[2].payload as Extract<Payload, { type: 'deposit' }>).lines[0].grams = 12500
    expect((await verify(tampered)).map((p) => p.problem)).toContain('content does not match its hash (edited)')
    // re-hashing the edited entry moves the break to the link of the next entry instead of hiding it
    const log2 = await chain('hp-1', [prices, siti, deposit, { type: 'withdraw', member_id: 'm1', amount: 1000 }])
    const t2 = structuredClone(log2)
    ;(t2[2].payload as Extract<Payload, { type: 'deposit' }>).lines[0].grams = 12500
    const { hashEntry } = await import('./ledger')
    t2[2].hash = await hashEntry(t2[2])
    expect((await verify(t2)).map((p) => p.problem)).toContain('link to previous entry is broken')
  })

  it('detects a deleted entry', async () => {
    const log = await chain('hp-1', [prices, siti, deposit])
    const problems = await verify([log[0], log[2]])
    expect(problems.length).toBeGreaterThan(0)
  })

  it('merging the same log twice adds nothing (idempotent) and two devices converge', async () => {
    const a = await chain('hp-1', [prices, siti, deposit])
    const b = await chain('hp-2', [{ type: 'withdraw', member_id: 'm1', amount: 2000 }], Date.UTC(2026, 11, 2))
    const once = merge(a, b)
    const twice = merge(once.entries, b)
    expect(once.added).toBe(1)
    expect(twice.added).toBe(0)
    expect(fold(merge(b, a).entries)).toEqual(fold(once.entries))
    expect(await verify(once.entries)).toEqual([])
  })

  it('never overwrites a conflicting copy of the same entry', async () => {
    const a = await chain('hp-1', [prices, siti, deposit])
    const forged = structuredClone(a)
    forged[2].hash = 'f'.repeat(64)
    const r = merge(a, forged)
    expect(r.conflicts).toHaveLength(1)
    expect(r.entries.find((e) => e.id === a[2].id)?.hash).toBe(a[2].hash)
  })

  it('rejects invalid payloads before they reach the chain', async () => {
    await expect(makeEntry({ unit_id: U, device_id: 'hp-1', by: 'op', payload: { ...deposit, lines: [{ category: 'botol_pet', grams: 1.5, price_per_kg: 4000 }] } as Payload }))
      .rejects.toThrow(/positive integer/)
    await expect(makeEntry({ unit_id: U, device_id: 'hp-1', by: 'op', payload: { type: 'withdraw', member_id: 'm1', amount: 0 } }))
      .rejects.toThrow(/positive integer/)
  })
})
