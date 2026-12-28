// Vérifie les droits sur un vrai PostgreSQL embarqué, avec le même fichier que celui à lancer dans Supabase.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), U = (n: number) => `00000000-0000-4000-8000-00000000000${n}`, BOSS = U(1), ANA = U(2), BOB = U(3), EVE = U(4), TOM = U(5)
const as = async <T = any>(u: string | null, sql: string, p: unknown[] = []): Promise<T[]> => db.transaction(async t => { await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [u ?? '']); await t.exec(`set local role ${u ? 'authenticated' : 'anon'}`); return (await t.query(sql, p)).rows as T[] })
const no = (p: Promise<unknown>, re?: RegExp) => re ? assert.rejects(p, re) : assert.rejects(p)
const put = (u: string, owner: string, coll: string, id: string, data: object) => as(u, 'insert into public.fiches (proprio, coll, id, data) values ($1,$2,$3,$4)', [owner, coll, id, { id, title: 'x', name: 'x', label: 'x', date: '2027-01-01', url: 'https://x.fr', kind: 'income', amount: 1, type: 'chantier', state: 'encours', createdAt: '2026-01-01', updatedAt: '2026-01-01', ...data }])
const seen = async (u: string | null, w = 'true') => (await as<{ k: string }>(u, `select coll || '/' || id as k from public.fiches where ${w} order by 1`)).map(x => x.k)
const join = (id: string, email: string, ok = true) => db.query('insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1,$2,$3,$4)', [id, email, ok ? new Date() : null, {}])
const share = (u: string, pr: string, mail: string, droit = 'lecture', rub = ['taches', 'notes'], end: string | null = null) => as<{ id: string }>(u, 'insert into public.partages (proprio, projet, email, droit, rubriques, jusqu_au) values ($1,$2,$3,$4,$5,$6) returning id', [u, pr, mail, droit, rub, end]).then(r => r[0].id)
const SQL = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8').replaceAll('ADRESSE_SUPERADMIN', 'Boss@yak.fr')

test('installation, deux fois de suite', async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$; grant execute on function auth.uid() to anon, authenticated; create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$; grant execute on function auth.jwt() to anon, authenticated; create table auth.mfa_factors (id uuid default gen_random_uuid(), user_id uuid, status text);`)
  await db.exec(SQL); await db.exec(SQL)
})
test('comptes : superadmin, invitation, attente, adresse non confirmée', async () => {
  await join(BOSS, 'BOSS@yak.fr'); await as(BOSS, `select public.admin_inviter('Ana@x.fr', 'Ana', 'utilisateur', null, 2)`); await join(ANA, 'ana@x.fr'); await join(EVE, 'eve@x.fr'); await join(TOM, 'tom@x.fr', false)
  const l = Object.fromEntries((await as<any>(BOSS, 'select * from public.admin_utilisateurs()')).map(x => [x.email, x]))
  assert.deepEqual([l['boss@yak.fr'].role, l['boss@yak.fr'].actif, l['ana@x.fr'].role, l['ana@x.fr'].actif, l['ana@x.fr'].max_projets, l['eve@x.fr'].actif, l['tom@x.fr']], ['superadmin', true, 'utilisateur', true, 2, false, undefined])
  await no(put(EVE, EVE, 'tasks', 't', { title: 'x' }), /row-level|policy/); assert.deepEqual(await seen(EVE), [])
  await no(as(ANA, 'select * from public.admin_utilisateurs()'), /superadmin/); await no(as(ANA, `select public.admin_modifier('${ANA}', 'A', 'superadmin', true, null, null)`), /superadmin/); await no(as(ANA, `update public.profils set role = 'superadmin'`), /denied/); await no(as(null, 'select * from public.fiches'), /denied/)
  assert.equal((await as(ANA, 'select * from public.profils')).length, 1); assert.equal((await as(ANA, 'select * from public.journal_admin')).length, 0)
})
test('chacun chez soi, et limite de projets', async () => {
  for (const [u, p] of [[BOSS, 'b1'], [BOSS, 'b2'], [ANA, 'a1'], [ANA, 'a2']]) await put(u, u, 'projects', p, { name: 'Projet ' + p, color: '#000', status: 'actif', notes: 'mémo privé', account: 'compte admin', goal: 5000, createdAt: 'x' })
  await no(put(ANA, ANA, 'projects', 'a3', { name: 'trop' }), /policy/); await put(BOSS, BOSS, 'tasks', 'bt1', { title: 'Privée', projectId: 'b1' }); await put(BOSS, BOSS, 'tasks', 'bt2', { title: 'Autre dossier', projectId: 'b2' }); await put(BOSS, BOSS, 'money', 'bm1', { label: 'Facture', projectId: 'b1' }); await put(BOSS, BOSS, 'secrets', 'bs1', { label: 'clé', projectId: 'b1' }); await put(BOSS, BOSS, 'items', 'bi1', { type: 'base', title: 'Base', projectId: 'b1' })
  assert.deepEqual(await seen(ANA), ['projects/a1', 'projects/a2']); await no(put(ANA, BOSS, 'tasks', 'x', { projectId: 'b1' }), /policy/)
  // Le superadmin ne lit pas les dossiers des autres
  assert.ok(!(await seen(BOSS)).some(k => k.startsWith('projects/a')))
})
test('partage en lecture : seulement le dossier et les rubriques choisis', async () => {
  const id = await share(BOSS, 'b1', 'ana@x.fr'); assert.deepEqual(await seen(ANA, `proprio = '${BOSS}'`), []) // pas encore accepté
  await no(as(BOB, `select public.repondre_partage('${id}', true)`)); await as(ANA, `select public.repondre_partage('${id}', true)`)
  assert.deepEqual(await seen(ANA, `proprio = '${BOSS}'`), ['tasks/bt1'])
  const [r] = await as<any>(ANA, 'select * from public.dossiers_recus()'); assert.equal(r.projet.name, 'Projet b1'); assert.equal(JSON.stringify(r.projet).match(/mémo|compte admin|5000/), null)
  await no(put(ANA, BOSS, 'tasks', 'bt9', { projectId: 'b1' }), /policy/); await no(as(ANA, `select public.modifier_fiche('${BOSS}','tasks','bt1','{"title":"pirate"}','{}')`), /lecture seule/); assert.equal((await as(ANA, `delete from public.fiches where id = 'bt1' returning id`)).length, 0)
  await no(as(ANA, `update public.partages set droit = 'modification' where id = '${id}' returning id`).then(x => { if (!x.length) throw new Error('rien') }))
  await no(share(ANA, 'b1', 'eve@x.fr'), /policy/) // ne repartage pas le dossier d'un autre
})
test('partage en modification : ajoute et modifie, sans sortir du dossier', async () => {
  await as(BOSS, `update public.partages set droit = 'modification', rubriques = array['taches','chantiers'] where projet = 'b1'`)
  await put(ANA, BOSS, 'tasks', 'bt3', { title: 'De Ana', projectId: 'b1' }); await as(ANA, `select public.modifier_fiche('${BOSS}','tasks','bt1','{"title":"Corrigé"}', array['due'])`)
  const [t] = await as<any>(BOSS, `select data, auteur, modifie_par from public.fiches where id = 'bt1'`); assert.deepEqual([t.data.title, t.auteur, t.modifie_par], ['Corrigé', BOSS, ANA])
  await no(as(ANA, `select public.modifier_fiche('${BOSS}','tasks','bt1','{"projectId":"b2"}','{}')`), /policy/); await no(put(ANA, BOSS, 'items', 'x1', { type: 'base', projectId: 'b1' }), /policy/); await no(put(ANA, BOSS, 'secrets', 'x2', { projectId: 'b1' }), /policy/); await no(put(ANA, BOSS, 'projects', 'x3', { name: 'n' }), /policy/); await no(put(ANA, BOSS, 'money', 'x4', { projectId: 'b1' }), /policy/); await no(as(ANA, `update public.fiches set proprio = '${ANA}' where id = 'bt1'`), /denied/)
  await as(ANA, `delete from public.fiches where proprio = '${BOSS}'`); assert.ok((await seen(BOSS)).includes('tasks/bt1')); assert.ok(!(await seen(BOSS)).includes('tasks/bt3')) // seulement ce qu'elle a créé
})
test('fin d’un accès : date, suspension, retrait, départ', async () => {
  const n = async () => (await seen(ANA, `proprio = '${BOSS}'`)).length; assert.equal(await n(), 1)
  await as(BOSS, `update public.partages set jusqu_au = current_date - 2`); assert.equal(await n(), 0); assert.equal((await as(ANA, 'select * from public.dossiers_recus()')).length, 0); await as(BOSS, `update public.partages set jusqu_au = null`); assert.equal(await n(), 1)
  await as(BOSS, `select public.admin_modifier('${ANA}', 'Ana', 'utilisateur', false, null, null)`); assert.deepEqual(await seen(ANA), []); await as(BOSS, `select public.admin_modifier('${ANA}', 'Ana', 'utilisateur', true, null, null)`); assert.equal(await n(), 1)
  await no(as(BOSS, `select public.admin_modifier('${BOSS}', 'B', 'utilisateur', true, null, null)`), /superadmin actif/)
  await as(ANA, `delete from public.partages where projet = 'b1'`); assert.equal(await n(), 0)
})
test('inviter une adresse sans compte', async () => {
  await share(ANA, 'a1', 'bob@x.fr', 'modification'); await join(BOB, 'bob@x.fr'); let b = (await as<any>(BOSS, `select * from public.admin_utilisateurs()`)).find(x => x.email === 'bob@x.fr'); assert.deepEqual([b.role, b.actif], ['invite', false]) // Ana n'est pas superadmin : à valider
  await as(BOSS, `select public.admin_modifier('${BOB}', 'Bob', 'invite', true, null, null)`); const [s] = await as<any>(BOB, 'select * from public.mes_partages()'); assert.equal(s.etat, 'attente'); await as(BOB, `select public.repondre_partage('${s.id}', true)`); assert.equal((await as(BOB, 'select * from public.dossiers_recus()')).length, 1)
  await no(put(BOB, BOB, 'projects', 'bo', { name: 'à moi' }), /policy/); await as(ANA, `delete from public.fiches where coll = 'projects' and id = 'a1'`); assert.equal((await as(BOB, 'select * from public.mes_partages()')).length, 0)
  await share(BOSS, 'b1', 'zoe@x.fr'); await join(U(6), 'zoe@x.fr'); assert.equal((await as<any>(BOSS, `select * from public.admin_utilisateurs()`)).find(x => x.email === 'zoe@x.fr').actif, true)
})
test('coffre : jamais écrasé', async () => {
  await put(BOSS, BOSS, 'meta', 'vault', { ct: 'A' }); await no(put(BOSS, BOSS, 'meta', 'vault', { ct: 'B' }), /duplicate/); await no(as(BOSS, `select public.changer_coffre('{"id":"vault","ct":"C"}','[]','Z')`), /autre appareil/)
  await as(BOSS, `select public.changer_coffre('{"id":"vault","ct":"C"}','[{"id":"bs1","label":"neuf"}]','A')`); assert.equal((await as<any>(BOSS, `select data->>'label' l from public.fiches where id = 'bs1'`))[0].l, 'neuf')
})

test('messages : vrai auteur, activité, lecture seule', async () => {
  await put(ANA, ANA, 'projects', 'pm', { name: 'Messages' }).catch(async () => { await db.query(`update public.profils set max_projets = null where id = $1`, [ANA]); await put(ANA, ANA, 'projects', 'pm', { name: 'Messages' }) })
  await db.query(`update public.profils set actif = true where id = $1`, [BOB]).catch(() => {}); if (!(await db.query('select 1 from public.profils where id = $1', [BOB])).rows.length) await join(BOB, 'bob@x.fr'); await db.query(`update public.profils set actif = true, nom = 'Bob' where id = $1`, [BOB])
  const mail = (await db.query<any>('select email from public.profils where id = $1', [BOB])).rows[0].email, id = await share(ANA, 'pm', mail, 'modification', ['taches']); await as(BOB, 'select public.repondre_partage($1, true)', [id])
  await put(ANA, ANA, 'tasks', 'tm', { title: 'Plan', projectId: 'pm' }); await put(ANA, ANA, 'comments', 'c1', { title: undefined, name: undefined, label: undefined, on: 'tm', text: 'Bonjour', projectId: 'pm' }); await put(BOB, ANA, 'comments', 'c2', { title: undefined, name: undefined, label: undefined, on: 'tm', text: 'Vu', projectId: 'pm', by: 'Ana', byId: ANA })
  const l = Object.fromEntries((await as<any>(ANA, `select id, data from public.fiches where coll = 'comments'`)).map(x => [x.id, x.data])); assert.equal(l.c1.byId, ANA); assert.equal(l.c2.by, 'Bob'); assert.equal(l.c2.byId, BOB)
  await no(as(BOB, `update public.fiches set data = data || '{"text":"faux"}' where id = 'c1'`), /auteur/); await as(BOB, `update public.fiches set data = data || '{"text":"Vu !","by":"Ana"}' where id = 'c2'`); assert.equal((await as<any>(ANA, `select data from public.fiches where id = 'c2'`))[0].data.by, 'Bob')
  assert.equal((await as(BOB, `delete from public.fiches where id = 'c1' returning id`)).length, 0)
  assert.deepEqual((await as<any>(ANA, `select nom, coll, titre from public.activite('pm')`)), [{ nom: 'Bob', coll: 'comments', titre: 'Vu !' }]); assert.deepEqual(await as(BOB, `select * from public.activite('pm')`), [])
})
test('code de connexion : sans lui, rien ne s’ouvre', async () => {
  const n = (await seen(ANA)).length; assert.ok(n > 0); await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')`, [ANA]); assert.equal((await seen(ANA)).length, n)
  const mine = (await seen(BOB, `proprio = '${ANA}'`)).length; await db.query(`update auth.mfa_factors set status = 'verified'`); assert.deepEqual(await seen(ANA), []); await no(put(ANA, ANA, 'tasks', 'mf', { title: 'x' }))
  assert.equal((await seen(BOB, `proprio = '${ANA}'`)).length, mine) // ses invités gardent leur accès
  const l = await db.transaction(async t => { await t.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', '{"aal":"aal2"}', true)`, [ANA]); await t.exec('set local role authenticated'); return (await t.query('select id from public.fiches')).rows }); assert.equal(l.length, n); await db.query('delete from auth.mfa_factors')
})

test('membre malveillant : échéance piégée, fiche vidée, fichier d’ailleurs, limite, diffusion', async () => {
  const base = { title: 'E', projectId: 'pm', createdAt: '2026-01-01' }; await no(put(BOB, ANA, 'deadlines', 'z1', { ...base, date: 'x', repeat: 'monthly' }), /illisible/); await no(put(BOB, ANA, 'deadlines', 'z2', { ...base, date: undefined }), /manque/); await no(put(BOB, ANA, 'deadlines', 'z3', { ...base, date: '0001-01-01' }), /illisible/); await put(BOB, ANA, 'deadlines', 'z4', { ...base, date: '2027-01-01' })
  await no(as(BOB, `update public.fiches set data = '{"projectId":"pm"}' where id = 'tm'`), /manque/); await no(put(BOB, ANA, 'tasks', 'z5', { ...base, path: `${ANA}/x/contrat.pdf` }), /Fichier/)
  await db.query('update public.profils set max_projets = 1 where id = $1', [BOB]); await no(as(BOB, `insert into public.fiches (proprio, coll, id, data) select '${BOB}', 'projects', 'lot' || g, '{"name":"x"}' from generate_series(1, 5) g`))
  await as(BOB, `insert into public.diffusion (id, proprio, json) values ('pm', '${BOB}', '{}')`); await as(ANA, `insert into public.diffusion (id, proprio, json) values ('pm', '${ANA}', '{"v":1}')`); assert.equal((await as(null, `select json from public.diffusion where proprio = '${ANA}'`)).length, 1)
  await db.query('update public.profils set actif = false where id = $1', [BOB]); assert.equal((await as(null, `select json from public.diffusion where proprio = '${BOB}'`)).length, 0); await db.query('update public.profils set actif = true where id = $1', [BOB])
})
test('adresse changée, relevés partagés', async () => {
  await db.query(`update auth.users set email = 'bob2@x.fr' where id = $1`, [BOB]); assert.equal((await db.query<any>('select email from public.profils where id = $1', [BOB])).rows[0].email, 'bob2@x.fr')
  await db.query(`update public.partages set rubriques = array['taches','site'] where projet = 'pm' and membre = $1`, [BOB]); await db.query(`insert into public.fiches (proprio, coll, id, data) values ($1, 'checks', 'pm', '{"id":"pm","ok":true}')`, [ANA]); assert.deepEqual(await seen(BOB, `coll = 'checks'`), ['checks/pm'])
})
