import { useApp } from './ctx'
import { local } from './lib/local'
import { seal, unseal } from './lib/vault'
import { linkedMcp, secretId, syncId, type Conn } from './lib/mcp'
import type { McpTool } from './types'

/** Une demande à la fois par service : un accès renouvelé deux fois en même temps serait annulé */
const line = new Map<string, Promise<unknown>>(), fresh = new Map<string, { was: string; conn: Conn }>()
export function useMcp() {
  const { own: data, vault, save, store, remove } = useApp()
  const keep = async (key: string, name: string, conn: Conn) => { if (!vault) throw new Error('Ouvre d’abord le coffre'); const id = secretId(key), old = data.secrets.find(s => s.id === id); await store.save('secrets', { id, type: 'api', label: `Compte ${name}`, ...await seal(vault, id, { password: JSON.stringify(conn) }), createdAt: old?.createdAt ?? new Date().toISOString() }) }
  async function read(key: string): Promise<{ conn: Conn; was: string }> {
    const s = data.secrets.find(x => x.id === secretId(key)); if (!s) throw new Error('Ce service n’est plus relié'); if (!vault) throw new Error('Ouvre d’abord le coffre'); const m = fresh.get(key); if (m && m.was === s.iv) return m; return { conn: JSON.parse((await unseal(vault, s)).password), was: s.iv }
  }
  const run = <T extends { conn?: Conn }>(key: string, f: (c: Conn) => Promise<T>): Promise<T> => { const p = (line.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => { const { conn, was } = await read(key), r = await f(conn); if (r.conn) { fresh.set(key, { was, conn: r.conn }); await keep(key, linkedMcp(data).find(x => x.key === key)?.name ?? key, r.conn).catch(() => {}) } return r }); line.set(key, p); return p }
  const learn = async (key: string, name: string, url: string, tools: McpTool[], off?: boolean) => store.save('sync', { id: syncId(key), projectId: '', at: new Date().toISOString(), mcp: { key, name, url, tools, ...(off && { off }) } })
  return {
    linked: linkedMcp(data),
    /** Premier passage : garde l'accès, puis lit ce que le service sait faire */
    async link(key: string, name: string, conn: Conn) { fresh.delete(key); const r = await local<{ tools: McpTool[]; conn?: Conn }>('mcp/tools', { conn }); await keep(key, name, r.conn ?? conn); await learn(key, name, conn.url, r.tools); return r.tools },
    async refresh(key: string) { const x = linkedMcp(data).find(s => s.key === key); const r = await run(key, conn => local<{ tools: McpTool[]; conn?: Conn }>('mcp/tools', { conn })); if (x) await learn(key, x.name, x.url, r.tools, x.off); return r.tools },
    call: (key: string, name: string, args: object) => run(key, conn => local<{ text: string; conn?: Conn }>('mcp/call', { conn, name, args })).then(r => r.text),
    drop(key: string) { fresh.delete(key); remove([['secrets', secretId(key)], ['sync', syncId(key)]], 'Service déconnecté') },
    share: (key: string, on: boolean) => { const s = data.sync.find(x => x.id === syncId(key)); if (s?.mcp) save('sync', { ...s, mcp: { ...s.mcp, off: on ? undefined : true } }, on ? 'Tes agents peuvent le lire' : 'Caché à tes agents') },
  }
}
