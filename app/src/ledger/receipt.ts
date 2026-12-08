/**
 * A receipt a member can carry away and anyone can check, offline, without access to the unit's phone:
 * the signed entry, the phone's public key, and two display names. Packed as deflate + base64url so it
 * fits in a QR code and a WhatsApp link.
 */
import { hashEntry, type Entry } from './ledger'
import { b64url, fingerprint, fromB64url, verifyHash } from './sign'

export interface ReceiptPack {
  v: 1
  /** the entry; its hash is left out of the QR and recomputed, the signature covers it */
  e: Entry
  /** public key of the phone that signed e */
  k: string
  /** display only, NOT covered by the signature: member and unit name */
  n?: string
  u?: string
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export async function encodeReceipt(p: ReceiptPack): Promise<string> {
  const { hash: _drop, ...e } = p.e
  void _drop
  return b64url(await pipe(new TextEncoder().encode(JSON.stringify({ ...p, e })), new CompressionStream('deflate-raw')))
}

export async function decodeReceipt(code: string): Promise<ReceiptPack> {
  const json = new TextDecoder().decode(await pipe(fromB64url(code), new DecompressionStream('deflate-raw')))
  const p = JSON.parse(json) as ReceiptPack
  if (p?.v !== 1 || !p.e?.prev_hash || typeof p.k !== 'string') throw new Error('not a Pilah receipt')
  return { ...p, e: { ...p.e, hash: await hashEntry(p.e) } }
}

export type ReceiptVerdict =
  | { ok: true; fingerprint: string }
  | { ok: false; fingerprint: string; reason: 'unsigned' | 'edited' | 'bad-signature' }

/* 'edited' = the content no longer produces its hash (only possible when the hash came along); 'bad-signature' =
   the signature does not fit this content under this key: changed content or a different key. */

/** The two checks that need nothing but the receipt: content matches its hash, and the hash carries a valid signature. */
export async function checkReceipt(p: ReceiptPack): Promise<ReceiptVerdict> {
  const fp = await fingerprint(p.k).catch(() => '????-????')
  if (!p.e.sig) return { ok: false, fingerprint: fp, reason: 'unsigned' }
  if ((await hashEntry(p.e)) !== p.e.hash) return { ok: false, fingerprint: fp, reason: 'edited' }
  if (!(await verifyHash(p.k, p.e.hash, p.e.sig))) return { ok: false, fingerprint: fp, reason: 'bad-signature' }
  return { ok: true, fingerprint: fp }
}

export const receiptUrl = (code: string) => `${location.origin}${location.pathname}#/cek/${code}`
