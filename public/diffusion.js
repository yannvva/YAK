/* YAK, diffusion. Remplit les éléments data-yak="cle" d'un site et affiche le bandeau du moment.
   Écrit uniquement du texte et des liens vérifiés : aucun code reçu n'est exécuté. */
(function () {
  var me = document.currentScript, base = me && me.dataset.base, id = me && me.dataset.projet
  if (!base || !id) return
  var KEY = 'yak-diffusion-' + id, data = null
  function link(it) { return it.type === 'email' ? 'mailto:' + it.value : it.type === 'tel' ? 'tel:' + it.value.replace(/[^+\d]/g, '') : it.url && /^https?:\/\//i.test(it.url) ? it.url : null }
  function fill(root) {
    if (!data) return
    ;(root.querySelectorAll ? [].slice.call(root.querySelectorAll('[data-yak]')) : []).concat(root.dataset && root.dataset.yak ? [root] : []).forEach(function (n) {
      var it = Object.prototype.hasOwnProperty.call(data.items, n.dataset.yak) && data.items[n.dataset.yak]
      if (!it || it.type === 'bandeau') return
      var h = link(it); if (n.tagName === 'A' && h) n.setAttribute('href', h)
      if (!(n.tagName === 'A' && it.type === 'lien' && n.textContent.trim()) && n.textContent !== it.value) n.textContent = it.value
    })
  }
  function banner() {
    var d = new Date(), now = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2), old = document.getElementById('yak-bandeau'); if (old) old.remove()
    Object.keys(data.items).some(function (k) {
      var it = data.items[k]; if (it.type !== 'bandeau' || it.from && it.from > now || it.to && it.to < now) return false
      var b = document.createElement(link(it) ? 'a' : 'div'); b.id = 'yak-bandeau'; b.setAttribute('role', 'status'); b.textContent = it.value; if (link(it)) b.href = link(it)
      b.style.cssText = 'display:block;padding:10px 16px;text-align:center;font:600 15px/1.4 system-ui,sans-serif;background:var(--yak-fond,#111);color:var(--yak-texte,#fff);text-decoration:none'; document.body.insertBefore(b, document.body.firstChild); return true
    })
  }
  function show(j) { try { var x = JSON.parse(j); if (x.v !== 1 || !x.items) return; data = x } catch (e) { return } fill(document); banner() }
  function start() {
    var kept; try { kept = JSON.parse(sessionStorage.getItem(KEY)) } catch (e) {}
    if (kept) show(kept.j)
    // Une page qui se construit après coup reçoit aussi les valeurs
    new MutationObserver(function (l) { l.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) fill(n) }) }) }).observe(document.body, { childList: true, subtree: true })
    if (kept && Date.now() - kept.at < 6e5) return
    var supa = /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/.test(base) && me.dataset.cle
    ;(supa ? fetch(base + '/rest/v1/diffusion?select=json&id=eq.' + encodeURIComponent(id) + (me.dataset.proprio ? '&proprio=eq.' + encodeURIComponent(me.dataset.proprio) : ''), { headers: { apikey: me.dataset.cle } }) : fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(base) + '/databases/(default)/documents/diffusion/' + encodeURIComponent(id))).then(function (r) { return r.ok ? r.json() : null }).then(function (d) { var j = supa ? d && d[0] && d[0].json : d && d.fields && d.fields.json && d.fields.json.stringValue; if (!j) return; try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), j: j })) } catch (e) {} show(j) }).catch(function () {})
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start)
})()
