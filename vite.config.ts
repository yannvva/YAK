import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** Demande tout de suite l'écran de connexion, la police et la base, au lieu de les découvrir l'un après l'autre */
const early = (api?: string): Plugin => ({ name: 'yak-early', enforce: 'post', transformIndexHtml: { order: 'post', handler(_, { bundle }) {
  if (!bundle) return
  const l = Object.values(bundle), login = l.find(x => x.type === 'chunk' && /^Login/.test(x.name)), font = l.find(x => /inter-latin-wght-normal.*woff2$/.test(x.fileName)), css = login?.type === 'chunk' ? login.imports.filter(f => !/index-/.test(f)) : []
  return [...(login ? [login.fileName, ...css] : []).map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: '/' + f }, injectTo: 'head' as const })), ...(font ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: '/' + font.fileName }, injectTo: 'head' as const }] : []), ...(api ? [{ tag: 'link', attrs: { rel: 'preconnect', href: api, crossorigin: true }, injectTo: 'head' as const }] : [])]
} } })

/** Écran de secours : glissé dans la page en local, fichier à part en ligne où les scripts dans la page sont interdits */
const rescue = (): Plugin => ({ name: 'yak-secours', transformIndexHtml: { order: 'pre', handler: (_, x) => [{ tag: 'script', ...(x.server ? { children: readFileSync('public/secours.js', 'utf8') } : { attrs: { src: '/secours.js' } }), injectTo: 'head-prepend' as const }] },
  // Une mise à jour des fichiers recharge la page entière : jamais une moitié d'ancienne version et une moitié de nouvelle
  handleHotUpdate({ server, file }) { if (/[\\/]src[\\/]/.test(file)) { server.ws.send({ type: 'full-reload' }); return [] } } })
/** En local, le lanceur (mails, IA de l'ordinateur, projets) démarre avec YAK et se relie tout seul. Le code n'est donné qu'à la page de YAK. */
const launcher = (): Plugin => ({ name: 'yak-lanceur', apply: 'serve', async configureServer(s) {
  const { loadConfig, server, handler, stopAll } = await import('./lanceur/lanceur.mjs'), { homedir } = await import('node:os'), { join } = await import('node:path'), cfg = loadConfig(join(homedir(), '.yvpro-lanceur.json')), srv = server({ token: cfg.token, origins: cfg.origins ?? [], port: () => 4747 })
  // Après une mise à jour, l'ancien service tient encore le port quelques instants : on réessaie au lieu d'abandonner
  let shut = false, again: ReturnType<typeof setTimeout>; const listen = () => { if (!shut) srv.listen(4747, '127.0.0.1') }
  srv.on('error', () => { clearTimeout(again); again = setTimeout(listen, 3000) }); listen(); s.httpServer?.once('close', () => { shut = true; clearTimeout(again); stopAll(); srv.close() })
  const here = (q: { socket: { remoteAddress?: string } }) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(q.socket.remoteAddress ?? ''), run = handler({ token: cfg.token, origins: [], base: '/__yak/l', port: () => { const a = s.httpServer?.address(); return a && typeof a === 'object' ? a.port : 5173 } })
  s.middlewares.use('/__yak/lanceur', (q, r) => { const ok = q.method === 'GET' && q.headers['sec-fetch-site'] === 'same-origin' && here(q); r.statusCode = ok ? 200 : 403; r.setHeader('content-type', 'application/json'); r.setHeader('cache-control', 'no-store'); r.end(JSON.stringify(ok ? { token: cfg.token } : {})) })
  s.middlewares.use('/__yak/l', (q, r) => { if (!here(q)) { r.statusCode = 403; return r.end() } run(q, r) })
} })

/** Version prête : les réglages sont lus dans .env.local au démarrage, jamais écrits dans les fichiers livrés */
const later = (): Plugin => ({ name: 'yak-reglages', enforce: 'pre', transform(code, id) { if (/[\\/]src[\\/]/.test(id) && code.includes('import.meta.env')) return { code: code.replaceAll('import.meta.env', 'globalThis.__YAK'), map: null } } })

// Le mode « demo » produit une seule page HTML autonome.
// Dès que ta base est reliée dans .env.local, YAK ouvre toujours la vraie version sur cet ordinateur, même lancé en « demo ».
export default defineConfig(({ mode, command }) => { const env = loadEnv(mode, process.cwd()), demo = mode === 'demo' && (command === 'build' || !env.VITE_SUPABASE_URL); return {
  plugins: [react(), ...(mode === 'poste' ? [later(), rescue(), early()] : demo ? [viteSingleFile()] : [rescue(), launcher(), early(process.env.VITE_SUPABASE_URL || loadEnv(mode, process.cwd()).VITE_SUPABASE_URL)])],
  define: { __DEMO__: JSON.stringify(demo) },
  // Chargés à la demande : préparés dès le départ, sinon leur premier usage rechargerait la page
  optimizeDeps: { include: ['pdfjs-dist', 'tesseract.js', 'fflate', 'mediabunny'] }, server: { watch: { ignored: ['**/dist-demo/**', '**/dist/**'] } },
  build: { target: 'es2022', modulePreload: { polyfill: false }, ...(!demo && { rolldownOptions: { output: { codeSplitting: { groups: [
    // Une centaine d'icônes de quelques octets : un seul fichier au lieu d'autant de demandes
    { name: 'icones', test: /node_modules[\\/]lucide-react/ }, { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }, { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ }
  ] } } } }) },
} })
