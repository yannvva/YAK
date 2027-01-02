import { useEffect, useRef, useState } from 'react'
import { Power, TriangleAlert } from 'lucide-react'
import { useApp } from './ctx'
import { Confirm, Modal } from './ui'
import { LANCER } from './lib/poste'
import { local, localToken } from './lib/local'
import { ago } from './lib/logic'

declare const __DEMO__: boolean
type State = { version: string; pid: number; since?: string; fond?: boolean }
const HERE = import.meta.env.DEV && !__DEMO__
/** Le service de cet ordinateur, ou rien s'il est arrêté */
const state = async (): Promise<State | null> => { try { const r = await fetch('/__yak/etat', { signal: AbortSignal.timeout(4000) }), j = await r.json(); return j.yak ? j : null } catch { return null } }
/** YAK arrêté : un seul message clair, qui disparaît dès qu'il revient. Vérifié après chaque échec et toutes les trente secondes. */
export function Down() {
  const { toast } = useApp(), [off, setOff] = useState(false), was = useRef(false); was.current = off
  useEffect(() => {
    if (!HERE || !localToken()) return; let live = true, busy = false
    const look = async () => { if (busy || document.hidden && !was.current) return; busy = true; let s = await state(); if (!s && !was.current) { await new Promise(r => setTimeout(r, 2500)); s = await state() } busy = false; if (!live) return; if (s && was.current) toast('YAK est de retour'); setOff(!s) }
    // Une mise à jour coupe le service deux secondes : on attend avant de s'inquiéter
    const hit = () => void look(), i = setInterval(() => { if (was.current) void look() }, 3000), j = setInterval(() => void look(), 30_000); addEventListener('yak-eteint', hit); addEventListener('focus', hit); return () => { live = false; clearInterval(i); clearInterval(j); removeEventListener('yak-eteint', hit); removeEventListener('focus', hit) }
  }, [])
  return off ? <div className="downbar" role="alert"><TriangleAlert size={19} aria-hidden /><span><b>YAK est arrêté sur cet ordinateur.</b> Double-clique sur « {LANCER} » dans son dossier. Tes données sont là, cette page reprendra toute seule.</span></div> : null
}
/** Réglages : depuis quand il tourne, son journal, et comment l'arrêter maintenant qu'il n'a plus de fenêtre */
export function Running() {
  const { toast } = useApp(), [s, setS] = useState<State | null>(null), [log, setLog] = useState<string[] | null>(null), [ask, setAsk] = useState(false); useEffect(() => { if (HERE) void state().then(setS) }, []); if (!HERE || !s) return null
  return <section className="card set"><h2>YAK sur cet ordinateur</h2><p>Version {s.version}{s.since && `, démarrée ${ago(s.since)}`}. {s.fond ? 'Il tourne en arrière-plan : tu peux fermer le Terminal.' : 'Il vit dans la fenêtre du Terminal : la fermer l’arrête. Relance-le une fois pour qu’il passe en arrière-plan.'}</p><div className="btns"><button className="btn ghost" onClick={() => void local<{ lines: string[] }>('journal').then(r => setLog(r.lines), e => toast((e as Error).message, true))}>Voir son journal</button><button className="btn ghost" onClick={() => setAsk(true)}><Power size={16} aria-hidden />Arrêter YAK</button></div>
    {log && <Modal wide icon={Power} title="Journal de YAK" sub="Les dernières lignes" onClose={() => setLog(null)}><div className="body"><pre className="logbox" tabIndex={0}>{log.join('\n') || 'Rien à signaler.'}</pre></div></Modal>}
    {ask && <Confirm title="Arrêter YAK ?" text={`La surveillance, les copies et les relevés s’arrêtent aussi. Pour le rouvrir, double-clique sur « ${LANCER} ».`} action="Arrêter" onClose={() => setAsk(false)} onYes={() => { setAsk(false); void fetch('/__yak/arret', { method: 'POST', headers: { authorization: 'Bearer ' + localToken() } }).then(() => setTimeout(() => dispatchEvent(new Event('yak-eteint')), 1200)) }} />}</section>
}
