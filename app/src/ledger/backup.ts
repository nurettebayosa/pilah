import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import type { Entry } from './ledger'
import { db, exportLog, type PilahDB } from './store'

/**
 * The ledger lives in one phone's browser storage. If that phone is lost, broken or wiped, every record that was
 * never saved to a backup file is gone. So Pilah remembers when the last backup was made and asks for a new one
 * once a record has gone a week without being saved anywhere else.
 *
 * Records that arrived by merging another phone's file are counted as saved only if they are older than the
 * last backup; ones that are newer were already in that other phone's file, so asking again would just nag.
 */
export const DUE_AFTER_DAYS = 7
const DAY = 86_400_000

export interface BackupDue { unsaved: number; days: number; never: boolean }

export function backupDue(entries: Entry[], lastBackup: string | undefined, now = Date.now()): BackupDue | null {
  const unsaved = lastBackup ? entries.filter((e) => e.ts > lastBackup) : entries
  if (!unsaved.length || entries.some((e) => e.unit_id === 'unit-demo')) return null
  const oldest = unsaved.reduce((m, e) => (e.ts < m ? e.ts : m), unsaved[0].ts)
  const days = Math.floor((now - Date.parse(oldest)) / DAY)
  return days >= DUE_AFTER_DAYS ? { unsaved: unsaved.length, days, never: !lastBackup } : null
}

export async function markBackup(at: string, d: PilahDB = db) {
  await d.meta.put({ key: 'last_backup', value: at })
}

/** Builds the backup file, downloads it and records the time. */
export async function saveBackup(unitName: string) {
  const f = await exportLog()
  const slug = unitName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unit'
  const url = URL.createObjectURL(new Blob([JSON.stringify(f)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: `pilah-${slug}-${f.exported_at.slice(0, 10)}.json` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  await markBackup(f.exported_at)
  return f
}

export function useLastBackup(): string | undefined | null {
  const [at, setAt] = useState<string | undefined | null>(null) // null while loading
  useEffect(() => {
    const sub = liveQuery(() => db.meta.get('last_backup')).subscribe({ next: (r) => setAt(r?.value), error: (e) => console.error(e) })
    return () => sub.unsubscribe()
  }, [])
  return at
}
