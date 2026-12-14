/* ARBEST - Comptes (pseudo + mot de passe, sans email), parties vérifiées et classement, via Supabase.
   Fichier à placer dans js/arbest-account.js, chargé après main.js et avant hub-plus.js. */
(function () {
  'use strict';

  var SB_URL = 'https://mhggkzpimxhatcgsrogc.supabase.co';        // URL de base uniquement (pas de /rest/v1)
  var SB_KEY = 'sb_publishable_L8MBq2_Khg9m944Oo7_MDA_BMqvF_1x';   // publishable key (publique)

  var TOKEN_KEY = 'arbest_token', PSEUDO_KEY = 'arbest_pseudo', POINTS_KEY = 'arbest_points';
  var PSEUDO_RE = /^[A-Za-z0-9_-]{3,16}$/;

  var state = { pseudo: null, points: 0 };
  var currentRun = null;   // identifiant de la partie en cours, fourni par le serveur au lancement

  try {
    state.pseudo = localStorage.getItem(PSEUDO_KEY);
    state.points = parseInt(localStorage.getItem(POINTS_KEY), 10) || 0;
  } catch (e) {}

  /* ---------- appels à la base (fonctions SQL) ---------- */
  function rpc(name, body) {
    return fetch(SB_URL + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.message || 'Erreur serveur');
        return d;
      });
    });
  }

  function token() { try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; } }

  function remember(res) {
    try {
      localStorage.setItem(TOKEN_KEY, res.token);
      localStorage.setItem(PSEUDO_KEY, res.pseudo);
      localStorage.setItem(POINTS_KEY, res.points);
    } catch (e) {}
    state.pseudo = res.pseudo;
    state.points = res.points;
    refreshButton();
    return res;
  }

  function forget() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(PSEUDO_KEY);
      localStorage.removeItem(POINTS_KEY);
    } catch (e) {}
    state.pseudo = null;
    state.points = 0;
    currentRun = null;
    refreshButton();
  }

  var Account = {
    register: function (pseudo, pass) {
      return rpc('register', { p_pseudo: pseudo, p_pass: pass }).then(remember);
    },
    login: function (pseudo, pass) {
      return rpc('login', { p_pseudo: pseudo, p_pass: pass }).then(remember);
    },
    logout: forget,

    // Appelé au lancement d'une partie : le serveur chronomètre le run
    startRun: function (gameId) {
      currentRun = null;
      var t = token();
      if (!t) return Promise.resolve(null);
      return rpc('start_run', { p_token: t, p_game: gameId })
        .then(function (res) { currentRun = res.run; return res; })
        .catch(function () { currentRun = null; });
    },

    // Appelé une fois à la fin de la partie
    submit: function (pts) {
      var t = token();
      if (!t || !currentRun) return Promise.resolve(null);
      var run = currentRun;
      currentRun = null;
      return rpc('submit_score', { p_token: t, p_run: run, p_pts: pts })
        .then(function (res) {
          state.points = res.points;
          try { localStorage.setItem(POINTS_KEY, res.points); } catch (e) {}
          refreshButton();
          return res;
        })
        .catch(function (e) {
          if (/session/i.test(e.message)) forget();   // jeton expiré : il faut se reconnecter
          throw e;
        });
    },

    // Récupère les 100 meilleurs joueurs depuis le RPC Supabase du classement.
    // Le nom et les arguments sont configurables dans classement.html.
    getLeaderboard: function (limit) {
      var safeLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 100));
      var rpcName = window.ARBEST_LEADERBOARD_RPC || 'get_leaderboard';
      var args = window.ARBEST_LEADERBOARD_ARGS;
      if (args === undefined || args === null) args = { p_limit: safeLimit };
      return rpc(rpcName, args);
    }
  };
  window.ArbestAccount = Account;

  /* ---------- fenêtre de connexion ---------- */
  var css =
    '#acc-modal{position:fixed;inset:0;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;z-index:9999;padding:1rem}' +
    '#acc-modal.open{display:flex}' +
    '.acc-card{position:relative;background:var(--panel-bg,#1d1943);color:var(--text-main,#f4efe3);border:1px solid var(--glass-border,rgba(255,255,255,.12));border-radius:18px;padding:1.4rem;width:min(380px,100%);max-height:85vh;overflow:auto;font-family:Figtree,sans-serif}' +
    '.acc-card h2{font-size:1.1rem;margin:0 0 .8rem}' +
    '.acc-card input{display:block;width:100%;box-sizing:border-box;margin:.35rem 0;padding:.7rem .9rem;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;font:inherit}' +
    '.acc-tabs{display:flex;gap:.4rem;margin-bottom:.8rem}.acc-tabs button{flex:1}' +
    '.acc-go{width:100%;margin-top:.6rem}' +
    '.acc-msg{min-height:1.2em;font-size:.85rem;margin-top:.5rem;color:#ff6b4a}' +
    '.acc-close{position:absolute;top:.6rem;right:.6rem}';

  var modal, body;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function buildModal() {
    var st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);

    modal = el('div');
    modal.id = 'acc-modal';
    var card = el('div', 'acc-card');
    body = el('div');
    var close = el('button', 'btn-neon sm acc-close', '✕');
    close.type = 'button';
    close.onclick = closeModal;
    card.appendChild(close);
    card.appendChild(body);
    modal.appendChild(card);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    document.body.appendChild(modal);
  }

  function closeModal() { modal.classList.remove('open'); }

  function openView(view) {
    body.textContent = '';
    if (state.pseudo) renderAccount();
    else renderAuth(view || 'login');
    modal.classList.add('open');
  }

  function renderAuth(mode) {
    var isReg = mode === 'register';
    body.appendChild(el('h2', null, isReg ? 'Créer un compte' : 'Connexion'));

    var tabs = el('div', 'acc-tabs');
    var b1 = el('button', 'btn-neon sm', 'Connexion');
    var b2 = el('button', 'btn-neon sm', 'Créer un compte');
    b1.type = b2.type = 'button';
    b1.onclick = function () { openView('login'); };
    b2.onclick = function () { openView('register'); };
    tabs.append(b1, b2);

    var pseudo = el('input');
    pseudo.placeholder = 'Pseudo (3 à 16 caractères)';
    pseudo.maxLength = 16;
    pseudo.autocomplete = 'username';

    var pass = el('input');
    pass.type = 'password';
    pass.placeholder = 'Mot de passe (6 caractères min)';
    pass.autocomplete = isReg ? 'new-password' : 'current-password';

    var msg = el('div', 'acc-msg');
    var go = el('button', 'btn-neon acc-go', isReg ? 'Créer mon compte' : 'Se connecter');
    go.type = 'button';

    go.onclick = function () {
      var p = pseudo.value.trim(), pw = pass.value;
      if (!PSEUDO_RE.test(p)) { msg.textContent = 'Pseudo : 3 à 16 lettres, chiffres, _ ou -'; return; }
      if (isReg && pw.length < 6) { msg.textContent = 'Mot de passe : 6 caractères minimum'; return; }
      go.disabled = true;
      msg.textContent = '...';
      var req = isReg ? Account.register(p, pw) : Account.login(p, pw);
      req.then(function () { openView(); })
         .catch(function (e) { msg.textContent = e.message; go.disabled = false; });
    };
    pass.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });

    body.append(tabs, pseudo, pass, go, msg);
  }

  function renderAccount() {
    body.appendChild(el('h2', null, 'Mon compte'));
    body.appendChild(el('p', null, 'Pseudo : ' + state.pseudo));
    body.appendChild(el('p', null, 'Points : ' + state.points));
    var out = el('button', 'btn-neon acc-go', 'Se déconnecter');
    out.type = 'button';
    out.onclick = function () { Account.logout(); closeModal(); };
    body.appendChild(out);
  }

  /* ---------- boutons dans l'en-tête ---------- */
  function refreshButton() {
    var b = document.getElementById('acc-btn');
    if (!b) return;
    b.textContent = state.pseudo ? (state.pseudo + ' · ' + state.points + ' pts') : 'Se connecter';
  }

  function addHeaderButtons() {
    var right = document.querySelector('.header-right');
    if (!right) return;
    var top = el('button', 'btn-neon sm', 'Classement');
    top.id = 'top-btn';
    top.type = 'button';
    top.onclick = function () { window.location.href = 'classement.html'; };
    var acc = el('button', 'btn-neon sm');
    acc.id = 'acc-btn';
    acc.type = 'button';
    acc.onclick = function () { openView(); };
    right.prepend(acc);
    right.prepend(top);
    refreshButton();
  }

  function init() {
    buildModal();
    addHeaderButtons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();