import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { simpleParser } from 'mailparser'
import { browserPath, pdf } from '../lanceur/lanceur.mjs'
import { checkCall, mailbox } from '../commun/mail.js'
import { saysJoined, sizeText } from '../src/lib/joint.ts'
import { checkReply } from '../src/lib/reponse.ts'

const call = files => ({ op: 'send', host: 'imap.gmail.com', port: 993, user: 'a@b.fr', pass: 'x', smtp: 'smtp.gmail.com', smtpPort: 465, mail: { from: 'a@b.fr', to: 'c@d.fr', subject: 'Devis', text: 'Bonjour', files } })
test('pièces jointes : noms et poids contrôlés avant l’envoi', () => {
  assert.equal(checkCall(call([{ name: 'Devis D-2026-001.pdf', data: 'QUJD' }])), undefined); assert.equal(checkCall(call(undefined)), undefined)
  for (const f of [{ name: '../x.pdf', data: 'QUJD' }, { name: 'a\r\nBcc: z@z.fr', data: 'QUJD' }, { name: 'a.pdf', data: '<html>' }, { name: 'a.pdf', path: '/etc/passwd' }, null]) assert.match(checkCall(call([f])), /non reconnue/); assert.match(checkCall(call([{ name: 'a.zip', data: 'A'.repeat(20_300_000) }])), /lourdes/); assert.match(checkCall(call(Array(11).fill({ name: 'a', data: '' }))), /non reconnue/)
  assert.ok(saysJoined('Vous trouverez ci-joint le devis') && !saysJoined('Bonjour, à demain') && !saysJoined('Merci.\n\nLe 3 mars, Claire a écrit :\n> ci-joint')); assert.equal(sizeText(2_400_000), '2,4 Mo'); assert.equal(checkReply('Voici le devis ci-joint.', '', { files: 1 }).look.length, 0); assert.equal(checkReply('Voici le devis ci-joint.', '').look.length, 1)
})
test('pièces jointes : le fichier arrive entier, avec son nom accentué', async () => {
  let raw = '', body = false; const srv = createServer(c => { c.write('220 ok\r\n'); let b = ''; c.on('error', () => {}); c.on('data', d => { b += d; let i; while ((i = b.indexOf('\r\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 2); if (body) { if (l === '.') { body = false; c.write('250 fait\r\n') } else raw += l + '\r\n'; continue } if (/^EHLO/i.test(l)) c.write('250-x\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/i.test(l)) c.write('235 ok\r\n'); else if (/^DATA/i.test(l)) { body = true; c.write('354 vas-y\r\n') } else if (/^QUIT/i.test(l)) c.end('221 fin\r\n'); else c.write('250 ok\r\n') } }) })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const data = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 256)).toString('base64')
  try { await mailbox({ ...call([{ name: 'Devis école été.pdf', data }]), host: '127.0.0.1', port: 1 }, { secure: false, doSTARTTLS: false }, { host: '127.0.0.1', port: srv.address().port, secure: false, requireTLS: false, ignoreTLS: true }) } finally { srv.close() }
  const p = await simpleParser(raw); assert.equal(p.attachments.length, 1); assert.equal(p.attachments[0].filename, 'Devis école été.pdf'); assert.equal(p.attachments[0].contentType, 'application/pdf'); assert.equal(p.attachments[0].content.toString('base64'), data)
})
test('PDF : une vraie feuille, jamais de script ni d’adresse extérieure', { skip: !browserPath() && 'aucun navigateur' }, async () => {
  for (const x of [{ html: '<script>1</script>', css: '' }, { html: '<img src=x onerror=alert(1)>', css: '' }, { html: '<p>a</p>', css: 'p{background:url(https://x.fr)}' }, { html: '', css: '' }]) assert.throws(() => pdf(x))
  const { data } = await pdf({ title: 'Devis', html: '<h1>Devis D-1</h1>', css: 'h1{color:#111}' }); assert.equal(Buffer.from(data, 'base64').subarray(0, 5).toString(), '%PDF-')
})
