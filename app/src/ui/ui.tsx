import { ShieldAlert, ShieldCheck, LoaderCircle, ChevronLeft, ChevronRight } from 'lucide-react'
import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useApp } from '../app/context'
import { t } from '../i18n'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant; icon?: ReactNode; busy?: boolean; block?: boolean
}>(function Button({ variant = 'secondary', icon, busy, block, children, className = '', disabled, ...rest }, ref) {
  return (
    <button ref={ref} className={`btn btn-${variant} ${block ? 'btn-block' : ''} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <LoaderCircle className="spin" size={20} aria-hidden /> : icon}
      {children && <span>{children}</span>}
    </button>
  )
})

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label className="field-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  )
}

export function Chip({ children, tone = 'plain', icon }: { children: ReactNode; tone?: 'plain' | 'ok' | 'warn' | 'danger' | 'carbon'; icon?: ReactNode }) {
  return <span className={`chip chip-${tone}`}>{icon}{children}</span>
}

/**
 * Chain status for the top bar, written like a line in a ledger rather than a badge: icon, word, and the
 * record count in the data face. Never colour alone: the word changes too. Links to the ledger view.
 */
export function ChainBadge() {
  const { problems, entries } = useApp()
  const n = entries?.length ?? 0
  if (!entries || problems === undefined)
    return <span className="seal" aria-live="polite"><LoaderCircle className="spin" size={16} aria-hidden /><span className="seal-word">{t('Memeriksa buku', 'Checking ledger')}</span></span>
  if (problems.length === 0)
    return (
      <a href="#/laporan/buku" className="seal seal-ok" title={t('Rantai sidik dan tanda tangan diperiksa ulang barusan', 'Hash chain and signatures re-checked just now')}>
        <ShieldCheck size={16} aria-hidden /><span className="seal-word">{t('Buku utuh', 'Ledger intact')}</span>
        <span className="seal-count">{n.toLocaleString(t('id-ID', 'en-GB'))} {t('catatan', n === 1 ? 'record' : 'records')}</span>
      </a>
    )
  return (
    <a href="#/laporan/buku" className="seal seal-bad">
      <ShieldAlert size={16} aria-hidden /><span className="seal-word">{problems.length} {t('catatan berubah', problems.length === 1 ? 'record changed' : 'records changed')}</span>
    </a>
  )
}

/** Fictional data gets the mark a receipt book already knows: a rubber stamp, like LUNAS on a paid nota. */
export function DemoBadge() {
  const { isDemo } = useApp()
  return isDemo ? <span className="stamp" title={t('Unit dan nasabah fiktif. Hapus dari menu Unit.', 'Fictional unit and members. Remove it from the Unit menu.')}>{t('Data demo', 'Demo data')}</span> : null
}

/** Native <dialog> as a bottom sheet on phones and a centred panel on wide screens. */
export function Sheet({ open, onClose, title, children, wide, className = '' }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className={`sheet ${wide ? 'sheet-wide' : ''} ${className}`} onClose={onClose} aria-label={title}
      onClick={(e) => { if (e.target === ref.current) onClose() }}>
      {open && <div className="sheet-body">{children}</div>}
    </dialog>
  )
}

export function Pager({ page, pages, onPage, total, label }: { page: number; pages: number; onPage: (p: number) => void; total: number; label: string }) {
  if (pages <= 1) return <p className="pager-note">{total} {label}</p>
  return (
    <nav className="pager" aria-label={`${t('Halaman', 'Pages of')} ${label}`}>
      <Button variant="ghost" icon={<ChevronLeft size={20} aria-hidden />} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label={t('Halaman sebelumnya', 'Previous page')} />
      <span className="num">{t(`Hal. ${page} dari ${pages}`, `Page ${page} of ${pages}`)} <span className="pager-total">· {total} {label}</span></span>
      <Button variant="ghost" icon={<ChevronRight size={20} aria-hidden />} onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label={t('Halaman berikutnya', 'Next page')} />
    </nav>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export const paginate = <T,>(rows: T[], page: number, size: number) => {
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const p = Math.min(Math.max(1, page), pages)
  return { rows: rows.slice((p - 1) * size, p * size), page: p, pages }
}
