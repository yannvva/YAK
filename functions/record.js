// Mémoire de la surveillance : derniers relevés, un résumé par jour et les incidents.
// Le même code sert à la fonction Firebase et à l'application.
const HIST = 96, DAYS = 90, INC = 80
export const SLOW = 2000
const median = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0 }
/** Au-delà de ce délai, une réponse est jugée lente : trois fois l'habitude du site, et jamais moins de deux secondes */
export const slowLimit = hist => Math.max(SLOW, 3 * median(hist.filter(x => x.ok && x.ms !== null).map(x => x.ms)))

/**
 * Ajoute un relevé. `old` est la fiche précédente du même site, `r` le résultat, `at` la date ISO.
 * quiet : maintenance prévue, le relevé est gardé mais il n'ouvre aucun incident et ne compte pas dans la disponibilité.
 */
export function record(old, r, at, { quiet = false, day = at.slice(0, 10) } = {}) {
  const was = old ?? {}, before = was.hist ?? [], line = { at, ok: r.ok, ms: r.ms ?? null, ...(quiet && { off: true }) }, hist = [...before, line].slice(-HIST)
  const days = [...(was.days ?? [])]
  if (!quiet) {
    const i = days.findIndex(x => x.d === day), d = i < 0 ? { d: day, n: 0, ok: 0, ms: 0 } : { ...days[i] }
    if (r.ok) { d.ms = Math.round((d.ms * d.ok + (r.ms ?? d.ms)) / (d.ok + 1)); d.ok++ }
    d.n++; if (i < 0) days.push(d); else days[i] = d
  }
  let inc = (was.inc ?? []).map(x => ({ ...x })); const opened = [], closed = []
  const live = (kind, url) => inc.find(x => !x.end && x.kind === kind && (x.url ?? '') === (url ?? ''))
  const bad = (kind, why, url) => { const x = live(kind, url); if (x) { x.n++; x.why = why || x.why; return } if (quiet) return; const y = { id: `${Date.parse(at).toString(36)}-${kind}-${inc.length}`, kind, at, end: null, why, n: 1, ...(url && { url }) }; inc.push(y); opened.push(y) }
  const good = (kind, url) => { const x = live(kind, url); if (x) { x.end = at; closed.push(x) } }
  if (r.ok) good('panne'); else bad('panne', r.error ?? 'Pas de réponse')
  if (r.ok) {
    const limit = slowLimit(before), last = hist.slice(-3), slow = x => x.ok && x.ms !== null && x.ms > limit
    if (last.length === 3 && last.every(slow)) bad('lent', `Réponse en ${(r.ms / 1000).toFixed(1).replace('.', ',')} s`); else if (live('lent') && !last.slice(-2).some(slow)) good('lent')
    if (r.pages) {
      for (const p of r.pages) if (p.ok) good('page', p.url); else bad('page', p.why ?? 'À vérifier', p.url)
      // Une page retirée de la liste ne laisse pas d'incident ouvert
      for (const x of inc) if (x.kind === 'page' && !x.end && !r.pages.some(p => p.url === x.url)) { x.end = at; closed.push(x) }
    }
  }
  inc = inc.sort((a, b) => a.at.localeCompare(b.at)); const over = inc.length - INC; if (over > 0) { let k = over; inc = inc.filter(x => !x.end || k-- <= 0) }
  return { hist, days: days.sort((a, b) => a.d.localeCompare(b.d)).slice(-DAYS), inc, downSince: r.ok ? null : live('panne')?.at ?? was.downSince ?? at, opened, closed }
}
/** Phrase envoyée au téléphone quand un incident s'ouvre ou se ferme */
export function notice(name, x) {
  const path = x.url ? ' ' + x.url.replace(/^https?:\/\/[^/]+/, '') : '', what = { panne: 'en panne', lent: 'lent', page: `page${path} à vérifier` }[x.kind]
  if (!x.end) return `${name} : ${what}. ${x.why}`
  const m = Math.max(1, Math.round((Date.parse(x.end) - Date.parse(x.at)) / 6e4)); return `${name} : ${x.kind === 'page' ? `page${path} de nouveau correcte` : x.kind === 'lent' ? 'vitesse normale' : 'de nouveau en ligne'}, après ${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`}`
}
/** Le corps attendu par chaque service : ntfy lit du texte, Slack et Discord du JSON */
export function alertCall(url, text) {
  const u = new URL(url); if (u.protocol !== 'https:') throw new Error('Adresse https attendue')
  return /ntfy/.test(u.hostname) ? { headers: { title: 'YAK' }, body: text } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text }) }
}
