import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { backupDue } from './backup'
import type { Entry } from './ledger'

const at = (day: number) => new Date(Date.UTC(2026, 11, 1 + day)).toISOString()
const e = (day: number, unit = 'unit-a') => ({ id: `e${day}`, unit_id: unit, ts: at(day) }) as Entry
const now = Date.UTC(2026, 11, 20)

describe('backup reminder', () => {
  it('stays quiet until a record has gone a week without a backup', () => {
    expect(backupDue([], undefined, now)).toBeNull()
    expect(backupDue([e(15)], undefined, now)).toBeNull() // 5 days old
    expect(backupDue([e(12), e(15)], undefined, now)).toEqual({ unsaved: 2, days: 7, never: true })
  })

  it('counts only records newer than the last backup', () => {
    expect(backupDue([e(1), e(2), e(16)], at(10), now)).toBeNull()
    expect(backupDue([e(1), e(5), e(9)], at(3), now)).toEqual({ unsaved: 2, days: 14, never: false })
    expect(backupDue([e(1), e(2)], at(3), now)).toBeNull()
  })

  it('never nags about the demo unit', () => {
    expect(backupDue([e(1, 'unit-demo')], undefined, now)).toBeNull()
  })
})
