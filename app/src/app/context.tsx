import { liveQuery } from 'dexie'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ChainProblem, Entry, UnitState } from '../ledger/ledger'
import { db, identity } from '../ledger/store'
import { useChainCheck, useEntries, useUnitState } from '../ledger/useLedger'
import taxonomy from '../taxonomy.json'
import { t } from '../i18n'

export interface Category { key: string; label: string; label_en: string; group: string; group_en: string; example_price: number; reject?: boolean }
export const CATEGORIES = taxonomy.ledger_categories as Category[]
export const SELLABLE = CATEGORIES.filter((c) => !c.reject)
export const REJECTS = CATEGORIES.filter((c) => c.reject)
export const categoryLabel = (k: string) => {
  const c = CATEGORIES.find((x) => x.key === k)
  return c ? t(c.label, c.label_en) : k
}
const GROUPS = Object.fromEntries(CATEGORIES.map((c) => [c.group, c.group_en]))
/** Reject reasons are stored in Bahasa (they are ledger data); this only translates what is shown. */
export const REASONS: [string, string][] = [
  ['Sachet / kemasan berlapis', 'Sachet / multilayer pack'], ['Kresek berminyak', 'Greasy plastic bag'], ['Styrofoam', 'Styrofoam'],
  ['Tisu / popok', 'Tissue / nappies'], ['Baterai / lampu', 'Batteries / lamps'], ['Lainnya', 'Other'],
]
export const reasonLabel = (r: string) => t(r, REASONS.find(([id]) => id === r)?.[1] ?? r)
export const groupLabel = (g: string) => t(g, GROUPS[g] ?? g)

interface Ctx {
  entries: Entry[] | undefined
  state: UnitState | undefined
  problems: ChainProblem[] | undefined
  unitName: string
  operator: string
  deviceId: string
  isDemo: boolean
  prices: Record<string, number>
  setUnitName: (s: string) => Promise<void>
  setOperator: (s: string) => Promise<void>
}

const C = createContext<Ctx | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const entries = useEntries()
  const state = useUnitState(entries)
  const problems = useChainCheck(entries)
  const [unitName, setUnit] = useState('')
  const [operator, setOp] = useState(() => t('Petugas', 'Operator'))
  const [deviceId, setDevice] = useState('')

  useEffect(() => {
    identity().then((i) => setDevice(i.device_id))
    // Live: a reset, the demo loader or another tab can change these.
    const sub = liveQuery(() => db.meta.bulkGet(['unit_name', 'operator'])).subscribe({
      next: ([u, o]) => { setUnit(u?.value ?? ''); setOp(o?.value || t('Petugas', 'Operator')) },
    })
    return () => sub.unsubscribe()
  }, [])

  const value = useMemo<Ctx>(() => ({
    entries, state, problems, unitName, operator, deviceId,
    isDemo: !!entries?.some((e) => e.unit_id === 'unit-demo'),
    prices: { ...Object.fromEntries(CATEGORIES.map((c) => [c.key, c.example_price])), ...(state?.prices ?? {}) },
    setUnitName: async (s) => { await db.meta.put({ key: 'unit_name', value: s }); setUnit(s) },
    setOperator: async (s) => { await db.meta.put({ key: 'operator', value: s }); setOp(s) },
  }), [entries, state, problems, unitName, operator, deviceId])

  return <C.Provider value={value}>{children}</C.Provider>
}

export function useApp() {
  const v = useContext(C)
  if (!v) throw new Error('useApp outside AppProvider')
  return v
}

/** Tiny hash router: #/setor, #/nasabah/m001, #/laporan/cetak */
export function useRoute(): [string[], (path: string) => void] {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'setor').split('/')
  const [parts, setParts] = useState(read)
  useEffect(() => {
    const on = () => setParts(read())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return [parts, (p) => { location.hash = `#/${p}` }]
}
