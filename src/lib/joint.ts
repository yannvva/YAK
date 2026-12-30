import type { MailFile } from '../types.ts'
/** Au-delà, la plupart des messageries refusent le message */
export const MAX_FILES = 15_000_000
export const weight = (l: Pick<MailFile, 'size'>[]) => l.reduce((n, f) => n + f.size, 0)
export const sizeText = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1000))} Ko`
/** Le texte annonce une pièce jointe */
export const saysJoined = (t: string) => /\b(ci[ -]joint\w*|en pi[eè]ces? jointes?|pi[eè]ces? jointes?|je (vous |te )?joins|attached)\b/i.test(t.split(/\n+Le .{5,80} a écrit/)[0])
