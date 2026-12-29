export function publicUrl(s: string): URL | null
export function inspect(p: { url: string; watch?: { url: string; text?: string }[]; maint?: string }, prev: any, now?: Date, wait?: number): Promise<{ out: any; opened: any[]; closed: any[] } | null>
