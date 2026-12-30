import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { createTransport } from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer/index.js'

const isPrivate = a => /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1?$|f[cd]|fe80|::ffff:)/i.test(a)
/** Refuse une adresse IP ou un nom qui mène à un réseau privé */
export async function checkHost(host) {
  if (typeof host !== 'string' || isIP(host) || !/^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(host)) throw new Error('Serveur mail non reconnu')
  const l = await lookup(host, { all: true }).catch(() => { throw new Error('Serveur mail introuvable') })
  if (l.some(x => isPrivate(x.address))) throw new Error('Serveur mail non autorisé')
}
const OPS = ['list', 'body', 'file', 'flag', 'move', 'folders', 'send', 'test', 'thread'], MAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/, str = (v, n) => typeof v === 'string' && v.length <= n
const people = s => String(s ?? '').split(/[,;]+/).map(x => x.trim()).filter(Boolean)
/** Contrôle une demande avant toute connexion ; renvoie un message clair si elle est incomplète */
export function checkCall(d) {
  if (!d || !OPS.includes(d.op)) return 'Demande non reconnue'
  if (![993, 143].includes(d.port) || !str(d.host, 253) || !str(d.user, 254) || !str(d.pass ?? '', 500) || d.access != null && (!str(d.access, 12_000) || /[\s\0]/.test(d.access)) || !d.user || !d.pass && !d.access) return 'Réglages de la boîte incomplets : serveur, port 993 ou 143, identifiant et mot de passe'
  if (['body', 'file', 'flag', 'move'].includes(d.op) && !(Number.isSafeInteger(d.uid) && d.uid > 0)) return 'Message non reconnu'
  if (d.folder != null && (!str(d.folder, 300) || /[\0\r\n]/.test(d.folder))) return 'Dossier non reconnu'
  if (d.op === 'thread' && !MAIL.test(d.who ?? '')) return 'Adresse non reconnue'
  if (d.query != null && !str(d.query, 200)) return 'Recherche trop longue'
  if (d.op === 'move' && !['archive', 'trash', 'junk'].includes(d.to)) return 'Destination non reconnue'
  if (d.op === 'send') {
    if (d.uid != null && !(Number.isSafeInteger(d.uid) && d.uid > 0)) return 'Message non reconnu'
    const m = d.mail
    if (!str(d.smtp, 253) || ![465, 587].includes(d.smtpPort)) return 'Ajoute le serveur d’envoi (SMTP, port 465 ou 587) dans les réglages de cette boîte'
    if (!m || !MAIL.test(m.from) || !str(m.subject, 500) || !str(m.text, 200_000) || /[\r\n]/.test(m.subject + (m.reply ?? ''))) return 'Message incomplet'
    const to = [...people(m.to), ...people(m.cc)]
    if (!people(m.to).length || to.length > 20 || to.some(x => !MAIL.test(x))) return 'Vérifie les adresses des destinataires'
    if (!m.text.trim()) return 'Le message est vide'
    if (m.files != null) { if (!Array.isArray(m.files) || m.files.length > 10 || m.files.some(f => !str(f?.name, 200) || !f.name.trim() || /[\0-\x1f\\/]/.test(f.name) || typeof f.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.data))) return 'Pièce jointe non reconnue'; if (m.files.reduce((n, f) => n + f.data.length, 0) > 20_200_000) return 'Pièces jointes trop lourdes : 15 Mo au plus' }
  }
}
/** Mot de passe, ou accès donné par Google et Microsoft */
const authIn = d => d.access ? { user: d.user, accessToken: d.access } : { user: d.user, pass: d.pass }, authOut = d => d.access ? { type: 'OAuth2', user: d.user, accessToken: d.access } : { user: d.smtpUser || d.user, pass: d.smtpPass || d.pass }
const no = e => new Error(e.authenticationFailed || e.code === 'EAUTH' ? 'Identifiant ou mot de passe refusé. Gmail, Yahoo et iCloud demandent un mot de passe d’application.' : 'Connexion au serveur mail impossible')
const USE = { '\\Inbox': 'inbox', '\\Sent': 'sent', '\\Drafts': 'drafts', '\\Trash': 'trash', '\\Junk': 'junk', '\\Archive': 'archive', '\\All': 'all' }
const ORDER = ['inbox', 'drafts', 'sent', 'archive', 'all', 'junk', 'trash']
const files = node => !!node && (node.disposition === 'attachment' || (node.childNodes ?? []).some(files))
const mailOf = (p, a) => p.reduce((o, x) => o ?? (x[a] || undefined), undefined)

/** Le message sans l'historique recopié dessous */
export const fresh = t => t.split(/^\s*(?:Le .{5,120}:\s*$|Le .{5,120}a écrit\s*:|On .{5,120}wrote:|-{2,}\s*(?:Message d.origine|Original Message)|De\s?: .+)/m)[0].split('\n').filter(l => !/^\s*>/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
async function send(d, extra) {
  const t = createTransport({ host: d.smtp, port: d.smtpPort, secure: d.smtpPort === 465, requireTLS: d.smtpPort !== 465, auth: authOut(d), connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 40000, disableFileAccess: true, disableUrlAccess: true, ...extra })
  const m = d.mail, msg = { from: typeof m.name === 'string' && m.name.trim() ? { name: m.name.replace(/[\r\n<>"]/g, ' ').trim().slice(0, 80), address: m.from } : m.from, to: people(m.to), cc: people(m.cc), subject: m.subject, text: m.text, ...(m.files?.length && { attachments: m.files.map(f => ({ filename: f.name, content: Buffer.from(f.data, 'base64') })) }), ...(m.reply && { inReplyTo: m.reply, references: [m.refs, m.reply].filter(Boolean).join(' ') }) }
  const raw = await new MailComposer(msg).compile().build(), id = /^message-id:\s*(<[^>]+>)/im.exec(raw.toString('utf8', 0, 4000))?.[1]
  try { await t.sendMail({ envelope: { from: m.from, to: [...msg.to, ...msg.cc] }, raw }) } catch (e) { throw e.code === 'EAUTH' ? no(e) : e.responseCode ? new Error(`Le serveur a refusé le message : ${String(e.response).slice(0, 160)}`) : new Error('Connexion au serveur d’envoi impossible') } finally { t.close() }
  return { raw, id }
}
/** Une action sur une boîte. Rien n'est gardé ici : le mot de passe arrive à chaque demande. */
export async function mailbox(d, options = {}, smtpOptions = {}) {
  const sent = d.op === 'send' ? await send(d, smtpOptions) : null
  const c = new ImapFlow({ host: d.host, port: d.port, secure: d.port === 993, ...(d.port !== 993 && { doSTARTTLS: true }), auth: authIn(d), logger: false, connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 40000, ...options })
  c.on('error', () => {})
  try { await c.connect() } catch (e) { if (d.access && (e.authenticationFailed || e.code === 'EAUTH')) throw new Error('Le compte refuse la lecture par IMAP. Vérifie que l’IMAP est permis dans les réglages de cette boîte, puis reconnecte-la.'); if (sent) return { ok: true, note: 'Message envoyé, mais sa copie n’a pas été rangée dans Envoyés.' }; throw no(e) }
  const find = async use => (await c.list()).find(f => USE[f.specialUse] === use)
  try {
    if (sent) {
      // Le message d'origine est marqué comme répondu, comme dans une messagerie classique
      if (d.uid) try { await c.mailboxOpen(d.folder || 'INBOX'); await c.messageFlagsAdd(String(d.uid), ['\\Answered'], { uid: true }) } catch { /* la réponse est partie : ce repère est secondaire */ }
      // Gmail range lui-même la copie ; ailleurs, on la dépose dans Envoyés
      if (/gmail|googlemail/i.test(d.host)) return { ok: true }
      const f = await find('sent').catch(() => null); if (!f) return { ok: true, note: 'Message envoyé. Aucun dossier Envoyés trouvé pour la copie.' }
      try { await c.append(f.path, sent.raw, ['\\Seen']); return { ok: true } } catch { return { ok: true, note: 'Message envoyé, mais sa copie n’a pas été rangée dans Envoyés.' } }
    }
    if (d.op === 'test') {
      const n = (await c.status('INBOX', { messages: true })).messages ?? 0; let note = `${n} message${n > 1 ? 's' : ''} dans la boîte de réception.`
      if (d.smtp) { const t = createTransport({ host: d.smtp, port: d.smtpPort, secure: d.smtpPort === 465, requireTLS: d.smtpPort !== 465, auth: authOut(d), connectionTimeout: 15000, ...smtpOptions }); try { await t.verify() } catch (e) { throw new Error(`La lecture marche, pas l’envoi : ${no(e).message}`) } finally { t.close() } note += ' L’envoi marche aussi.' }
      return { ok: true, note }
    }
    if (d.op === 'folders') {
      const l = (await c.list({ statusQuery: { unseen: true } })).filter(f => !f.flags?.has('\\Noselect')).map(f => ({ path: f.path, name: f.name, use: f.path.toUpperCase() === 'INBOX' ? 'inbox' : USE[f.specialUse], unread: f.status?.unseen ?? 0 }))
      const rank = f => f.use ? ORDER.indexOf(f.use) : 5.5
      return { folders: l.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, 80) }
    }
    // Tous les échanges avec une personne : reçus et envoyés, du plus ancien au plus récent
    if (d.op === 'thread') {
      const l = await c.list(), all = l.find(f => USE[f.specialUse] === 'all'), where = all ? [all] : [{ path: 'INBOX' }, ...['sent', 'archive'].flatMap(u => l.find(f => USE[f.specialUse] === u) ?? [])], got = []
      for (const f of where) try {
        await c.mailboxOpen(f.path, { readOnly: true }); const ids = (await c.search({ or: [{ from: d.who }, { to: d.who }] }, { uid: true }) || []).sort((a, b) => b - a).slice(0, 14)
        if (ids.length) for await (const m of c.fetch(ids.join(','), { uid: true, source: { maxLength: 400_000 }, internalDate: true }, { uid: true })) got.push(m)
      } catch { /* un dossier illisible n'empêche pas de lire les autres */ }
      const out = await Promise.all(got.map(async m => { const p = await simpleParser(m.source, { skipImageLinks: true, skipHtmlToText: false }), from = p.from?.value?.[0]?.address?.toLowerCase(); return { id: p.messageId ?? `${m.uid}`, at: new Date(m.internalDate ?? p.date ?? 0).toISOString(), mine: from !== d.who.toLowerCase(), subject: (p.subject ?? '').slice(0, 200), text: fresh(p.text ?? '').slice(0, 2500) } }))
      return { thread: [...new Map(out.map(x => [x.id, x])).values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-14).map(({ id, ...x }) => x) }
    }
    const write = d.op === 'flag' || d.op === 'move', box = await c.mailboxOpen(d.folder || 'INBOX', { readOnly: !write }), uid = String(d.uid)
    if (d.op === 'flag') { await (d.seen ? c.messageFlagsAdd(uid, ['\\Seen'], { uid: true }) : c.messageFlagsRemove(uid, ['\\Seen'], { uid: true })); return { ok: true } }
    if (d.op === 'move') {
      const f = await find(d.to) ?? (d.to === 'archive' ? await find('all') : null)
      if (!f || f.path === box.path) throw new Error(d.to === 'archive' ? 'Cette boîte n’a pas de dossier Archives' : f ? 'Ce message y est déjà' : d.to === 'junk' ? 'Cette boîte n’a pas de dossier Indésirables' : 'Cette boîte n’a pas de corbeille')
      if (!await c.messageMove(uid, f.path, { uid: true })) throw new Error('Le message n’a pas pu être déplacé'); return { ok: true }
    }
    if (d.op === 'body' || d.op === 'file') {
      const m = await c.fetchOne(uid, { source: { maxLength: 25_000_000 }, size: true }, { uid: true })
      if (!m) throw new Error('Message introuvable')
      const cut = (m.size ?? 0) > 25_000_000
      const p = await simpleParser(m.source, { skipImageLinks: true })
      if (d.op === 'file') { const a = p.attachments[d.index]; if (!a) throw new Error('Pièce jointe introuvable'); if (cut && d.index === p.attachments.length - 1) throw new Error('Ce message est trop lourd : ouvre cette pièce dans ta messagerie'); if (a.size > 6_000_000) throw new Error('Pièce jointe trop lourde : ouvre-la dans ta messagerie'); return { file: { name: a.filename ?? 'piece-jointe', type: a.contentType ?? 'application/octet-stream', data: a.content.toString('base64') } } }
      const list = v => (v ? [v].flat() : []).flatMap(x => x.value).filter(x => x.address)
      return { body: { text: (p.text ?? '').trim().slice(0, 60_000), html: typeof p.html === 'string' ? p.html.slice(0, 400_000) : undefined, from: list(p.from)[0]?.address, to: list(p.to).map(x => x.address).join(', '), reply: list(p.replyTo)[0]?.address ?? list(p.from)[0]?.address, id: p.messageId, refs: [p.references ?? []].flat().slice(-10).join(' ') || undefined, files: p.attachments.map(a => ({ name: a.filename ?? 'Pièce jointe', size: a.size, type: a.contentType })) } }
    }
    const unseen = await c.search({ seen: false }, { uid: true }), ids = (await c.search(d.query ? { or: [{ subject: d.query }, { from: d.query }, { body: d.query }] } : { all: true }, { uid: true }) || []).filter(u => !d.before || u < d.before).sort((a, b) => b - a), page = ids.slice(0, 40), list = []
    if (page.length) for await (const m of c.fetch(page.join(','), { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true, headers: ['list-unsubscribe', 'list-id', 'precedence', 'auto-submitted'] }, { uid: true })) {
      const e = m.envelope ?? {}, who = USE[box.specialUse] === 'sent' ? e.to ?? [] : e.from ?? []
      const h = String(m.headers ?? '').replace(/\r?\n[ \t]+/g, ' '), unsub = /^list-unsubscribe:.*?<(https:\/\/[^>\s]{4,1000})>/im.exec(h)?.[1]
      list.push({ bulk: /^list-(unsubscribe|id):|^precedence:\s*(bulk|list|junk)|^auto-submitted:\s*auto-(generated|replied)/im.test(h) || undefined, unsub, answered: m.flags.has('\\Answered') || undefined, star: m.flags.has('\\Flagged') || undefined, uid: m.uid, from: mailOf(who, 'name') || mailOf(who, 'address') || 'Inconnu', mail: mailOf(who, 'address'), subject: (e.subject ?? '').slice(0, 200), at: new Date(m.internalDate ?? e.date ?? 0).toISOString(), seen: m.flags.has('\\Seen'), files: files(m.bodyStructure) || undefined })
    }
    return { list: list.sort((a, b) => b.uid - a.uid), unread: unseen ? unseen.length : 0, more: ids.length > page.length }
  } finally { await c.logout().catch(() => c.close()) }
}
