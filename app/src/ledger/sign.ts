/**
 * Device signatures. The hash chain shows that a record changed; it cannot show WHO wrote it, and anyone
 * with access to the phone's storage could rebuild every hash after an edit. So each phone also holds an
 * ECDSA P-256 key whose private half never leaves WebCrypto (non-extractable), registers the public half
 * in its own chain, and signs every entry hash. A member's receipt carries entry + signature + public key,
 * so it can be checked by anyone, offline, and the unit can never quietly rewrite a receipt a member holds.
 */

export const ALG = 'ECDSA-P256-SHA256' as const
const PARAMS = { name: 'ECDSA', namedCurve: 'P-256' } as const
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const

export const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
const hexBytes = (hex: string) => new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)))

export interface DeviceKey { privateKey: CryptoKey; publicKey: CryptoKey; pub: string }

export async function generateKey(): Promise<DeviceKey> {
  const k = await crypto.subtle.generateKey(PARAMS, false, ['sign', 'verify'])
  const pub = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)))
  return { privateKey: k.privateKey, publicKey: k.publicKey, pub }
}

/** Signs the 32 bytes of an entry hash. */
export async function signHash(key: CryptoKey, hashHex: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.sign(SIGN, key, hexBytes(hashHex))))
}

const imported = new Map<string, Promise<CryptoKey>>()
const importPub = (pub: string) => {
  if (!imported.has(pub)) imported.set(pub, crypto.subtle.importKey('raw', fromB64url(pub), PARAMS, true, ['verify']))
  return imported.get(pub)!
}

/**
 * Signature checks are the slow part of a full re-check (~0.5 ms each on a laptop CPU). The answer for a given
 * (key, hash, signature) never changes, so it is remembered: after the first pass only new entries cost anything.
 * Content edits still get caught, because the hash itself is recomputed from the content every time.
 */
const checked = new Map<string, boolean>()
export async function verifyHash(pub: string, hashHex: string, sig: string): Promise<boolean> {
  const memo = `${pub}|${hashHex}|${sig}`
  const known = checked.get(memo)
  if (known !== undefined) return known
  let ok = false
  try {
    ok = await crypto.subtle.verify(SIGN, await importPub(pub), fromB64url(sig), hexBytes(hashHex))
  } catch { /* malformed key or signature: not valid */ }
  if (checked.size > 200_000) checked.clear()
  checked.set(memo, ok)
  return ok
}

/** Short fingerprint people can compare by eye: first 4 bytes of SHA-256(public key), as AB12-CD34. */
export async function fingerprint(pub: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', fromB64url(pub)))
  const hex = [...h.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
  return `${hex.slice(0, 4)}-${hex.slice(4)}`
}
