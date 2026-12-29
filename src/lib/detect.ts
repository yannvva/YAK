/** Reconnaît une clé à sa forme, sans l'envoyer nulle part */
export type Guess = { to: 'github' | 'claude' | 'pagespeed' | 'stripe' | 'supabase' | 'drive' | 'netlify' | 'mail' | 'ias' | 'ia'; name: string; ia?: string } | { stop: string }
export function detect(raw: string): Guess | null {
  const k = raw.trim(); if (!k) return null
  if (/^(github_pat_|gh[a-z]_)\w+$/.test(k)) return { to: 'github', name: 'GitHub' }
  if (/^sk-ant-/.test(k)) return { to: 'claude', name: 'Claude' }
  if (/^rk_(live|test)_\w+/.test(k)) return { to: 'stripe', name: 'Stripe' }
  if (/^sk_(live|test)_/.test(k)) return { stop: 'C’est une clé Stripe à accès complet : elle peut déplacer de l’argent. Crée une clé en lecture seule, qui commence par rk_.' }
  if (/^pk_(live|test)_/.test(k)) return { stop: 'C’est la clé publique de Stripe : elle ne peut rien lire. Il faut une clé qui commence par rk_.' }
  if (/^sb_secret_/.test(k)) return { stop: 'C’est la clé secrète de Supabase : elle donne tous les droits. Prends la clé publique, sb_publishable_….' }
  if (/^sb_publishable_|^https:\/\/[a-z]{20}\.supabase\.co/.test(k)) return { to: 'supabase', name: 'Supabase' }
  if (/^GOCSPX-/.test(k)) return { stop: 'C’est le code secret de Google. YAK a besoin de l’identifiant client, qui finit par .apps.googleusercontent.com.' }
  if (/^\d+-\w+\.apps\.googleusercontent\.com$/.test(k)) return { to: 'drive', name: 'Google Drive' }
  if (/^AIza[\w-]{20,}$/.test(k)) return { to: 'ia', name: 'Gemini', ia: 'Gemini' }
  if (/^nfp_\w+/.test(k)) return { to: 'netlify', name: 'Netlify' }
  if (/^gsk_\w+/.test(k)) return { to: 'ia', name: 'Groq', ia: 'Groq' }
  if (/^sk-or-/.test(k)) return { to: 'ia', name: 'OpenRouter', ia: 'OpenRouter' }
  if (/^sk-(proj|svcacct)-/.test(k)) return { to: 'ia', name: 'OpenAI', ia: 'OpenAI' }
  if (/^sk-[0-9a-f]{32}$/.test(k)) return { to: 'ia', name: 'DeepSeek', ia: 'DeepSeek' }
  if (/^sk-/.test(k)) return { to: 'ias', name: 'une IA' }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k)) return { to: 'mail', name: 'ta boîte mail' }
  return { stop: 'Format non reconnu. Choisis le service dans la liste plus bas.' }
}
