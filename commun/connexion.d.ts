export type Cfg = { sa?: { type: string; project_id: string; client_email: string; private_key: string }; web?: { projectId: string; apiKey: string }; url?: string; key?: string; anon?: string; file?: string; user?: string; pass?: string; host?: string; port?: number; smtp?: string; smtpPort?: number }
export type Engine = 'firestore' | 'supabase' | 'postgres' | 'mysql' | 'sqlite' | 'mongodb' | 'stripe' | 'imap'
export type Entry = { kind: 'base' | 'mail' | 'stripe'; engine: Engine; ref: string; name: string; cfg: Cfg; from?: string; admin?: boolean; live?: boolean; host?: string }
export type Point = { l: 'bad' | 'warn' | 'info' | 'ok'; t: string; d?: string }
export type Look = { tables: { n: string; r: number; about?: boolean; open?: boolean; pub?: boolean; pii?: string[] }[]; ms: number; admin?: boolean; users?: number; last?: string; size?: number; tested?: boolean; lost?: string[]; conn?: [number, number]; slow?: number; dead?: string[]; broken?: string[]; integrity?: string; cert?: boolean }
export const ENGINE: Record<Engine, string>, SECRET: RegExp
export function envOf(t: string): Record<string, string>
export function fromEnv(e: Record<string, string>): Entry[]
export function webConfig(t: string): { projectId: string; apiKey: string } | null
export function readPaste(t: string): Entry[]
export function hintOf(t: string): string
export function supaAdmin(k: string): boolean
export function judge(r: Partial<Look>, now?: number): Point[]
