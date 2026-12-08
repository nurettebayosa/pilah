import { describe, expect, it } from 'vitest'
import { demoEntries } from '../demo/seed'
import { checkReceipt, decodeReceipt, encodeReceipt } from './receipt'
import { deviceKeys } from './store'
import 'fake-indexeddb/auto'

describe('receipt', () => {
  it('round-trips through the QR code, verifies, and stays small enough for a phone camera', async () => {
    const log = await demoEntries('2026-12', 6, 'hp-demo', Date.UTC(2027, 0, 1))
    const dep = log.filter((e) => e.payload.type === 'deposit').sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0]
    const k = deviceKeys(log).get('hp-demo')!
    const code = await encodeReceipt({ v: 1, e: dep, k, n: 'Bu Siti Aminah', u: 'Bank Sampah Contoh (data demo)' })
    // With the URL in front this must stay inside QR version 22 at error level L (1,035 bytes),
    // which still scans from a phone screen; measured, not assumed.
    expect(code.length).toBeLessThan(950)
    const back = await decodeReceipt(code)
    expect(back.e).toEqual(dep)
    expect((await checkReceipt(back)).ok).toBe(true)
  })

  it('rejects a receipt whose weight was changed, or that was signed by another key', async () => {
    const log = await demoEntries('2026-12', 6, 'hp-demo', Date.UTC(2027, 0, 1))
    const dep = structuredClone(log.find((e) => e.payload.type === 'deposit')!)
    const k = deviceKeys(log).get('hp-demo')!
    if (dep.payload.type === 'deposit') dep.payload.lines[0].grams += 5000
    expect(await checkReceipt({ v: 1, e: dep, k })).toMatchObject({ ok: false, reason: 'edited' })
    // through the QR the hash is recomputed, so the same edit shows up as a signature that no longer fits
    const viaQr = await decodeReceipt(await encodeReceipt({ v: 1, e: dep, k }))
    expect(await checkReceipt(viaQr)).toMatchObject({ ok: false, reason: 'bad-signature' })

    const other = log.find((e) => e.payload.type === 'member_add')!
    expect(await checkReceipt({ v: 1, e: { ...other, sig: log[1].sig }, k })).toMatchObject({ ok: false, reason: 'bad-signature' })
  })
})
