import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import './styles.css'
import { Splash } from './pages/Idle'
import { App } from './App'
import { AppProvider } from './ctx'
import { applyTheme, readTheme } from './theme'
import { demoStore } from './lib/demo'

// Après une mise à jour, une page ouverte avant peut chercher un fichier qui n'existe plus : une seule recharge
addEventListener('vite:preloadError', e => { try { const t = Number(sessionStorage.getItem('yak-maj') ?? 0); if (Date.now() - t < 60_000) return; sessionStorage.setItem('yak-maj', String(Date.now())) } catch { return } e.preventDefault(); location.reload() })

declare const __DEMO__: boolean
const Cloud = __DEMO__ ? null : import.meta.env.VITE_SUPABASE_URL ? lazy(() => import('./LoginSupabase')) : lazy(() => import('./Login'))
function Root() {
  if (Cloud) return import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_FIREBASE_API_KEY ? <Suspense fallback={<Splash />}><Cloud /></Suspense>
    : <div className="gate"><h1>Il manque la base de données</h1><p>Lance « npm run configurer:supabase » dans le dossier du projet, puis redémarre.</p></div>
  return <AppProvider store={demo!} demo><App onReset={demo!.reset} /></AppProvider>
}
if (readTheme() !== 'auto') applyTheme(readTheme())
const demo = __DEMO__ ? demoStore() : null
if (!__DEMO__ && import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>)

// Le reflet du verre suit la main, sans rien redessiner d'autre
if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) addEventListener('pointermove', e => { for (let el = (e.target as Element | null)?.closest?.<HTMLElement>('.pcard,.kpi,.btn,.side,.tabs,.agents .card') ?? null; el; el = el.parentElement?.closest<HTMLElement>('.pcard,.side,.tabs') ?? null) { const r = el.getBoundingClientRect(); el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`) } }, { passive: true })
