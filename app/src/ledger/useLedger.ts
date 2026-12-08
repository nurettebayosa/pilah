import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import { fold, order, verify, type ChainProblem, type Entry, type UnitState } from './ledger'
import { db } from './store'

/** Live view of the whole ledger: re-renders on every write, including imports from another phone. */
export function useEntries(): Entry[] | undefined {
  const [entries, setEntries] = useState<Entry[]>()
  useEffect(() => {
    const sub = liveQuery(() => db.entries.toArray()).subscribe({ next: (es) => setEntries(order(es)), error: (e) => console.error(e) })
    return () => sub.unsubscribe()
  }, [])
  return entries
}

export function useUnitState(entries: Entry[] | undefined): UnitState | undefined {
  return useMemo(() => (entries ? fold(entries) : undefined), [entries])
}

/** Re-verifies the chain whenever the ledger changes. `undefined` while checking. */
export function useChainCheck(entries: Entry[] | undefined): ChainProblem[] | undefined {
  const [problems, setProblems] = useState<ChainProblem[]>()
  useEffect(() => {
    if (!entries) return
    let alive = true
    setProblems(undefined)
    verify(entries).then((p) => alive && setProblems(p))
    return () => { alive = false }
  }, [entries])
  return problems
}
