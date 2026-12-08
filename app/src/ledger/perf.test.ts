/**
 * Timing, not correctness: `PERF=1 npx vitest run src/ledger/perf.test.ts`. Prints how long a full re-check
 * of the book takes as it grows (hashes + links + ECDSA signatures), and how long balances take to fold.
 */
import { describe, expect, it } from 'vitest'
import { fold, makeEntry, verify, type Entry, type Payload } from './ledger'
import { ALG, generateKey, signHash } from './sign'

async function book(n: number) {
  const k = await generateKey()
  const out: Entry[] = []
  const pays: Payload[] = [{ type: 'device_key', device_id: 'hp', public_key: k.pub, alg: ALG }, { type: 'member_add', member_id: 'm1', name: 'Bu Siti' }]
  for (let i = 0; i < n; i++) pays.push({ type: 'deposit', member_id: 'm1', lines: [{ category: 'kardus', grams: 1000 + i, price_per_kg: 1200 }], rejected: [] })
  for (const [i, payload] of pays.entries()) {
    const e = await makeEntry({ unit_id: 'u', device_id: 'hp', by: 'op', payload, last: out.at(-1), ts: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString() })
    out.push({ ...e, sig: await signHash(k.privateKey, e.hash) })
  }
  return out
}

const time = async (f: () => unknown, runs = 3) => {
  const ms: number[] = []
  for (let i = 0; i < runs; i++) { const t0 = performance.now(); await f(); ms.push(performance.now() - t0) }
  return Math.min(...ms)
}

describe.skipIf(!import.meta.env.PERF && !(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PERF)('performance', () => {
  it('verify and fold at 1k and 10k entries', async () => {
    for (const n of [1_000, 10_000]) {
      const b = await book(n)
      const first = await time(() => verify(b), 1) // cold: every signature checked
      const again = await time(() => verify(b)) // what the app pays after each new record
      const f = await time(() => fold(b))
      console.log(`PERF n=${n} verify cold=${first.toFixed(0)}ms (${((first / b.length) * 1000).toFixed(0)}µs/entry) warm=${again.toFixed(0)}ms fold=${f.toFixed(1)}ms`)
      expect(await verify(b)).toEqual([])
    }
  }, 600_000)
})
