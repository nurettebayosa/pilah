import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { append, exportLog, importLog, PilahDB, state, withdraw } from './store'
import { hashEntry, makeEntry, verify, GENESIS, type Entry, type Payload } from './ledger'
import { ALG, generateKey, signHash } from './sign'
import { setLang } from '../i18n'

setLang('id') // the messages below are asserted in Bahasa

const fresh = () => new PilahDB('t-' + crypto.randomUUID())

describe('store', () => {
  it('parallel appends on one device get distinct, gapless seq numbers', async () => {
    const d = fresh()
    await Promise.all(Array.from({ length: 10 }, (_, i) => append({ type: 'member_add', member_id: `m${i}`, name: `W${i}` }, d)))
    const all = await d.entries.toArray()
    expect(all.map((e) => e.seq).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    // the phone's key is registered once, first, before any signed record
    expect(all.filter((e) => e.payload.type === 'device_key').map((e) => e.seq)).toEqual([1])
  })

  it('refuses a withdrawal above the balance', async () => {
    const d = fresh()
    await append({ type: 'member_add', member_id: 'm1', name: 'Bu Siti' }, d)
    await append({ type: 'deposit', member_id: 'm1', lines: [{ category: 'botol_pet', grams: 1000, price_per_kg: 5000 }], rejected: [] }, d)
    await expect(withdraw('m1', 6000, undefined, d)).rejects.toThrow(/Saldo tidak cukup/)
    await withdraw('m1', 5000, undefined, d)
    expect((await state(d)).members.m1.balance).toBe(0)
  })

  it('import is idempotent and refuses a tampered file', async () => {
    const a = fresh(), b = fresh()
    await append({ type: 'member_add', member_id: 'm1', name: 'Bu Siti' }, a)
    await append({ type: 'deposit', member_id: 'm1', lines: [{ category: 'kardus', grams: 2000, price_per_kg: 1200 }], rejected: [] }, a)
    const file = await exportLog(a)
    expect((await importLog(file, b)).added).toBe(3) // key + member + deposit
    expect((await importLog(file, b)).added).toBe(0)
    expect((await state(b)).members.m1.balance).toBe(2400)

    const forged = structuredClone(file)
    const dep = forged.entries.find((e) => e.payload.type === 'deposit')!
    if (dep.payload.type === 'deposit') dep.payload.lines[0].grams = 20000
    const c = fresh()
    const r = await importLog(forged, c)
    expect(r.added).toBe(0)
    expect(r.problems.length).toBeGreaterThan(0)
  })

  it('a file whose chain forks from this book is held back whole, never half-written or thrown as a storage error', async () => {
    const k = await generateKey()
    const line = async (names: string[]) => {
      const out: Entry[] = []
      const all: Payload[] = [{ type: 'device_key', device_id: 'hp-9', public_key: k.pub, alg: ALG }, ...names.map((name) => ({ type: 'member_add', member_id: name, name }) as Payload)]
      for (const payload of all) {
        const e = await makeEntry({ unit_id: 'u', device_id: 'hp-9', by: 'op', payload, last: out.at(-1) })
        out.push({ ...e, sig: await signHash(k.privateKey, e.hash) })
      }
      return out
    }
    const b = fresh()
    await b.entries.bulkAdd(await line(['A', 'B']))
    // the same phone, restored from an old copy, recorded something else in the same slots and one more after
    const r = await importLog({ format: 'pilah-ledger', version: 1, exported_at: new Date().toISOString(), entries: await line(['C', 'D', 'E']) }, b)
    expect(r).toMatchObject({ added: 0, problems: [] })
    expect(r.conflicts).toHaveLength(4) // its own key record differs too: new id, same slot
    expect((await b.entries.toArray()).filter((e) => e.payload.type === 'member_add').map((e) => (e.payload as { name: string }).name).sort()).toEqual(['A', 'B'])
  })

  it('signs every entry, and a rewrite that rebuilds every hash is still caught', async () => {
    const d = fresh()
    await append({ type: 'member_add', member_id: 'm1', name: 'Bu Siti' }, d)
    await append({ type: 'deposit', member_id: 'm1', lines: [{ category: 'kardus', grams: 2000, price_per_kg: 1200 }], rejected: [] }, d)
    const log = (await exportLog(d)).entries.sort((a, b) => a.seq - b.seq)
    expect(log.every((e) => typeof e.sig === 'string')).toBe(true)
    expect(await verify(log)).toEqual([])

    // An attacker with access to storage edits the deposit and recomputes the whole chain. Hashes line up again;
    // the signatures cannot be redone without the phone's private key.
    let prev = GENESIS
    const forged: Entry[] = []
    for (const e of structuredClone(log)) {
      if (e.payload.type === 'deposit') e.payload.lines[0].grams = 20000
      const base = { ...e, prev_hash: prev }
      const hash = await hashEntry(base)
      forged.push({ ...base, hash })
      prev = hash
    }
    const problems = await verify(forged)
    expect(problems.map((p) => p.problem)).toContain('signature does not match')
    expect(problems.some((p) => p.problem.includes('hash'))).toBe(false)
  })
})
