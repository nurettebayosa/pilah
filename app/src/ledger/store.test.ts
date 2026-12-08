import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { append, exportLog, importLog, PilahDB, state, withdraw } from './store'
import { setLang } from '../i18n'

setLang('id') // the messages below are asserted in Bahasa

const fresh = () => new PilahDB('t-' + crypto.randomUUID())

describe('store', () => {
  it('parallel appends on one device get distinct, gapless seq numbers', async () => {
    const d = fresh()
    await Promise.all(Array.from({ length: 10 }, (_, i) => append({ type: 'member_add', member_id: `m${i}`, name: `W${i}` }, d)))
    const seqs = (await d.entries.toArray()).map((e) => e.seq).sort((a, b) => a - b)
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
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
    expect((await importLog(file, b)).added).toBe(2)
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
})
