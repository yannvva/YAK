/** Accès Google par une fenêtre Google. L'identifiant client est public. */
const KEY = 'yak-google-id', ENV = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
export const isGoogleId = (s: string) => /^\d+-[\w]+\.apps\.googleusercontent\.com$/.test(s.trim())
export const googleId = () => { try { return ENV || localStorage.getItem(KEY) || undefined } catch { return ENV } }
export const setGoogleId = (s: string) => localStorage.setItem(KEY, s.trim())
type G = { accounts: { oauth2: { initTokenClient(o: object): { requestAccessToken(): void } } } }
let ready: Promise<void> | null = null
const load = () => ready ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok(); s.onerror = () => { ready = null; no(new Error('Google ne répond pas')) }; document.head.append(s) })
export async function googleToken(scopes: string[]): Promise<string> {
  const ID = googleId(); if (!ID) throw new Error('Colle d’abord ton identifiant Google, dans la page Google Drive')
  await load(); return new Promise((ok, no) => ((window as unknown as { google: G }).google).accounts.oauth2.initTokenClient({ client_id: ID, scope: scopes.join(' '), callback: (r: { access_token?: string; error?: string }) => r.access_token ? ok(r.access_token) : no(new Error('Google a refusé l’accès')), error_callback: (e: { type?: string }) => no(Object.assign(new Error('Fenêtre Google fermée'), { code: e.type === 'popup_closed' ? 'popup-closed' : e.type })) }).requestAccessToken())
}
