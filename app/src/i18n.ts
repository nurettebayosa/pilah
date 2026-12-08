import { useSyncExternalStore } from 'react'

/**
 * Two languages: Bahasa Indonesia for the operators the app is built for, English for everyone else.
 * First visit follows the browser; the choice is kept on this phone. Strings sit next to their use as
 * t('Bahasa', 'English') so a translation can never drift away from the text it translates.
 */
export type Lang = 'id' | 'en'
const KEY = 'pilah:lang'

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'id' || saved === 'en') return saved
  } catch { /* private mode */ }
  return typeof navigator !== 'undefined' && /^(id|ms)\b/i.test(navigator.language) ? 'id' : 'en'
}

let lang: Lang = initial()
const listeners = new Set<() => void>()
if (typeof document !== 'undefined') document.documentElement.lang = lang

export const getLang = () => lang
export const locale = () => (lang === 'id' ? 'id-ID' : 'en-GB')
export const t = (id: string, en: string) => (lang === 'id' ? id : en)

export function setLang(next: Lang) {
  if (next === lang) return
  lang = next
  try { localStorage.setItem(KEY, next) } catch { /* private mode */ }
  if (typeof document !== 'undefined') document.documentElement.lang = next
  listeners.forEach((f) => f())
}

export function useLang(): Lang {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, getLang, getLang)
}
