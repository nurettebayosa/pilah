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

/** Chain status for the top bar: verified, checking, or broken. Never colour alone: icon + word. */
export function ChainBadge({ compact = false }: { compact?: boolean }) {
  const { problems, entries } = useApp()
  if (!entries || problems === undefined) return <Chip icon={<LoaderCircle className="spin" size={16} aria-hidden />}>{t('Memeriksa buku', 'Checking ledger')}</Chip>
  if (problems.length === 0)
    return <a href="#/laporan/buku" className="chip chip-ok chip-link" title={t(`${entries.length} catatan, rantai hash utuh`, `${entries.length} records, hash chain intact`)}>
      <ShieldCheck size={16} aria-hidden />{compact ? t('Utuh', 'Intact') : t('Buku utuh', 'Ledger intact')}</a>
  return <a href="#/laporan/buku" className="chip chip-danger chip-link"><ShieldAlert size={16} aria-hidden />{problems.length} {t('catatan berubah', problems.length === 1 ? 'record changed' : 'records changed')}</a>
}

export function DemoBadge() {
  const { isDemo } = useApp()
  return isDemo ? <Chip tone="warn">{t('Data demo', 'Demo data')}</Chip> : null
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
