import { useApp } from './ctx'
import { useGoogle } from './google'
import { hostOf } from './lib/logic'
import { nameOfSite, scSites, type GRow } from './lib/gsc'
import { ideas, scTrack, scWords, trends, type Trend, type Words } from './lib/motcle'
import type { Project } from './types'

export type Site = { at: number; w: Words; track: Map<string, GRow[]> }
export const WORDS = new Map<string, Site>(); let sites: string[] | null = null
export const brandOf = (p: Project) => [p.name, hostOf(p.url).split('.')[0]]
export const siteOf = (p: Project, l: string[]) => { const h = hostOf(p.url); return l.find(s => s === 'sc-domain:' + h) ?? l.find(s => hostOf(s) === h) ?? l.find(s => s.startsWith('sc-domain:') && h.endsWith('.' + nameOfSite(s))) }
/** Lit les recherches Google de chaque projet et en garde le résumé, pour les règles et la revue */
export function useWords() {
  const { store } = useApp(), g = useGoogle()
  return { sites: () => sites,
    async read(ps: Project[], force: boolean, step: (s: string) => void = () => {}): Promise<string[]> {
      const no: string[] = []; step('Recherche de tes sites'); const l = sites ??= await g.read('Search Console', scSites)
      for (const p of ps) { const s = siteOf(p, l), old = WORDS.get(p.id); if (!s || !force && old && Date.now() - old.at < 30 * 60_000) continue; step(`Recherches Google, ${p.name}`)
        try { const [w, track] = await g.read('Search Console', (t, get) => Promise.all([scWords(s, t, get), scTrack(s, p.words ?? [], t, get)])); WORDS.set(p.id, { at: Date.now(), w, track }); const m = trends(w.p, w.p0, w.pairs, w.pairs0), i = ideas(w, brandOf(p))[0], cut = (x: Trend) => ({ k: x.k, clicks: x.clicks, was: x.was, why: x.why }), sum = (r: GRow[]) => r.reduce((n, x) => n + x.clicks, 0); await store.save('sync', { id: 'gk-' + p.id, projectId: p.id, at: new Date().toISOString(), words: { clicks: sum(w.p), was: sum(w.p0), up: m.up.slice(0, 5).map(cut), down: m.down.slice(0, 5).map(cut), ...(i && { idea: { k: i.k, gain: i.gain, kind: i.kind } }) } }).catch(() => {}) } catch (e) { no.push(`${p.name} : ${(e as Error).message}`) } }
      return no },
    async track(p: Project, words: string[]) { const s = sites && siteOf(p, sites), x = WORDS.get(p.id); if (s && x) WORDS.set(p.id, { ...x, track: await g.read('Search Console', (t, get) => scTrack(s, words, t, get)) }) } }
}
