import type { Meta, Secret } from '../types.ts'

/*
 * Coffre chiffré dans le navigateur.
 * mot de passe maître --PBKDF2--> clé A ; clé A chiffre une clé B aléatoire ; clé B chiffre chaque fiche (AES-GCM 256).
 * Firebase ne reçoit que du texte chiffré. Mot de passe maître perdu = contenu perdu, sans recours.
 */
export type Clear = Record<string, string>
export const ITER = 600_000

const enc = new TextEncoder(), dec = new TextDecoder()
const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s) }
const raw = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n))

async function derive(master: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(master.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
async function wrap(master: string, dataKey: Uint8Array<ArrayBuffer>): Promise<Meta> {
  const salt = rnd(16), iv = rnd(12), k = await derive(master, salt, ITER)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('vault') }, k, dataKey)
  return { id: 'vault', salt: b64(salt), iter: ITER, iv: b64(iv), ct: b64(new Uint8Array(ct)) }
}
async function unwrap(master: string, m: Meta) {
  const k = await derive(master, raw(m.salt), m.iter)
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(m.iv), additionalData: enc.encode('vault') }, k, raw(m.ct)))
}
const toKey = (b: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['encrypt', 'decrypt'])

/** À quel coffre appartient une clé ouverte */
const KID = new WeakMap<CryptoKey, string | undefined>()
export const kidOf = (k: CryptoKey) => KID.get(k)
export async function createVault(master: string) { const k = rnd(32), kid = b64(rnd(9)), key = await toKey(k); KID.set(key, kid); return { meta: { ...await wrap(master, k), kid }, key } }
/** Rejette si le mot de passe maître est faux */
export const openVault = async (master: string, m: Meta) => { const key = await toKey(await unwrap(master, m)); KID.set(key, m.kid); return key }
export const changeMaster = async (old: string, next: string, m: Meta) => ({ ...await wrap(next, await unwrap(old, m)), ...(m.kid && { kid: m.kid }) })

export async function seal(key: CryptoKey, id: string, c: Clear) {
  const iv = rnd(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, key, enc.encode(JSON.stringify(c)))
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) }
}
export async function unseal(key: CryptoKey, s: Secret): Promise<Clear> {
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(s.iv), additionalData: enc.encode(s.id) }, key, raw(s.ct))))
}

const SETS = ['abcdefghijkmnpqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!#%+:=?@_-']
export function generate(len = 20) {
  const pick = (n: number) => { const max = 2 ** 32 - (2 ** 32 % n); let x: number; do x = crypto.getRandomValues(new Uint32Array(1))[0]; while (x >= max); return x % n }
  const all = SETS.join(''), out = SETS.map(s => s[pick(s.length)])
  while (out.length < len) out.push(all[pick(all.length)])
  for (let i = out.length - 1; i > 0; i--) { const j = pick(i + 1); [out[i], out[j]] = [out[j], out[i]] }
  return out.join('')
}

const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length } return o }
const u32 = (n: number) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n])
const str = (x: Uint8Array | string) => { const b = typeof x === 'string' ? enc.encode(x) : x; return cat(u32(b.length), b) }

/** Crée une paire Ed25519 au format OpenSSH, entièrement dans le navigateur */
export async function sshPair(comment: string) {
  const k = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)), seed = new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey)).slice(-32)
  const blob = cat(str('ssh-ed25519'), str(pub)), check = rnd(4)
  let priv = cat(check, check, str('ssh-ed25519'), str(pub), str(cat(seed, pub)), str(comment))
  for (let i = 1; priv.length % 8; i++) priv = cat(priv, new Uint8Array([i]))
  const file = cat(enc.encode('openssh-key-v1\0'), str('none'), str('none'), str(''), u32(1), str(blob), str(priv))
  return { publicKey: `ssh-ed25519 ${b64(blob)} ${comment}`, privateKey: `-----BEGIN OPENSSH PRIVATE KEY-----\n${b64(file).match(/.{1,70}/g)!.join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n` }
}

const PORT: Record<string, string> = { postgresql: '5432', mysql: '3306', mongodb: '27017', redis: '6379' }
/** Adresse de connexion à une base, identifiants encodés */
export function dbUrl(c: Clear) {
  if (!c.host) return ''
  const user = c.login || c.password ? `${encodeURIComponent(c.login ?? '')}${c.password ? ':' + encodeURIComponent(c.password) : ''}@` : ''
  return `${c.engine || 'postgresql'}://${user}${c.host}:${c.port || PORT[c.engine || 'postgresql'] || ''}${c.dbname ? '/' + encodeURIComponent(c.dbname) : ''}`
}
const safe = (s: string) => /^[\w.@:-]+$/.test(s) && !s.startsWith('-')
/** Commande ssh, vide si l'hôte ou l'utilisateur contient des caractères inattendus */
export const sshCommand = (c: Clear) => c.host && safe(c.host) && (!c.login || safe(c.login)) && (!c.port || /^\d+$/.test(c.port)) ? `ssh ${c.login ? c.login + '@' : ''}${c.host}${c.port && c.port !== '22' ? ' -p ' + c.port : ''}` : ''
