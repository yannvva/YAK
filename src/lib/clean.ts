/** Retire d'un texte ce qui ne doit jamais partir vers une IA ni rester dans une conversation : mots de passe, clés, cartes, IBAN, e-mails, téléphones. */
const luhn = (n: string) => { let s = 0; for (let i = 0; i < n.length; i++) { let x = +n[n.length - 1 - i]; if (i % 2) { x *= 2; if (x > 9) x -= 9 } s += x } return s % 10 === 0 }
export const redact = (t: string) => t
  .replace(/-----BEGIN [A-Z ]*KEY-----[\s\S]*?(-----END [A-Z ]*KEY-----|$)/g, '[clé masquée]')
  .replace(/\b(?:(?:sk|rk|pk|whsec|sb_secret|sbp|ghp|gho|ghs|glpat|xox[abpr]|npm|shpat)[_-][\w-]{8,}|sk-[\w-]{12,}|github_pat_\w{10,}|AKIA[A-Z0-9]{12,}|AIza[\w-]{20,}|eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]+)?)/g, '[clé masquée]')
  .replace(/\b(mdp|mots? de passe|password|passwd|pwd|passphrase|token|jeton d.acc[èe]s|secret|cl[ée] (?:api|secr[èe]te|priv[ée]e)|api[ _-]?key|code (?:pin|secret|de secours|d.acc[èe]s)|codes de secours|pin)(\s*(?:[:=]|est\b|c.est\b)\s*)(?!\[)(\S+(?:[ ]\S*\d\S*)?)/gi, '$1$2[masqué]')
  .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?\b/g, m => /\d{6,}/.test(m.replace(/\D/g, '')) && m.replace(/\s/g, '').length >= 15 ? '[IBAN masqué]' : m)
  .replace(/(?<![\w-])(?:\d[ -]?){12,18}\d(?![\w-])/g, m => { const n = m.replace(/\D/g, ''); return n.length >= 13 && n.length <= 19 && n.length !== 14 && luhn(n) ? '[carte masquée]' : m })
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail masqué]')
  .replace(/(?<![\d,.-])(?:\+33\s?|0033\s?|0)[1-9](?:[\s.-]?\d{2}){4}(?!\d)/g, '[téléphone masqué]')
/** Un texte venu d'ailleurs ne peut ni fermer ni ouvrir une balise de consigne */
export const inert = (t: string) => t.replace(/<(?=\/?[a-zA-Z_!])/g, '‹')
export const oneLine = (t: string, n = 160) => inert(t).replace(/[\r\n\t|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
