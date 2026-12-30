import type { Base } from '../types.ts'

/** Le fichier à poser sur un site pour que YAK lise sa base. Il ne sait faire que deux choses : compter les lignes, en montrer vingt. */
export type Tech = NonNullable<Base['tech']>
export type Kit = { name: string; sub: string; file: string; place: string; /** forme de l'adresse à coller */ looks: string; steps: { t: string; url?: string; copy?: string }[]; note?: string }
export const KITS: Record<Tech, Kit> = {
  supabase: { name: 'Supabase', sub: 'Une fonction dans ton projet', file: 'yak-liaison.ts', place: 'Supabase, Edge Functions', looks: 'https://xxxx.supabase.co/functions/v1/yak-liaison', steps: [
    { t: 'Ouvre les fonctions de ton projet Supabase.', url: 'https://supabase.com/dashboard/project/_/functions' }, { t: 'Choisis « Deploy a new function », puis « Via Editor ». Nomme-la yak-liaison.', copy: 'yak-liaison' }, { t: 'Efface l’exemple, colle le code de YAK, puis « Deploy function ».' }, { t: 'Dans les réglages de la fonction, coupe « Verify JWT » : c’est la clé YAK qui protège l’accès.' }, { t: 'Copie l’adresse de la fonction et colle-la ici.' }] },
  firebase: { name: 'Firebase', sub: 'Une fonction dans ton projet', file: 'index.js', place: 'le dossier functions de ton projet', looks: 'https://europe-west1-monprojet.cloudfunctions.net/yakLiaison', note: 'Google demande la formule Blaze (paiement à l’usage) pour les fonctions. Sans elle, relie Firebase avec ton compte Google.', steps: [
    { t: 'Dans le dossier de ton projet, ouvre un terminal. Si tu n’as pas encore de fonctions, prépare-les.', copy: 'npx firebase-tools init functions' }, { t: 'Ajoute le code de YAK à la fin du fichier functions/index.js.' }, { t: 'Mets-le en ligne.', copy: 'npx firebase-tools deploy --only functions:yakLiaison' }, { t: 'Colle ici l’adresse affichée à la fin (Function URL).' }] },
  node: { name: 'Netlify ou Vercel', sub: 'Site avec une base PostgreSQL', file: 'yak-liaison.mjs', place: 'netlify/functions/ ou api/', looks: 'https://monsite.fr/.netlify/functions/yak-liaison', steps: [
    { t: 'Mets le fichier dans netlify/functions/ (Netlify) ou api/ (Vercel).' }, { t: 'Ajoute le lecteur PostgreSQL au projet.', copy: 'npm install pg' }, { t: 'Vérifie que la variable DATABASE_URL existe chez ton hébergeur. Un utilisateur en lecture seule est encore mieux.' }, { t: 'Envoie sur GitHub : le site se remet en ligne tout seul.' }, { t: 'Colle ici l’adresse : /.netlify/functions/yak-liaison ou /api/yak-liaison après le nom de ton site.' }] },
  php: { name: 'WordPress, PrestaShop ou PHP', sub: 'Hébergement classique, base MySQL', file: 'yak-liaison.php', place: 'le dossier du site', looks: 'https://monsite.fr/yak-liaison.php', steps: [
    { t: 'Ouvre le gestionnaire de fichiers de ton hébergeur (IONOS, OVH, o2switch…).' }, { t: 'Dépose le fichier à la racine du site, à côté de wp-config.php ou du dossier app.' }, { t: 'WordPress et PrestaShop : rien d’autre à faire. Autre site : remplis les quatre lignes en haut du fichier.' }, { t: 'Vérifie l’adresse ci-dessous : le nom de ton site, puis /yak-liaison.php.' }] },
}
const HEAD = (c: string) => `${c} Liaison YAK : lecture seule. Généré par YAK, une clé par site.\n${c} Ce fichier ne contient que l'empreinte de la clé : le lire ne donne aucun accès.\n${c} Pour couper l'accès, supprime ce fichier ou change la clé dans YAK.\n`
/** Même contrôle partout en JavaScript */
const CHECK = `const SECRET = /pass|mdp|secret|token|jeton|hash|salt|otp|api_?key|private|iban|bic|card|carte_|cvv|stripe_/i
const FERMEE = /(^|_)(options|usermeta|sessions?|configuration|secrets?|vault|tokens?|api_keys|webservice_account|employee|coffre)$/i
const cache = l => l.map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, SECRET.test(k) ? null : v])))
const permis = async entete => { const cle = String(entete ?? '').replace(/^Bearer /, ''), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cle)))].map(x => x.toString(16).padStart(2, '0')).join(''); let d = 0; for (let i = 0; i < 64; i++) d |= h.charCodeAt(i) ^ EMPREINTE.charCodeAt(i); return d === 0 }
`
const WEB = `const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS', 'cache-control': 'no-store' }
const dire = (x, status = 200) => new Response(JSON.stringify({ yak: 1, ...x }, (k, v) => typeof v === 'bigint' ? Number(v) : v), { status, headers: { ...CORS, 'content-type': 'application/json' } })
async function repondre(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return dire({ erreur: 'Adresse réservée à YAK' }, 405)
  if (!await permis(req.headers.get('authorization'))) return dire({ erreur: 'Clé refusée' }, 401)
  try {
    const q = await req.json().catch(() => ({})), noms = await tables()
    if (q.op === 'lire' && FERMEE.test(q.table)) return dire({ erreur: 'Table protégée : YAK n’en montre que le nombre de lignes' }, 403)
    if (q.op === 'lire') return noms.includes(q.table) ? dire({ lignes: cache(await lire(q.table)) }) : dire({ erreur: 'Table inconnue' }, 400)
    return dire({ tables: await Promise.all(noms.slice(0, 200).map(async n => ({ n, r: await compter(n) }))) })
  } catch (e) { console.error(e); return dire({ erreur: 'La base ne répond pas' }, 500) }
}
`
export function kitCode(tech: Tech, print: string): string {
  if (!/^[0-9a-f]{64}$/.test(print)) throw new Error('Empreinte incorrecte')
  if (tech === 'supabase') return `// @ts-nocheck\n${HEAD('//')}const EMPREINTE = '${print}'
${CHECK}const cles = Deno.env.get('SUPABASE_SECRET_KEYS'), CLE = (cles && Object.values(JSON.parse(cles))[0]) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const base = async (chemin, o = {}) => { const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/' + chemin, { ...o, headers: { apikey: CLE, ...(CLE.startsWith('eyJ') && { authorization: 'Bearer ' + CLE }), ...o.headers } }); if (!r.ok) throw new Error(chemin + ' ' + r.status); return r }
const tables = async () => Object.keys((await (await base('', { headers: { accept: 'application/openapi+json' } })).json()).definitions ?? {}).sort()
const compter = async n => { const r = await base(encodeURIComponent(n) + '?select=*', { method: 'HEAD', headers: { prefer: 'count=exact', range: '0-0' } }); return Number(r.headers.get('content-range')?.split('/')[1]) || 0 }
const lire = async n => (await base(encodeURIComponent(n) + '?select=*&limit=20')).json()
${WEB}Deno.serve(repondre)
`
  if (tech === 'node') return `${HEAD('//')}import pg from 'pg'
const EMPREINTE = '${print}'
${CHECK}const adresse = process.env.YAK_DATABASE_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NETLIFY_DATABASE_URL
let bassin
const sql = async (q, v) => { bassin ??= new pg.Pool({ connectionString: adresse, max: 2, idleTimeoutMillis: 5000, statement_timeout: 15000, options: '-c default_transaction_read_only=on' }); return (await bassin.query(q, v)).rows }
const nom = n => '"' + n.replace(/"/g, '""') + '"'
const tables = async () => (await sql("select table_name as n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1")).map(x => x.n)
const compter = async n => Number((await sql('select count(*) as r from public.' + nom(n)))[0].r)
const lire = async n => sql('select * from public.' + nom(n) + ' limit 20')
${WEB}export default repondre
export const POST = repondre
export const OPTIONS = repondre
`
  if (tech === 'firebase') return `${HEAD('//')}const yakHttps = require('firebase-functions/v2/https'), yakApp = require('firebase-admin/app'), yakStore = require('firebase-admin/firestore')
exports.yakLiaison = (() => {
const EMPREINTE = '${print}'
${CHECK}const db = () => { if (!yakApp.getApps().length) yakApp.initializeApp(); return yakStore.getFirestore() }
const tables = async () => (await db().listCollections()).map(c => c.id).sort()
const compter = async n => (await db().collection(n).count().get()).data().count
const lire = async n => (await db().collection(n).limit(20).get()).docs.map(d => ({ id: d.id, ...d.data() }))
return yakHttps.onRequest({ region: 'europe-west1', cors: true, maxInstances: 2 }, async (req, res) => {
  const dire = (x, s = 200) => res.status(s).set('cache-control', 'no-store').json({ yak: 1, ...x })
  if (req.method !== 'POST') return dire({ erreur: 'Adresse réservée à YAK' }, 405)
  if (!await permis(req.get('authorization'))) return dire({ erreur: 'Clé refusée' }, 401)
  try {
    const q = req.body ?? {}, noms = await tables()
    if (q.op === 'lire' && FERMEE.test(q.table)) return dire({ erreur: 'Table protégée : YAK n’en montre que le nombre de lignes' }, 403)
    if (q.op === 'lire') return noms.includes(q.table) ? dire({ lignes: cache(await lire(q.table)) }) : dire({ erreur: 'Table inconnue' }, 400)
    return dire({ tables: await Promise.all(noms.slice(0, 200).map(async n => ({ n, r: await compter(n) }))) })
  } catch (e) { console.error(e); return dire({ erreur: 'La base ne répond pas' }, 500) }
}) })()
`
  return `<?php
${HEAD('//')}const YAK_EMPREINTE = '${print}';
// Site sans WordPress ni PrestaShop : remplis ces quatre lignes.
$serveur = ''; $base = ''; $utilisateur = ''; $motdepasse = '';

ini_set('display_errors', '0');
header('Access-Control-Allow-Origin: *'); header('Access-Control-Allow-Headers: authorization, content-type'); header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Content-Type: application/json'); header('Cache-Control: no-store');
function dire($x, $code = 200) { http_response_code($code); echo json_encode(['yak' => 1] + $x, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') dire(['erreur' => 'Adresse réservée à YAK'], 405);
// Certains hébergeurs cachent l'en-tête de connexion : on le cherche aux trois endroits connus
$entete = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
if (!$entete && function_exists('getallheaders')) foreach (getallheaders() as $k => $v) if (strtolower($k) === 'authorization') $entete = $v;
if (!hash_equals(YAK_EMPREINTE, hash('sha256', preg_replace('/^Bearer /', '', $entete)))) dire(['erreur' => 'Clé refusée'], 401);
if (!$base && is_file(__DIR__ . '/wp-config.php')) {
  // Lu comme un texte : WordPress n'est pas démarré
  $t = file_get_contents(__DIR__ . '/wp-config.php'); $lu = function ($k) use ($t) { return preg_match('/define\\(\\s*[\\'"]' . $k . '[\\'"]\\s*,\\s*([\\'"])(.*?)\\1\\s*\\)/', $t, $m) ? stripslashes($m[2]) : ''; };
  [$serveur, $base, $utilisateur, $motdepasse] = [$lu('DB_HOST'), $lu('DB_NAME'), $lu('DB_USER'), $lu('DB_PASSWORD')];
} elseif (!$base && is_file(__DIR__ . '/app/config/parameters.php')) {
  $p = (include __DIR__ . '/app/config/parameters.php')['parameters']; [$serveur, $base, $utilisateur, $motdepasse] = [$p['database_host'] . (!empty($p['database_port']) ? ':' . $p['database_port'] : ''), $p['database_name'], $p['database_user'], $p['database_password']];
}
if (!$base) dire(['erreur' => 'Remplis les quatre lignes en haut du fichier'], 500);
try {
  [$h, $port] = array_pad(explode(':', $serveur, 2), 2, ''); $ou = $port !== '' && !ctype_digit($port) ? "unix_socket=$port" : "host=$h" . ($port !== '' ? ";port=$port" : '');
  $db = new PDO("mysql:$ou;dbname=$base;charset=utf8mb4", $utilisateur, $motdepasse, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_TIMEOUT => 10]);
  $db->exec('START TRANSACTION READ ONLY');
  $q = json_decode(file_get_contents('php://input'), true) ?: []; $noms = $db->query('SHOW FULL TABLES WHERE Table_type = "BASE TABLE"')->fetchAll(PDO::FETCH_COLUMN, 0); $nom = function ($n) { return '\`' . str_replace('\`', '\`\`', $n) . '\`'; };
  if (($q['op'] ?? '') === 'lire') {
    if (preg_match('/(^|_)(options|usermeta|sessions?|configuration|secrets?|vault|tokens?|api_keys|webservice_account|employee|coffre)$/i', $q['table'] ?? '')) dire(['erreur' => 'Table protégée : YAK n’en montre que le nombre de lignes'], 403);
    if (!in_array($q['table'] ?? '', $noms, true)) dire(['erreur' => 'Table inconnue'], 400);
    $l = $db->query('SELECT * FROM ' . $nom($q['table']) . ' LIMIT 20')->fetchAll();
    foreach ($l as &$x) foreach ($x as $k => $v) if (preg_match('/pass|mdp|secret|token|jeton|hash|salt|otp|api_?key|private|iban|bic|card|carte_|cvv|stripe_/i', $k)) $x[$k] = null;
    dire(['lignes' => $l]);
  }
  $out = []; foreach (array_slice($noms, 0, 200) as $n) $out[] = ['n' => $n, 'r' => (int) $db->query('SELECT COUNT(*) FROM ' . $nom($n))->fetchColumn()];
  dire(['tables' => $out]);
} catch (Throwable $e) { error_log('YAK : ' . $e->getMessage()); dire(['erreur' => 'La base ne répond pas'], 500); }
`
}
