const KEY = 'yvpro-theme', PAL = 'yak-palette'
/** Palettes : nom, famille, couleur des boutons, fond clair, fond sombre */
export const PALETTES: Record<string, { name: string; group: string; btn: string; light: string[]; dark: string[] }> = {
 "orange": {
  "name": "Atelier",
  "group": "Classiques",
  "btn": "#D64200",
  "light": [
   "#FFC9A0",
   "#BFD4F5",
   "#D9C8F2",
   "#FFD9BC"
  ],
  "dark": [
   "#5A2606",
   "#0E2040",
   "#26123A",
   "#3A1A08"
  ]
 },
 "mono": {
  "name": "Noir et blanc",
  "group": "Classiques",
  "btn": "#2B2B30",
  "light": [
   "#FFFFFF",
   "#E9E9EE",
   "#F7F7F9",
   "#E2E2E8"
  ],
  "dark": [
   "#17171A",
   "#0C0C0E",
   "#1D1D21",
   "#101013"
  ]
 },
 "graphite": {
  "name": "Graphite",
  "group": "Classiques",
  "btn": "#4A5568",
  "light": [
   "#D3DAE6",
   "#E6E9EF",
   "#C9D2E0",
   "#EEF0F4"
  ],
  "dark": [
   "#1C2430",
   "#11161E",
   "#242C3A",
   "#0E1218"
  ]
 },
 "ocean": {
  "name": "Océan",
  "group": "Classiques",
  "btn": "#0A63BF",
  "light": [
   "#A9D3FF",
   "#BDEBF0",
   "#C5D3FA",
   "#D6ECFF"
  ],
  "dark": [
   "#072A52",
   "#063A42",
   "#101F4D",
   "#04213D"
  ]
 },
 "joker": {
  "name": "Joker",
  "group": "Héros",
  "btn": "#6B2FB3",
  "light": [
   "#CDB4F6",
   "#B5ECB9",
   "#E0CCFA",
   "#CDF2AE"
  ],
  "dark": [
   "#341166",
   "#0C4420",
   "#43136F",
   "#134D1B"
  ]
 },
 "toile": {
  "name": "Rouge et bleu",
  "group": "Héros",
  "btn": "#C2182E",
  "light": [
   "#FFB3B8",
   "#AFC8FF",
   "#FFD0CC",
   "#BFD0FA"
  ],
  "dark": [
   "#5C0A17",
   "#0A2160",
   "#460914",
   "#0D1C4A"
  ]
 },
 "nuit": {
  "name": "Nuit et or",
  "group": "Héros",
  "btn": "#7F5D00",
  "light": [
   "#FFE394",
   "#D5D9E3",
   "#FFEFC2",
   "#C6CCDA"
  ],
  "dark": [
   "#3B2D00",
   "#12151D",
   "#2B2200",
   "#0B0D13"
  ]
 },
 "armure": {
  "name": "Rouge et or",
  "group": "Héros",
  "btn": "#A3201D",
  "light": [
   "#FFC0A8",
   "#FFE08F",
   "#FFD0BE",
   "#FFEBB5"
  ],
  "dark": [
   "#54100E",
   "#463300",
   "#3D0B0A",
   "#3A2600"
  ]
 },
 "emeraude": {
  "name": "Vert et violet",
  "group": "Héros",
  "btn": "#1B7836",
  "light": [
   "#B4EFBE",
   "#DACBF8",
   "#D2F5C2",
   "#E9DEFB"
  ],
  "dark": [
   "#0B4420",
   "#2C1454",
   "#0F3A16",
   "#210E42"
  ]
 },
 "foudre": {
  "name": "Éclair",
  "group": "Héros",
  "btn": "#2449C8",
  "light": [
   "#B9CBFF",
   "#FFE68A",
   "#CFDBFF",
   "#FFF0B8"
  ],
  "dark": [
   "#0E1F66",
   "#443600",
   "#122A7A",
   "#2E2500"
  ]
 },
 "rose": {
  "name": "Rose poudré",
  "group": "Doux",
  "btn": "#B8286B",
  "light": [
   "#FFC4DC",
   "#E6D0F8",
   "#FFD9E4",
   "#FBE0F0"
  ],
  "dark": [
   "#54102F",
   "#2C1240",
   "#430D27",
   "#350F2A"
  ]
 },
 "lavande": {
  "name": "Lavande",
  "group": "Doux",
  "btn": "#6350BE",
  "light": [
   "#D4CCFB",
   "#CBDDFB",
   "#E6DAFB",
   "#DDD9FC"
  ],
  "dark": [
   "#251C57",
   "#12264A",
   "#331C54",
   "#1C1744"
  ]
 },
 "menthe": {
  "name": "Menthe",
  "group": "Doux",
  "btn": "#0B7670",
  "light": [
   "#B1ECE3",
   "#CDE9C5",
   "#C3E7F2",
   "#D8F3EC"
  ],
  "dark": [
   "#06403C",
   "#143A16",
   "#06303F",
   "#0A332F"
  ]
 },
 "sable": {
  "name": "Sable",
  "group": "Doux",
  "btn": "#86572A",
  "light": [
   "#F0D9BD",
   "#E3DFC9",
   "#F5E3D0",
   "#E9D8C6"
  ],
  "dark": [
   "#3C2610",
   "#2B2816",
   "#45280F",
   "#2D1D0E"
  ]
 }
}
export const readTheme = () => { try { return localStorage.getItem(KEY) ?? 'auto' } catch { return 'auto' } }
export function applyTheme(t: string) {
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t
  try { localStorage.setItem(KEY, t) } catch { /* choix gardé pour cette visite seulement */ }
}
export const readPalette = () => { try { const p = localStorage.getItem(PAL) ?? ''; return p in PALETTES ? p : 'orange' } catch { return 'orange' } }
export function applyPalette(p: string) {
  if (p === 'orange') delete document.documentElement.dataset.palette; else document.documentElement.dataset.palette = p
  try { localStorage.setItem(PAL, p) } catch { /* choix gardé pour cette visite seulement */ }
}

/** Fond uni : neutre, ou dans la couleur vive de la palette */
export const readFond = () => { try { return localStorage.getItem('yak-fond') === 'vif' ? 'vif' : 'neutre' } catch { return 'neutre' } }
export function applyFond(v: string) {
  if (v === 'vif') document.documentElement.dataset.fond = 'vif'; else delete document.documentElement.dataset.fond
  try { localStorage.setItem('yak-fond', v) } catch { /* choix gardé pour cette visite seulement */ }
}
