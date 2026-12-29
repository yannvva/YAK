import type { Data, Flow, FlowKind, FlowStep, Item, Project, Run } from '../types.ts'
import type { WebEvent, WebPage } from './web.ts'
import { addDays, hostOf, safeUrl } from './logic.ts'
import { FACTS } from './known.ts'
import { fold } from './quick.ts'

/** Ce que sait faire une automatisation, et ses étapes dans l'ordre */
export const FLOWS: Record<FlowKind, { name: string; does: string; steps: [string, string][] }> = {
  evenements: { name: 'Récupérer des événements', does: 'Lit des agendas en ligne, retient les nouveaux et les range avec leur date et leur lieu', steps: [['lire', 'Lire les pages'], ['ouvrir', 'Ouvrir les fiches et la suite'], ['trier', 'Trier et enlever les doublons'], ['comparer', 'Comparer avec ce que tu as déjà'], ['ranger', 'Enregistrer'], ['prevenir', 'Prévenir']] },
  prix: { name: 'Surveiller des prix', does: 'Relève les produits et te dit ce qui a monté, baissé, ou n’est plus en stock', steps: [['lire', 'Lire les pages'], ['trier', 'Relever les produits'], ['comparer', 'Comparer avec le dernier relevé'], ['ranger', 'Enregistrer le relevé'], ['prevenir', 'Prévenir']] },
  page: { name: 'Suivre une page', does: 'Te prévient quand le texte d’une page change : appel d’offres, règlement, concurrent', steps: [['lire', 'Lire les pages'], ['comparer', 'Chercher ce qui a changé'], ['ranger', 'Enregistrer'], ['prevenir', 'Prévenir']] },
  video: { name: 'Créer une vidéo', does: 'Récolte les événements, choisit les meilleurs et monte la vidéo, prête à publier', steps: [['lire', 'Lire les pages'], ['ouvrir', 'Ouvrir les fiches et la suite'], ['trier', 'Trier et enlever les doublons'], ['comparer', 'Comparer avec ce que tu as déjà'], ['ranger', 'Enregistrer les événements'], ['choisir', 'Choisir les événements de la vidéo'], ['images', 'Préparer les images'], ['monter', 'Monter la vidéo'], ['prevenir', 'Prévenir']] },
  agent: { name: 'Faire travailler un agent', does: 'Pose la même demande à un agent et range sa réponse dans tes notes', steps: [['demander', 'Demander à l’agent'], ['ranger', 'Ranger la réponse'], ['prevenir', 'Prévenir']] },
}
export const EACH: Record<Flow['each'], string> = { main: 'Quand je clique', heure: 'Toutes les heures', jour: 'Chaque jour', semaine: 'Chaque semaine' }
const GAP: Record<Flow['each'], number> = { main: Infinity, heure: 36e5, jour: 864e5, semaine: 6048e5 }
export const nextRun = (i: Item) => { const f = i.flow; if (!f || f.each === 'main' || i.state === 'pause') return null; const r = i.runs?.[0]; return r ? new Date(+new Date(r.at) + (r.state === 'erreur' ? Math.min(GAP[f.each], 18e5) : GAP[f.each])).toISOString() : new Date(0).toISOString() }
export const isDue = (i: Item, now = Date.now()) => { const n = nextRun(i); return n !== null && +new Date(n) <= now }
/** Événement rangé, relu comme s'il venait du web */
export const fromItem = (i: Item): WebEvent => JSON.parse(JSON.stringify({ title: i.title, d: i.start ?? '', t: i.at, end: i.end, place: i.place, city: i.city, price: i.price === undefined ? undefined : i.price / 100, url: i.url, img: i.img, desc: i.note, by: i.client, off: i.state === 'annule' || undefined, how: 'déjà récolté' }))
export const newRun = (kind: FlowKind, id: string, at: string, by: Run['by']): Run => ({ id, at, by, state: 'cours', steps: FLOWS[kind].steps.map(([key, name]): FlowStep => ({ key, name, state: 'attente' })) })
/** Passages gardés : vingt, et le détail des lignes seulement pour les trois derniers */
export const keepRuns = (l: Run[]) => l.slice(0, 20).map((r, i) => i < 3 ? { ...r, steps: r.steps.map(s => s.lines && s.lines.length > 40 ? { ...s, lines: s.lines.slice(0, 40) } : s) } : { ...r, steps: r.steps.map(({ lines: _l, ...s }) => s) })

const list = (s?: string) => (s ?? '').split(/[,;\n]/).map(x => fold(x).trim()).filter(Boolean)
const near = (s: string) => fold(s).replace(/\b(le|la|les|l|un|une|de|du|des|a|au|aux|et|en)\b/g, ' ').replace(/[^a-z0-9]+/g, '')
/** Même titre et même jour : c'est le même événement, même vu sur deux sites */
export const eventKey = (e: { title: string; d?: string; start?: string }) => near(e.title).slice(0, 50) + '|' + (e.d ?? e.start ?? '')
export function sortEvents(l: WebEvent[], f: Pick<Flow, 'keep' | 'drop'>, now: string): { list: WebEvent[]; past: number; out: number; twins: number } {
  const keep = list(f.keep), drop = list(f.drop), seen = new Map<string, WebEvent>(); let past = 0, out = 0, twins = 0
  for (const e of l) {
    if ((e.end ?? e.d) < now) { past++; continue }
    const t = fold(`${e.title} ${e.place ?? ''} ${e.city ?? ''} ${e.desc ?? ''}`); if (keep.length && !keep.some(k => t.includes(k)) || drop.some(k => t.includes(k))) { out++; continue }
    const k = eventKey(e), was = seen.get(k); if (was) { twins++; for (const [a, v] of Object.entries(e)) if ((was as Record<string, unknown>)[a] === undefined) (was as Record<string, unknown>)[a] = v } else seen.set(k, { ...e })
  }
  return { list: [...seen.values()].sort((a, b) => a.d.localeCompare(b.d) || (a.t ?? '').localeCompare(b.t ?? '')), past, out, twins }
}
const FIELDS = (e: WebEvent) => ({ title: e.title.slice(0, 200), start: e.d, at: e.t, end: e.end, place: e.place, city: e.city, price: e.price === undefined ? undefined : Math.round(e.price * 100), url: e.url, img: e.img, note: e.desc, client: e.by })
/** Nouveaux, changés, inchangés. Un événement déjà écarté reste écarté ; ton état et tes notes ne sont jamais écrasés. */
export function compareEvents(l: WebEvent[], have: Item[]): { fresh: WebEvent[]; changed: { item: Item; part: Partial<Item>; what: string[] }[]; same: number } {
  const byKey = new Map(have.map(i => [eventKey(i), i])), byUrl = new Map(have.filter(i => i.url).map(i => [i.url!, i])), fresh: WebEvent[] = [], changed: { item: Item; part: Partial<Item>; what: string[] }[] = [], used = new Set<string>(); let same = 0
  const several = new Set(l.map(e => e.url).filter((u, i, a) => u && a.indexOf(u) !== i))
  for (const e of l) {
    const i = byKey.get(eventKey(e)) ?? (e.url && !several.has(e.url) ? byUrl.get(e.url) : undefined); if (!i || used.has(i.id)) { if (!i) fresh.push(e); continue } used.add(i.id)
    const n = FIELDS(e), part: Partial<Item> = {}, what: string[] = []; for (const [k, label] of [['start', 'date'], ['at', 'heure'], ['end', 'fin'], ['place', 'lieu'], ['price', 'prix']] as const) if (n[k] !== undefined && n[k] !== i[k]) { (part as Record<string, unknown>)[k] = n[k]; what.push(label) }
    for (const k of ['img', 'note', 'city', 'client', 'url'] as const) if (n[k] && !i[k]) (part as Record<string, unknown>)[k] = n[k]
    if (e.off && i.state !== 'annule' && i.state !== 'ignore') { part.state = 'annule'; what.push('annulé') }
    if (what.length || Object.keys(part).length) changed.push({ item: i, part, what }); else same++
  }
  return { fresh, changed, same }
}
export const toItem = (e: WebEvent, id: string, at: string, flow: Pick<Item, 'id' | 'projectId'>, src: string): Item => JSON.parse(JSON.stringify({ id, type: 'evenement', state: e.off ? 'annule' : 'nouveau', projectId: flow.projectId, flowId: flow.id, src, createdAt: at, ...FIELDS(e) }))
/** Fiches et pages suivantes à ouvrir, sans revenir deux fois au même endroit */
export function follow(pages: WebPage[], known: Set<string>, max: number): string[] {
  const out: string[] = [], done = new Set(pages.map(p => p.url.replace(/#.*/, ''))), rich = new Set(pages.flatMap(p => (p.events ?? []).filter(e => e.how === 'fiche' || e.how === 'calendrier').map(e => e.url)))
  for (const p of pages) for (const u of [p.next, ...(p.events?.length ? [] : p.feeds ?? []), ...(p.more ?? []).map(x => x.url)]) if (u && !done.has(u) && !rich.has(u) && !known.has(u) && hostOf(u) === hostOf(p.url) && out.length < max) { done.add(u); out.push(u) }
  return out
}
/** Relevé de prix : ce qui bouge depuis la dernière fois */
export function comparePrices(l: WebPage['products'], snap: Record<string, string>): { snap: Record<string, string>; moves: string[] } {
  const next: Record<string, string> = {}, moves: string[] = [], eur = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0 }) + ' €', first = !Object.keys(snap).length
  for (const p of l.slice(0, 300)) { const k = p.name.slice(0, 120), v = `${p.price ?? ''}|${p.stock ?? ''}`, was = snap[k]; next[k] = v; if (first) continue; if (was === undefined) { moves.push(`Nouveau : ${k}${p.price ? `, ${eur(p.price)}` : ''}`); continue } const [a, s] = was.split('|'); if (a && p.price !== undefined && +a !== p.price) moves.push(`${k} : ${eur(+a)} → ${eur(p.price)} (${p.price > +a ? '+' : '−'}${Math.abs(Math.round((p.price / +a - 1) * 100))} %)`); if (s && p.stock && s !== p.stock) moves.push(`${k} : ${p.stock.toLowerCase()}`) }
  if (!first) for (const k of Object.keys(snap)) if (!(k in next)) moves.push(`Retiré : ${k}`)
  return { snap: next, moves }
}
const lineSet = (t: string) => [...new Set(t.split(/\n+/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 12 && !/^\d+ (vues|likes|abonnés)/i.test(x)))]
/** Lignes ajoutées et retirées d'une page. Le relevé garde une empreinte courte de chaque ligne, pas la page entière. */
export function compareText(text: string, was: string | undefined): { mark: string; added: string[]; gone: number } {
  const h = (s: string) => { let x = 5381; for (let i = 0; i < s.length; i++) x = (x * 33 ^ s.charCodeAt(i)) >>> 0; return x.toString(36) }, l = lineSet(text).slice(0, 1500), old = new Set((was ?? '').split(' ').filter(Boolean)), now = l.map(h), set = new Set(now)
  return { mark: now.join(' '), added: was === undefined ? [] : l.filter((_, i) => !old.has(now[i])).map(x => x.slice(0, 200)), gone: was === undefined ? 0 : [...old].filter(x => !set.has(x)).length }
}
export const eventsOf = (d: Pick<Data, 'items'>, pid?: string) => d.items.filter(i => i.type === 'evenement' && (!pid || i.projectId === pid))
/** Export pour un autre site, au format JSON lisible par une machine */
export const eventsJson = (l: Item[]) => JSON.stringify(l.map(i => ({ titre: i.title, date: i.start, heure: i.at, fin: i.end, lieu: i.place, ville: i.city, prix: i.price === undefined ? undefined : i.price / 100, organisateur: i.client, description: i.note, image: i.img, page: i.url, source: i.src })), null, 2)
export const soon = (l: Item[], now: string, days = 30) => l.filter(i => i.state !== 'ignore' && i.state !== 'annule' && (i.end ?? i.start ?? '') >= now && (i.start ?? '') <= addDays(now, days))

/** Page d'agenda d'un projet : trouvée dans ses liens, sinon dans ce qui est public sur son site */
export function agendaOf(p?: Pick<Project, 'url' | 'links'> | null): string | undefined {
  if (!p) return; const re = /\/(events?|evenements?|agenda|programme|sorties|calendrier)\/?(\?|$)/i, h = hostOf(p.url)
  return [...p.links ?? [], ...(h ? FACTS.find(f => f.host === h)?.project.links ?? [] : [])].find(l => safeUrl(l.url) && re.test(l.url))?.url
}
