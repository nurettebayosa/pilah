/**
 * Demo data for a fictional unit. Every screen that shows it carries a "Data demo" label.
 * Deliberately has NO built-in improvement trend: contamination varies at random around a fixed level,
 * so the demo never implies an impact result Pilah has not measured in the field.
 */
import { makeEntry, type Entry, type Payload } from '../ledger/ledger'
import taxonomy from '../taxonomy.json'

export const DEMO_UNIT = 'Bank Sampah Contoh (data demo)'

const NAMES = ['Bu Siti Aminah', 'Bu Rina Wulandari', 'Pak Darto', 'Bu Yuyun', 'Bu Kartini', 'Pak Ujang', 'Bu Lilis', 'Bu Nining',
  'Pak Asep', 'Bu Euis', 'Bu Dewi Sartika', 'Pak Hendra', 'Bu Wati', 'Bu Neneng', 'Pak Rahmat', 'Bu Tuti', 'Bu Iis', 'Pak Dadang',
  'Bu Ani', 'Bu Ratna', 'Pak Komar', 'Bu Enok', 'Bu Popon', 'Pak Jajang']

/** Small deterministic PRNG so the demo looks the same on every device. */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
}

/** Six months of demo activity ending this month. Nothing is dated in the future: days after `now` are skipped. */
export async function demoEntries(endMonth = new Date().toISOString().slice(0, 7), months = 6, device_id = 'hp-demo', now = Date.now()): Promise<Entry[]> {
  const r = rng(20261208)
  const out: Entry[] = []
  const push = async (payload: Payload, ts: string) => {
    if (Date.parse(ts) > now) return // keep drawing random numbers so earlier months stay identical
    out.push(await makeEntry({ unit_id: 'unit-demo', device_id, by: 'Bu Ketua (demo)', payload, last: out.at(-1), ts }))
  }
  const prices = Object.fromEntries(taxonomy.ledger_categories.map((c) => [c.key, c.example_price]))
  const [y, m] = endMonth.split('-').map(Number)
  const start = Date.UTC(y, m - months, 1, 1, 0)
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
          reason: ['sachet/kemasan berlapis', 'kresek berminyak', 'styrofoam', 'baterai'][Math.floor(r() * 4)] }] : []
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
      if (bal >= amount) await push({ type: 'withdraw', member_id: id, amount, note: 'tarik tunai' }, new Date(Date.UTC(y, m - months + mi, 26, 2, w)).toISOString())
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
