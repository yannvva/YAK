import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { defineString } from 'firebase-functions/params'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { checkCall, checkHost, mailbox } from './mail.js'
import { alertCall, notice } from './record.js'
import { inspect } from './watch.js'

initializeApp()
const OWNER = defineString('OWNER_EMAIL')
// Facultatif : adresse ntfy, Slack ou Discord prévenue à chaque incident
const ALERT = defineString('ALERT_URL', { default: '' })
const tell = async text => { const url = ALERT.value(); if (!url) return; try { await fetch(url, { method: 'POST', ...alertCall(url, text), signal: AbortSignal.timeout(8000) }) } catch (e) { console.warn('Alerte non envoyée', e.message) } }

/** Lecture et envoi pour une boîte mail. Le mot de passe vient du coffre à chaque appel ; rien n'est gardé ni écrit dans les journaux. */
export const boite = onCall({ region: 'europe-west1', maxInstances: 2, timeoutSeconds: 90, memory: '512MiB' }, async req => {
  const t = req.auth?.token
  if (!t?.email_verified || t.email?.toLowerCase() !== OWNER.value().toLowerCase()) throw new HttpsError('permission-denied', 'Accès réservé au propriétaire')
  const wrong = checkCall(req.data)
  if (wrong) throw new HttpsError('invalid-argument', wrong)
  try { await checkHost(req.data.host); if (req.data.smtp) await checkHost(req.data.smtp); return await mailbox(req.data) } catch (e) { throw new HttpsError('unavailable', e.message) }
})

export const surveillance = onSchedule({ schedule: 'every 30 minutes', region: 'europe-west1', timeZone: 'Europe/Paris', maxInstances: 1, timeoutSeconds: 300, memory: '256MiB' }, async () => {
  const db = getFirestore()
  const projects = (await db.collectionGroup('projects').get()).docs.filter(d => d.data().url && d.data().status !== 'pause')
  for (let i = 0; i < projects.length; i += 10) await Promise.all(projects.slice(i, i + 10).map(async p => {
    const ref = p.ref.parent.parent.collection('checks').doc(p.id), r = await inspect(p.data(), (await ref.get()).data())
    if (!r) return
    await ref.set(r.out)
    for (const x of [...r.opened, ...r.closed]) await tell(notice(p.data().name, x))
  }))
})
