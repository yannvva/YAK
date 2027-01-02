export type AuditItem = { id: string; g: 'securite' | 'google' | 'vitesse' | 'mail' | 'liens'; l: 'bad' | 'warn' | 'info' | 'ok'; t: string; d?: string; h?: string; /** pages concernées */ u?: string[]; /** depuis quand */ s?: string; /** apparu depuis moins d'une semaine */ n?: boolean }
export type Audit = { at: string; items: AuditItem[]; info: { kb: number; load: number; pages: number; by: string | null; server: string | null }; /** corrigé depuis moins d'une semaine */ fixed?: { id: string; t: string; at: string }[] }
export function evolve(was: Audit | undefined, a: Audit): Audit
export function suspects(a: Audit | undefined): string[]
export function audit(url: string, opt?: Record<string, unknown>): Promise<Audit>
export function readPage(html: string): { title: string; desc: string; robots: string; image: string; view: string; lang: string; canon: string; h1: number; words: number; links: string[]; mixed: string[] }
export function blocksAll(txt: string): boolean
