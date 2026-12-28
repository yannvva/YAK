const KEY = 'yvpro-theme'
export const readTheme = () => { try { return localStorage.getItem(KEY) ?? 'auto' } catch { return 'auto' } }
export function applyTheme(t: string) {
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t
  try { localStorage.setItem(KEY, t) } catch { /* choix gardé pour cette visite seulement */ }
}
