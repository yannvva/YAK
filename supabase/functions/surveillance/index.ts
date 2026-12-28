// Surveillance des sites, toutes les 30 minutes. Appelée par la base (voir supabase/surveillance.sql).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { inspect } from './watch.js'
import { alertCall, notice } from './record.js'

Deno.serve(async (req: Request) => {
  const pass = Deno.env.get('YAK_CRON')
  if (!pass || req.headers.get('x-yak') !== pass) return new Response('Accès refusé', { status: 401 })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }), alert = Deno.env.get('ALERT_URL')
  const { data: users, error } = await db.from('profils').select('id,role').eq('actif', true); if (error) return new Response(error.message, { status: 500 })
  // Les sites vérifiés il y a le plus longtemps passent d'abord, tous comptes confondus, pendant 100 secondes au plus
  const end = Date.now() + 100_000, jobs: { u: any; p: any; old: any }[] = []; let n = 0
  for (const u of users) {
    const [{ data: ps }, { data: cs }] = await Promise.all([db.from('fiches').select('id,data').eq('proprio', u.id).eq('coll', 'projects').limit(200), db.from('fiches').select('id,data').eq('proprio', u.id).eq('coll', 'checks').limit(200)])
    for (const p of (ps ?? []).filter(p => p.data.url && p.data.status !== 'pause').slice(0, 50)) jobs.push({ u, p, old: cs?.find(c => c.id === p.id)?.data })
  }
  jobs.sort((a, b) => (a.old?.checkedAt ?? '').localeCompare(b.old?.checkedAt ?? ''))
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let j = jobs.shift(); j && Date.now() < end; j = jobs.shift()) try {
      const { u, p, old } = j, r = await inspect(p.data, old); if (!r) continue
      const w = await db.from('fiches').upsert({ proprio: u.id, coll: 'checks', id: p.id, data: { ...r.out, id: p.id } }); if (w.error) { console.warn(p.id, w.error.message); continue } n++
      // Les alertes du téléphone ne concernent que les sites du superadmin
      if (alert && u.role === 'superadmin') for (const x of [...r.opened, ...r.closed]) await fetch(alert, { method: 'POST', ...alertCall(alert, notice(p.data.name, x)) }).catch(() => {})
    } catch (e) { console.warn(j.p.id, (e as Error).message) }
  }))
  return Response.json({ sites: n })
})
