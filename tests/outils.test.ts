import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkup, csvRows, importRows, stolenCount, strength } from '../src/lib/access.ts'
import { fromLink, plan } from '../src/lib/social.ts'
import type { Secret } from '../src/types.ts'
const S = (id: string, x: Partial<Secret> = {}): Secret => ({ id, label: id, type: 'login', iv: '', ct: '', createdAt: '2026-12-01T00:00:00Z', ...x })
test('CSV : guillemets, retours à la ligne et point-virgule', () => { assert.deepEqual(csvRows('\ufeffa;b\r\n"x;1";"dit ""oui""\nlà"\r\n'), [['a', 'b'], ['x;1', 'dit "oui"\nlà']]) })
test('import Chrome, Firefox et Bitwarden, doublons repérés', () => {
  const P = [{ id: 'p', name: 'Site', url: 'https://bearpop.fr' }] as never
  const c = importRows('name,url,username,password,note\nA,https://admin.bearpop.fr/x,yv,secret1,\nA,https://admin.bearpop.fr/x,yv,secret1,\nVide,https://b.fr,u,,\n', P, [])
  assert.equal(c.length, 2); assert.equal(c[0].projectId, 'p'); assert.equal(c[1].dup, true)
  assert.equal(importRows('"url","username","password"\n"https://x.com/","moi","pw"\n', P, [])[0].label, 'x.com')
  assert.deepEqual(importRows('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,Banque,n,,0,https://b.fr,yv,p,\n', P, [])[0].clear, { login: 'yv', password: 'p', url: 'https://b.fr/', note: 'n' })
  assert.throws(() => importRows('a,b\n1,2', P, []), /mot de passe/)
})
test('force et bilan du coffre', () => {
  assert.equal(strength('azerty123').n, 1); assert.equal(strength('Xk9!vR2#pQ7$mL4z').n, 4); assert.equal(strength('').n, 0)
  const r = checkup([S('a'), S('b'), S('c', { expires: '2026-12-01' }), S('d')], { a: { password: 'azerty123', url: 'https://a.fr' }, b: { password: 'azerty123', url: 'https://b.fr' }, c: { password: 'Xk9!vR2#pQ7$mL4z' }, d: { password: 'pR7$wQ2!zN8@tK5m' } }, '2026-12-29')
  assert.equal(r.score, 25); assert.ok(r.issues.some(x => x.kind === 'expire' && x.id === 'c')); assert.ok(!r.issues.some(x => x.id === 'd'))
  assert.equal(checkup([], {}, '2026-12-29').score, null)
})
test('fuites : seuls 5 signes de l’empreinte partent', async () => {
  let u = ''; const n = await stolenCount('password', (async (x: string) => { u = x; return new Response('1E4C9B93F3F0682250B6CF8331B7EE68FD8:42\r\nAA:0') }) as never); assert.equal(n, 42); assert.equal(u, 'https://api.pwnedpasswords.com/range/5BAA6')
})
test('lien de profil collé', () => {
  assert.deepEqual(fromLink('https://www.instagram.com/bearpop.fr/?hl=fr'), { net: 'instagram', handle: '@bearpop.fr', url: '' })
  assert.equal(fromLink('linkedin.com/company/dcr-btp')?.handle, '@dcr-btp'); assert.equal(fromLink('https://youtube.com/@rytu')?.handle, '@rytu'); assert.equal(fromLink('https://wa.me/33612345678')?.handle, '33612345678')
  assert.equal(fromLink('https://instagram.com/p/abc'), null); assert.equal(fromLink('@moncompte'), null); assert.equal(fromLink('https://evil-instagram.com/x'), null)
})
test('planning : le plus en retard d’abord, le prévu à la fin', () => {
  const I = (id: string, net: string, last: string) => ({ id, net, projectId: 'p', item: { id, type: 'reseau', state: 'actif', net, projectId: 'p', every: 7, last } }) as never
  const r = plan([I('a', 'x', '2026-12-28'), I('b', 'tiktok', '2026-12-01'), I('c', 'facebook', '2026-12-01')], [{ id: 'z', type: 'post', state: 'pret', projectId: 'p', nets: ['facebook'], start: '2026-12-30' }] as never, '2026-12-29')
  assert.deepEqual(r.map(x => x.a.id), ['b', 'a', 'c']); assert.equal(r[0].late, 21); assert.equal(r[1].due, '2027-01-04')
})
import { reply } from '../src/lib/answer.ts'
import { placeOf } from '../src/lib/wise.ts'
import { demoStore } from '../src/lib/demo.ts'
import { COLLS } from '../src/types.ts'
const st = demoStore(), D: any = {}; await Promise.all(COLLS.map(c => new Promise<void>(r => st.subscribe(c, (x: any) => { D[c] = x; r() }, () => {}))))
const NOW = new Date().toLocaleDateString('sv-SE'), ask = (q: string, pid?: string) => reply(q, D, NOW, pid)
test('« ouvre… » mène à la bonne page', () => {
  assert.equal(ask('ouvre les réseaux sociaux')?.open, 'reseaux'); assert.equal(ask("va dans l'argent de bearpop")?.open, 'projet/bearpop/argent'); assert.equal(ask('montre moi les mails suivis')?.open, 'mail/suivi'); assert.equal(ask('ouvre les documents', 'dcr')?.open, 'projet/dcr/fichiers'); assert.equal(ask('ouvre dcr')?.open, 'projet/dcr')
  assert.equal(placeOf('xyz', D), null); assert.equal(placeOf('bugs', D), null)
})
test('explications, comparaisons et prévision', () => {
  assert.match(ask('comment connecter deepseek')!.text, /clé/); assert.match(ask('bearpop vs rytu')!.text, /\| Résultat \|/); assert.match(ask('prévision de fin de mois')!.text, /pas le solde de ta banque/); assert.match(ask('quel est mon meilleur client ?')!.text, /Client/); assert.equal(ask('quel site est le plus lent')?.topic, 'site')
})
test('les ordres et les questions habituelles passent toujours', () => {
  assert.equal(ask('mets un rdv dcr demain à 15h')?.acts[0].type, 'rdv'); assert.equal(ask('qui me doit de l’argent ?')?.topic, 'du'); assert.equal(ask('rappelle moi d’appeler paul lundi')?.acts[0]?.type, 'task'); assert.equal(ask('exporte mes tâches en excel')?.acts[0].type, 'export'); assert.equal(ask('combien j’ai gagné ce mois')?.topic, 'argent'); assert.equal(ask('montre moi mes tâches en retard')?.open, 'taches')
})
import { askServer, readAnswer } from '../src/lib/ai.ts'
test('Qwen : réflexion coupée, puis repli si le serveur refuse ce réglage', async () => {
  const seen: any[] = []; const s = { id: 'q', name: 'Qwen perso', url: 'https://ia.moi.fr/v1', model: 'qwen', createdAt: '' } as never
  const r = await askServer(s, 'x', 'qwen', { system: 's', context: '', turns: [{ role: 'user', content: 'ok' }] }, async (_u, i) => { seen.push(i.body); return (i.body as any).chat_template_kwargs ? { status: 400, json: {} } : { status: 200, json: { choices: [{ message: { content: 'je pense</think>{"answer":"Prêt","actions":[]}' } }] } } })
  assert.equal(r.answer, 'Prêt'); assert.equal(seen.length, 2); assert.equal(seen[0].chat_template_kwargs.enable_thinking, false)
  assert.equal(readAnswer('<think>a</think>Bonjour').answer, 'Bonjour')
})
import { aiOrder, chainOf, rescue, think } from '../src/lib/engine.ts'
import { agentsOf, skillsOf } from '../src/lib/presets.ts'
import { pickSkills } from '../src/lib/context.ts'
const Q = { id: 'q', name: 'Qwen', url: '', model: 'm', createdAt: '1', rank: 0 }, DS = { id: 'd', name: 'DeepSeek', url: '', model: 'm', createdAt: '0' }, USE = { model: 'm', input: 1, cached: 0, output: 1, cost: null }
test('relais : la principale, puis DeepSeek, et un arrêt voulu s’arrête', async () => {
  assert.deepEqual(aiOrder([DS, Q]).map(x => x.id), ['q', 'd']); assert.deepEqual(chainOf({ brain: 'claude' }, [DS, Q], false).map(x => x.id), ['q', 'd']); assert.deepEqual(chainOf({ brain: 'd' }, [DS, Q], true).map(x => x.id), ['d', 'q']); assert.deepEqual(chainOf({ brain: 'q' }, [{ ...DS, solo: true }, Q], false).map(x => x.id), ['q'])
  const c = chainOf({ brain: 'q' }, [DS, Q], false), r = await rescue(c, async l => { if (l.id === 'q') throw new Error('hors ligne'); return l.name }); assert.equal(r.r, 'DeepSeek'); assert.deepEqual(r.skipped, [{ name: 'Qwen', why: 'hors ligne' }])
  const order: string[] = []; await rescue(c, async l => { order.push(l.id); return 1 }, { down: id => id === 'q' }); assert.deepEqual(order, ['d'])
  await assert.rejects(rescue(c, async () => { throw new Error('x') }), /Aucune IA ne répond.*Qwen : x.*DeepSeek : x/)
  const a = new AbortController(); a.abort(); let n = 0; await assert.rejects(rescue(c, async () => { n++; throw new Error('Arrêté.') }, { signal: a.signal }), /Arrêté/); assert.equal(n, 1)
})
test('l’agent demande une recherche, puis répond ; jamais plus de quatre recherches', async () => {
  const q = { system: '', context: '', turns: [{ role: 'user' as const, content: 'q' }] }; let n = 0
  const r = await think(q, async x => ++n === 1 ? { answer: '', acts: [], need: ['factures bearpop'], use: USE } : (assert.match(x.turns.at(-1)!.content, /28 000/), { answer: 'ok', acts: [], use: USE }), async l => l[0] + ' : 28 000 €'); assert.equal(r.answer, 'ok'); assert.deepEqual(r.looked, ['factures bearpop']); assert.equal(r.use.input, 2)
  n = 0; await assert.rejects(think(q, async () => ({ answer: '', acts: [], need: ['a' + n++], use: USE }), async () => ''), /pas donné de réponse/); assert.equal(n, 5)
})
test('chaque savoir-faire cité par un agent existe, et le bon est choisi', () => {
  const S = skillsOf(D), ids = new Set(S.map(s => s.id)); for (const a of agentsOf(D)) for (const s of a.skills ?? []) assert.ok(ids.has(s), a.id + ' ' + s)
  const yak = agentsOf(D)[0], pick = (q: string) => pickSkills(yak, S, q).map(s => s.id)
  for (const [q, id] of [['quel prix fixer et quelle marge pour ce kit ?', 's-prix'], ['écris un message de prospection pour un partenariat', 's-prospect'], ['le site affiche une page blanche, un bug depuis hier', 's-bug'], ['client mécontent, réclamation et litige stripe', 's-litige'], ['relis et vérifie ce devis avant envoi', 's-verif'], ['est-ce que je dois arrêter ce projet ? aide moi à décider', 's-decision'], ['résume cette réunion et les décisions', 's-reunion']] as const) assert.ok(pick(q).includes(id), `${q} -> ${pick(q)}`)
})
import { compareEvents, comparePrices, compareText, follow, isDue, keepRuns, newRun, sortEvents, toItem } from '../src/lib/flow.ts'
test('événements : tri, doublons, filtres, et mise à jour sans écraser mes choix', () => {
  const E = (title: string, d: string, x = {}) => ({ title, d, how: 'fiche', ...x }), r = sortEvents([E('Le Bal', '2027-02-01', { place: 'Lille' }), E('bal', '2027-02-01', { price: 5 }), E('Vieux', '2026-01-01'), E('Expo longue', '2026-01-01', { end: '2027-03-01' }), E('Complet', '2027-02-02')], { drop: 'complet' }, '2026-12-29')
  assert.deepEqual(r.list.map(e => e.title), ['Expo longue', 'Le Bal']); assert.equal((r.list[1] as any).price, 5); assert.deepEqual([r.past, r.out, r.twins], [1, 1, 1])
  const it = toItem(E('Le Bal', '2027-02-01', { url: 'https://a.fr/1', price: 5 }), 'i', '2026', { id: 'f' }, 'a.fr'); assert.equal(it.price, 500); assert.ok(!('place' in it))
  const c = compareEvents([E('Le Bal', '2027-02-03', { url: 'https://a.fr/1', price: 5 }), E('Neuf', '2027-02-03')], [{ ...it, state: 'ignore' }]); assert.deepEqual(c.changed[0].what, ['date']); assert.equal(c.changed[0].part.state, undefined); assert.equal(c.fresh.length, 1)
  assert.equal(compareEvents([E('Le Bal', '2027-02-01', { url: 'https://a.fr/1', price: 5 })], [it]).same, 1)
})
test('prix et textes : seulement ce qui bouge', () => {
  const P = (name: string, price: number, stock = 'En stock') => ({ name, price, stock }), a = comparePrices([P('A', 10), P('B', 5)], {}); assert.equal(a.moves.length, 0)
  const b = comparePrices([P('A', 12), P('C', 1)], a.snap); assert.equal(b.moves.length, 3); assert.match(b.moves[0], /\+20 %/)
  const t = compareText('Une première ligne assez longue\nUne seconde ligne assez longue', undefined); assert.equal(t.added.length, 0); const u = compareText('Une première ligne assez longue\nUne ligne toute nouvelle ici', t.mark); assert.deepEqual([u.added, u.gone], [['Une ligne toute nouvelle ici'], 1])
})
test('passages : horaire, reprise après un échec, historique borné', () => {
  const at = (h: number) => new Date(Date.now() - h * 36e5).toISOString(), I = (each: string, runs: any[] = [], state = 'actif') => ({ type: 'flux', state, flow: { kind: 'page', each }, runs }) as never
  assert.equal(isDue(I('main')), false); assert.equal(isDue(I('jour')), true); assert.equal(isDue(I('jour', [{ at: at(2), state: 'ok' }])), false); assert.equal(isDue(I('jour', [{ at: at(2), state: 'erreur' }])), true); assert.equal(isDue(I('jour', [{ at: at(30), state: 'ok' }], 'pause')), false)
  const l = keepRuns(Array.from({ length: 30 }, (_, i) => { const r = newRun('page', String(i), at(i), 'main'); r.steps[0].lines = [{ t: 'x', s: 'ok' }]; return r })); assert.equal(l.length, 20); assert.ok(l[2].steps[0].lines); assert.ok(!l[3].steps[0].lines)
  const pg = (url: string, more: string[]) => ({ url, more: more.map(u => ({ url: u, text: '' })), events: [] }) as never; assert.deepEqual(follow([pg('https://a.fr/agenda', ['https://a.fr/e/1', 'https://b.fr/e/2', 'https://a.fr/e/1', 'https://a.fr/e/3'])], new Set(['https://a.fr/e/3']), 5), ['https://a.fr/e/1'])
})
import { BASE, captionOf, choose, dateLine, fill, lengthOf, onColor, windowOf } from '../src/lib/video.ts'
import { TEMPLATES } from '../src/lib/templates.ts'
test('vidéo : période, choix, textes et durée', () => {
  assert.deepEqual(windowOf('weekend', '2026-12-29'), ['2027-01-01', '2027-01-03']); assert.deepEqual(windowOf('weekend', '2027-01-02'), ['2027-01-02', '2027-01-03']); assert.deepEqual(windowOf('weekend', '2027-01-03'), ['2027-01-03', '2027-01-03'])
  const E = (title: string, d: string, x = {}) => ({ title, d, how: 'x', ...x }), T = { ...BASE, count: 3 }, l = [E('A', '2027-01-02', { place: 'P1', price: 0 }), E('B', '2027-01-02', { place: 'P1' }), E('C', '2026-11-01', { end: '2027-02-01', place: 'P2', city: 'Lille' }), E('D', '2027-01-20'), E('X', '2027-01-02', { off: true })]
  assert.deepEqual(choose(l, T, '2026-12-29').map(e => e.title), ['C', 'A', 'B']); assert.deepEqual(choose(l, { ...T, count: 2 }, '2026-12-29').map(e => e.title), ['C', 'A']); assert.deepEqual(choose(l, { ...T, free: true }, '2026-12-29').map(e => e.title), ['A']); assert.deepEqual(choose(l, { ...T, city: 'lille' }, '2026-12-29').map(e => e.title), ['C'])
  assert.equal(fill('{dates}', l, T, '2026-12-29'), 'Du 1er au 3 janvier'); assert.equal(fill('{nombre} à {ville}', l, { ...T, city: 'Lyon' }, '2026-12-29'), '5 à Lyon'); assert.equal(dateLine(l[2], '2026-12-29'), 'Jusqu’au 1er février'); assert.equal(dateLine(E('Z', '2027-01-02', { t: '20:30' }), '2026-12-29'), 'Samedi 2 janvier, 20 h 30')
  assert.match(captionOf(l.slice(0, 1), T, '2026-12-29'), /Que faire ce week-end \?\n\nA\nSamedi 2 janvier, P1, Gratuit/); assert.ok(Math.abs(lengthOf({ tpl: T, list: l.slice(0, 3), now: '2026-12-29', images: new Map() }) - 13.8) < .01); assert.equal(onColor('#FFC83D'), '#0B0B0F'); assert.equal(onColor('#1F5EFF'), '#FFFFFF')
  assert.equal(new Set(TEMPLATES.map(t => t.id)).size, TEMPLATES.length); assert.equal(ask('crée une vidéo pour ce week-end')?.open, 'flux/modeles')
})
import { surplus } from '../src/lib/clips.ts'
import { agendaOf } from '../src/lib/flow.ts'
test('vidéos gardées et agenda d’un projet', () => {
  const l = ['2026-01-01', '2026-01-03', '2026-01-02'].map(at => ({ at })); assert.deepEqual(surplus(l, 2), [{ at: '2026-01-01' }]); assert.deepEqual(surplus(l, 5), [])
  assert.equal(agendaOf({ url: 'https://plele.fr' } as never), 'https://plele.fr/events'); assert.equal(agendaOf({ url: 'https://bearpop.fr' } as never), undefined); assert.equal(agendaOf(undefined), undefined)
  assert.equal(agendaOf({ url: 'https://x.fr', links: [{ label: 'Prévention', url: 'https://x.fr/prevention' }, { label: 'Programme', url: 'https://x.fr/programme/' }] } as never), 'https://x.fr/programme/')
})
import { dirFor, rankFolders, sortPlan } from '../src/lib/sort.ts'
import { detect } from '../src/lib/detect.ts'
import { driveList } from '../src/lib/drive.ts'
test('rangement : propose sans déranger ce qui est rangé', () => {
  const P = [{ id: 'a', name: 'BearPop', url: 'https://bearpop.fr' }, { id: 'b', name: 'DCR' }] as never, D = (id: string, title: string, x = {}) => ({ id, title, category: 'À ranger', url: '', createdAt: '', ...x })
  const r = sortPlan([D('1', 'Facture_BearPop_mars.pdf'), D('2', 'Notes.txt', { projectId: 'b' }), D('3', 'Kbis DCR.pdf', { projectId: 'b', category: 'Kbis' }), D('4', 'Attestation décennale.pdf', { projectId: 'b', category: 'Drive' })], P)
  assert.deepEqual(r.map(x => [x.doc.id, x.projectId, x.category]), [['1', 'a', 'Facture'], ['4', 'b', 'Assurance']])
  assert.equal(dirFor({ h: { id: '', name: 'x.pdf', mimeType: '' }, path: ['Plans', 'RDC'] }), 'Plans'); assert.equal(dirFor({ h: { id: '', name: 'Facture 12.pdf', mimeType: '' }, path: [] }), 'Facture')
  assert.deepEqual(rankFolders([{ id: '1', name: 'Archives BearPop' }, { id: '2', name: 'BearPop' }, { id: '3', name: 'BearPop 2025' }] as never, 'BearPop').map(x => x.id), ['2', '3', '1'])
})
test('une clé collée est reconnue, les clés trop puissantes sont refusées', () => {
  const t = (k: string) => { const g = detect(k); return !g ? null : 'stop' in g ? 'stop' : g.ia ?? g.to }
  assert.equal(t('github_pat_abc123'), 'github'); assert.equal(t('sk-ant-x'), 'claude'); assert.equal(t('rk_live_abc'), 'stripe'); assert.equal(t('sk_live_abc'), 'stop'); assert.equal(t('sb_secret_abc'), 'stop'); assert.equal(t('GOCSPX-abc'), 'drive'); assert.equal(t('sk-' + 'a1'.repeat(16)), 'DeepSeek'); assert.equal(t('sk-Abcdefghijk'), 'ias'); assert.equal(t('contact@plele.fr'), 'mail'); assert.equal(t('123-ab.apps.googleusercontent.com'), 'drive'); assert.equal(t('bonjour'), 'stop'); assert.equal(t(' '), null)
})
test('Drive : un gros dossier est lu jusqu’au bout', async () => {
  let n = 0; const f = (async (u: string) => { n++; const next = new URL(u).searchParams.get('pageToken'); return new Response(JSON.stringify(next ? { files: [{ id: '2' }] } : { files: [{ id: '1' }], nextPageToken: 'x' })) }) as never
  assert.deepEqual((await driveList('t', { folder: 'z' }, f)).map(x => x.id), ['1', '2']); assert.equal(n, 2)
})
import { knownProjects } from '../src/lib/localdb.ts'
test('les projets connus arrivent avec leur adresse', () => { assert.deepEqual(knownProjects().map(p => [p.name, p.url]).filter(x => x[0] !== 'DCR').map(x => !!x[1]), [true, true, true, true]); assert.equal(knownProjects().find(p => p.name === 'Plele')!.url, 'https://plele.fr') })
import { whereIs } from '../src/lib/where.ts'
test('après un ajout : où voir la fiche, sans proposer la page déjà ouverte', () => {
  assert.equal(whereIs('money', { id: '1' }, 'dashboard'), 'argent'); assert.equal(whereIs('money', { id: '1', projectId: 'a' }, 'argent'), ''); assert.equal(whereIs('tasks', { id: '1', projectId: 'a' }, 'dashboard'), 'projet/a/taches'); assert.equal(whereIs('tasks', { id: '1', projectId: 'a' }, 'projet/a/taches'), '')
  assert.equal(whereIs('items', { id: '1', type: 'bug', projectId: 'a' }, 'dashboard'), 'projet/a/bugs'); assert.equal(whereIs('items', { id: '1', type: 'flux' }, 'dashboard'), 'flux/mes'); assert.equal(whereIs('notes', { id: '1' }, 'dashboard'), ''); assert.equal(whereIs('projects', { id: 'z' }, 'projet/z'), '')
})
import { dirOf, fromInput, shortcut } from '../src/lib/dossierpc.ts'
test('dossier de l’ordinateur : sous-dossiers gardés, fichiers système ignorés, raccourcis Google', () => {
  const F = (name: string, rel: string) => Object.assign(new File(['x'], name), { }) && Object.defineProperty(new File(['x'], name), 'webkitRelativePath', { value: rel }) as File
  const l = fromInput([F('a.pdf', 'BearPop/Factures/2026/a.pdf'), F('Kbis.pdf', 'BearPop/Kbis.pdf'), F('desktop.ini', 'BearPop/desktop.ini'), F('.DS_Store', 'BearPop/.DS_Store')])
  assert.deepEqual(l.map(dirOf), ['Factures', 'Kbis']); assert.equal(shortcut('Plan.gdoc', '{"doc_id":"1AbCdEfGhIjKl"}'), 'https://docs.google.com/document/d/1AbCdEfGhIjKl/edit'); assert.equal(shortcut('x.gsheet', 'pas du json'), null); assert.equal(shortcut('x.pdf', '{}'), null)
})
