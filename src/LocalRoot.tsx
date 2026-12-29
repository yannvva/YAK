import { useEffect, useState } from 'react'
import { AppProvider } from './ctx'
import { App } from './App'
import { Splash } from './pages/Idle'
import { googleToken } from './lib/google'
import { FILES, localStore } from './lib/localdb'

let ready: ReturnType<typeof localStore> | null = null
/** Un fichier gardé sur l'ordinateur s'ouvre depuis IndexedDB, pas depuis une adresse */
function openFile(e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.('a'); if (!a?.href.startsWith(FILES())) return; e.preventDefault()
  const w = window.open('', '_blank'); ready?.then(s => s.file(a.href.slice(FILES().length))).then(b => { if (!w) return; if (!b) return w.close(); const u = URL.createObjectURL(b); w.location.replace(u); setTimeout(() => URL.revokeObjectURL(u), 60_000) })
}
document.addEventListener('click', openFile, true); document.addEventListener('auxclick', openFile, true)
/** YAK pour de vrai, sans compte : tout reste sur cet ordinateur */
export default function LocalRoot() {
  const [s, setS] = useState<Awaited<ReturnType<typeof localStore>> | null>(null), [err, setErr] = useState('')
  useEffect(() => { (ready ??= localStore()).then(x => setS({ ...x, google: googleToken, driveToken: c => googleToken([`https://www.googleapis.com/auth/drive.${c ? '' : 'metadata.'}readonly`]) })).catch(e => setErr((e as Error)?.message || 'stockage refusé')) }, [])
  if (err) return <div className="gate"><h1>Ce navigateur refuse d’enregistrer</h1><p>YAK garde tes données dans le navigateur. Quitte la navigation privée, puis recharge la page. ({err})</p></div>
  return s ? <AppProvider store={s} demo={false}><App local /></AppProvider> : <Splash />
}
