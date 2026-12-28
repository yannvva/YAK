import type { Event } from './logic.ts'
import { addDays } from './logic.ts'
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, x => '\\' + x).replace(/\r?\n/g, '\\n')
/** Une ligne iCalendar fait 75 octets au plus ; la suite commence par une espace */
const fold = (l: string) => { const e = new TextEncoder(), out: string[] = []; let c = ''; for (const ch of l) { if (e.encode(c + ch).length > 73) { out.push(c); c = ' ' } c += ch } return [...out, c].join('\r\n') }
/** Fichier à ouvrir dans Google Agenda, Apple Calendrier ou Outlook */
export function toIcs(l: Event[], name: (id?: string) => string | undefined, stamp = new Date().toISOString()) {
  const at = stamp.replace(/[-:]|\.\d+/g, ''), d8 = (s: string) => s.replace(/-/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YAK//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:YAK', ...l.flatMap(e => {
    const p = name(e.projectId), t = e.at?.match(/^(\d\d):(\d\d)$/), end = t ? new Date(Date.UTC(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8), +t[1], +t[2] + (e.dur || 60))).toISOString() : ''
    return ['BEGIN:VEVENT', `UID:${e.key}@yak`, `DTSTAMP:${at}`, ...(t ? [`DTSTART;TZID=Europe/Paris:${d8(e.date)}T${t[1]}${t[2]}00`, `DTEND;TZID=Europe/Paris:${d8(end.slice(0, 10))}T${end.slice(11, 16).replace(':', '')}00`] : [`DTSTART;VALUE=DATE:${d8(e.date)}`, `DTEND;VALUE=DATE:${d8(addDays(e.date, 1))}`]), `SUMMARY:${esc(e.title.replace(/^\d\d h \d\d : /, ''))}`, ...(e.place ? [`LOCATION:${esc(e.place)}`] : []), ...(p ? [`CATEGORIES:${esc(p)}`] : []), 'END:VEVENT']
  }), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
