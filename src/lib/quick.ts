import type { Project, TaskRepeat } from '../types.ts'
import { addDays, iso, parse } from './logic.ts'

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
export type Quick = { title: string; due?: string; projectId?: string; high?: boolean; repeat?: TaskRepeat }

/** Date réelle à venir : un jour déjà passé cette année passe à l'année suivante ; 31/02 est refusé */
const real = (d: number, m: number, y: number | undefined, now: string) => {
  const make = (yy: number) => { const x = new Date(yy, m, d); return x.getMonth() === m && x.getDate() === d ? iso(x) : undefined }
  if (y !== undefined) return make(y < 100 ? 2000 + y : y)
  const a = make(+now.slice(0, 4)); return a && a >= now ? a : make(+now.slice(0, 4) + 1)
}

/** « Relancer Dupont demain #dcr ! » : lit la date, la répétition, le projet et la priorité, garde le reste comme titre */
export function quickTask(text: string, projects: Project[], now: string): Quick {
  let t = ` ${text.trim()} `; const out: Quick = { title: '' }
  // Les expressions sont cherchées sans accents ; NFC garde la même longueur que le texte plié
  t = t.normalize('NFC')
  const take = (re: RegExp, use: (m: RegExpExecArray) => boolean | void) => { const f = t.split('').map(c => fold(c)[0] ?? c).join(''); if (f.length !== t.length) return; const m = re.exec(f); if (m && use(m) !== false) t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length - (/\s$/.test(m[0]) ? 1 : 0)) }
  take(/\s!+(?=\s)/, () => { out.high = true })
  take(/\s#([\p{L}\d-]+)(?=\s)/u, m => { const l = projects.filter(p => fold(p.name).replace(/\s+/g, '').startsWith(m[1])), p = l.find(x => fold(x.name).replace(/\s+/g, '') === m[1]) ?? (l.length === 1 ? l[0] : undefined); if (!p) return false; out.projectId = p.id })
  take(/\s(?:tous les jours|chaque jour)(?=\s)/, () => { out.repeat = 'daily' })
  take(/\s(?:toutes les semaines|chaque semaine)(?=\s)/, () => { out.repeat = 'weekly' })
  take(/\s(?:tous les mois|chaque mois)(?=\s)/, () => { out.repeat = 'monthly' })
  const week = (name: string) => { const n = (DAYS.indexOf(name) - parse(now).getDay() + 7) % 7; return addDays(now, n || 7) }
  take(new RegExp(`\\s(?:chaque|tous les) (${DAYS.join('|')})s?(?=\\s)`), m => { out.repeat = 'weekly'; const n = (DAYS.indexOf(m[1]) - parse(now).getDay() + 7) % 7; out.due = addDays(now, n) })
  const date = (re: RegExp, get: (m: RegExpExecArray) => string | undefined) => { if (!out.due) take(re, m => { const d = get(m); if (!d) return false; out.due = d }) }
  date(/\sapres-demain(?=\s)/, () => addDays(now, 2)); date(/\sdemain(?=\s)/, () => addDays(now, 1)); date(/\saujourd.?hui(?=\s)/, () => now)
  date(/\sdans (\d{1,3}) (jour|semaine)s?(?=\s)/, m => addDays(now, +m[1] * (m[2] === 'jour' ? 1 : 7)))
  const WD = `(?:(?:${DAYS.join('|')}) )?`
  date(new RegExp(`\\s${WD}(?:le (?=\\d{1,2}/)|(?=\\d{1,2}/\\d{2}(?!\\d))|(?=\\d{2}/)|(?=\\d{1,2}/\\d{1,2}/))(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?=\\s)`), m => +m[2] >= 1 && +m[2] <= 12 ? real(+m[1], +m[2] - 1, m[3] ? +m[3] : undefined, now) : undefined)
  date(new RegExp(`\\s${WD}(?:le )?(\\d{1,2})(?:er)? (${MONTHS.join('|')})(?: (\\d{4}))?(?=\\s)`), m => real(+m[1], MONTHS.indexOf(m[2]), m[3] ? +m[3] : undefined, now))
  date(new RegExp(`\\s(${DAYS.join('|')})(?: prochain)?(?=\\s)`), m => week(m[1]))
  if (out.repeat && !out.due) out.due = now
  out.title = t.replace(/\s+/g, ' ').trim() || text.trim()
  return out
}
