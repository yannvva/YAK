/** Identifiant public de ton application YAK chez Microsoft. Ce n'est pas un secret. */
const KEY = 'yak-microsoft-id'
export const isMsId = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s.trim())
export const msId = () => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }
export const setMsId = (s: string) => { try { localStorage.setItem(KEY, s.trim()) } catch { /* stockage indisponible */ } }
/** Adresses gérées par Microsoft, même sans chercher le domaine */
export const isMsMail = (domain: string) => /^(outlook|hotmail|live|msn)\./.test(domain)
