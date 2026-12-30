/** Lecture d'un texte mis en forme (titres, listes, tableaux), sans rien de ce qui fabrique les fichiers Office */
export type Block = { k: 'h'; level: 1 | 2 | 3; text: string } | { k: 'p'; text: string } | { k: 'ul'; items: string[] } | { k: 'ol'; items: string[] } | { k: 'table'; cols: string[]; rows: string[][] } | { k: 'code'; text: string } | { k: 'quote'; text: string } | { k: 'sign'; who: string[] } | { k: 'hr' }
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(x => x.trim().replace(/\\\|/g, '|'))
export function blocks(src: string): Block[] {
  const L = src.replace(/\r/g, '').split('\n'), out: Block[] = []; let i = 0, m: RegExpMatchArray | null
  const bar = (l?: string) => !!l && /\|/.test(l), rule = (l?: string) => !!l && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && /\|/.test(l)
  while (i < L.length) {
    const l = L[i]; if (!l.trim()) { i++; continue }
    if (/^\s*```/.test(l)) { const t: string[] = []; i++; while (i < L.length && !/^\s*```/.test(L[i])) t.push(L[i++]); i++; out.push({ k: 'code', text: t.join('\n') }); continue }
    if (m = l.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/)) { out.push({ k: 'h', level: Math.min(3, m[1].length) as 1, text: m[2] }); i++; continue }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ k: 'hr' }); i++; continue }
    if (/^\s*>\s?/.test(l)) { const t: string[] = []; while (i < L.length && /^\s*>/.test(L[i])) t.push(L[i++].replace(/^\s*>\s?/, '')); out.push({ k: 'quote', text: t.join('\n').trim() }); continue }
    if (m = l.match(/^\s*\[signatures?\s*:\s*(.+)\]\s*$/i)) { out.push({ k: 'sign', who: m[1].split('|').map(x => x.trim()).filter(Boolean).slice(0, 3) }); i++; continue }
    if (bar(l) && rule(L[i + 1])) { const cols = cells(l), rows: string[][] = []; i += 2; while (i < L.length && bar(L[i]) && L[i].trim()) rows.push(cells(L[i++])); out.push({ k: 'table', cols, rows }); continue }
    const ul = /^\s*[-*•]\s+(.+)$/, ol = /^\s*\d{1,3}[.)]\s+(.+)$/, re = ul.test(l) ? ul : ol.test(l) ? ol : null
    if (re) { const items: string[] = []; while (i < L.length && (L[i].trim() ? re.test(L[i]) || /^\s{2,}\S/.test(L[i]) : re.test(L[i + 1] ?? ''))) { const x = L[i++]; if (!x.trim()) continue; const y = x.match(re); if (y) items.push(y[1]); else items[items.length - 1] += ' ' + x.trim().replace(/^[-*•]\s+/, '') } out.push(re === ul ? { k: 'ul', items } : { k: 'ol', items }); continue }
    const t = [l.trim()]; i++; while (i < L.length && L[i].trim() && !/^\s*(#{1,6}\s|```|>|\[signature|[-*•]\s|\d{1,3}[.)]\s)/.test(L[i]) && !(bar(L[i]) && rule(L[i + 1]))) t.push(L[i++].trim()); out.push({ k: 'p', text: t.join('\n') })
  }
  return out
}
/** Morceaux d'une ligne : texte, gras, italique, code */
export const spans = (s: string): { t: string; b?: boolean; i?: boolean; c?: boolean }[] => s.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|(?<![\w*])\*[^*\n]+\*(?![\w*]))/).filter(Boolean).map(x => /^\*\*.+\*\*$/s.test(x) ? { t: x.slice(2, -2), b: true } : /^`.+`$/s.test(x) ? { t: x.slice(1, -1), c: true } : /^\*.+\*$/s.test(x) ? { t: x.slice(1, -1), i: true } : { t: x })
export const flat = (s: string) => spans(s).map(x => x.t).join('')
/** Mise en page : courrier, rapport avec couverture et sommaire, contrat, compte rendu, ou note simple */
