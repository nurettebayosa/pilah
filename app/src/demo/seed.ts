/**
 * Demo data for a fictional unit. Every screen that shows it carries a "Data demo" label.
 * Deliberately has NO built-in improvement trend: contamination varies at random around a fixed level,
 * so the demo never implies an impact result Pilah has not measured in the field.
 */
import { makeEntry, type Entry, type Payload } from '../ledger/ledger'
import { ALG, b64url, signHash } from '../ledger/sign'
import taxonomy from '../taxonomy.json'

export const DEMO_UNIT = 'Bank Sampah Contoh (data demo)'

/** The demo phone's signing key. Public on purpose: it only ever signs the fictional demo unit. */
const DEMO_KEY: JsonWebKey = { kty: 'EC', crv: 'P-256', x: 'lQM5Z-W2FjI4NGv7OXcT9xdRzoI-4KO_nV_NmTkK1aw', y: 'VYRKc6Dq2AyYN6q3BwDFvFyxJBOL-M1FRWUeJNvYa-0', d: 'NdaNAW4WkvpPVKEC2aQ1aS907QnEf7lZxmNwUyN_Nbc' }
const DEMO_PUB = b64url(new Uint8Array([4, ...base64urlBytes(DEMO_KEY.x!), ...base64urlBytes(DEMO_KEY.y!)]))
function base64urlBytes(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

const NAMES = ['Bu Siti Aminah', 'Bu Rina Wulandari', 'Pak Darto', 'Bu Yuyun', 'Bu Kartini', 'Pak Ujang', 'Bu Lilis', 'Bu Nining',
  'Pak Asep', 'Bu Euis', 'Bu Dewi Sartika', 'Pak Hendra', 'Bu Wati', 'Bu Neneng', 'Pak Rahmat', 'Bu Tuti', 'Bu Iis', 'Pak Dadang',
  'Bu Ani', 'Bu Ratna', 'Pak Komar', 'Bu Enok', 'Bu Popon', 'Pak Jajang']

/** Small deterministic PRNG so the demo looks the same on every device. */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
}

/** Fixed ids, so the demo book is the same record for record on every phone and two demo phones merge cleanly. */
const demoId = (device: string, seq: number) =>
  `00000000-0000-4000-8000-${[...device].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, '0').slice(-4)}${seq.toString(16).padStart(8, '0')}`

/** Six months of demo activity ending this month. Nothing is dated in the future: days after `now` are skipped. */
export async function demoEntries(endMonth = new Date().toISOString().slice(0, 7), months = 6, device_id = 'hp-demo', now = Date.now()): Promise<Entry[]> {
  const r = rng(20261208)
  const out: Entry[] = []
  const key = await crypto.subtle.importKey('jwk', DEMO_KEY, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const push = async (payload: Payload, ts: string) => {
    if (Date.parse(ts) > now) return // keep drawing random numbers so earlier months stay identical
    const e = await makeEntry({ unit_id: 'unit-demo', device_id, by: 'Bu Ketua (demo)', payload, last: out.at(-1), ts, id: demoId(device_id, out.length + 1) })
    out.push({ ...e, sig: await signHash(key, e.hash) })
  }
  const prices = Object.fromEntries(taxonomy.ledger_categories.map((c) => [c.key, c.example_price]))
  const [y, m] = endMonth.split('-').map(Number)
  const start = Date.UTC(y, m - months, 1, 1, 0)
  await push({ type: 'device_key', device_id, public_key: DEMO_PUB, alg: ALG }, new Date(start - 60_000).toISOString())
  await push({ type: 'price_set', prices }, new Date(start).toISOString())
  for (const [i, name] of NAMES.entries()) {
    await push({ type: 'member_add', member_id: `m${String(i + 1).padStart(3, '0')}`, name, rt_rw: `0${1 + (i % 4)}/05` },
      new Date(start + (i + 1) * 60_000).toISOString())
  }
  const sellable = ['botol_pet', 'gelas_plastik', 'kardus', 'kertas_hvs', 'kaleng_logam', 'tutup_botol', 'plastik_keras', 'minyak_jelantah']
  // two deposit days a month (Sabtu pagi), 08:00-11:00 WIB
  for (let mi = 0; mi < months; mi++) {
    for (const day of [6, 20]) {
      const base = Date.UTC(y, m - months + mi, day, 1, 0)
      const comers = NAMES.map((_, i) => i).filter(() => r() < 0.55)
      for (const [k, i] of comers.entries()) {
        const lines = sellable.filter(() => r() < 0.35).map((cat) => ({
          category: cat, grams: Math.round((200 + r() * 3800) / 10) * 10, price_per_kg: prices[cat] as number,
        }))
        if (!lines.length) lines.push({ category: 'kardus', grams: 1000 + Math.round(r() * 200) * 10, price_per_kg: prices.kardus as number })
        const rejected = r() < 0.45 ? [{ category: r() < 0.8 ? 'residu' : 'b3', grams: Math.round((50 + r() * 900) / 10) * 10,
          reason: ['Sachet / kemasan berlapis', 'Kresek berminyak', 'Styrofoam', 'Baterai / lampu'][Math.floor(r() * 4)] }] : []
        await push({ type: 'deposit', member_id: `m${String(i + 1).padStart(3, '0')}`, lines, rejected },
          new Date(base + k * 6 * 60_000).toISOString())
      }
    }
    // a few withdrawals each month
    for (let w = 0; w < 3; w++) {
      const i = Math.floor(r() * NAMES.length)
      const amount = 5000 + Math.floor(r() * 4) * 5000
      const id = `m${String(i + 1).padStart(3, '0')}`
      const bal = balanceOf(out, id)
      if (bal >= amount) await push({ type: 'withdraw', member_id: id, amount }, new Date(Date.UTC(y, m - months + mi, 26, 2, w)).toISOString())
    }
  }
  return out
}

function balanceOf(entries: Entry[], member_id: string): number {
  let b = 0
  for (const e of entries) {
    const p = e.payload
    if (p.type === 'deposit' && p.member_id === member_id) for (const l of p.lines) b += Math.round((l.grams * l.price_per_kg) / 1000)
    if (p.type === 'withdraw' && p.member_id === member_id) b -= p.amount
  }
  return b
}
