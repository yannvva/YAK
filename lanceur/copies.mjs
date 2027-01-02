/* Copies automatiques de YAK sur cet ordinateur. Les mots de passe y restent chiffrés par le coffre : sans le mot de passe maître, personne ne peut les lire. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const NAME = /^yak-(\d{4})-(\d\d)-(\d\d)-(\d\d)(\d\d)(\d\d)-(\d{1,7})\.json$/, two = n => String(n).padStart(2, '0')
/** Copies à effacer. Restent : les douze dernières, puis une par jour pendant un mois et une par mois pendant un an ; et toujours la plus remplie de chaque jour, au cas où une copie serait partie d'un navigateur vidé. */
export function thin(l, now) {
  const s = [...l].sort((a, b) => b.at.localeCompare(a.at)), keep = new Set(s.slice(0, 12).map(x => x.name)), by = (k, max) => { const g = new Map(); for (const x of s) { if (+now - Date.parse(x.at) > max * 864e5) continue; const d = x.at.slice(0, k); g.set(d, [...g.get(d) ?? [], x]) } for (const v of g.values()) { keep.add(v[0].name); keep.add(v.reduce((a, b) => b.n > a.n ? b : a).name) } }
  by(10, 31); by(7, 366); return s.filter(x => !keep.has(x.name)).map(x => x.name)
}
export function copies({ dir = join(homedir(), 'YAK sauvegardes'), now = () => new Date() } = {}) {
  let last = ''
  const list = () => { let l = []; try { l = readdirSync(dir) } catch { return [] } return l.flatMap(name => { const m = NAME.exec(name); if (!m) return []; try { return [{ name, at: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).toISOString(), n: +m[7], size: statSync(join(dir, name)).size }] } catch { return [] } }).sort((a, b) => b.at.localeCompare(a.at)) }
  const print = data => createHash('sha256').update(JSON.stringify(data)).digest('hex'), read = name => { if (!NAME.test(String(name))) throw new Error('Copie non reconnue'); try { return readFileSync(join(dir, name), 'utf8') } catch { throw new Error('Cette copie n’est plus sur le disque') } }
  return { dir, list: () => ({ dir, list: list() }), read: name => ({ text: read(name) }),
    keep(d) {
      if (d?.app !== 'yak' || !d.data || typeof d.data !== 'object' || Array.isArray(d.data) || !Array.isArray(d.data.projects)) throw new Error('Sauvegarde incomplète')
      const n = Object.values(d.data).reduce((a, x) => a + (Array.isArray(x) ? x.length : 0), 0), h = print(d.data), l = list(); if (!last && l[0]) try { last = print(JSON.parse(read(l[0].name)).data) } catch { /* copie abîmée : on en refait une */ }
      if (h === last && l[0]) return { at: l[0].at, n, same: true, dir }
      const t = now(), name = `yak-${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}-${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}-${n}.json`, f = join(dir, name); mkdirSync(dir, { recursive: true, mode: 0o700 })
      // Écrite à côté, relue, puis mise en place : une coupure ne laisse jamais une copie à moitié écrite
      const text = JSON.stringify({ app: 'yak', date: t.toISOString(), data: d.data }); writeFileSync(f + '.tmp', text, { mode: 0o600 }); if (readFileSync(f + '.tmp', 'utf8') !== text) { rmSync(f + '.tmp', { force: true }); throw new Error('Le disque n’a pas gardé la copie correctement') } renameSync(f + '.tmp', f); last = h
      for (const x of thin(list(), t)) try { rmSync(join(dir, x)) } catch { /* sera retentée */ } return { at: t.toISOString(), n, dir }
    },
    exists: () => existsSync(dir) }
}
