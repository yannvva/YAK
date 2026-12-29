import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { fold } from './lib/quick'

/** Une ligne de la liste. color : pastille ; sub : précision en petit */
export type Opt = { v: string; label: string; off?: boolean; color?: string; img?: string; sub?: string }
type Change = (e: { target: { value: string } }) => void
const CAN = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype
const text = (n: ReactNode): string => Children.toArray(n).map(x => isValidElement<{ children?: ReactNode }>(x) ? text(x.props.children) : String(x)).join('')
/** Lit les <option> données en enfants, pour s'utiliser comme un <select> */
const read = (n: ReactNode): Opt[] => Children.toArray(n).flatMap(x => { if (!isValidElement(x)) return []; const p = (x as ReactElement<any>).props; return x.type === 'option' ? [{ v: String(p.value ?? text(p.children)), label: text(p.children), off: p.disabled, color: p['data-color'], img: p['data-img'], sub: p['data-sub'] }] : read(p.children) })
const LONG = 8

/** Heure de la dernière liste refermée : le même clic ne doit pas refermer aussi la fenêtre */
export const lastPanel = { shut: -1e9 }
/** Liste flottante, au-dessus de tout. En bas de l'écran sur téléphone. */
function Panel({ from, id, label, onClose, children }: { from: HTMLElement; id: string; label: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const p = ref.current!; p.showPopover()
    const place = () => { if (innerWidth <= 620) { p.style.cssText = ''; return } const r = from.getBoundingClientRect(), w = Math.min(Math.max(r.width, 230), 400, innerWidth - 16), under = innerHeight - r.bottom - 14, up = under < 250 && r.top > under, h = Math.min(360, up ? r.top - 14 : under)
      Object.assign(p.style, { width: w + 'px', left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px', maxHeight: h + 'px', top: up ? 'auto' : r.bottom + 6 + 'px', bottom: up ? innerHeight - r.top + 6 + 'px' : 'auto' }) }
    place(); const out = (e: PointerEvent) => { const t = e.target as Node; if (!p.contains(t) && !from.contains(t)) onClose() }
    addEventListener('resize', place); document.addEventListener('scroll', place, true); document.addEventListener('pointerdown', out, true)
    return () => { lastPanel.shut = performance.now(); removeEventListener('resize', place); document.removeEventListener('scroll', place, true); document.removeEventListener('pointerdown', out, true) }
  }, [])
  // Hors du <label> qui entoure parfois le bouton, sinon chaque clic rouvrirait la liste
  return createPortal(<div ref={ref} popover="manual" className="panel" id={id + 'p'} onInput={e => e.stopPropagation()} onClick={e => e.stopPropagation()}><b className="ptitle" aria-hidden>{label}</b>{children}</div>, from.closest('dialog') ?? document.body)
}
function Rows({ id, l, at, value, pick, hover, empty }: { id: string; l: Opt[]; at: number; value?: string; pick(o: Opt): void; hover(i: number): void; empty: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.querySelector('[data-at]')?.scrollIntoView({ block: 'nearest' }) }, [at])
  return <div ref={box} className="opts" role="listbox" id={id + 'l'} aria-label="Choix">{l.map((o, i) => <div key={o.v + i} id={`${id}o${i}`} role="option" aria-selected={o.v === value} aria-disabled={o.off || undefined} data-at={i === at || undefined} className="opt" onPointerMove={() => i !== at && hover(i)} onPointerDown={e => e.preventDefault()} onClick={() => !o.off && pick(o)}>{o.img ? <img src={o.img} alt="" /> : o.color && <i style={{ background: o.color }} />}<span>{o.label}{o.sub && <small>{o.sub}</small>}</span>{o.v === value && <Check size={17} aria-hidden />}</div>)}{!l.length && <p>{empty}</p>}</div>
}
const label0 = (el: HTMLElement | null, aria?: string) => aria ?? (el as HTMLButtonElement | null)?.labels?.[0]?.querySelector('span')?.textContent ?? (el as HTMLButtonElement | null)?.labels?.[0]?.textContent ?? 'Choisir'
const step = (l: Opt[], at: number, d: number) => { for (let k = 1; k <= l.length; k++) { const i = (at + d * k + l.length * k) % l.length; if (!l[i].off) return i } return at }

/** Remplace <select> : recherche dès huit choix, pastilles de couleur, clavier complet */
export function Select({ value, onChange, children, className = '', disabled, id, autoFocus, ...rest }: { value?: string | number; onChange: Change; children: ReactNode; className?: string; disabled?: boolean; id?: string; autoFocus?: boolean; onBlur?(e: any): void; 'aria-label'?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) {
  const own = useId(), key = own.replace(/:/g, ''), btn = useRef<HTMLButtonElement>(null), find = useRef<HTMLInputElement>(null), [open, setOpen] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(0), typed = useRef({ s: '', t: 0 })
  const all = read(children), cur = all.find(o => o.v === String(value ?? '')), w = fold(q).split(/\s+/).filter(Boolean), l = w.length ? all.filter(o => { const t = fold(o.label + ' ' + (o.sub ?? '')); return w.every(x => t.includes(x)) }) : all, long = all.length > LONG
  useEffect(() => { if (open && long) find.current?.focus() }, [open])
  if (!CAN) return <select id={id} className={className} disabled={disabled} autoFocus={autoFocus} value={value} onChange={onChange as any} {...rest}>{children}</select>
  const show = () => { if (disabled) return; setQ(''); setAt(Math.max(0, all.findIndex(o => o.v === String(value ?? '') && !o.off))); setOpen(true) }, hide = (back = true) => { setOpen(false); if (back) btn.current?.focus() }
  const pick = (o?: Opt) => { if (!o || o.off) return; hide(); if (o.v !== String(value ?? '')) { onChange({ target: { value: o.v } }); btn.current?.dispatchEvent(new Event('input', { bubbles: true })) } }
  const keys = (e: KeyboardEvent) => {
    const k = e.key, stop = () => { e.preventDefault(); e.stopPropagation() }
    if (!open) { if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); show() } else if (k.length === 1 && k !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { // une lettre choisit directement, comme dans une liste classique
      const n = Date.now(), t = typed.current; t.s = n - t.t > 700 ? k : t.s + k; t.t = n; const o = all.find(x => !x.off && fold(x.label).startsWith(fold(t.s))); if (o && o.v !== String(value ?? '')) { onChange({ target: { value: o.v } }); btn.current?.dispatchEvent(new Event('input', { bubbles: true })) } } return }
    if (k === 'Escape') { stop(); hide() } else if (k === 'Tab') hide(!long) ; else if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); setAt(step(l, at, k === 'ArrowDown' ? 1 : -1)) } else if (!long && (k === 'Home' || k === 'End')) { stop(); setAt(k === 'Home' ? 0 : l.length - 1) } else if (k === 'Enter' || k === ' ' && !long) { stop(); pick(l[at]) }
    else if (!long && k.length === 1) { const i = l.findIndex((x, n) => n > at && fold(x.label).startsWith(fold(k))), j = i < 0 ? l.findIndex(x => fold(x.label).startsWith(fold(k))) : i; if (j >= 0) { stop(); setAt(j) } }
  }
  return <><button ref={btn} type="button" id={id} role="combobox" className={'pick ' + className} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? key + 'l' : undefined} aria-activedescendant={open && !long && l.length ? `${key}o${at}` : undefined} disabled={disabled} autoFocus={autoFocus} onClick={() => open ? hide() : show()} onKeyDown={keys} {...rest}>{cur?.img ? <img src={cur.img} alt="" /> : cur?.color && <i style={{ background: cur.color }} />}<span className={cur?.v ? '' : 'ph'}>{cur?.label ?? 'Choisir'}</span><ChevronDown size={16} aria-hidden /></button>
    {open && btn.current && <Panel from={btn.current} id={key} label={label0(btn.current, rest['aria-label'])} onClose={() => hide(false)}>{long && <label className="pfind"><Search size={16} aria-hidden /><input ref={find} role="combobox" aria-expanded aria-controls={key + 'l'} aria-activedescendant={l.length ? `${key}o${at}` : undefined} aria-label="Chercher dans la liste" placeholder="Chercher" value={q} autoComplete="off" onChange={e => { setQ(e.target.value); setAt(0) }} onKeyDown={keys} /></label>}<Rows id={key} l={l} at={at} value={String(value ?? '')} pick={pick} hover={setAt} empty="Aucun résultat" /></Panel>}</>
}
/** Champ libre avec propositions : on choisit dans la liste ou on écrit autre chose */
export function Suggest({ options, value, onChange, onKeyDown, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { options: (string | Opt)[]; value: string; onChange: Change }) {
  const key = useId().replace(/:/g, ''), ref = useRef<HTMLInputElement>(null), wrap = useRef<HTMLSpanElement>(null), [open, setOpen] = useState(false), [all, setAll] = useState(true), [at, setAt] = useState(-1)
  const list = options.map(o => typeof o === 'string' ? { v: o, label: o } : o), t = fold(value ?? ''), l = (all || !t ? list : list.filter(o => fold(o.label + ' ' + (o.sub ?? '')).includes(t))).slice(0, 60), on = CAN && open && l.length > 0
  const set = (v: string) => onChange({ target: { value: v } }), pick = (o: Opt) => { set(o.v); setOpen(false); setAt(-1); ref.current?.focus() }
  const keys = (e: KeyboardEvent<HTMLInputElement>) => { const k = e.key
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); if (!on) { setAll(true); setOpen(true); setAt(0) } else setAt(step(l, at, k === 'ArrowDown' ? 1 : -1)); return }
    if (on && k === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); return } if (on && k === 'Enter' && at >= 0) { e.preventDefault(); pick(l[at]); return } if (k === 'Tab' || k === 'Enter') setOpen(false); onKeyDown?.(e) }
  return <span className="suggest" ref={wrap}><input {...p} ref={ref} value={value} autoComplete="off" role={CAN && list.length ? 'combobox' : undefined} aria-expanded={CAN && list.length ? on : undefined} aria-controls={on ? key + 'l' : undefined} aria-autocomplete={list.length ? 'list' : undefined} aria-activedescendant={on && at >= 0 ? `${key}o${at}` : undefined} onChange={e => { onChange(e as any); setAll(false); setAt(-1); setOpen(true) }} onKeyDown={keys} />{value && !p.disabled && <button type="button" className="sgx" tabIndex={-1} aria-label="Effacer" onClick={() => { set(''); setAll(true); ref.current?.focus() }}><X size={15} /></button>}{CAN && list.length > 0 && <button type="button" className="sgo" tabIndex={-1} aria-label="Voir les propositions" onPointerDown={e => e.preventDefault()} onClick={() => { setAll(true); setAt(-1); setOpen(!on); ref.current?.focus() }}><ChevronDown size={16} /></button>}
    {on && wrap.current && <Panel from={wrap.current} id={key} label={label0(ref.current, p['aria-label'])} onClose={() => setOpen(false)}><Rows id={key} l={l} at={at} value={value} pick={pick} hover={setAt} empty="" /></Panel>}</span>
}
