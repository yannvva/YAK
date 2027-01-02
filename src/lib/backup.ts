import { PARTS } from './brief.ts'
import { unlockPart } from './enchaine.ts'
import { METRICS } from './mesure.ts'
import { THEN, WHEN } from './regles.ts'
import { COLLS, KINDS, NETS, PAGES, STATES, STATUS, type Coll, type Meta, type Secret } from '../types.ts'

/** Contrôle d'une sauvegarde avant toute écriture : une seule fiche douteuse et le fichier est refusé */
export const SAVED = COLLS.filter(c => c !== 'checks' && c !== 'sync' && c !== 'trash')
const NAMES: Partial<Record<Coll, string>> = { projects: 'projets', tasks: 'tâches', deadlines: 'échéances', money: 'argent', docs: 'documents', contacts: 'contacts', companies: 'sociétés', mailboxes: 'adresses e-mail', items: 'fiches métier', secrets: 'accès', notes: 'notes', comments: 'messages', follows: 'mails suivis', agents: 'agents', chats: 'conversations', memories: 'mémoire' }
type Test = (v: any) => boolean
const str: Test = v => typeof v === 'string' && v.length < 200_000, date: Test = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)), int: Test = v => Number.isSafeInteger(v) && v >= 0, pos: Test = v => typeof v === 'number' && Number.isFinite(v) && v >= 0, bool: Test = v => typeof v === 'boolean'
const of = (o: object): Test => v => typeof v === 'string' && Object.hasOwn(o, v), rep: Test = v => ['none', 'monthly', 'quarterly', 'yearly'].includes(v), list = (t: Test): Test => v => Array.isArray(v) && v.length < 500 && v.every(t), map = (t: Test): Test => v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(t)
const link: Test = v => !!v && str(v.label) && str(v.url)
const num: Test = v => typeof v === 'number' && Number.isFinite(v), pair = (t: Test): Test => v => Array.isArray(v) && v.length === 2 && date(v[0]) && t(v[1]), may = (t: Test): Test => v => v === undefined || t(v)
/** Écriture préparée par une règle : seulement une tâche ou une fiche, avec les mêmes contrôles que le reste */
const write: Test = v => { if (!v || !['tasks', 'items'].includes(v.c)) return false; const [need, more] = RULES[v.c], r = v.item ?? v.part; return !!r && typeof r === 'object' && str(v.item ? r.id : v.id) && (!v.item || Object.entries(need).every(([k, t]) => t(r[k]))) && Object.entries(r).every(([k, x]) => k !== 'todo' && (x === undefined || x === null || (need[k] ?? more[k] ?? str)(x))) }
// Champs obligatoires, puis champs facultatifs qui ne sont pas du simple texte
const RULES: Record<string, [Record<string, Test>, Record<string, Test>]> = {
  projects: [{ name: str, status: of(STATUS), color: v => /^#[0-9a-f]{6}$/i.test(v) }, { kind: of(KINDS), pages: list(of(PAGES)), links: list(link), dirs: list(str), audit: list(str), skip: list(str), snooze: map(str), causes: map(str), watch: list(v => !!v && str(v.url)), seen: v => !!v && typeof v === 'object' && Array.isArray(v.facts) && v.facts.every((f: any) => !!f && str(f.k) && str(f.v)) && Array.isArray(v.missing) && v.missing.every(str), goal: int, hour: int, words: list(str), stripeBook: bool, logo: v => str(v) && /^data:image\/(webp|png|jpeg);base64,/.test(v), icon: (v: any) => !!v && typeof v === 'object' && str(v.of) && str(v.at) && str(v.src) && /^data:image\/png;base64,/.test(v.src) }],
  tasks: [{ title: str, done: bool }, { doing: bool, high: bool, wait: str, due: date, anchor: date, repeat: v => ['none', 'daily', 'weekly', 'monthly'].includes(v), steps: list(v => !!v && str(v.t) && bool(v.ok)), needs: list(str), time: list(pair(int)), locked: bool }],
  deadlines: [{ title: str, date, category: str, repeat: rep, done: bool }, { amount: int, anchor: date }],
  money: [{ label: str, kind: v => v === 'income' || v === 'expense', amount: int, date, repeat: rep }, { end: date, open: bool, due: date, chased: date, issued: date, anchor: date, vat: pos, bank: list(str) }],
  docs: [{ title: str, category: str, url: str }, { expires: date }], contacts: [{ name: str }, { star: bool }], mailboxes: [{ address: str }, {}],
  companies: [{ name: str }, { closed: bool, created: date, kbisDate: date }],
  items: [{ title: str, type: of(STATES), state: str }, { amount: Number.isSafeInteger as Test, progress: int, price: int, cost: int, stock: int, low: int, fee: int, rate: pos, ship: int, vat: pos, way: int, sold: int, lead: int, box: int, rank: int, qty: int, every: int, start: date, end: date, backup: date, net: of(NETS), fans: int, fansWas: int, log: list(v => Array.isArray(v) && date(v[0]) && int(v[1])), last: date, core: bool, two: bool, nets: list(of(NETS)), dur: int, at: v => typeof v === 'string' && /^\d\d:\d\d$/.test(v), lines: list(v => !!v && str(v.t) && str(v.u) && pos(v.q) && Number.isSafeInteger(v.p) && pos(v.v)), flow: v => { const f = v as { kind?: string; urls?: unknown; each?: string }; return !!f && typeof f === 'object' && ['evenements', 'prix', 'page', 'agent', 'video'].includes(f.kind ?? '') && ['main', 'heure', 'jour', 'semaine'].includes(f.each ?? '') && (f.urls === undefined || Array.isArray(f.urls) && f.urls.length <= 20 && f.urls.every(u => typeof u === 'string' && /^https?:\/\//.test(u))) }, runs: list(v => !!v && typeof v === 'object' && str((v as { id: unknown }).id) && Array.isArray((v as { steps: unknown }).steps)), snap: v => !!v && typeof v === 'object' && Object.values(v).every(x => typeof x === 'string'), pk: v => ['devis', 'facture', 'avoir'].includes(v), regime: v => ['franchise', 'auto'].includes(v),
    kinds: list(of(KINDS)), got: bool, picks: list(str), stars: v => int(v) && v >= 1 && v <= 5, decidedAt: date, rule: v => !!v && of(WHEN)(v.when) && ['valider', 'seul'].includes(v.mode) && str(v.since) && may(int)(v.days) && may(list(str))(v.seen) && list(t => !!t && of(THEN)(t.do) && may(str)(t.proc) && may(str)(t.title) && may(int)(t.share))(v.then), proc: list(v => !!v && str(v.t) && Number.isSafeInteger(v.j) && may(str)(v.note) && may(list(int))(v.after)), goal: v => !!v && of(METRICS)(v.metric) && num(v.target) && num(v.base) && may(str)(v.unit) && may(list(pair(num)))(v.log), todo: list(v => !!v && str(v.t) && list(write)(v.ch)), act: v => !!v && str(v.type) && str(v.title) && Object.values(v).every(x => str(x) || bool(x)) }],
  follows: [{ kind: v => v === 'suivi' || v === 'regle' }, { uid: int, due: date, rank: v => ['top', 'read', 'low'].includes(v), state: v => ['repondre', 'attente', 'fait'].includes(v) }],
  library: [{ url: str, repo: v => typeof v === 'string' && /^[\w.-]+\/[\w.-]+$/.test(v), title: str, kind: v => ['skill', 'projet', 'outil'].includes(v), state: v => ['atester', 'utilise', 'ecarte'].includes(v) }, { stars: int, tags: list(str) }],
  ai: [{ name: str, url: str, model: str }, { models: list(str), via: bool, rank: int, solo: bool, priceIn: pos, priceOut: pos, prices: v => !!v && typeof v === 'object', pricedAt: str, book: bool, json: v => ['schema', 'object', 'text'].includes(v) }],
  agents: [{ name: str, job: str, instructions: str, brain: str, memory: bool, budget: int, reads: list(of(PARTS)) }, { projects: list(str), skills: list(str), writes: list(str), cap: int, off: bool }],
  memories: [{ text: str, kind: v => ['regle', 'fait', 'preference', 'decision'].includes(v) }, { pin: bool }], skills: [{ name: str, when: str, body: str }, { off: bool, from: v => !!v && str(v.repo) && str(v.path) && str(v.sha) && str(v.at) && may(bool)(v.edited) }],
  shared: [{ key: v => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v), label: str, value: str, type: v => ['texte', 'email', 'tel', 'lien', 'bandeau'].includes(v) }, { from: date, to: date, projects: list(str) }],
  chats: [{ agentId: str, title: str, updatedAt: date, turns: list(v => !!v && (v.role === 'user' || v.role === 'assistant') && str(v.content) && date(v.at)) }, { pin: bool }], usage: [{ month: str, agentId: str, calls: int, input: int, cached: int, output: int, cost: pos }, {}],
  notes: [{ title: str, body: str, updatedAt: date }, {}], comments: [{ on: str, text: str }, {}], journal: [{ projectId: str, text: str, at: date }, {}],
  secrets: [{ label: str, iv: str, ct: str }, { net: of(NETS), expires: date, type: v => ['login', 'api', 'ssh', 'bdd', 'supabase', 'social', 'mail', 'env'].includes(v) }],
  meta: [{ salt: str, iv: str, ct: str, iter: v => int(v) && v >= 600_000 && v <= 2_000_000 }, {}],
}
/** Dernière raison d'un refus, en clair */
export let whyNot = ''
export type Backup = { rows: [Coll, { id: string }][]; secrets: Secret[]; meta?: Meta; /** détails illisibles, laissés de côté : « fiche : champ » */ lost?: string[] }
export function readBackup(text: string): Backup | null {
  whyNot = 'Ce fichier n’est pas une sauvegarde YAK'
  try {
    const j = JSON.parse(text), rows: Backup['rows'] = [], lost: string[] = []
    if (!['yv-pro', 'yak'].includes(j?.app) || !j.data || typeof j.data !== 'object') return null
    for (const c of SAVED) {
      const l = j.data[c] ?? [], [need, more] = RULES[c]
      if (!Array.isArray(l)) return null
      for (const r of l) {
        whyNot = `La fiche « ${String(r?.title ?? r?.label ?? r?.name ?? r?.address ?? r?.id ?? 'sans nom').slice(0, 60)} » est abîmée (${NAMES[c] ?? c}). Rien n’a été changé`
        if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^[\w-]{1,80}$/.test(r.id)) return null
        if (Object.entries(need).some(([k, t]) => !t(r[k]))) return null
        // Un détail facultatif illisible est laissé de côté : il ne doit jamais empêcher de retrouver le reste
        for (const [k, v] of Object.entries(r)) if (!(k in need) && v !== undefined && v !== null && !(more[k] ?? str)(v)) { if (c === 'secrets' || c === 'meta') return null; lost.push(`${String(r.title ?? r.label ?? r.name ?? r.address ?? r.id).slice(0, 60)} : ${k}`); delete r[k] }
        if (c === 'items' && !Object.hasOwn(STATES[r.type as keyof typeof STATES], r.state)) return null
        if (c === 'meta' && r.id !== 'vault') return null
        if (c === 'tasks' && r.locked) { rows.push([c, { ...unlockPart(r), createdAt: date(r.createdAt) ? r.createdAt : new Date().toISOString() }]); continue }
        rows.push([c, c === 'meta' || c === 'secrets' || c === 'journal' || c === 'notes' ? r : { ...r, createdAt: date(r.createdAt) ? r.createdAt : new Date().toISOString() }])
      }
    }
    return { rows: rows.filter(r => r[0] !== 'secrets' && r[0] !== 'meta'), secrets: rows.filter(r => r[0] === 'secrets').map(r => r[1] as Secret), meta: rows.find(r => r[0] === 'meta')?.[1] as Meta | undefined, ...(lost.length && { lost }) }
  } catch { return null }
}
