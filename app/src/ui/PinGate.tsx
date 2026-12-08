import { LockKeyhole } from 'lucide-react'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { t } from '../i18n'
import { db } from '../ledger/store'
import { b64url, fromB64url } from '../ledger/sign'
import { Button, Field, Sheet } from './ui'

/**
 * Operator PIN for the actions that move money or rewrite settings: withdrawals, corrections, prices, merges,
 * deleting the book. Optional: a unit without a PIN sees no prompts. The PIN is stored only as a salted
 * PBKDF2 hash. A 4–6 digit PIN stops a member or a passer-by from using an unlocked phone; it does not stop
 * someone who copies the phone's storage, which is what the signatures are for.
 */
const UNLOCK_MS = 5 * 60_000
const ITER = 210_000

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, 256))
}

export async function setPin(pin: string | null) {
  if (!pin) { await db.meta.delete('pin'); return }
  const salt = crypto.getRandomValues(new Uint8Array(16))
  await db.meta.put({ key: 'pin', value: `${b64url(salt)}:${b64url(await derive(pin, salt))}` })
}
export const hasPin = async () => !!(await db.meta.get('pin'))

async function checkPin(pin: string) {
  const row = await db.meta.get('pin')
  if (!row) return true
  const [salt, hash] = row.value.split(':')
  return b64url(await derive(pin, fromB64url(salt))) === hash
}

const Ctx = createContext<() => Promise<boolean>>(async () => true)
/** `if (!(await askPin())) return` before a protected action. Resolves true at once when no PIN is set or it was entered in the last 5 minutes. */
export const usePin = () => useContext(Ctx)

export function PinProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [pin, setPinText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const until = useRef(0)
  const fails = useRef({ n: 0, wait: 0 })
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const ask = useCallback(async () => {
    if (Date.now() < until.current || !(await hasPin())) return true
    setPinText(''); setError(''); setOpen(true)
    return new Promise<boolean>((res) => { resolver.current = res })
  }, [])

  const close = (ok: boolean) => { setOpen(false); resolver.current?.(ok); resolver.current = null }
  const submit = async () => {
    const now = Date.now()
    if (now < fails.current.wait) { setError(t(`Terlalu banyak salah. Tunggu ${Math.ceil((fails.current.wait - now) / 1000)} detik.`, `Too many tries. Wait ${Math.ceil((fails.current.wait - now) / 1000)} seconds.`)); return }
    setBusy(true)
    const ok = await checkPin(pin)
    setBusy(false)
    if (ok) { fails.current = { n: 0, wait: 0 }; until.current = Date.now() + UNLOCK_MS; close(true); return }
    fails.current.n++
    if (fails.current.n >= 5) fails.current = { n: 0, wait: Date.now() + 30_000 }
    setPinText(''); setError(t('PIN salah.', 'Wrong PIN.'))
  }

  return (
    <Ctx.Provider value={ask}>
      {children}
      <Sheet open={open} onClose={() => close(false)} title={t('PIN petugas', 'Operator PIN')}>
        <form className="sheet-form" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <h2 className="sheet-title"><LockKeyhole size={22} aria-hidden /> {t('Masukkan PIN petugas', 'Enter the operator PIN')}</h2>
          <p className="sheet-lead">{t('Tindakan ini mengubah saldo atau pengaturan unit.', 'This changes balances or the unit’s settings.')}</p>
          <Field label="PIN" htmlFor="pin-in" error={error || undefined}>
            <input id="pin-in" className="input input-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} autoFocus
              value={pin} onChange={(e) => setPinText(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => close(false)}>{t('Batal', 'Cancel')}</Button>
            <Button type="submit" variant="primary" busy={busy} disabled={pin.length < 4}>{t('Buka', 'Unlock')}</Button>
          </div>
        </form>
      </Sheet>
    </Ctx.Provider>
  )
}
