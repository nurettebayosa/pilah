import { getLang, locale } from '../i18n'

/** Formatters are built per language once and reused; the shell remounts when the language changes. */
const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>()
function fmt<T extends Intl.NumberFormat | Intl.DateTimeFormat>(name: string, make: (loc: string) => T): T {
  const k = `${getLang()}:${name}`
  let f = cache.get(k) as T | undefined
  if (!f) { f = make(locale()); cache.set(k, f) }
  return f
}
const num = (name: string, o: Intl.NumberFormatOptions) => fmt(name, (l) => new Intl.NumberFormat(l, o))
const date = (name: string, o: Intl.DateTimeFormatOptions) => fmt(name, (l) => new Intl.DateTimeFormat(l, o))

/** Rp12.500 (id) or Rp12,500 (en) */
export const rupiah = (n: number) => `Rp${n < 0 ? '−' : ''}${num('rp', { maximumFractionDigits: 0 }).format(Math.abs(n))}`
/** 1,25 kg (id) or 1.25 kg (en) */
export const kg = (grams: number) => `${num('kg', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(grams / 1000)} kg`
export const percent = (x: number) => `${num('pct', { maximumFractionDigits: 1 }).format(x * 100)}%`

/** Parses "1,25" or "1.25" kg typed by a person into integer grams. Returns null when not a number. */
export function parseKg(text: string): number | null {
  const s = text.trim().replace(/\s/g, '').replace(',', '.')
  if (!s) return 0
  if (!/^\d*\.?\d{0,3}$/.test(s)) return null
  const v = Number(s)
  return Number.isFinite(v) ? Math.round(v * 1000) : null
}

/** For the input box: no thousands separator, so it parses back the same (1234,5 not 1.234,5). */
export const gramsToInput = (g: number) => (g ? num('kgIn', { maximumFractionDigits: 3, useGrouping: false }).format(g / 1000) : '')

/** Serial number as printed on the nota: No. 000123 */
export const serial = (seq: number) => String(seq).padStart(6, '0')

const TZ = 'Asia/Jakarta'
export const dateTime = (iso: string) => date('dt', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso))
export const dateLong = (iso: string) => date('d', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(new Date(iso))
export const monthName = (yyyyMm: string) => date('mon', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${yyyyMm}-01T00:00:00Z`))
