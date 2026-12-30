import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mcp, reads } from '../lanceur/mcp.mjs'

const J = (b, h = {}, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json', ...h } }), find = async () => [{ address: '93.184.216.34' }]
/** Un service imaginaire, avec inscription, connexion, séance et accès qui expire */
function fake() {
  const seen = { ran: [], refresh: 0 }, ok = new Set()
  const get = async (url, o) => { const u = new URL(url), p = u.pathname
    if (p === '/.well-known/oauth-protected-resource/mcp') return J({ resource: 'https://s.exemple.com/mcp', authorization_servers: ['https://id.exemple.com/app'], scopes_supported: ['lecture'] })
    if (url === 'https://id.exemple.com/.well-known/oauth-authorization-server/app') return J({ issuer: 'https://id.exemple.com/app', authorization_endpoint: 'https://id.exemple.com/entrer', token_endpoint: 'https://id.exemple.com/jeton', registration_endpoint: 'https://id.exemple.com/inscrire', code_challenge_methods_supported: ['S256'] })
    if (p === '/inscrire') { seen.reg = JSON.parse(o.body); return J({ client_id: 'yak-1' }, {}, 201) }
    if (p === '/jeton') { const b = new URLSearchParams(o.body); if (b.get('grant_type') === 'refresh_token') { seen.refresh++; ok.add('a2'); ok.delete('a1'); return J({ access_token: 'a2', expires_in: 3600 }) } seen.tok = b; ok.add('a1'); return J({ access_token: 'a1', refresh_token: 'r1', expires_in: 3600 }) }
    if (p === '/mcp') { const a = o.headers.authorization?.slice(7); if (!ok.has(a)) return new Response('', { status: 401, headers: { 'www-authenticate': 'Bearer resource_metadata="https://s.exemple.com/.well-known/oauth-protected-resource/mcp"' } }); const b = JSON.parse(o.body); if (!b.id) return new Response(null, { status: 202 })
      const res = b.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {} } : b.method === 'tools/list' ? { tools: [{ name: 'list_sites', description: 'Les sites' }, { name: 'delete_site' }, { name: 'infos', annotations: { readOnlyHint: true } }] } : (seen.ran.push(b.params), { content: [{ type: 'text', text: 'deux sites' }] })
      return new Response(`event: message\r\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: b.id, result: res })}\r\n\r\n`, { headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'z' } }) }
    return new Response('', { status: 404 }) }
  return { M: mcp({ get, find }), seen, ok }
}
test('connexion directe : le service donne un accès, gardé une seule fois, renouvelé tout seul', async () => {
  const { M, seen, ok } = fake(), R = 'http://localhost:5173/__yak/l/mcp/retour', s = await M.start({ url: 'https://s.exemple.com/mcp' }, R), a = new URL(s.auth)
  assert.equal(a.host, 'id.exemple.com'); assert.equal(a.searchParams.get('redirect_uri'), R); assert.equal(a.searchParams.get('resource'), 'https://s.exemple.com/mcp'); assert.deepEqual(seen.reg.redirect_uris, [R]); assert.deepEqual(M.result({ state: s.state }), { wait: true })
  assert.equal((await M.back(new URLSearchParams({ state: 'inconnu', code: 'x' })))[0], 400)
  assert.equal((await M.back(new URLSearchParams({ state: s.state, code: 'c1' })))[1], 'C’est relié')
  assert.equal(createHash('sha256').update(seen.tok.get('code_verifier')).digest('base64url'), a.searchParams.get('code_challenge')); assert.equal((await M.back(new URLSearchParams({ state: s.state, code: 'c1' })))[0], 400)
  const { conn } = M.result({ state: s.state }); assert.equal(conn.access, 'a1'); assert.throws(() => M.result({ state: s.state }), /expiré/)
  const t = await M.tools({ conn }); assert.deepEqual(t.tools.map(x => x.read), [true, false, true]); assert.equal(t.conn, undefined)
  assert.equal((await M.call({ conn, name: 'list_sites' })).text, 'deux sites'); await assert.rejects(M.call({ conn, name: 'delete_site' }), /ne fait que lire/); assert.equal(seen.ran.length, 1)
  ok.delete('a1'); const n = await M.call({ conn, name: 'infos' }); assert.equal(n.conn.access, 'a2'); assert.equal(n.conn.refresh, 'r1'); assert.equal(seen.refresh, 1)
})
test('connexion directe : ni réseau privé, ni http, ni réponse d’un autre service', async () => {
  const { M } = fake(); await assert.rejects(M.start({ url: 'http://s.exemple.com/mcp' }, 'x'), /https/); await assert.rejects(M.start({ url: 'https://localhost/mcp' }, 'x'), /https/)
  await assert.rejects(mcp({ get: fetch, find: async () => [{ address: '192.168.1.4' }] }).start({ url: 'https://piege.exemple.com/mcp' }, 'x'), /refusée/)
  const s = await M.start({ url: 'https://s.exemple.com/mcp' }, 'http://localhost:1/r'); assert.equal((await M.back(new URLSearchParams({ state: s.state, code: 'c', iss: 'https://autre.exemple.com' })))[0], 400); assert.throws(() => M.result({ state: s.state }), /inattendue/)
  assert.ok(!reads({ name: 'get_and_delete' }) && !reads({ name: 'execute_sql' }) && reads({ name: 'netlify-project-services-reader' }) && !reads({ name: 'list_x', annotations: { readOnlyHint: false } }))
})

test('compte Google : droits filtrés, accès durable renouvelé, jamais vers un autre serveur', async () => {
  const sent = [], M = mcp({ find, get: async (url, o) => { sent.push([url, new URLSearchParams(o.body)]); return J({ access_token: 'g' + sent.length, ...(sent.length === 1 && { refresh_token: 'r' }), expires_in: 3600, scope: 'x' }) } }), id = '123-abc.apps.googleusercontent.com', R = 'http://localhost:5173/__yak/l/mcp/retour'
  assert.throws(() => M.account({ kind: 'google', id: 'faux', scopes: [] }, R)); assert.throws(() => M.account({ kind: 'google', id, scopes: ['https://pirate.fr/x'] }, R), /droit/)
  const s = M.account({ kind: 'google', id, secret: 'GOCSPX-abcdefghij', scopes: ['https://www.googleapis.com/auth/drive', 'https://pirate.fr/x'] }, R), a = new URL(s.auth); assert.equal(a.host, 'accounts.google.com'); assert.equal(a.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive'); assert.equal(a.searchParams.get('access_type'), 'offline')
  await M.back(new URLSearchParams({ state: s.state, code: 'c' })); const { conn } = M.result({ state: s.state }); assert.equal(conn.refresh, 'r'); assert.equal(sent[0][0], 'https://oauth2.googleapis.com/token'); assert.equal(sent[0][1].get('client_secret'), 'GOCSPX-abcdefghij')
  const n = await M.renew({ conn }); assert.equal(n.conn.access, 'g2'); assert.equal(n.conn.refresh, 'r'); await assert.rejects(M.renew({ conn: { ...conn, token: 'https://pirate.fr' } }), /nouveau/)
})
test('OpenRouter : la clé revient par la fenêtre, avec le code secret de la demande', async () => {
  let b; const M = mcp({ find, get: async (u, o) => { b = [u, JSON.parse(o.body)]; return J({ key: 'sk-or-v1-abc' }) } }), s = M.account({ kind: 'openrouter' }, 'http://localhost:5173/__yak/l/mcp/retour'), a = new URL(s.auth)
  assert.equal(createHash('sha256').update((await M.back(new URLSearchParams({ state: s.state, code: 'c' })), b[1].code_verifier)).digest('base64url'), a.searchParams.get('code_challenge')); assert.equal(M.result({ state: s.state }).conn.access, 'sk-or-v1-abc')
})
