/* Si YAK ne démarre pas (redémarrage, coupure, mise à jour), l'écran d'ouverture le dit et réessaie seul au lieu de rester bloqué. */
(function () {
  var n = 0, home = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), stuck = function () { return document.querySelector('#root > .splash:first-child') && !window.__yak }
  function say(t) { var p = document.querySelector('#root > .splash p'); if (p) p.textContent = t }
  function retry() {
    if (!stuck()) return
    n++; say(n < 4 ? 'YAK redémarre, un instant…' : home ? 'YAK est arrêté sur cet ordinateur. Double-clique sur ' + (/mac/i.test(navigator.userAgent) ? 'lancer-yak.command' : 'lancer-yak.cmd') + ', la page s’ouvrira toute seule.' : 'Connexion difficile. Je réessaie tout seul.')
    fetch(location.pathname, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; var k = 'yak-secours', t = Number(sessionStorage.getItem(k) || 0); if (Date.now() - t < 8000) return setTimeout(retry, 4000); sessionStorage.setItem(k, String(Date.now())); location.reload() }).catch(function () { setTimeout(retry, 2500) })
  }
  // Un fichier de démarrage manquant se voit tout de suite ; sinon on laisse douze secondes
  addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') setTimeout(retry, 900) }, true)
  setTimeout(retry, 12000)
  // Sur l'ordinateur : une nouvelle version recharge la page, sans couper une saisie en cours
  if (home) { var vu = ''; setInterval(function () { if (document.hidden) return; fetch('/__yak/etat', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null }).then(function (j) { if (!j || !j.version) return; if (!vu) { vu = j.version; return } var a = document.activeElement; if (j.version !== vu && !document.querySelector('dialog[open]') && !(a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) location.reload() }).catch(function () {}) }, 8000) }
})()
