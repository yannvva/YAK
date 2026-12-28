import { useEffect, useState } from 'react'
import LOGO from '../logo.webp'
import { useApp } from '../ctx'
import { alerts } from '../lib/alerts'
import { events, addDays, today } from '../lib/logic'

const KEY = 'yvpro-veille'
export const DELAYS: Record<string, string> = { '0': 'Jamais', '5': '5 minutes', '10': '10 minutes', '30': '30 minutes' }
export const readIdle = () => { try { const v = localStorage.getItem(KEY); return v && v in DELAYS ? v : '10' } catch { return '10' } }
export const saveIdle = (v: string) => { try { localStorage.setItem(KEY, v) } catch { /* choix gardé pour cette visite */ } dispatchEvent(new Event('yak-veille')) }
export const sleepNow = () => dispatchEvent(new CustomEvent('yak-veille', { detail: 'now' }))
/** Écran de veille : l'heure, le logo et ce qui attend, sans aucun détail privé */
export function Idle() {
  const { data } = useApp(), [on, setOn] = useState(false), [now, setNow] = useState(new Date())
  useEffect(() => {
    let t: number | undefined; const arm = () => { clearTimeout(t); const m = +readIdle(); if (m) t = window.setTimeout(() => { if (!document.querySelector('dialog[open]')) setOn(true); else arm() }, m * 60_000) }
    const set = (e: Event) => { if ((e as CustomEvent).detail === 'now') setTimeout(() => setOn(true), 150); else arm() }, ev = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
    arm(); ev.forEach(e => addEventListener(e, arm, { passive: true })); addEventListener('yak-veille', set); return () => { clearTimeout(t); ev.forEach(e => removeEventListener(e, arm)); removeEventListener('yak-veille', set) }
  }, [])
  useEffect(() => { if (!on) return; setNow(new Date()); const i = setInterval(() => setNow(new Date()), 10_000), wake = (e: Event) => { e.preventDefault(); e.stopPropagation(); setOn(false) }; addEventListener('keydown', wake, true); return () => { clearInterval(i); removeEventListener('keydown', wake, true) } }, [on])
  if (!on) return null
  const urgent = alerts(data, today()).filter(a => a.level === 'urgent').length, next = events(data, today(), addDays(today(), 1)).filter(e => e.date === today()).length, down = data.checks.filter(c => !c.ok).length
  return <button className="idle" autoFocus aria-label="Sortir de la veille" onClick={() => setOn(false)}><img src={LOGO} alt="" width="300" height="300" /><time>{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time><span className="iday">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())}</span><span className="istat"><span>{urgent ? `${urgent} urgence${urgent > 1 ? 's' : ''}` : 'Aucune urgence'}</span><span>{next ? `${next} chose${next > 1 ? 's' : ''} prévue${next > 1 ? 's' : ''} aujourd’hui` : 'Rien de prévu aujourd’hui'}</span><span>{down ? `${down} site${down > 1 ? 's' : ''} en panne` : 'Tous les sites répondent'}</span></span></button>
}
/** Écran d'attente, identique à celui qui s'affiche avant le chargement du code */
export const Splash = ({ text = 'Ouverture de tes projets' }: { text?: string }) => <div className="splash" role="status"><img src={LOGO} alt="YAK" width="180" height="180" /><i aria-hidden /><p>{text}</p></div>
