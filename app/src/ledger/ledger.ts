/**
 * Buku tabungan: an append-only, hash-chained ledger for one bank sampah unit.
 *
 * Rules that make it auditable:
 * - Entries are never edited or deleted. A mistake is fixed with a `correction` entry that points at it.
 * - Every device keeps its own chain: seq 1, 2, 3... and each entry stores the hash of the previous one.
 *   Changing any old entry breaks every hash after it, so tampering is detectable.
 * - Money is integer rupiah and weight is integer grams, so totals never drift from float rounding.
 * - Two devices' logs merge by entry id (idempotent): importing the same log twice changes nothing.
 */

import { ALG, verifyHash } from './sign'

export type Category = string // e.g. "botol_pet", see taxonomy.ts

export interface DepositLine { category: Category; grams: number; price_per_kg: number }
export interface RejectLine { category: Category; grams: number; reason: string }

export type Payload =
  | { type: 'member_add'; member_id: string; name: string; rt_rw?: string }
  | { type: 'price_set'; prices: Record<Category, number> } // rupiah per kg
  | { type: 'deposit'; member_id: string; lines: DepositLine[]; rejected: RejectLine[]; photo_sha256?: string }
  | { type: 'withdraw'; member_id: string; amount: number; note?: string }
  | { type: 'correction'; member_id: string; fixes: string; amount: number; grams?: number; reason: string }
  // A phone registers its public signing key in its own chain; every later entry of that chain must be signed by it.
  | { type: 'device_key'; device_id: string; public_key: string; alg: typeof ALG }

export interface Entry {
  id: string
  unit_id: string
  device_id: string
  seq: number
  ts: string // ISO time on the recording device
  by: string // operator name or id
  payload: Payload
  prev_hash: string
  hash: string
  /** ECDSA signature over `hash` by this device's key. Not part of the hash: it signs it. */
  sig?: string
}

export const GENESIS = '0'.repeat(64)

/** Canonical JSON: sorted keys, no whitespace, so the same entry always hashes the same on every device. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('non-finite number in ledger entry')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(',')}}`
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function hashEntry(e: Omit<Entry, 'hash'>): Promise<string> {
  const { id, unit_id, device_id, seq, ts, by, payload, prev_hash } = e
  return sha256(canonical({ id, unit_id, device_id, seq, ts, by, payload, prev_hash }))
}

/** Rupiah for one deposit line, rounded once per line. */
export const lineValue = (l: DepositLine) => Math.round((l.grams * l.price_per_kg) / 1000)

export function validatePayload(p: Payload): string[] {
  const errs: string[] = []
  const intNonNeg = (n: unknown) => Number.isInteger(n) && (n as number) >= 0
  if (p.type === 'deposit') {
    if (!p.member_id) errs.push('member_id required')
    if (p.lines.length === 0 && p.rejected.length === 0) errs.push('deposit has no lines')
    for (const l of p.lines) {
      if (!intNonNeg(l.grams) || l.grams === 0) errs.push(`grams must be a positive integer (${l.category})`)
      if (!intNonNeg(l.price_per_kg)) errs.push(`price must be a non-negative integer (${l.category})`)
    }
    for (const r of p.rejected) if (!intNonNeg(r.grams) || r.grams === 0) errs.push(`rejected grams must be positive (${r.category})`)
  }
  if (p.type === 'withdraw' && (!Number.isInteger(p.amount) || p.amount <= 0)) errs.push('withdraw amount must be a positive integer')
  if (p.type === 'correction' && (!Number.isInteger(p.amount) || !p.fixes || !p.reason)) errs.push('correction needs fixes, integer amount and reason')
  if (p.type === 'price_set') for (const [k, v] of Object.entries(p.prices)) if (!intNonNeg(v)) errs.push(`price for ${k} must be a non-negative integer`)
  if (p.type === 'member_add' && (!p.member_id || !p.name.trim())) errs.push('member needs id and name')
  if (p.type === 'device_key' && (!p.device_id || !p.public_key || p.alg !== ALG)) errs.push('device key needs device_id, public_key and alg')
  return errs
}

/** Builds the next entry for this device's chain. `last` is this device's latest entry, or undefined. */
export async function makeEntry(args: {
  unit_id: string; device_id: string; by: string; payload: Payload; last?: Entry; id?: string; ts?: string
}): Promise<Entry> {
  const errs = validatePayload(args.payload)
  if (errs.length) throw new Error(errs.join('; '))
  if (args.last && args.last.device_id !== args.device_id) throw new Error('last entry belongs to another device')
  const base = {
    id: args.id ?? crypto.randomUUID(),
    unit_id: args.unit_id,
    device_id: args.device_id,
    seq: (args.last?.seq ?? 0) + 1,
    ts: args.ts ?? new Date().toISOString(),
    by: args.by,
    payload: args.payload,
    prev_hash: args.last?.hash ?? GENESIS,
  }
  return { ...base, hash: await hashEntry(base) }
}

export interface ChainProblem { device_id: string; seq: number; id: string; problem: string }

/**
 * Verifies every device chain: hashes, links, gapless sequence numbers and, once a phone has registered its
 * key, a valid signature on every entry. Empty array = intact.
 */
export async function verify(entries: Entry[]): Promise<ChainProblem[]> {
  const problems: ChainProblem[] = []
  const byDevice = new Map<string, Entry[]>()
  for (const e of entries) {
    const list = byDevice.get(e.device_id)
    if (list) list.push(e)
    else byDevice.set(e.device_id, [e])
  }
  for (const [device_id, unsorted] of byDevice) {
    const list = [...unsorted].sort((a, b) => a.seq - b.seq)
    // Which key must have signed each entry: a key registered by this chain signs itself and everything after it.
    const keyAt: (string | undefined)[] = []
    let pub: string | undefined
    for (const e of list) {
      if (e.payload.type === 'device_key' && e.payload.device_id === device_id) pub = e.payload.public_key
      keyAt.push(pub)
    }
    // Hashing and signature checks are independent per entry, so they run together rather than one by one.
    const [hashes, sigOk] = await Promise.all([
      Promise.all(list.map((e) => hashEntry(e))),
      Promise.all(list.map((e, i) => (keyAt[i] && e.sig ? verifyHash(keyAt[i]!, e.hash, e.sig) : Promise.resolve(true)))),
    ])
    let prev = GENESIS
    for (let i = 0; i < list.length; i++) {
      const e = list[i]
      const at = { device_id, seq: e.seq, id: e.id }
      if (e.seq !== i + 1) problems.push({ ...at, problem: `missing or duplicate entry before seq ${e.seq}` })
      if (e.prev_hash !== prev) problems.push({ ...at, problem: 'link to previous entry is broken' })
      if (hashes[i] !== e.hash) problems.push({ ...at, problem: 'content does not match its hash (edited)' })
      // Every chain starts by registering its key, so stripping keys and signatures is not a way around them.
      if (i === 0 && !keyAt[0]) problems.push({ ...at, problem: 'chain does not start with a signing key' })
      if (keyAt[i]) {
        if (!e.sig) problems.push({ ...at, problem: 'entry is not signed' })
        else if (!sigOk[i]) problems.push({ ...at, problem: 'signature does not match' })
      }
      prev = e.hash
    }
  }
  return problems
}

export interface MergeResult { entries: Entry[]; added: number; conflicts: { id: string; ours: string; theirs: string }[] }

/**
 * Union of two logs by id. Same id with a different hash is a conflict and is never silently overwritten.
 * So is a different entry in a slot this book already holds (same phone, same sequence number): that phone's
 * chain has forked, say a phone restored from an old backup and kept recording. Everything after the fork on
 * that phone is held back too, because it links to a record this book does not have.
 */
export function merge(ours: Entry[], theirs: Entry[]): MergeResult {
  const map = new Map(ours.map((e) => [e.id, e]))
  const slot = new Map(ours.map((e) => [`${e.device_id} ${e.seq}`, e]))
  const forked = new Set<string>()
  const conflicts: MergeResult['conflicts'] = []
  let added = 0
  for (const e of [...theirs].sort((a, b) => a.device_id.localeCompare(b.device_id) || a.seq - b.seq)) {
    const have = map.get(e.id)
    if (have) {
      if (have.hash !== e.hash) { conflicts.push({ id: e.id, ours: have.hash, theirs: e.hash }); forked.add(e.device_id) }
      continue
    }
    const key = `${e.device_id} ${e.seq}`, other = slot.get(key)
    if (other || forked.has(e.device_id)) {
      conflicts.push({ id: e.id, ours: other?.hash ?? '', theirs: e.hash }); forked.add(e.device_id); continue
    }
    map.set(e.id, e); slot.set(key, e); added++
  }
  return { entries: order([...map.values()]), added, conflicts }
}

/** Deterministic global order, identical on every device after a merge. */
export const order = (entries: Entry[]) =>
  [...entries].sort((a, b) => a.ts.localeCompare(b.ts) || a.device_id.localeCompare(b.device_id) || a.seq - b.seq)

export interface MemberState {
  member_id: string; name: string; rt_rw?: string
  balance: number; deposited_grams: number; rejected_grams: number; deposits: number
  by_category: Record<Category, number> // accepted grams
}

export interface UnitState {
  members: Record<string, MemberState>
  prices: Record<Category, number>
  totals: { accepted_grams: number; rejected_grams: number; paid_in: number; paid_out: number }
}

/** Folds the ledger into balances and totals. Balances are always derived, never stored. */
export function fold(entries: Entry[]): UnitState {
  const s: UnitState = { members: {}, prices: {}, totals: { accepted_grams: 0, rejected_grams: 0, paid_in: 0, paid_out: 0 } }
  const member = (id: string) =>
    (s.members[id] ??= { member_id: id, name: id, balance: 0, deposited_grams: 0, rejected_grams: 0, deposits: 0, by_category: {} })
  for (const e of order(entries)) {
    const p = e.payload
    switch (p.type) {
      case 'member_add': { const m = member(p.member_id); m.name = p.name; m.rt_rw = p.rt_rw; break }
      case 'price_set': s.prices = { ...s.prices, ...p.prices }; break
      case 'deposit': {
        const m = member(p.member_id)
        m.deposits++
        for (const l of p.lines) {
          const v = lineValue(l)
          m.balance += v; s.totals.paid_in += v
          m.deposited_grams += l.grams; s.totals.accepted_grams += l.grams
          m.by_category[l.category] = (m.by_category[l.category] ?? 0) + l.grams
        }
        for (const r of p.rejected) { m.rejected_grams += r.grams; s.totals.rejected_grams += r.grams }
        break
      }
      case 'withdraw': { const m = member(p.member_id); m.balance -= p.amount; s.totals.paid_out += p.amount; break }
      case 'correction': {
        const m = member(p.member_id)
        m.balance += p.amount; s.totals.paid_in += p.amount
        if (p.grams) { m.deposited_grams += p.grams; s.totals.accepted_grams += p.grams }
        break
      }
    }
  }
  return s
}

/** Share of deposited weight that had to be rejected (0..1). The impact metric Pilah tries to push down. */
export const contaminationRate = (accepted: number, rejected: number) =>
  accepted + rejected === 0 ? 0 : rejected / (accepted + rejected)
