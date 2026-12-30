const KEY = 'yvpro-theme', PAL = 'yak-palette'
type Pal = { name: string; sub: string; group: string; /** bouton en clair, bouton en sombre, seconde couleur */ c: [string, string, string] }
const pal = (group: string, l: Record<string, [string, string, string, string, string]>) => Object.fromEntries(Object.entries(l).map(([k, [name, sub, a, b, s]]) => [k, { name, sub, group, c: [a, b, s] } as Pal]))
/** Uniquement des couleurs : aucune image, aucun logo */
export const PALETTES: Record<string, Pal> = {
  ...pal('Classiques', {
    orange: ['Atelier', 'Orange YAK', '#D64200', '#D64200', '#F5A623'], mono: ['Noir et blanc', 'Neutre', '#1D1D1F', '#E8E8ED', '#8E8E93'], graphite: ['Graphite', 'Gris bleuté', '#46536A', '#8FA3C4', '#A9B8D0'],
    ocean: ['Océan', 'Bleu et lagon', '#0A63BF', '#2F8FF0', '#19C2C9'], foret: ['Forêt', 'Vert profond et mousse', '#1F6B45', '#3FA873', '#A8C256'], bordeaux: ['Bordeaux', 'Vin et cuivre', '#7E1F3A', '#C24A6B', '#D08A5B'] }),
  ...pal('Héros et méchants', {
    joker: ['Joker', 'Violet et vert acide', '#6B2FB3', '#9A5BEA', '#6CD13A'], armure: ['Iron Man', 'Rouge et or', '#A9141C', '#D3222B', '#F5B92E'], toile: ['Spider-Man', 'Rouge et bleu', '#CC1526', '#E02A3A', '#2A5BD7'],
    nuit: ['Batman', 'Noir et jaune', '#1C1D21', '#FFD21F', '#F2BE00'], emeraude: ['Hulk', 'Vert et violet', '#22792F', '#55BF4A', '#7A3FC0'], foudre: ['Superman', 'Bleu, rouge et jaune', '#1549B8', '#2F68E0', '#E3262E'],
    captain: ['Captain America', 'Marine et rouge', '#1D3F7A', '#3F6DBF', '#D8303A'], deadpool: ['Deadpool', 'Rouge et noir', '#A5101A', '#DB2430', '#2B2B2E'], wolverine: ['Wolverine', 'Jaune et bleu', '#1B4FA0', '#FFCB1F', '#F6B500'],
    panther: ['Black Panther', 'Violet et argent', '#3E2C73', '#8D73E6', '#B7BCCB'], harley: ['Harley Quinn', 'Rose et turquoise', '#C41E5C', '#F0508C', '#25B7D3'], venom: ['Venom', 'Noir et blanc os', '#17181B', '#E9ECE4', '#7B8794'],
    thanos: ['Thanos', 'Violet et or', '#5A3A8C', '#A07AD9', '#D9A528'] }),
  ...pal('Films et séries', {
    shrek: ['Shrek', 'Vert marais et terre', '#4C7311', '#9CC22C', '#8A5A2B'], matrix: ['Matrix', 'Vert terminal', '#0B6B2C', '#2BE36A', '#8FE8A8'], jedi: ['Jedi', 'Sabre bleu et sable', '#1668B5', '#4DB5FF', '#C9A878'], sith: ['Sith', 'Noir et sabre rouge', '#1B1B1E', '#FF3B3B', '#E01B1B'],
    dune: ['Dune', 'Épice et sable', '#A84E12', '#EE8A3C', '#D9B27A'], pandora: ['Avatar', 'Bleu et vert lumineux', '#0F5FA8', '#22B8E6', '#3EDC9B'], barbie: ['Barbie', 'Rose franc', '#C9146B', '#FF5FA8', '#FFB3D3'], minions: ['Minions', 'Jaune et jean', '#2C5C94', '#FFD93B', '#F4C300'],
    lion: ['Gryffondor', 'Rouge et or', '#7D1220', '#C23343', '#D9A32B'], serpent: ['Serpentard', 'Vert et argent', '#16573A', '#3BA274', '#AEB8BD'], casa: ['La Casa de Papel', 'Rouge combinaison', '#B51420', '#D92A36', '#C9B9A4'] }),
  ...pal('Manga et jeux', {
    dragon: ['Dragon Ball', 'Orange et bleu', '#C94A00', '#FF8A1F', '#1F5FC4'], ninja: ['Naruto', 'Orange et noir', '#C24E00', '#FF7F11', '#2B2B30'], paille: ['One Piece', 'Rouge et chapeau de paille', '#BF1E2A', '#E8434E', '#EBC15A'], pika: ['Pikachu', 'Jaune et rouge', '#7A5600', '#FFD633', '#E23B2E'],
    plombier: ['Mario', 'Rouge et salopette', '#C8161D', '#DD2A33', '#1F62C9'], triforce: ['Zelda', 'Vert et or', '#2B6B2E', '#5DBB5A', '#D7AE3A'], sonic: ['Sonic', 'Bleu et rouge', '#0F4FC4', '#3E83FF', '#E5282F'], tortues: ['Tortues Ninja', 'Vert et orange', '#2C7033', '#5FBE5A', '#F0801F'] }),
  ...pal('Doux', {
    rose: ['Rose poudré', 'Rose et lilas', '#B8286B', '#F07CAE', '#C9A5EA'], lavande: ['Lavande', 'Violet clair', '#6350BE', '#A596F2', '#9CC3F5'], menthe: ['Menthe', 'Vert d’eau', '#0B7670', '#3CC4BA', '#A5DB9A'], sable: ['Sable', 'Brun et lin', '#86572A', '#D3A06B', '#D8CDA8'], peche: ['Pêche', 'Corail et crème', '#B8452F', '#FF937A', '#FFCFA3'] }) }

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const hex = (c: number[]) => '#' + c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')
const lum = (h: string) => { const [r, g, b] = rgb(h).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b }
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05) }
/** Texte posé sur la couleur */
export const onColor = (c: string) => contrast(c, '#FFFFFF') >= 4.5 ? '#FFFFFF' : contrast(c, '#111114') >= 4.5 ? '#111114' : '#FFFFFF'
/** La même couleur, foncée ou éclaircie jusqu'à se lire sur le fond */
export function readable(c: string, on: string, min: number) { const to = lum(on) > .4 ? 0 : 255, a = rgb(c); for (let t = 0; t <= 1; t += .04) { const h = hex(a.map(x => x + (to - x) * t)); if (contrast(h, on) >= min) return h } return to ? '#FFFFFF' : '#000000' }
const grey = (h: string) => { const c = rgb(h); return Math.max(...c) - Math.min(...c) < 14 }
export function paletteVars(k: string): Record<string, string> { const [a, b, s] = PALETTES[k].c; return { '--L': a, '--Lon': onColor(a), '--Lt': readable(a, '#F2ECEA', 7.2), '--Lw': grey(a) && !grey(s) ? s : a, '--D': b, '--Don': onColor(b), '--Dt': readable(b, '#2A292C', 6), '--Dw': grey(b) && !grey(s) ? s : b, '--S': s } }

export const readTheme = () => { try { return localStorage.getItem(KEY) ?? 'auto' } catch { return 'auto' } }
export function applyTheme(t: string) {
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t
  try { localStorage.setItem(KEY, t) } catch { /* choix gardé pour cette visite seulement */ }
}
export const readPalette = () => { try { const p = localStorage.getItem(PAL) ?? ''; return p in PALETTES ? p : 'orange' } catch { return 'orange' } }
export function applyPalette(p: string) {
  const e = document.documentElement; e.dataset.palette = p; for (const [k, v] of Object.entries(paletteVars(p))) e.style.setProperty(k, v)
  try { localStorage.setItem(PAL, p) } catch { /* choix gardé pour cette visite seulement */ }
}

/** Fond uni : neutre, ou dans la couleur vive de la palette */
export const readFond = () => { try { return localStorage.getItem('yak-fond') === 'vif' ? 'vif' : 'neutre' } catch { return 'neutre' } }
export function applyFond(v: string) {
  if (v === 'vif') document.documentElement.dataset.fond = 'vif'; else delete document.documentElement.dataset.fond
  try { localStorage.setItem('yak-fond', v) } catch { /* choix gardé pour cette visite seulement */ }
}
