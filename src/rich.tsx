import { Fragment, useMemo } from 'react'
import { blocks, spans } from './lib/makefile'
import { hostOf, safeUrl } from './lib/logic'

/** Adresses web cliquables ; un lien écrit [texte](adresse) montre toujours où il mène */
const linked = (s: string) => s.split(/(\[[^\]\n]{1,120}\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>«»"]+[^\s<>«»".,;:!?)\]])/).map((x, i) => { const m = x.match(/^\[(.+)\]\((https?:.+)\)$/), u = safeUrl(m?.[2] ?? (/^https?:\/\//.test(x) ? x : '')); return u ? <a key={i} href={u} target="_blank" rel="noopener noreferrer" title={u}>{m ? `${m[1]} (${hostOf(u)})` : hostOf(u) + (new URL(u).pathname.length > 1 ? new URL(u).pathname.slice(0, 40) : '')}</a> : x })
const Line = ({ s }: { s: string }) => <>{spans(s).map((x, i) => { const t = x.t.split('\n').map((y, k) => <Fragment key={k}>{k > 0 && <br />}{x.c ? y : linked(y)}</Fragment>); return x.b ? <strong key={i}>{t}</strong> : x.i ? <em key={i}>{t}</em> : x.c ? <code key={i}>{t}</code> : <Fragment key={i}>{t}</Fragment> })}</>
const num = (s: string) => /^[-+]?[\d\s\u00a0\u202f.,]+\s?[€$%]?$/.test(s.replace(/\*/g, '').trim()) && !!s.trim()
/** Texte d'un agent mis en page : titres, listes, tableaux. Jamais de HTML venu de l'IA. */
export function Rich({ text }: { text: string }) {
  const l = useMemo(() => blocks(text), [text])
  return <div className="rich">{l.map((b, i) => b.k === 'h' ? <h3 key={i} className={'h' + b.level}><Line s={b.text} /></h3> : b.k === 'p' ? <p key={i}><Line s={b.text} /></p> : b.k === 'ul' ? <ul key={i}>{b.items.map((x, k) => <li key={k}><Line s={x} /></li>)}</ul> : b.k === 'ol' ? <ol key={i}>{b.items.map((x, k) => <li key={k}><Line s={x} /></li>)}</ol> : b.k === 'code' ? <pre key={i} tabIndex={0}>{b.text}</pre> : b.k === 'quote' ? <blockquote key={i}><Line s={b.text} /></blockquote> : b.k === 'sign' ? <p key={i} className="quiet">Signature : {b.who.join(', ')}</p> : b.k === 'hr' ? <hr key={i} /> : <div className="scroll" key={i} tabIndex={0} role="group" aria-label="Tableau"><table><thead><tr>{b.cols.map((c, k) => <th key={k} className={b.rows.length > 0 && b.rows.every(r => !r[k] || num(r[k])) ? 'n' : ''}><Line s={c} /></th>)}</tr></thead><tbody>{b.rows.map((r, k) => <tr key={k}>{b.cols.map((_, j) => <td key={j} className={num(r[j] ?? '') ? 'n' : ''}><Line s={r[j] ?? ''} /></td>)}</tr>)}</tbody></table></div>)}</div>
}
