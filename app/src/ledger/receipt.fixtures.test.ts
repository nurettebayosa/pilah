/**
 * Writes receipt codes for tools/verify_receipt.py, the independent checker, so the Python and the app are
 * tested against the same bytes: `PILAH_FIXTURES=1 npx vitest run receipt.fixtures`, then
 * `python tools/verify_receipt.py --selftest`. Skipped in a normal test run.
 */
import { describe, it } from 'vitest'
import { makeEntry, type Entry } from './ledger'
import { encodeReceipt } from './receipt'
import { generateKey, signHash } from './sign'

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}

describe.skipIf(!env.PILAH_FIXTURES)('receipt fixtures for the Python checker', () => {
  it('writes genuine, edited and wrong-key receipts', async () => {
    const k = await generateKey(), other = await generateKey()
    const sign = async (e: Omit<Entry, 'sig'>, key = k) => ({ ...e, sig: await signHash(key.privateKey, e.hash) }) as Entry
    const deposit = await sign(await makeEntry({
      unit_id: 'unit-a', device_id: 'hp-1', by: 'Bu Rina', ts: '2026-12-08T09:15:00.000Z', last: undefined,
      payload: { type: 'deposit', member_id: 'm-7', lines: [{ category: 'botol_pet', grams: 2400, price_per_kg: 4100 }, { category: 'kardus', grams: 3250, price_per_kg: 1800 }],
        rejected: [{ category: 'residu', grams: 600, reason: 'Sachet / kemasan berlapis' }] },
    }))
    // Non-ASCII, quotes, a newline and a slash, so both sides must serialise text exactly the same way.
    const withdraw = await sign(await makeEntry({
      unit_id: 'unit-a', device_id: 'hp-1', by: 'Bu Rina', ts: '2026-12-08T10:00:00.000Z', last: deposit,
      payload: { type: 'withdraw', member_id: 'm-7', amount: 5000, note: 'Bayar listrik – “lunas” é\nRT 03/RW 05' },
    }))
    const edited = structuredClone(deposit)
    if (edited.payload.type === 'deposit') edited.payload.lines[0].grams += 5000
    const out = {
      genuine: await encodeReceipt({ v: 1, e: deposit, k: k.pub, n: 'Bu Siti Aminah', u: 'Bank Sampah Melati' }),
      genuine_text: await encodeReceipt({ v: 1, e: withdraw, k: k.pub }),
      edited: await encodeReceipt({ v: 1, e: edited, k: k.pub }),
      wrong_key: await encodeReceipt({ v: 1, e: deposit, k: other.pub }),
      expect: { genuine: true, genuine_text: true, edited: false, wrong_key: false },
    }
    // node:fs is loaded at run time so the app's type check (browser types only) never sees it.
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { writeFileSync(path: URL, data: string): void }
    fs.writeFileSync(new URL('../../../tools/fixtures/receipts.json', import.meta.url), JSON.stringify(out, null, 1))
  })
})
