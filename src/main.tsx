import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { Splash } from './pages/Idle'
import { App } from './App'
import { AppProvider, Guard } from './ctx'
import { applyFond, applyPalette, applyTheme, readFond, readPalette, readTheme } from './theme'
import { saveLocalToken } from './lib/local'
import { demoStore } from './lib/demo'

// Après une mise à jour, une page ouverte avant peut chercher un fichier qui n'existe plus : une seule recharge
addEventListener('vite:preloadError', e => { try { const t = Number(sessionStorage.getItem('yak-maj') ?? 0); if (Date.now() - t < 60_000) return; sessionStorage.setItem('yak-maj', String(Date.now())) } catch { return } e.preventDefault(); location.reload() })

declare const __DEMO__: boolean
// Chargé avant le premier dessin : l'écran d'ouverture est déjà dans la page, et React n'ajoute pas ses 300 ms d'attente entre deux écrans
const Cloud = __DEMO__ ? null : (await (import.meta.env.VITE_SUPABASE_URL ? import('./LoginSupabase') : import('./LocalRoot'))).default
const SignInDemo = lazy(() => import('./pages/SignIn').then(m => ({ default: m.SignInDemo })))
function Root() {
  const [door, setDoor] = useState(location.hash === '#connexion')
  useEffect(() => { const f = () => setDoor(location.hash === '#connexion'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  if (Cloud) return <Cloud />
  if (door) return <Suspense fallback={<Splash />}><SignInDemo onBack={() => { location.hash = 'dashboard' }} /></Suspense>
  return <AppProvider store={demo!} demo><App onReset={demo!.reset} /></AppProvider>
}
if (readTheme() !== 'auto') applyTheme(readTheme())
applyPalette(readPalette()); applyFond(readFond())
const demo = __DEMO__ ? demoStore() : null
// L'attente du premier fichier, plus haut, peut finir après l'événement « load » : sans ce contrôle, le mode hors ligne ne s'installait pas
if (!__DEMO__ && import.meta.env.PROD && 'serviceWorker' in navigator) { const on = () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) }; if (document.readyState === 'complete') on(); else addEventListener('load', on) }
// En local, le lanceur est déjà lancé avec YAK : il se relie sans code à copier
if (!__DEMO__ && import.meta.env.DEV) await fetch('/__yak/lanceur').then(r => r.json()).then(j => { if (j.token) saveLocalToken(j.token) }).catch(() => {})
const box = document.getElementById('root')! as HTMLElement & { __racine?: ReturnType<typeof createRoot> }
;(window as { __yak?: boolean }).__yak = true
;(box.__racine ??= createRoot(box)).render(<StrictMode><Guard><Root /></Guard></StrictMode>)

