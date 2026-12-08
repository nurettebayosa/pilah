import { ClipboardList, ScanLine, Users, FileBarChart, Settings } from 'lucide-react'
import { lazy, Suspense, type ReactNode } from 'react'
import { AppProvider, useApp, useRoute } from './app/context'
import { ChainBadge, DemoBadge } from './ui/ui'
import { Setor } from './screens/Setor'
import { Welcome } from './screens/Welcome'
import { PilahMark } from './ui/Mark'
import { t, useLang } from './i18n'
import { LangSwitch } from './ui/LangSwitch'
import { PinProvider } from './ui/PinGate'
import './App.css'

const Nasabah = lazy(() => import('./screens/Nasabah'))
const Laporan = lazy(() => import('./screens/Laporan'))
const Scan = lazy(() => import('./screens/Scan'))
const Unit = lazy(() => import('./screens/Unit'))
const Cek = lazy(() => import('./screens/Cek'))
const CaraKerja = lazy(() => import('./screens/CaraKerja'))

const AREAS = () => [
  { key: 'setor', label: t('Setor', 'Deposit'), icon: ClipboardList },
  { key: 'scan', label: 'Scan', icon: ScanLine },
  { key: 'nasabah', label: t('Nasabah', 'Members'), icon: Users },
  { key: 'laporan', label: t('Laporan', 'Reports'), icon: FileBarChart },
] as const


function Shell() {
  const { entries, unitName } = useApp()
  const [route] = useRoute()
  const area = route[0]

  if (entries === undefined) return <div className="boot" aria-busy="true" />
  // A scanned receipt opens on any phone, Pilah user or not, so it stands outside the operator shell.
  if (area === 'cek') return <Suspense fallback={<div className="boot" aria-busy="true" />}><Cek code={route.slice(1).join('/')} /></Suspense>
  if (entries.length === 0 && area !== 'unit' && area !== 'cara-kerja') return <Welcome />

  let screen: ReactNode
  switch (area) {
    case 'scan': screen = <Scan />; break
    case 'nasabah': screen = <Nasabah id={route[1]} />; break
    case 'laporan': screen = <Laporan view={route[1]} />; break
    case 'unit': screen = <Unit />; break
    case 'cara-kerja': screen = <CaraKerja />; break
    default: screen = <Setor />
  }

  return (
    <div className="shell" data-area={area}>
      <a className="skip" href="#main">{t('Lewati ke isi', 'Skip to content')}</a>
      <nav className="rail" aria-label={t('Menu utama', 'Main menu')}>
        <a className="rail-brand" href="#/setor" aria-label={t('Pilah, ke halaman setor', 'Pilah, go to deposits')}>
          <PilahMark /><span>Pilah</span>
        </a>
        <ul>
          {AREAS().map(({ key, label, icon: Icon }) => (
            <li key={key}>
              <a href={`#/${key}`} className="nav-item" aria-current={area === key ? 'page' : undefined}>
                <Icon size={24} aria-hidden /><span>{label}</span>
              </a>
            </li>
          ))}
        </ul>
        <a href="#/unit" className="nav-item rail-unit" aria-current={area === 'unit' ? 'page' : undefined}>
          <Settings size={22} aria-hidden /><span>{t('Unit & harga', 'Unit & prices')}</span>
        </a>
      </nav>
      <header className="topbar">
        <div className="topbar-unit">
          <p className="topbar-name">{unitName || t('Bank sampah', 'Waste bank')}</p>
          <div className="topbar-chips"><DemoBadge /><ChainBadge /></div>
        </div>
        <div className="topbar-tools">
          <LangSwitch />
          <a href="#/unit" className="icon-link topbar-settings" aria-label={t('Unit dan harga', 'Unit and prices')}><Settings size={24} aria-hidden /></a>
        </div>
      </header>
      <main id="main" className="main">
        <Suspense fallback={<div className="skeleton-screen" aria-busy="true" />}>{screen}</Suspense>
      </main>
      <nav className="tabbar" aria-label={t('Menu utama', 'Main menu')}>
        {AREAS().map(({ key, label, icon: Icon }) => (
          <a key={key} href={`#/${key}`} className="tab" aria-current={area === key ? 'page' : undefined}>
            <Icon size={24} aria-hidden /><span>{label}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}

export default function App() {
  // Remount on a language change so every t() call and formatter reads the new language.
  const lang = useLang()
  return <AppProvider key={lang}><PinProvider><Shell /></PinProvider></AppProvider>
}
