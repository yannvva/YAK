import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { useApp } from './ctx'
import { nextOf } from './lib/suite'
import { today } from './lib/logic'

/** Bas de page : la suite du travail, sans repasser par le menu */
export function Suite({ route, todo, mails, ok }: { route: string; todo: number; mails: number; ok(r: string): boolean }) {
  const { data, go } = useApp(), now = today(), l = useMemo(() => nextOf(data, now, route, { todo, mails }).filter(x => ok(x.to.split('/')[0])), [data, now, route, todo, mails]); if (!l.length) return null
  return <nav className="suite" aria-labelledby="suiteh"><h2 id="suiteh">Et ensuite</h2><ul>{l.map(x => <li key={x.to}><a href={'#' + x.to.replaceAll('/', '-')} onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); go(x.to) }}><span><b>{x.title}<span className={x.bad ? 'cntu' : 'cnts'}>{x.n}</span></b><small>{x.why}</small></span><ArrowRight size={17} aria-hidden /></a></li>)}</ul></nav>
}
