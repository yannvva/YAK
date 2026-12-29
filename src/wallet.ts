import { useApp } from './ctx'
import { unseal } from './lib/vault'
import { logWallet, readPrices, readWallet, spentSince, toEuro, type Wallet } from './lib/aicost'
import { today } from './lib/logic'
import type { AiServer, Data, Store } from './types'

/** Clés d'IA déjà ouvertes : gardées en mémoire, jamais écrites, jusqu'à la fermeture de la page ou au verrouillage voulu */
const RING = new Map<string, string>()
export const lockRing = () => RING.clear()
export async function aiKey(data: Data, vault: CryptoKey | null, id: string): Promise<string | undefined> { const s = data.secrets.find(x => x.id === id); if (!s) return; const k = id + s.ct; if (RING.has(k)) return RING.get(k); if (!vault) throw new Error('Ouvre d’abord le coffre'); const v = (await unseal(vault, s)).password; if (v) RING.set(k, v); return v }
export const hasKey = (data: Data, vault: CryptoKey | null, id: string) => { const s = data.secrets.find(x => x.id === id); return !s || !!vault || RING.has(id + s.ct) }
export const walletOf = (data: Data, s: AiServer) => data.sync.find(x => x.id === 'ai-' + s.id)
/** Relit le solde et les prix chez le fournisseur, puis tient à jour la dépense du mois dans Argent */
export async function readAccount(s: AiServer, data: Data, store: Store, key: string | undefined) {
  const at = new Date().toISOString(), old = data.sync.find(x => x.id === 'ai-' + s.id)?.wallet
  if (!s.pricedAt || Date.now() - +new Date(s.pricedAt) > 864e5) { const prices = await readPrices(s).catch(() => undefined); if (prices) await store.patch('ai', s.id, { prices, pricedAt: at }) }
  const now = key ? await readWallet(s, key) : undefined; if (!now) return
  const wallet = logWallet(old, now, at); await store.save('sync', { id: 'ai-' + s.id, projectId: '', at, wallet })
  if (s.book) await bookSpend(s, wallet, data, store)
  return wallet
}
export async function bookSpend(s: AiServer, w: Wallet, data: Data, store: Store) {
  const month = today().slice(0, 7), { sum } = spentSince(w, month + '-01'), id = `ia-${s.id}-${month}`, amount = Math.round(sum * await toEuro(w.currency) * 100), was = data.money.find(m => m.id === id); if (amount < 1 || was?.amount === amount) return
  await store.save('money', { id, label: `${s.name}, IA de ${new Date(month + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}`, kind: 'expense', amount, date: today(), repeat: 'none', who: s.name, cat: 'Logiciels', createdAt: was?.createdAt ?? new Date().toISOString() } as Data['money'][number])
}
/** Relevé discret après une réponse, au plus toutes les deux minutes */
export function useAccounts() {
  const { data, store, vault, demo } = useApp()
  return async (s: AiServer, force?: boolean) => { const last = walletOf(data, s); if (demo || !force && last && Date.now() - +new Date(last.at) < 120_000) return; const id = 'cx-ai-' + s.id; if (!hasKey(data, vault, id)) { if (force) throw new Error('Ouvre d’abord le coffre'); return } return readAccount(s, data, store, await aiKey(data, vault, id)) }
}
