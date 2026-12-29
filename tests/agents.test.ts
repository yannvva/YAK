import test from 'node:test'
import assert from 'node:assert/strict'
import { command, findTargets, planUpdate } from '../src/lib/change.ts'
import { readAnswer } from '../src/lib/ai.ts'
import { alarms, catOf, mailContext, projectOfMail, sortMail, threadText } from '../src/lib/triage.ts'
import { COLLS, type Data } from '../src/types.ts'
import { fresh } from '../commun/mail.js'
const now = '2026-12-29', d = { ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [{ id: 'dcr', name: 'DCR', createdAt: now }], tasks: [{ id: 't1', title: 'Relancer un devis', due: '2026-12-30', projectId: 'dcr', done: false, createdAt: now }, { id: 't2', title: 'Relancer la mairie', done: false, createdAt: now }], items: [{ id: 'r1', type: 'rdv', title: 'Réunion de chantier, école', state: 'prevu', start: '2026-12-31', at: '10:30', createdAt: now }], contacts: [{ id: 'c1', name: 'Usine', email: 'contact@usine.fr', projectId: 'dcr', createdAt: now }] } as unknown as Data
const run = (q: string) => { const c = command(q, d, now); if (!c || c.hits.length !== 1) return c && c.hits.map(h => h.id); const p = planUpdate(c.act, d, now, c.hits[0]); return [p.id, p.part, p.skip] }

test('chat sans IA : terminer, reporter, renommer, prioriser, annuler', () => {
  const a = run('j’ai fini relancer un devis') as any; assert.equal(a[0], 't1'); assert.equal(a[1].done, true)
  assert.deepEqual(run('reporte la réunion de chantier à lundi'), ['r1', { start: '2027-01-04' }, undefined]); assert.deepEqual(run('décale la tâche relancer la mairie au 12/01'), ['t2', { due: '2027-01-12' }, undefined])
  assert.deepEqual(run('renomme relancer un devis en Relancer le devis de l’école'), ['t1', { title: 'Relancer le devis de l’école' }, undefined]); assert.deepEqual((run('mets relancer la mairie en priorité') as any)[1], { high: true }); assert.deepEqual(run('annule la réunion de chantier'), ['r1', { state: 'annule' }, undefined])
  assert.deepEqual(run('termine relancer'), ['t1', 't2']); assert.equal(run('combien j’ai gagné'), null); assert.equal(run('mets à jour mes tâches'), null)
})
test('agent IA : une modification vise la bonne fiche, et rien d’inconnu n’entre', () => {
  const r = readAnswer('{"answer":"ok","actions":[{"type":"update","title":"Relancer un devis","detail":"","project":"DCR","date":"","to":"","set":"date=2027-01-08; heure=9:00; priorité=haute; id=zzz"},{"type":"effacer","title":"x"}]}'); assert.equal(r.acts.length, 1); const p = planUpdate(r.acts[0], d, now, findTargets(d, r.acts[0].title)[0]); assert.deepEqual(p.part, { due: '2027-01-08', high: true }); assert.match(p.warn!, /heure non utilisé/)
})
test('mail : rayons, alertes, projet et historique', () => {
  const c = mailContext(d), M = (from: string, mail: string, subject: string, x = {}) => ({ uid: 1, from, mail, subject, at: '2026-12-28T10:00:00Z', seen: false, ...x }), cat = (m: any) => catOf(m, sortMail(m, c), c)
  assert.deepEqual([M('Instagram', 'no-reply@mail.instagram.com', 'Nouveaux abonnés'), M('Usine', 'contact@usine.fr', 'Délai'), M('OVH', 'support@ovh.com', 'Votre domaine expire'), M('Boutique', 'news@x.shop', 'Soldes : -40 %', { bulk: true }), M('Colissimo', 'noreply@laposte.fr', 'Votre colis arrive'), M('Stripe', 'receipts@stripe.com', 'Votre reçu'), M('URSSAF', 'info@urssaf.fr', 'Cotisations'), M('Léa', 'lea@gmail.com', 'Question')].map(cat), ['reseaux', 'client', 'technique', 'pub', 'livraison', 'argent', 'admin', 'client'])
  const l = [M('Compta', 'a@b.fr', 'Mise en demeure de payer'), M('Boutique', 'news@x.shop', 'Soldes', { bulk: true })].map((m, i) => ({ key: `${i}`, m, s: sortMail(m, c) })); assert.deepEqual(alarms(l, Date.parse('2026-12-28T12:00:00Z')).map(a => [a.kind, a.keys]), [['droit', ['0']]])
  assert.equal(projectOfMail(M('Autre', 'sav@usine.fr', 'x'), undefined, d), 'dcr'); assert.equal(projectOfMail(M('X', 'x@gmail.com', 'x'), { projectId: 'bp' }, d), 'bp')
  const h = threadText([{ at: '2026-01-01', mine: false, subject: 'A', text: 'x'.repeat(900) }, { at: '2026-02-01', mine: true, subject: 'B', text: 'dernier' }], 400); assert.ok(h.includes('dernier') && !h.includes('xxx')); assert.equal(fresh('Merci\n\nLe 3 déc. 2026 à 10:00, Moi a écrit :\n> Oui'), 'Merci')
})
