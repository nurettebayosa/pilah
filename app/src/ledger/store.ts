import Dexie, { type Table } from 'dexie'
import { fold, makeEntry, merge, verify, type Entry, type Payload } from './ledger'
import { t } from '../i18n'

interface Meta { key: string; value: string }

export class PilahDB extends Dexie {
  entries!: Table<Entry, string>
  meta!: Table<Meta, string>
  constructor(name = 'pilah') {
    super(name)
    // &[device_id+seq] is unique: two taps racing on one device can never produce the same seq
    this.version(1).stores({ entries: 'id, &[device_id+seq], ts, device_id', meta: 'key' })
  }
}

export const db = new PilahDB()

/** Get-or-create inside one transaction, so concurrent first calls agree on a single value. */
const getMeta = (d: PilahDB, key: string, make: () => string): Promise<string> =>
  d.transaction('rw', d.meta, async () => {
    const row = await d.meta.get(key)
    if (row) return row.value
    const value = make()
    await d.meta.add({ key, value })
    return value
  })

const ids = new WeakMap<PilahDB, Promise<{ device_id: string; unit_id: string }>>()

/** Stable per-install identity. The device id is part of every entry, so chains never collide. */
export async function identity(d: PilahDB = db) {
  if (!ids.has(d)) {
    ids.set(d, (async () => ({
      device_id: await getMeta(d, 'device_id', () => `hp-${crypto.randomUUID().slice(0, 8)}`),
      unit_id: await getMeta(d, 'unit_id', () => 'unit-' + crypto.randomUUID().slice(0, 8)),
    }))())
  }
  const { device_id, unit_id } = await ids.get(d)!
  const operator = (await d.meta.get('operator'))?.value || t('Petugas', 'Operator')
  return { device_id, unit_id, operator }
}

/** Wipes this phone's ledger and starts either an empty unit or the labelled demo unit. */
export async function resetUnit(opts: { unit_name: string; demo?: Entry[] }, d: PilahDB = db) {
  await d.transaction('rw', d.entries, d.meta, async () => {
    await d.entries.clear()
    await d.meta.where('key').anyOf(['unit_id', 'unit_name']).delete()
    await d.meta.put({ key: 'unit_id', value: opts.demo ? 'unit-demo' : 'unit-' + crypto.randomUUID().slice(0, 8) })
    await d.meta.put({ key: 'unit_name', value: opts.unit_name })
    if (opts.demo) await d.entries.bulkAdd(opts.demo)
  })
  ids.delete(d)
}

export async function setMeta(key: 'operator' | 'unit_name', value: string, d: PilahDB = db) {
  await d.meta.put({ key, value })
}

const lastOf = (d: PilahDB, device_id: string) =>
  d.entries.where('[device_id+seq]').between([device_id, Dexie.minKey], [device_id, Dexie.maxKey]).last()

/**
 * Appends one entry to this device's chain. Hashing uses WebCrypto, which cannot run inside an IndexedDB
 * transaction, so this is optimistic: build the entry from the current tip, then insert. The unique
 * [device_id+seq] index rejects a second entry with the same seq, and we rebuild on the new tip.
 */
export async function append(payload: Payload, d: PilahDB = db): Promise<Entry> {
  const { device_id, unit_id, operator } = await identity(d)
  const id = crypto.randomUUID()
  for (let attempt = 0; attempt < 50; attempt++) {
    const last = await lastOf(d, device_id)
    const e = await makeEntry({ unit_id, device_id, by: operator, payload, last, id })
    try {
      await d.transaction('rw', d.entries, async () => {
        const tip = await lastOf(d, device_id)
        if ((tip?.hash ?? null) !== (last?.hash ?? null)) throw new TipMoved()
        await d.entries.add(e)
      })
      return e
    } catch (err) {
      if (err instanceof TipMoved || (err as Error).name === 'ConstraintError') continue
      throw err
    }
  }
  throw new Error(t('Gagal menyimpan: terlalu banyak penulisan bersamaan', 'Could not save: too many writes at once'))
}

class TipMoved extends Error { name = 'TipMoved' }

export const allEntries = (d: PilahDB = db) => d.entries.toArray()
export const state = async (d: PilahDB = db) => fold(await allEntries(d))

/** Refuses a withdrawal larger than the member's derived balance. */
export async function withdraw(member_id: string, amount: number, note?: string, d: PilahDB = db) {
  const s = await state(d)
  const bal = s.members[member_id]?.balance ?? 0
  if (amount > bal) throw new Error(t(`Saldo tidak cukup: saldo Rp${bal.toLocaleString('id-ID')}`, `Not enough balance: Rp${bal.toLocaleString('en-GB')}`))
  return append({ type: 'withdraw', member_id, amount, note }, d)
}

export interface ExportFile { format: 'pilah-ledger'; version: 1; exported_at: string; entries: Entry[] }

export async function exportLog(d: PilahDB = db): Promise<ExportFile> {
  return { format: 'pilah-ledger', version: 1, exported_at: new Date().toISOString(), entries: await allEntries(d) }
}

/**
 * Imports another device's log. Verifies the incoming chains first, merges by id (idempotent), and stores
 * only new entries. Returns what happened so the UI can show it.
 */
export async function importLog(file: ExportFile, d: PilahDB = db) {
  if (file?.format !== 'pilah-ledger' || !Array.isArray(file.entries)) throw new Error(t('Bukan file buku tabungan Pilah', 'Not a Pilah ledger file'))
  const problems = await verify(file.entries)
  if (problems.length) return { added: 0, conflicts: [], problems }
  const ours = await allEntries(d)
  const r = merge(ours, file.entries)
  const known = new Set(ours.map((e) => e.id))
  const fresh = r.entries.filter((e) => !known.has(e.id))
  await d.entries.bulkAdd(fresh)
  return { added: fresh.length, conflicts: r.conflicts, problems }
}
