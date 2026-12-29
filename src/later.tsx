import { lazy, useState, type ComponentType } from 'react'

const LIST: (() => Promise<unknown>)[] = []
/** Partie chargée à part. Une fois son fichier reçu, elle s'affiche tout de suite : « lazy » seul ajoute 300 ms d'écran d'attente à chaque première ouverture. */
export function later<K extends string, T extends Record<K, ComponentType<any>>>(f: () => Promise<T>, k: K): T[K] {
  let ready: ComponentType<any> | undefined
  const load = () => f().then(m => { ready = m[k]; return { default: m[k] as ComponentType<any> } }), Wait = lazy(load); LIST.push(load)
  // Le choix est fait une fois par ouverture : changer de composant en route effacerait la saisie en cours
  function Part(props: any) { const [C] = useState<ComponentType<any>>(() => ready ?? Wait); return <C {...props} /> }
  return Part as unknown as T[K]
}
/** Prépare les autres pages pendant que l'ordinateur ne fait rien */
export function warm() {
  let on = true; const idle = () => new Promise<void>(r => typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 60))
  void (async () => { for (const f of LIST) { await idle(); if (!on) return; await f().catch(() => {}) } })(); return () => { on = false }
}
