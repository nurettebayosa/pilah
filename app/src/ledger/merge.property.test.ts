/**
 * Property tests for the multi-phone story: phones record offline, then swap backup files in any order,
 * any number of times, including stale copies. Whatever happens, every phone must end with the same book,
 * no deposit counted twice, and a chain that still verifies.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fold, lineValue, makeEntry, merge, verify, type Entry, type Payload, type RejectLine } from './ledger'
import { ALG, generateKey, signHash } from './sign'

const MEMBERS = ['m1', 'm2', 'm3']

const payloadArb: fc.Arbitrary<Payload> = fc.oneof(
  fc.record({
    type: fc.constant('deposit' as const),
    member_id: fc.constantFrom(...MEMBERS),
    lines: fc.array(fc.record({
      category: fc.constantFrom('botol_pet', 'kardus', 'kaleng_logam'),
      grams: fc.integer({ min: 1, max: 20_000 }),
      price_per_kg: fc.integer({ min: 0, max: 10_000 }),
    }), { minLength: 1, maxLength: 3 }),
    rejected: fc.constant<RejectLine[]>([]),
  }),
  fc.record({ type: fc.constant('withdraw' as const), member_id: fc.constantFrom(...MEMBERS), amount: fc.integer({ min: 1, max: 5_000 }) }),
)

/** One phone's signed chain: its key first, then the members, then the random activity. */
async function phone(device: string, payloads: Payload[], offset: number): Promise<Entry[]> {
  const k = await generateKey()
  const all: Payload[] = [
    { type: 'device_key', device_id: device, public_key: k.pub, alg: ALG },
    ...MEMBERS.map((m) => ({ type: 'member_add' as const, member_id: m, name: m })),
    ...payloads,
  ]
  const out: Entry[] = []
  for (const [i, payload] of all.entries()) {
    const e = await makeEntry({ unit_id: 'u', device_id: device, by: 'op', payload, last: out.at(-1), ts: new Date(Date.UTC(2026, 11, 1) + i * 60_000 + offset).toISOString() })
    out.push({ ...e, sig: await signHash(k.privateKey, e.hash) })
  }
  return out
}

/** A random history of exchanges: each step hands some prefix (a stale or fresh backup) of one phone's log to the book. */
const exchangesArb = (phones: number) =>
  fc.array(fc.record({ from: fc.nat({ max: phones - 1 }), upto: fc.double({ min: 0, max: 1, noNaN: true }) }), { maxLength: 12 })

describe('merge, property-based', () => {
  it('any order of backups, stale or repeated, converges to the same book with nothing double counted', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.array(payloadArb, { maxLength: 8 }), { minLength: 2, maxLength: 3 }),
        exchangesArb(3), exchangesArb(3),
        async (activity, xs, ys) => {
          const logs = await Promise.all(activity.map((p, i) => phone(`hp-${i}`, p, i * 7)))
          const replay = (steps: { from: number; upto: number }[]) => {
            let book: Entry[] = []
            for (const s of steps) {
              const log = logs[s.from % logs.length]
              book = merge(book, log.slice(0, Math.ceil(log.length * s.upto))).entries
            }
            for (const log of logs) book = merge(book, log).entries // finally everyone syncs everything
            return book
          }
          const a = replay(xs), b = replay(ys)

          // same entries in the same order on both "phones"
          expect(a.map((e) => e.id)).toEqual(b.map((e) => e.id))
          // no entry twice
          expect(new Set(a.map((e) => e.id)).size).toBe(a.length)
          expect(a.length).toBe(logs.reduce((s, l) => s + l.length, 0))
          // money: what members were paid equals the deposits that exist, once each
          const expected = logs.flat().reduce((s, e) => s + (e.payload.type === 'deposit' ? e.payload.lines.reduce((t, l) => t + lineValue(l), 0) : 0), 0)
          expect(fold(a).totals.paid_in).toBe(expected)
          expect(fold(a)).toEqual(fold(b))
          // and the merged book still verifies: every chain intact and signed
          expect(await verify(a)).toEqual([])
        },
      ),
      { numRuns: 40 },
    )
  }, 120_000)

  it('merge is idempotent and order-independent for any two logs', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(payloadArb, { maxLength: 6 }), fc.array(payloadArb, { maxLength: 6 }), async (p, q) => {
        const [x, y] = await Promise.all([phone('hp-a', p, 0), phone('hp-b', q, 3)])
        const xy = merge(x, y).entries
        expect(merge(y, x).entries).toEqual(xy)
        expect(merge(xy, y).added).toBe(0)
        expect(merge(xy, x).added).toBe(0)
      }),
      { numRuns: 40 },
    )
  }, 120_000)
})
