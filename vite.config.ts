import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** Demande tout de suite l'écran de connexion, la police et la base, au lieu de les découvrir l'un après l'autre */
const early = (api?: string): Plugin => ({ name: 'yak-early', enforce: 'post', transformIndexHtml: { order: 'post', handler(_, { bundle }) {
  if (!bundle) return
  const l = Object.values(bundle), login = l.find(x => x.type === 'chunk' && /^Login/.test(x.name)), font = l.find(x => /inter-latin-wght-normal.*woff2$/.test(x.fileName)), css = login?.type === 'chunk' ? login.imports.filter(f => !/index-/.test(f)) : []
  return [...(login ? [login.fileName, ...css] : []).map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: '/' + f }, injectTo: 'head' as const })), ...(font ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: '/' + font.fileName }, injectTo: 'head' as const }] : []), ...(api ? [{ tag: 'link', attrs: { rel: 'preconnect', href: api, crossorigin: true }, injectTo: 'head' as const }] : [])]
} } })

// Le mode « demo » produit une seule page HTML autonome, sans Firebase.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [early(process.env.VITE_SUPABASE_URL || loadEnv(mode, process.cwd()).VITE_SUPABASE_URL)])],
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
  build: { target: 'es2022', modulePreload: { polyfill: false } },
}))
