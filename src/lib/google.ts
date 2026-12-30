/** Accès Google. Relié une fois avec le lanceur : renouvelé tout seul. Sinon, une fenêtre Google à chaque visite. L'identifiant client est public. */
const KEY = 'yak-google-id', ENV = import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined, A = 'https://www.googleapis.com/auth/'
export const GOOGLE_SECRET = 'cx-google'
/** Tout ce que YAK sait utiliser, demandé en une seule fois */
export const GOOGLE_ALL = [A + 'drive', A + 'analytics.readonly', A + 'webmasters.readonly', A + 'business.manage']
/** Lire et envoyer depuis une boîte Gmail ou Google Workspace, demandé seulement pour cette boîte */
export const GOOGLE_MAIL = ['https://mail.google.com/']
/** API à activer, ouvertes sur une seule page Google */
export const GOOGLE_APIS = 'https://console.cloud.google.com/flows/enableapi?apiid=' + ['drive.googleapis.com', 'searchconsole.googleapis.com', 'analyticsdata.googleapis.com', 'analyticsadmin.googleapis.com', 'mybusinessaccountmanagement.googleapis.com', 'mybusinessbusinessinformation.googleapis.com', 'businessprofileperformance.googleapis.com', 'mybusiness.googleapis.com', 'gmail.googleapis.com'].join(',')
export const isGoogleId = (s: string) => /^\d+-[\w]+\.apps\.googleusercontent\.com$/.test(s.trim())
export const googleId = () => { try { return ENV || localStorage.getItem(KEY) || undefined } catch { return ENV } }
export const setGoogleId = (s: string) => { try { if (s) localStorage.setItem(KEY, s.trim()); else localStorage.removeItem(KEY) } catch { /* stockage indisponible */ } }
/** Fichier « client_secret….json » donné par Google, ou identifiant et code collés l'un après l'autre */
export function googleClient(raw: string): { id: string; secret?: string; desktop: boolean } | null {
  try { const j = JSON.parse(raw), x = j.installed ?? j.web; if (isGoogleId(x?.client_id ?? '')) return { id: x.client_id, secret: x.client_secret, desktop: !!j.installed } } catch { /* pas un fichier */ }
  const id = raw.match(/\d+-\w+\.apps\.googleusercontent\.com/)?.[0]; return id ? { id, secret: raw.match(/GOCSPX-[\w-]+/)?.[0], desktop: /GOCSPX-/.test(raw) } : null
}
/** Accès gardé dans le coffre : passe avant la fenêtre Google */
let keeper: (() => Promise<string | null>) | null = null
export const setKeeper = (f: typeof keeper) => { keeper = f }
type G = { accounts: { oauth2: { initTokenClient(o: object): { requestAccessToken(): void } } } }
let ready: Promise<void> | null = null
const load = () => ready ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok(); s.onerror = () => { ready = null; no(new Error('Google ne répond pas')) }; document.head.append(s) })
export async function googleToken(scopes: string[]): Promise<string> {
  const kept = await keeper?.(); if (kept) return kept
  const ID = googleId(); if (!ID) throw new Error('Relie d’abord ton compte Google, dans Connexions')
  await load(); return new Promise((ok, no) => ((window as unknown as { google: G }).google).accounts.oauth2.initTokenClient({ client_id: ID, scope: scopes.join(' '), callback: (r: { access_token?: string; error?: string }) => r.access_token ? ok(r.access_token) : no(new Error('Google a refusé l’accès')), error_callback: (e: { type?: string }) => no(Object.assign(new Error('Fenêtre Google fermée'), { code: e.type === 'popup_closed' ? 'popup-closed' : e.type })) }).requestAccessToken())
}
