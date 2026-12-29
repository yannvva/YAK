import test from 'node:test'
import assert from 'node:assert/strict'
import { alike, memoryKind, twins } from '../src/lib/context.ts'
import { mayWrite, rules, WRITES } from '../src/lib/ai.ts'
import { keyOf, linkedMcp, toolCall, toolText } from '../src/lib/mcp.ts'
import { AGENTS0, SKILLS0 } from '../src/lib/presets.ts'

const M = (id: string, text: string, x = {}) => ({ id, text, kind: 'regle' as const, createdAt: '2026-01-0' + id, ...x })
test('mémoire : bon type, doublons repérés, une négation ou un chiffre n’est pas un doublon', () => {
  assert.equal(memoryKind('Toujours vouvoyer les clients'), 'regle'); assert.equal(memoryKind('Je préfère les réponses courtes'), 'preference'); assert.equal(memoryKind('DeepSeek a été choisi pour les mails'), 'decision'); assert.equal(memoryKind('Le siège est à Lille'), 'fait')
  const a = M('1', 'Vouvoyer les clients dans les mails'), b = M('2', 'Dans les mails, vouvoyer les clients'), c = M('3', 'Ne pas vouvoyer les clients dans les mails')
  assert.equal(alike(b.text, [a])?.id, '1'); assert.equal(alike(c.text, [a]), undefined); assert.equal(alike('Remise de 10 % aux clients fidèles', [M('4', 'Remise de 15 % aux clients fidèles')]), undefined)
  assert.deepEqual(twins([a, b, c]).map(m => m.id), ['1']); assert.deepEqual(twins([{ ...a, pin: true }, b]).map(m => m.id), ['2']); assert.deepEqual(twins([a, { ...b, projectId: 'p' }]), [])
})
test('un agent n’écrit que ce qu’on lui permet', () => {
  assert.ok(mayWrite({}, 'delete') && mayWrite({ writes: ['agenda'] }, 'task') && !mayWrite({ writes: ['agenda'] }, 'money') && !mayWrite({ writes: [] }, 'note'))
  assert.match(rules({ ...AGENTS0[0], writes: ['agenda'] }, []), /Actions permises : task, deadline, rdv/); assert.doesNotMatch(rules(AGENTS0[0], []), /Actions permises/); assert.equal(new Set(Object.values(WRITES).flatMap(x => x[1])).size, 17)
})
test('services reliés : l’agent ne voit que la lecture, et sait la demander', () => {
  const T = (name: string, read: boolean) => ({ name, title: '', about: 'Fait\nquelque chose', read, args: [{ k: 'site', need: true, type: 'string', about: '' }] }), sync = [{ id: 'mcp-netlify', projectId: '', at: 'x', mcp: { key: 'netlify', name: 'Netlify', url: 'https://x.fr', tools: [T('list-sites', true), T('delete-site', false)] } }]
  assert.deepEqual(linkedMcp({ sync, secrets: [] }), []); const l = linkedMcp({ sync, secrets: [{ id: 'cx-mcp-netlify' } as never] }), t = toolText(l); assert.match(t, /- list-sites\(site\*\) : Fait quelque chose/); assert.doesNotMatch(t, /delete-site/); assert.equal(toolText(l.map(x => ({ ...x, off: true }))), '')
  assert.deepEqual(toolCall('mcp:netlify/list-sites {"site":"a"}'), { key: 'netlify', name: 'list-sites', args: { site: 'a' } }); assert.equal(toolCall('ventes du mois'), null); assert.equal(toolCall('mcp:netlify/x {cassé}'), null); assert.equal(keyOf('https://mcp.monservice.com/mcp'), 'monservice-com')
})
test('savoir-faire : chaque renvoi existe, chaque méthode est complète', () => { const ids = new Set(SKILLS0.map(s => s.id)); assert.equal(ids.size, SKILLS0.length); for (const a of AGENTS0) for (const s of a.skills ?? []) assert.ok(ids.has(s), `${a.name} : ${s}`); for (const s of SKILLS0) assert.ok(s.body.length > 350 && s.body.length < 7000 && s.when.length > 30, `${s.name} ${s.body.length}`) })
