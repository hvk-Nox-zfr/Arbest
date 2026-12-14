/* ARBEST — classement Top 100 : données réelles Supabase, sans icônes emoji. */
(function () {
  'use strict';

  var tableBody = document.getElementById('rank-table-body');
  var podium = document.getElementById('rank-podium');
  var search = document.getElementById('rank-search');
  var count = document.getElementById('rank-count');
  var refresh = document.getElementById('rank-refresh');
  var message = document.getElementById('rank-message');
  var currentPlayerBox = document.getElementById('rank-current-player');
  var updated = document.getElementById('rank-updated');
  var players = [];
  var currentPseudo = '';
  var numberFormat = new Intl.NumberFormat('fr-FR');

  try { currentPseudo = (localStorage.getItem('arbest_pseudo') || '').trim().toLowerCase(); } catch (e) {}

  function asArray(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== 'object') return [];
    var possibilities = [payload.players, payload.leaderboard, payload.ranking, payload.data, payload.results];
    for (var i = 0; i < possibilities.length; i++) {
      if (Array.isArray(possibilities[i])) return possibilities[i];
    }
    return [];
  }

  function firstValue(obj, names) {
    for (var i = 0; i < names.length; i++) {
      if (obj[names[i]] !== undefined && obj[names[i]] !== null && obj[names[i]] !== '') return obj[names[i]];
    }
    return '';
  }

  function normalizePlayer(raw, index) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var nested = raw.player && typeof raw.player === 'object' ? raw.player : {};
    var pseudo = firstValue(raw, ['pseudo', 'username', 'player_name', 'display_name', 'nickname', 'name']);
    if (!pseudo) pseudo = firstValue(nested, ['pseudo', 'username', 'display_name', 'nickname', 'name']);
    var score = firstValue(raw, ['points', 'total_points', 'total_score', 'score', 'total', 'points_total']);
    if (score === '') score = firstValue(nested, ['points', 'total_points', 'total_score', 'score']);
    var avatar = firstValue(raw, ['avatar_url', 'photo_url', 'image_url', 'avatar', 'picture']);
    if (!avatar) avatar = firstValue(nested, ['avatar_url', 'photo_url', 'image_url', 'avatar', 'picture']);
    var parsedScore = Number(score);
    if (!Number.isFinite(parsedScore)) parsedScore = 0;
    return {
      pseudo: String(pseudo || ('Joueur ' + (index + 1))),
      points: Math.max(0, Math.floor(parsedScore)),
      avatar: safeImageUrl(avatar)
    };
  }

  function safeImageUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      var url = new URL(value, window.location.href);
      return (url.protocol === 'https:' || url.protocol === 'http:') ? url.href : '';
    } catch (e) { return ''; }
  }

  function initial(name) {
    var value = String(name || '?').trim();
    return value ? value.charAt(0).toUpperCase() : '?';
  }

  function createAvatar(player, className) {
    var avatar = document.createElement('span');
    avatar.className = className;
    if (player.avatar) {
      var img = document.createElement('img');
      img.src = player.avatar;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = function () { avatar.textContent = initial(player.pseudo); };
      avatar.appendChild(img);
    } else {
      avatar.textContent = initial(player.pseudo);
    }
    return avatar;
  }

  function formatPoints(points) { return numberFormat.format(points); }

  function makeRankSeal(place, large) {
    var seal = document.createElement('div');
    seal.className = 'rank-medal rank-medal--' + place + (large ? ' rank-medal--large' : '');
    seal.setAttribute('aria-label', 'Place ' + place);
    var number = document.createElement('span');
    number.textContent = String(place).padStart(2, '0');
    seal.appendChild(number);
    return seal;
  }

  function createPodiumCard(player, place) {
    var names = { 1: 'first', 2: 'second', 3: 'third' };
    var card = document.createElement('article');
    card.className = 'rank-podium-card rank-podium-card--' + names[place];
    if (!player) {
      card.classList.add('rank-podium-empty');
      card.appendChild(makeRankSeal(place, place === 1));
      var empty = document.createElement('div');
      empty.className = 'rank-podium-name';
      empty.textContent = 'En attente d’un joueur';
      card.appendChild(empty);
      var stepEmpty = document.createElement('div');
      stepEmpty.className = 'rank-podium-step';
      stepEmpty.textContent = String(place).padStart(2, '0');
      card.appendChild(stepEmpty);
      return card;
    }

    card.appendChild(makeRankSeal(place, place === 1));
    card.appendChild(createAvatar(player, 'rank-podium-avatar'));
    var name = document.createElement('div');
    name.className = 'rank-podium-name';
    name.textContent = player.pseudo;
    name.title = player.pseudo;
    card.appendChild(name);
    var score = document.createElement('div');
    score.className = 'rank-podium-score';
    score.textContent = formatPoints(player.points) + ' pts';
    card.appendChild(score);
    var step = document.createElement('div');
    step.className = 'rank-podium-step';
    step.textContent = String(place).padStart(2, '0');
    card.appendChild(step);
    return card;
  }

  function renderPodium() {
    podium.textContent = '';
    podium.appendChild(createPodiumCard(players[1], 2));
    podium.appendChild(createPodiumCard(players[0], 1));
    podium.appendChild(createPodiumCard(players[2], 3));
  }

  function renderRows() {
    var query = (search.value || '').trim().toLowerCase();
    var visible = players.map(function (player, index) { return { player: player, rank: index + 1 }; })
      .filter(function (entry) { return !query || entry.player.pseudo.toLowerCase().includes(query); });

    tableBody.textContent = '';
    if (!visible.length) {
      var emptyRow = document.createElement('tr');
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = 4;
      emptyCell.className = 'rank-loading-row';
      emptyCell.textContent = query ? 'Aucun joueur ne correspond à cette recherche.' : 'Aucun joueur classé pour le moment.';
      emptyRow.appendChild(emptyCell);
      tableBody.appendChild(emptyRow);
    } else {
      visible.forEach(function (entry) {
        var player = entry.player;
        var row = document.createElement('tr');
        if (entry.rank === 1) row.classList.add('is-first');
        if (entry.rank === 2) row.classList.add('is-second');
        if (entry.rank === 3) row.classList.add('is-third');
        if (currentPseudo && player.pseudo.toLowerCase() === currentPseudo) row.classList.add('is-current');

        var rankCell = document.createElement('td');
        rankCell.className = 'rank-number';
        if (entry.rank <= 3) rankCell.appendChild(makeRankSeal(entry.rank, false));
        else rankCell.textContent = String(entry.rank).padStart(2, '0');

        var playerCell = document.createElement('td');
        var playerWrap = document.createElement('div');
        playerWrap.className = 'rank-player-cell';
        playerWrap.appendChild(createAvatar(player, 'rank-avatar'));
        var playerName = document.createElement('span');
        playerName.className = 'rank-player-name';
        playerName.textContent = player.pseudo;
        playerName.title = player.pseudo;
        playerWrap.appendChild(playerName);
        playerCell.appendChild(playerWrap);

        var pointsCell = document.createElement('td');
        pointsCell.className = 'rank-points';
        pointsCell.textContent = formatPoints(player.points);

        var statusCell = document.createElement('td');
        statusCell.className = 'rank-status';
        var status = document.createElement('span');
        status.className = 'rank-status-pill';
        status.textContent = entry.rank === 1 ? 'CHAMPION' : (entry.rank <= 3 ? 'PODIUM' : 'TOP 100');
        statusCell.appendChild(status);

        row.append(rankCell, playerCell, pointsCell, statusCell);
        tableBody.appendChild(row);
      });
    }
    count.textContent = visible.length + ' joueur' + (visible.length > 1 ? 's' : '') + (query ? ' trouvé' + (visible.length > 1 ? 's' : '') : ' classé' + (visible.length > 1 ? 's' : ''));
  }

  function renderCurrentPlayer() {
    if (!currentPseudo) {
      currentPlayerBox.hidden = true;
      return;
    }
    var index = players.findIndex(function (player) { return player.pseudo.toLowerCase() === currentPseudo; });
    currentPlayerBox.hidden = false;
    currentPlayerBox.textContent = '';
    var strong = document.createElement('strong');
    strong.textContent = 'TON CLASSEMENT';
    currentPlayerBox.appendChild(strong);
    currentPlayerBox.appendChild(document.createTextNode(index >= 0 ? ' — Tu es actuellement ' + (index + 1) + 'e avec ' + formatPoints(players[index].points) + ' points.' : ' — Ton pseudo n’apparaît pas encore dans les 100 premiers.'));
  }

  function showMessage(text) {
    message.hidden = !text;
    message.textContent = text || '';
  }

  function setLoading(isLoading) {
    refresh.disabled = isLoading;
    refresh.classList.toggle('is-loading', isLoading);
    refresh.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    if (isLoading) {
      count.textContent = 'Mise à jour…';
      showMessage('');
    }
  }

  function loadLeaderboard() {
    if (!window.ArbestAccount || typeof window.ArbestAccount.getLeaderboard !== 'function') {
      showMessage('Le module de classement n’est pas chargé. Vérifie que js/arbest-account.js est bien installé.');
      return;
    }
    setLoading(true);
    window.ArbestAccount.getLeaderboard(100).then(function (payload) {
      var list = asArray(payload);
      players = list.map(normalizePlayer).sort(function (a, b) { return b.points - a.points; }).slice(0, 100);
      renderPodium();
      renderRows();
      renderCurrentPlayer();
      showMessage('');
      updated.textContent = 'MIS À JOUR À ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      if (!list.length) {
        showMessage('La fonction Supabase a répondu, mais aucune liste de joueurs n’a été trouvée. Elle doit renvoyer un tableau contenant au minimum « pseudo » et « points ».');
      }
    }).catch(function (error) {
      players = [];
      renderPodium();
      renderRows();
      renderCurrentPlayer();
      showMessage('Impossible de récupérer les scores. La page appelle le RPC Supabase « ' + (window.ARBEST_LEADERBOARD_RPC || 'get_leaderboard') + ' ». Vérifie son nom, ses paramètres et les autorisations de lecture.' + (error && error.message ? ' Détail : ' + error.message : ''));
      count.textContent = 'Classement indisponible';
      console.warn('Arbest leaderboard:', error);
    }).finally(function () {
      setLoading(false);
    });
  }

  search.addEventListener('input', renderRows);
  refresh.addEventListener('click', loadLeaderboard);
  loadLeaderboard();
})();
