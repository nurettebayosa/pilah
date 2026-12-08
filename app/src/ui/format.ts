const rp = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const kgFmt = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

/** Rp 12.500 */
export const rupiah = (n: number) => `Rp${n < 0 ? '−' : ''}${rp.format(Math.abs(n))}`
/** 1,25 kg */
export const kg = (grams: number) => `${kgFmt.format(grams / 1000)} kg`
export const percent = (x: number) => `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(x * 100)}%`

/** Parses "1,25" or "1.25" kg typed by a person into integer grams. Returns null when not a number. */
export function parseKg(text: string): number | null {
  const t = text.trim().replace(/\s/g, '').replace(',', '.')
  if (!t) return 0
  if (!/^\d*\.?\d{0,3}$/.test(t)) return null
  const v = Number(t)
  return Number.isFinite(v) ? Math.round(v * 1000) : null
}

const kgInput = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3, useGrouping: false })
/** For the input box: no thousands dot, so it parses back the same (1234,5 not 1.234,5). */
export const gramsToInput = (g: number) => (g ? kgInput.format(g / 1000) : '')

/** Serial number as printed on the nota: No. 000123 */
export const serial = (seq: number) => String(seq).padStart(6, '0')

const dt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
const d = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
const mon = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const dateTime = (iso: string) => dt.format(new Date(iso))
export const dateLong = (iso: string) => d.format(new Date(iso))
export const monthName = (yyyyMm: string) => mon.format(new Date(`${yyyyMm}-01T00:00:00Z`))
