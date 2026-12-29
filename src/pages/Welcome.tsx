import { useEffect, useState } from 'react'
import { Plus, HardDriveDownload } from 'lucide-react'
import { useApp } from '../ctx'
import { AppIcon } from '../parts'
import { done, knownProjects, leftover } from '../lib/localdb'
import { Lookup, Segment } from '../ui'
import { FoundModal } from './Found'
import LOGO from '../logo.webp'
import type { Found } from '../lib/company'
import { landed } from '../lib/logic'
import { BulkAdd } from './ProjectForm'

/** Données saisies sans compte dans ce navigateur : on les envoie dans le vrai compte, sans rien écraser */
export function Leftover() {
  const { data, store, toast, team } = useApp(), boss = team?.me.role === 'superadmin', [old, setOld] = useState<Awaited<ReturnType<typeof leftover>>>(null), [busy, setBusy] = useState('')
  // Les données de cet ordinateur sont celles du superadmin : un autre compte ne doit jamais les voir
  useEffect(() => { if (boss) leftover().then(setOld); else setOld(null) }, [boss])
  if (!old) return null
  async function take() {
    setBusy('Reprise de tes données…'); let n = 0
    try {
      // Le coffre ne se reprend que dans un compte qui n'en a pas : ses accès restent chiffrés avec le même mot de passe
      const vault = !data.meta.length, has = (c: string, id: string) => (data[c as 'tasks'] as { id: string }[] | undefined)?.some(x => x.id === id), l = old!.rows.filter(([c, x]) => (vault || c !== 'meta' && c !== 'secrets') && !has(c, x.id)), rank = (c: string) => c === 'meta' ? 0 : c === 'projects' ? 2 : 1
      for (const [c, x] of [...l].sort((a, b) => rank(a[0]) - rank(b[0]))) {
        let item = x as any
        if (c === 'docs' && item.path) { const b = await old!.file(item.path); if (!b || !store.upload) continue; const { path: _p, ...rest } = item; item = { ...rest, ...await store.upload(new File([b], item.title, { type: b.type })) } }
        await landed([c === 'meta' ? store.createVault(item) : store.save(c, item)]); setBusy(`Reprise : ${++n} sur ${l.length}`)
      }
      done(); setOld(null); toast(`${n} élément${n > 1 ? 's' : ''} repris dans ton compte`)
    } catch (e) { toast(`Reprise arrêtée à ${n} : ${(e as Error).message}. Rien n’est perdu, tu peux recommencer.`, true) } finally { setBusy('') }
  }
  return <section className="card set"><h2>Reprendre ce que tu as déjà saisi ici</h2><p>{old.rows.length} éléments sont enregistrés dans ce navigateur, sans compte. Reprends-les pour les retrouver partout. Rien n’est écrasé.</p><div className="btns"><button className="btn" disabled={!!busy} onClick={take}><HardDriveDownload size={17} />{busy || 'Reprendre dans mon compte'}</button></div></section>
}
const STEPS: [string, string, string][] = [['Relie une IA', 'DeepSeek, Mistral, Claude ou la tienne. Une clé à coller.', 'ia'], ['Relie tes mails', 'Toutes tes boîtes au même endroit, triées.', 'connexions'], ['Ajoute tes contacts', 'Excel, CSV ou carnet du téléphone.', 'contacts']]
/** Compte vide : trois façons de commencer, et rien d'inventé */
export function Welcome() {
  const { apply, team, store, demo, go } = useApp(), known = knownProjects(), mine = demo || !store.team || team?.me.role === 'superadmin', [way, setWay] = useState('societe'), [hit, setHit] = useState<Found | null>(null), [pick, setPick] = useState(() => new Set(known.map(p => p.id))), l = known.filter(p => pick.has(p.id)), first = team?.me.name?.split(' ')[0]
  return <div className="welcome"><header className="welhead"><img src={LOGO} alt="" width="76" height="76" /><div><h1>{first ? `Bienvenue, ${first}` : 'Bienvenue dans YAK'}</h1><p className="lead">Ton espace est vide et privé. Crée ton premier dossier : tâches, argent, documents et contacts viendront s’y ranger.</p></div></header>
    <Leftover />
    <section className="card waybox"><header><h2>Créer un dossier</h2><Segment label="Point de départ" value={way} onChange={setWay} options={{ societe: 'Une société', site: 'Des sites ou des noms' }} /></header>
      {way === 'societe' ? <><Lookup keep focus={false} label="Nom, SIREN ou lien" onPick={setHit} /></> : <BulkAdd />}</section>
    {mine && <section className="card"><header><h2>Tes projets habituels</h2><button className="btn" disabled={!l.length} onClick={() => apply(l.map(item => ({ c: 'projects' as const, item })), `${l.length} dossier${l.length > 1 ? 's créés' : ' créé'}`)}><Plus size={17} />{l.length === known.length ? `Créer les ${l.length}` : `Créer ${l.length} dossier${l.length > 1 ? 's' : ''}`}</button></header><p className="quiet">Remplis avec ce qui est public sur leurs sites, sans aucun chiffre. Toi seul vois cette liste.</p><ul className="knowns">{known.map(p => <li key={p.id}><label><input type="checkbox" checked={pick.has(p.id)} onChange={() => setPick(o => { const n = new Set(o); if (!n.delete(p.id)) n.add(p.id); return n })} /><AppIcon p={p} size={38} /><span><b>{p.name}</b><small>{p.description}</small></span></label></li>)}</ul></section>}
    <section className="welnext" aria-label="Ensuite"><h2>Ensuite, quand tu veux</h2><ul>{STEPS.map(([t, d, r]) => <li key={t}><button className="card" onClick={() => go(r)}><b>{t}</b><small>{d}</small></button></li>)}</ul></section>
    {hit && <FoundModal key={hit.siren} found={hit} onClose={() => setHit(null)} />}</div>
}
