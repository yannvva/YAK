export type Hist = { at: string; ok: boolean; ms: number | null; /** maintenance */ off?: boolean; /** lenteur de la connexion, pas du site */ net?: boolean }
export type Day = { d: string; n: number; ok: number; ms: number; /** heures testées, un bit par heure */ h?: number }
export type Incident = { id: string; kind: 'panne' | 'lent' | 'page'; at: string; end: string | null; why: string; n: number; url?: string }
export function record(old: { hist?: Hist[]; days?: Day[]; inc?: Incident[]; downSince?: string | null } | null | undefined, r: { net?: boolean; ok: boolean; ms?: number | null; error?: string | null; pages?: { url: string; ok: boolean; why?: string }[] }, at: string, opt?: { quiet?: boolean; day?: string; hour?: number }): { hist: Hist[]; days: Day[]; inc: Incident[]; downSince: string | null; opened: Incident[]; closed: Incident[] }
export function sameSlow(l: { c?: { hist?: Hist[] }; ms?: number | null }[]): boolean
export function notice(name: string, x: Incident): string
export function alertCall(url: string, text: string): { headers: Record<string, string>; body: string }
