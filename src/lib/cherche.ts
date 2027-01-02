import type { MailFind } from '../types.ts'
import { addDays } from './logic.ts'
import { fold } from './quick.ts'
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'], pad = (n: number) => String(n).padStart(2, '0')
/** Comprend « de Claire non lus avec pièce jointe depuis 7 jours », « sujet:devis », ou des mots simples */
export function readSearch(q: string, now: string): { find: MailFind; /** ce qui a été compris, à montrer */ said: string[] } {
  let s = ` ${q.normalize('NFC').trim()} `; const find: MailFind = {}, said: string[] = []
  const take = (re: RegExp, use: (m: RegExpExecArray, raw: string) => string | void) => { const f = s.split('').map(c => fold(c)[0] ?? c).join('').replace(/’/g, "'"); if (f.length !== s.length) return; const m = re.exec(f); if (!m) return; const at = m[1] ? m.index + m[0].indexOf(m[1]) : m.index, t = use(m, s.slice(at, at + (m[1]?.length ?? 0)).trim()); if (t) { said.push(t); s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length) } }
  const since = (d: string, t: string) => { find.since = d; return t }, clean = (x: string) => x.replace(/^"|"$/g, '').trim()
  take(/\s(?:sujet|objet) ?: ?("[^"]+"|\S+)/, (_, r) => { find.subject = clean(r); return `objet « ${find.subject} »` })
  take(/\s(?:a|pour) ?: ?("[^"]+"|\S+)/, (_, r) => { find.to = clean(r); return `envoyé à ${find.to}` })
  take(/\s(?:de|from) ?: ?("[^"]+"|\S+)/, (_, r) => { find.from = clean(r); return `de ${find.from}` })
  take(/\s(?:avec |ayant )?(?:une |des |un )?(?:pieces? jointes?|pj|fichiers? joints?)(?=\s)/, () => { find.files = true; return 'avec pièce jointe' })
  take(/\snon[- ]?lus?(?=\s)/, () => { find.unread = true; return 'non lus' })
  take(/\s(?:depuis|des|sur les|ces) (?:les )?(?:derniers )?(\d{1,3}) (?:derniers )?jours?(?=\s)/, m => since(addDays(now, -+m[1]), `depuis ${m[1]} jours`))
  take(/\s(?:depuis )?(?:aujourd'hui)(?=\s)/, () => since(now, 'aujourd’hui')); take(/\s(?:depuis )?hier(?=\s)/, () => since(addDays(now, -1), 'depuis hier'))
  take(/\s(?:de |depuis )?(?:cette semaine|une semaine)(?=\s)/, () => since(addDays(now, -7), 'depuis 7 jours')); take(/\s(?:de |depuis )?(?:ce mois(?:-ci)?|un mois)(?=\s)/, () => since(addDays(now, -31), 'depuis un mois'))
  take(new RegExp(`\\s(?:en|de|du mois de|du mois d'|d') ?(${MONTHS.join('|')})(?: (20\\d\\d))?(?=\\s)`), m => { const i = MONTHS.indexOf(m[1]), y = m[2] ? +m[2] : +now.slice(0, 4) - (i + 1 > +now.slice(5, 7) ? 1 : 0); find.since = `${y}-${pad(i + 1)}-01`; find.before = i === 11 ? `${y + 1}-01-01` : `${y}-${pad(i + 2)}-01`; return `${m[1].replace('fevrier', 'février').replace('aout', 'août').replace('decembre', 'décembre')} ${y}` })
  take(/^\s*(?:les |mes )?(?:mails?|messages?|e-?mails?)(?=\s)/, () => { s = s.replace(/^\s*(?:les |mes )?(?:mails?|messages?|e-?mails?)/i, ''); return })
  // « de Claire » en toutes lettres : seulement si rien n'est demandé avant, pour ne pas couper « devis de toiture »
  if (!find.from) take(/^\s*(?:de la |de l'|du |de |d')(\S[^:]*?)(?=\s*$)/, (_, r) => { if (!r || r.split(/\s+/).length > 3) return; find.from = clean(r); return `de ${find.from}` })
  const left = s.replace(/\s+/g, ' ').trim(); if (left) find.text = clean(left); return { find, said }
}
