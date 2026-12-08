import { setLang, useLang } from '../i18n'

/** ID | EN. Each option names itself in its own language, so either reader can find theirs. */
export function LangSwitch() {
  const lang = useLang()
  return (
    <div className="lang-switch" role="group" aria-label="Bahasa / Language">
      <button type="button" lang="id" aria-pressed={lang === 'id'} onClick={() => setLang('id')} title="Bahasa Indonesia">ID</button>
      <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => setLang('en')} title="English">EN</button>
    </div>
  )
}
