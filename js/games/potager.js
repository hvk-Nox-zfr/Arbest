/* ============================================================
   POTAGER VS MOMIES — défense de jardin néon (canvas 2D)
   Fichier : js/games/potager.js   |   Fonction : startPotagerGame()

   Principe : des momies, squelettes, vampires et golems arrivent
   par la droite sur 5 allées. Plante des légumes-guerriers pour
   les arrêter, ramasse les lumières tombées du ciel pour payer
   tes plantes. Si un monstre atteint ta maison, la pelle-
   bulldozer de l'allée part une fois... puis c'est perdu !

   Utilise : #game-canvas, #current-score, playSound,
             triggerGameOver, updateHighScore, currentGameLoop
   ============================================================ */
function startPotagerGame() {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const W = 960, H = 640;                 // même ratio 3:2 que les autres jeux (plus net)
  canvas.width = W;
  canvas.height = H;
  const mainCtx = canvas.getContext('2d');
  let ctx = mainCtx;

  const prevTouch = canvas.style.touchAction;
  const prevCursor = canvas.style.cursor;
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'default';

  let running = true;

  // ============================================================
  // CONSTANTES
  // ============================================================
  const COLS = 9, ROWS = 5, CW = 96, CH = 100, GX = 60, GY = 104;
  const LAWN_BOTTOM = GY + ROWS * CH;      // 604
  const BAR_H = 96;
  const TAU = Math.PI * 2;
  const JUMP_T = 0.75;
  const FONT = "'Fredoka One', 'Baloo 2', 'Chalkboard SE', 'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";
  const ORB_TARGET = { x: 46, y: 48 };

  const PLANT_KEYS = ['lumi', 'cactus', 'citrouille', 'radis', 'piment', 'myrtille', 'dionee', 'brocoli'];
  const PLANTS = {
    lumi:       { name: 'Lumi-Fleur',       cost: 50,  cd: 5,  hp: 300,  start: 0,  tip: 'Produit de la lumière' },
    cactus:     { name: 'Cactus Tireur',    cost: 100, cd: 5,  hp: 300,  start: 0,  tip: 'Tire des épines sur la ligne' },
    citrouille: { name: 'Citrouille Garde', cost: 50,  cd: 18, hp: 4000, start: 0,  tip: 'Mur très résistant' },
    radis:      { name: 'Radis Mine',       cost: 25,  cd: 15, hp: 300,  start: 6,  tip: 'Explose au contact (armé après 8 s)' },
    piment:     { name: 'Piment Bombe',     cost: 150, cd: 25, hp: 300,  start: 10, tip: 'Explosion immédiate en zone' },
    myrtille:   { name: 'Myrtille Glacée',  cost: 175, cd: 7,  hp: 300,  start: 5,  tip: 'Tire du givre qui ralentit' },
    dionee:     { name: 'Dionée Gloutonne', cost: 150, cd: 7,  hp: 300,  start: 8,  tip: 'Avale un monstre tout cru' },
    brocoli:    { name: 'Brocoli Double',   cost: 200, cd: 7,  hp: 300,  start: 8,  tip: 'Tire deux épines à la fois' }
  };

  const ZTYPES = {
    momie:     { name: 'Momie',            hp: 200,  armor: 0,   speed: 0.20, dps: 100, score: 10,  coin: 4,  mouth: 24, scale: 1 },
    casque:    { name: 'Squelette casqué', hp: 200,  armor: 360, speed: 0.20, dps: 100, score: 20,  coin: 8,  mouth: 24, scale: 1 },
    chevalier: { name: 'Chevalier maudit', hp: 200,  armor: 900, speed: 0.19, dps: 100, score: 40,  coin: 16, mouth: 24, scale: 1 },
    vampire:   { name: 'Vampire',          hp: 300,  armor: 0,   speed: 0.40, dps: 100, score: 30,  coin: 10, mouth: 24, scale: 1, jumper: true },
    golem:     { name: 'Golem de pierre',  hp: 1500, armor: 0,   speed: 0.20, dps: 320, score: 120, coin: 50, mouth: 34, scale: 1.4 }
  };


  // ============================================================
  // SAUVEGARDE, PIÈCES ET AMÉLIORATIONS (atelier)
  // ============================================================
  const SAVE_KEY = 'potager_save_v1';
  const UP_MAX = 5;
  let save = { coins: 0, up: {}, best: 1 };
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw && typeof raw === 'object') save = Object.assign(save, raw);
  } catch (e) {}
  if (!save.up || typeof save.up !== 'object') save.up = {};
  save.coins = Math.max(0, save.coins | 0);
  save.best = Math.max(1, save.best | 0);
  function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  const upLv = (key, id) => Math.min(UP_MAX, save.up[key + '.' + id] | 0);

  const UPGRADES = {
    lumi: [
      { id: 'rate', name: 'Floraison rapide', base: 40, desc: l => 'Une lumière toutes les ' + (15 * (1 - 0.08 * l)).toFixed(1) + ' s' },
      { id: 'gold', name: 'Pétales d\'or', base: 50, desc: l => 'Chaque lumière vaut ' + (25 + 5 * l) },
      { id: 'hp', name: 'Tige renforcée', base: 30, desc: l => 'Résistance +' + (l * 25) + ' %' }
    ],
    cactus: [
      { id: 'dmg', name: 'Épines acérées', base: 40, desc: l => 'Dégâts +' + (l * 18) + ' %' },
      { id: 'rate', name: 'Tir nerveux', base: 50, desc: l => 'Un tir toutes les ' + (1.45 * (1 - 0.07 * l)).toFixed(2) + ' s' },
      { id: 'hp', name: 'Peau épaisse', base: 30, desc: l => 'Résistance +' + (l * 25) + ' %' }
    ],
    citrouille: [
      { id: 'hp', name: 'Chair dure', base: 40, desc: l => 'Résistance +' + (l * 30) + ' %' },
      { id: 'thorns', name: 'Épines de citrouille', base: 60, desc: l => l ? 'Blesse l\'attaquant : ' + (l * 14) + ' dégâts/s' : 'Aucune épine' },
      { id: 'cd', name: 'Repousse rapide', base: 35, desc: l => 'Recharge −' + (l * 8) + ' %' }
    ],
    radis: [
      { id: 'power', name: 'Charge explosive', base: 40, desc: l => 'Zone d\'explosion +' + (l * 8) + ' %' },
      { id: 'arm', name: 'Armement express', base: 45, desc: l => 'Armé en ' + (8 - l) + ' s' },
      { id: 'cd', name: 'Repousse rapide', base: 35, desc: l => 'Recharge −' + (l * 8) + ' %' }
    ],
    piment: [
      { id: 'power', name: 'Piment extra fort', base: 50, desc: l => 'Zone d\'explosion +' + (l * 10) + ' %' },
      { id: 'cost', name: 'Culture bio', base: 60, desc: l => 'Coût : ' + (150 - 10 * l) + ' lumières' },
      { id: 'cd', name: 'Repousse rapide', base: 40, desc: l => 'Recharge −' + (l * 8) + ' %' }
    ],
    myrtille: [
      { id: 'dmg', name: 'Givre piquant', base: 50, desc: l => 'Dégâts +' + (l * 18) + ' %' },
      { id: 'frost', name: 'Gel profond', base: 60, desc: l => 'Ralentit à ' + Math.round((0.5 - 0.06 * l) * 100) + ' % pendant ' + (5 + l) + ' s' },
      { id: 'hp', name: 'Peau épaisse', base: 30, desc: l => 'Résistance +' + (l * 25) + ' %' }
    ],
    dionee: [
      { id: 'chew', name: 'Digestion rapide', base: 50, desc: l => 'Mâche pendant ' + (14 - 2 * l) + ' s' },
      { id: 'power', name: 'Mâchoire de fer', base: 50, desc: l => 'Dégâts sur les golems : ' + (500 + 300 * l) },
      { id: 'hp', name: 'Tige renforcée', base: 30, desc: l => 'Résistance +' + (l * 25) + ' %' }
    ],
    brocoli: [
      { id: 'dmg', name: 'Épines doubles', base: 50, desc: l => 'Dégâts +' + (l * 18) + ' %' },
      { id: 'rate', name: 'Tir nerveux', base: 60, desc: l => 'Une rafale toutes les ' + (1.45 * (1 - 0.07 * l)).toFixed(2) + ' s' },
      { id: 'hp', name: 'Tige renforcée', base: 30, desc: l => 'Résistance +' + (l * 25) + ' %' }
    ],
    jardinier: [
      { id: 'start', name: 'Graines de départ', base: 50, desc: l => 'Lumière de départ : +' + (l * 25) },
      { id: 'sky', name: 'Ciel généreux', base: 60, desc: l => 'Lumières du ciel ' + (l * 8) + ' % plus fréquentes' },
      { id: 'coin', name: 'Chasseur de trésors', base: 80, desc: l => 'Pièces gagnées +' + (l * 10) + ' %' }
    ]
  };
  const SHOP_TABS = PLANT_KEYS.concat(['jardinier']);
  const upCost = (def, lv) => def.base * (lv + 1);
  const totalUp = key => UPGRADES[key].reduce((n, d) => n + upLv(key, d.id), 0);
  const costOf = key => PLANTS[key].cost - (key === 'piment' ? 10 * upLv('piment', 'cost') : 0);
  const cdOf = key => PLANTS[key].cd * (1 - 0.08 * upLv(key, 'cd'));
  const hpOf = key => PLANTS[key].hp * (1 + (key === 'citrouille' ? 0.30 : 0.25) * upLv(key, 'hp'));
  function canBuyAny() {
    for (const k of SHOP_TABS) for (const d of UPGRADES[k]) { const l = upLv(k, d.id); if (l < UP_MAX && save.coins >= upCost(d, l)) return true; }
    return false;
  }

  const THEMES = [
    { name: 'Ferme ensoleillée',   kind: 'farm',   sky: ['#38a6ff', '#8ad6ff', '#d8f4ff'], a: '#8be25c', b: '#78d04a', tuft: '#4aa62f', accent: '#ffd23f', glow: '255,255,255', fly: 'butterfly', mist: false, fog: '255,255,255' },
    { name: 'Désert des pyramides', kind: 'desert', sky: ['#3fa0f0', '#9bd9ff', '#ffe9b5'], a: '#f6dc8c', b: '#ecca72', tuft: '#c99a42', accent: '#ff9f1c', glow: '255,240,200', fly: 'butterfly', mist: false, fog: '255,230,170' },
    { name: 'Crépuscule hanté',     kind: 'dusk',   sky: ['#4a3a9c', '#d4608a', '#ffb36b'], a: '#6fc46c', b: '#5cb35a', tuft: '#388a40', accent: '#ff7ad9', glow: '255,200,160', fly: 'firefly', mist: true, fog: '255,170,200' },
    { name: 'Nuit enchantée',       kind: 'night',  sky: ['#0b1450', '#2a2f8f', '#5a4fc8'], a: '#47bd8c', b: '#38a97a', tuft: '#1f7e57', accent: '#5effe4', glow: '160,255,230', fly: 'firefly', mist: true, fog: '120,255,230' }
  ];
  let theme = THEMES[0];

  // ============================================================
  // OUTILS
  // ============================================================
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rowCY = r => GY + r * CH + CH / 2;

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function circ(x, y, r, fill) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill();
  }
  function ell(x, y, rx, ry, fill, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU); ctx.fillStyle = fill; ctx.fill();
  }
  function limb(x1, y1, x2, y2, w, col) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function shadow(x, y, w) {
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.3, 0, 0, TAU); ctx.fill();
  }
  function eye(x, y, s, lx) {
    ell(x, y, s * 1.15, s * 1.4, '#ffffff');
    circ(x + (lx || 0), y + 0.5, s * 0.7, '#15112a');
    circ(x + (lx || 0) + s * 0.28, y - s * 0.25, s * 0.27, '#ffffff');
  }
  function smile(x, y, w, col) {
    ctx.beginPath(); ctx.arc(x, y, w, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = col || '#3a1d00'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.stroke();
  }
  function ctext(txt, x, y, size, fill, align, weight, outline) {
    ctx.font = (weight || '900') + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.2); ctx.strokeStyle = outline || '#3b2210';
    ctx.strokeText(txt, x, y);
    ctx.fillStyle = fill; ctx.fillText(txt, x, y);
  }
  function glowText(txt, x, y, size, color, glow, align, weight) { ctext(txt, x, y, size, color, align, weight); }
  function ptext(txt, x, y, size, col, align, weight) {
    ctx.font = (weight || '800') + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = col; ctx.fillText(txt, x, y);
  }
  function woodPanel(x, y, w, h, r, hot) {
    rr(x, y, w, h, r);
    ctx.fillStyle = lgr(0, y, 0, y + h, hot ? '#e2a468' : '#d4925a', hot ? '#b4733f' : '#a2632f'); ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#3b2210'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.save(); rr(x, y, w, h, r); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, y + 2, w, 5);
    ctx.strokeStyle = 'rgba(70,35,10,.25)'; ctx.lineWidth = 1.5;
    for (let yy = y + 22; yy < y + h - 6; yy += 22) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
    ctx.restore();
  }

  const lastSfx = {};
  function sfx(name, f, d, type, gap) {
    const n = performance.now();
    if (n - (lastSfx[name] || 0) < (gap || 0)) return;
    lastSfx[name] = n;
    try { playSound(f, d, type); } catch (e) {}
  }

  // ============================================================
  // ÉTAT DU JEU
  // ============================================================
  let level = 1, score = 0;
  let S = null;
  let mode = 'title', shopTab = 0, shopFrom = 'title', startLevel = 1, shopFlash = null, shopNoT = 0;
  const mouse = { x: -100, y: -100 };
  const scoreEl = document.getElementById('current-score');

  function addScore(n) {
    score += n;
    if (scoreEl) scoreEl.innerText = score;
  }

  function pickKind(f, L) {
    const w = [
      ['momie', 10],
      ['casque', (f > 0.18 || L > 1) ? 5 + L : 0],
      ['vampire', (f > 0.35 || L > 1) ? 3 + L : 0],
      ['chevalier', (f > 0.60 || L > 1) ? 1 + L * 1.5 : 0],
      ['golem', (L >= 3 && f > 0.7) ? L - 1 : 0]
    ];
    let tot = 0; w.forEach(x => tot += x[1]);
    let r = Math.random() * tot;
    for (const x of w) { r -= x[1]; if (r <= 0) return x[0]; }
    return 'momie';
  }

  function makePlan(L) {
    const D = Math.min(200, 110 + 10 * (L - 1));
    const n = 10 + 4 * L;
    const t0 = 14;
    const plan = [];
    const marks = [];
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      plan.push({ t: t0 + (D - t0) * Math.pow(f, 0.9), kind: pickKind(f, L) });
    }
    [0.5, 1].forEach((w, k) => {
      const t = t0 + (D - t0) * w + (k ? 4 : 0);
      plan.push({ t: t - 3.5, warn: true, text: k ? 'DERNIÈRE VAGUE !' : 'UNE VAGUE ÉNORME APPROCHE !' });
      const cnt = 2 + L + k;
      for (let j = 0; j < cnt; j++) plan.push({ t: t + j * 0.35, kind: pickKind(Math.min(1, w + 0.1), L) });
    });
    if (L >= 2) plan.push({ t: D + 5, kind: 'golem' });
    plan.sort((a, b) => a.t - b.t);
    const total = plan.filter(e => !e.warn).length;
    let c = 0;
    plan.forEach(e => {
      if (e.warn) marks.push(c / total);
      else c++;
    });
    return { plan, total, marks };
  }

  function newLevel() {
    theme = THEMES[(level - 1) % THEMES.length];
    buildBackground(theme);
    const p = makePlan(level);
    const cd = {};
    PLANT_KEYS.forEach(k => cd[k] = PLANTS[k].start);
    S = {
      t: 0, pt: 0, anim: 0,
      light: (level === 1 ? 150 : 175) + 25 * upLv('jardinier', 'start'),
      plants: [], zombies: [], shots: [], orbs: [], fx: [],
      grid: Array.from({ length: ROWS }, () => Array(COLS).fill(null)),
      carts: Array.from({ length: ROWS }, (_, r) => ({ row: r, x: 34, st: 'ready' })),
      sel: null, cd,
      skyT: 4, plan: p.plan, si: 0, total: p.total, marks: p.marks, spawned: 0, kills: 0,
      banner: null, intro: 2.6, paused: false, speed: 1,
      lost: false, loseT: 0, loseRow: 0, won: false, winT: 0, bonus: 0, coinBonus: 0, coinsRun: 0,
      shake: 0, noLightT: 0, placed: false, hintT: 0, lastRows: [], flashCell: null, flashT: 0
    };
  }

  // ============================================================
  // ARRIÈRE-PLAN PRÉ-RENDU (ciel nocturne, pelouse néon, tombes)
  // ============================================================
  const bg = document.createElement('canvas');
  bg.width = W; bg.height = H;
  const mist = document.createElement('canvas');
  mist.width = 380; mist.height = 120;
  const flies = Array.from({ length: 26 }, () => ({ x: rand(GX, W), y: rand(GY, LAWN_BOTTOM), a: rand(0, TAU), s: rand(6, 16), p: rand(0, TAU) }));

  const OUT = '#3b2210';

  function outCircles(list, fill, outline, grow) {
    ctx.fillStyle = outline;
    list.forEach(c => { ctx.beginPath(); ctx.arc(c[0], c[1], c[2] + (grow || 2.5), 0, TAU); ctx.fill(); });
    ctx.fillStyle = fill;
    list.forEach(c => { ctx.beginPath(); ctx.arc(c[0], c[1], c[2], 0, TAU); ctx.fill(); });
  }
  function polyOut(pts, fill, lw) {
    ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = lw || 3; ctx.strokeStyle = OUT; ctx.lineJoin = 'round'; ctx.stroke();
  }
  function rectOut(x, y, w, h, fill, lw) {
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
    ctx.lineWidth = lw || 3; ctx.strokeStyle = OUT; ctx.lineJoin = 'round'; ctx.strokeRect(x, y, w, h);
  }
  function cloud(x, y, s) {
    outCircles([[x, y, 16 * s], [x + 22 * s, y - 10 * s, 22 * s], [x + 46 * s, y - 2 * s, 18 * s], [x + 66 * s, y + 5 * s, 12 * s], [x + 24 * s, y + 8 * s, 18 * s]], '#ffffff', 'rgba(110,160,215,.6)', 2);
  }
  function tree(x, y, s, col) {
    rectOut(x - 6 * s, y - 30 * s, 12 * s, 30 * s, '#a86a38', 2.5);
    outCircles([[x, y - 54 * s, 24 * s], [x - 19 * s, y - 38 * s, 18 * s], [x + 19 * s, y - 38 * s, 18 * s]], col || '#4fc24a', OUT, 3);
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.arc(x - 8 * s, y - 62 * s, 8 * s, 0, TAU); ctx.fill();
  }
  function barn(x, y, s) {
    const w = 84 * s, h = 50 * s;
    rectOut(x - w / 2, y - h, w, h, '#e24a3b', 3);
    ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(x + w * 0.2, y - h + 1.5, w * 0.3 - 1.5, h - 3);
    polyOut([[x - w / 2 - 8 * s, y - h + 3], [x - w * 0.3, y - h - 30 * s], [x + w * 0.3, y - h - 30 * s], [x + w / 2 + 8 * s, y - h + 3]], '#b32a22', 3);
    rectOut(x - 15 * s, y - 34 * s, 30 * s, 34 * s, '#fff1da', 2.5);
    ctx.strokeStyle = '#e24a3b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 15 * s, y - 34 * s); ctx.lineTo(x + 15 * s, y); ctx.moveTo(x + 15 * s, y - 34 * s); ctx.lineTo(x - 15 * s, y); ctx.stroke();
    rectOut(x - 5 * s, y - h - 18 * s, 10 * s, 10 * s, '#fff1da', 2);
  }
  function windmill(x, y, s) {
    polyOut([[x - 15 * s, y], [x + 15 * s, y], [x + 8 * s, y - 70 * s], [x - 8 * s, y - 70 * s]], '#c98d55', 3);
    polyOut([[x - 11 * s, y - 70 * s], [x + 11 * s, y - 70 * s], [x, y - 86 * s]], '#c23a2a', 3);
    ctx.save(); ctx.translate(x, y - 74 * s);
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate(i * Math.PI / 2 + 0.45);
      rectOut(-6 * s, -48 * s, 12 * s, 44 * s, '#ecb97a', 2.5);
      ctx.strokeStyle = 'rgba(120,70,20,.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-6 * s, -34 * s); ctx.lineTo(6 * s, -34 * s); ctx.moveTo(-6 * s, -20 * s); ctx.lineTo(6 * s, -20 * s); ctx.stroke();
      ctx.restore();
    }
    circ(0, 0, 7 * s, '#7a4a22'); ctx.lineWidth = 2.5; ctx.strokeStyle = OUT; ctx.beginPath(); ctx.arc(0, 0, 7 * s, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function fenceRow(x0, x1, y, s) {
    for (let x = x0; x < x1; x += 26 * s) {
      polyOut([[x, y], [x, y - 26 * s], [x + 5 * s, y - 31 * s], [x + 10 * s, y - 26 * s], [x + 10 * s, y]], '#c98650', 2.5);
    }
    rectOut(x0 - 2, y - 20 * s, x1 - x0 + 6, 5 * s, '#e0a066', 2.2);
    rectOut(x0 - 2, y - 9 * s, x1 - x0 + 6, 5 * s, '#e0a066', 2.2);
  }
  function pyramid(x, y, w, h) {
    polyOut([[x - w / 2, y], [x, y - h], [x, y]], '#f8dc8e', 3);
    polyOut([[x, y - h], [x + w / 2, y], [x, y]], '#dfb056', 3);
    ctx.strokeStyle = 'rgba(150,100,30,.35)'; ctx.lineWidth = 1.5;
    for (let i = 1; i < 6; i++) { const yy = y - h * i / 6, hw = (w / 2) * (1 - i / 6); ctx.beginPath(); ctx.moveTo(x - hw, yy); ctx.lineTo(x, yy); ctx.stroke(); }
  }
  function palm(x, y, s) {
    ctx.strokeStyle = OUT; ctx.lineWidth = 12 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10 * s, y - 40 * s, x + 4 * s, y - 70 * s); ctx.stroke();
    ctx.strokeStyle = '#b9824a'; ctx.lineWidth = 7 * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10 * s, y - 40 * s, x + 4 * s, y - 70 * s); ctx.stroke();
    ctx.save(); ctx.translate(x + 4 * s, y - 70 * s);
    for (let i = 0; i < 6; i++) {
      const an = -Math.PI * 0.95 + i * Math.PI * 0.38;
      ctx.save(); ctx.rotate(an);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(18 * s, -16 * s, 40 * s, 2 * s); ctx.quadraticCurveTo(18 * s, -6 * s, 0, 0);
      ctx.fillStyle = '#3fbf4b'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.restore();
    }
    circ(0, 2 * s, 5 * s, '#8a5a2a');
    ctx.restore();
  }
  function bigSun(x, y, r) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255,240,150,.55)';
    for (let i = 0; i < 12; i++) { ctx.save(); ctx.rotate(i * TAU / 12); ctx.beginPath(); ctx.moveTo(r * 1.15, -5); ctx.lineTo(r * 1.65, 0); ctx.lineTo(r * 1.15, 5); ctx.closePath(); ctx.fill(); ctx.restore(); }
    circ(0, 0, r, '#ffe45c'); ctx.lineWidth = 3; ctx.strokeStyle = '#ffa31a'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function daisy(x, y) {
    ctx.strokeStyle = '#2f9a3a'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 8); ctx.stroke();
    for (let i = 0; i < 6; i++) { const an = i / 6 * TAU; ctx.beginPath(); ctx.ellipse(x + Math.cos(an) * 4.2, y - 10 + Math.sin(an) * 4.2, 3.4, 2.2, an, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(60,34,16,.55)'; ctx.stroke(); }
    circ(x, y - 10, 2.6, '#ffc21a');
  }
  function redFlower(x, y) {
    ctx.strokeStyle = '#2f9a3a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 7); ctx.stroke();
    for (let i = 0; i < 5; i++) { const an = i / 5 * TAU; circ(x + Math.cos(an) * 3.6, y - 9 + Math.sin(an) * 3.6, 3, '#ff5b7a'); }
    circ(x, y - 9, 2.2, '#ffe066');
  }
  function mushroomDeco(x, y) {
    const cols = ['#ff5fa2', '#5effe4', '#a78bff'];
    const c = cols[(Math.random() * cols.length) | 0];
    const g = ctx.createRadialGradient(x, y - 5, 1, x, y - 5, 20);
    g.addColorStop(0, c + '99'); g.addColorStop(1, c + '00');
    ctx.fillStyle = g; ctx.fillRect(x - 20, y - 25, 40, 40);
    rectOut(x - 2.5, y - 6, 5, 7, '#f1ead8', 1.5);
    ctx.beginPath(); ctx.ellipse(x, y - 7, 8.5, 6, 0, Math.PI, TAU); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = OUT; ctx.stroke();
    circ(x - 3, y - 10, 1.4, '#fff'); circ(x + 3, y - 9, 1.2, '#fff');
  }
  function rockDeco(x, y, col) {
    ctx.beginPath(); ctx.ellipse(x, y - 3, 8, 5.5, 0, 0, TAU); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(x - 2.5, y - 5, 3, 1.8, -0.3, 0, TAU); ctx.fill();
  }
  function cactusDeco(x, y) {
    rr(x - 4, y - 18, 8, 20, 4); ctx.fillStyle = '#3fb355'; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = OUT; ctx.stroke();
    rr(x - 10, y - 13, 6, 5, 2.5); ctx.fill(); ctx.stroke(); rr(x + 4, y - 10, 6, 5, 2.5); ctx.fill(); ctx.stroke();
    circ(x, y - 19, 2.3, '#ff6fb0');
  }
  function tuft(x, y, col) {
    ctx.fillStyle = col;
    [[-4, -8, -1], [0, -11, 0], [4, -8, 1]].forEach(a => {
      ctx.beginPath(); ctx.moveTo(x + a[0] - 2, y); ctx.quadraticCurveTo(x + a[0] + a[2], y - 5, x + a[0] * 1.3, y + a[1]); ctx.quadraticCurveTo(x + a[0] + 1, y - 4, x + a[0] + 2, y); ctx.closePath(); ctx.fill();
    });
  }
  function spawnDeco(th, gx, gy) {
    if (th.kind === 'desert') {
      polyOut([[gx - 10, gy + 6], [gx - 7, gy - 38], [gx, gy - 48], [gx + 7, gy - 38], [gx + 10, gy + 6]], '#e6c27a', 2.5);
      ctx.fillStyle = '#b8864a'; ctx.fillRect(gx - 5, gy - 30, 10, 3); ctx.fillRect(gx - 5, gy - 22, 10, 3); ctx.fillRect(gx - 5, gy - 14, 10, 3);
    } else {
      const col = th.kind === 'night' ? '#8f86c9' : '#b3b3c7';
      rr(gx - 15, gy - 34, 30, 40, 14); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; rr(gx - 10, gy - 29, 7, 24, 3); ctx.fill();
      ctx.fillStyle = '#6d6d85'; ctx.fillRect(gx - 2, gy - 25, 4, 15); ctx.fillRect(gx - 7, gy - 20, 14, 4);
      ell(gx - 18, gy + 6, 8, 3, 'rgba(0,0,0,.22)');
    }
  }

  function buildBackground(th) {
    th = th || THEMES[0];
    ctx = bg.getContext('2d');
    // ciel
    const sky = ctx.createLinearGradient(0, 0, 0, 200);
    sky.addColorStop(0, th.sky[0]); sky.addColorStop(0.55, th.sky[1]); sky.addColorStop(1, th.sky[2]);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    if (th.kind === 'night') {
      for (let i = 0; i < 90; i++) { ctx.fillStyle = 'rgba(255,255,255,' + rand(0.4, 1).toFixed(2) + ')'; ctx.fillRect(rand(0, W), rand(0, 90), rand(1, 2.6), rand(1, 2.6)); }
      circ(860, 44, 26, '#fff6c8'); ctx.lineWidth = 3; ctx.strokeStyle = '#f0d890'; ctx.beginPath(); ctx.arc(860, 44, 26, 0, TAU); ctx.stroke();
      circ(852, 38, 6, 'rgba(210,190,120,.6)'); circ(868, 54, 4, 'rgba(210,190,120,.5)');
    } else if (th.kind === 'dusk') {
      bigSun(760, 78, 34);
      cloud(120, 40, 1.2); cloud(420, 26, 1); cloud(960 - 220, 22, 0.9);
    } else if (th.kind === 'desert') {
      bigSun(110, 40, 26);
      cloud(300, 34, 1.1); cloud(600, 20, 0.9); cloud(820, 46, 1.2);
    } else {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) { ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.moveTo(80 + i * 40, -10); ctx.lineTo(160 + i * 40, -10); ctx.lineTo(420 + i * 150, 110); ctx.lineTo(330 + i * 150, 110); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      cloud(60, 36, 1.2); cloud(360, 24, 1); cloud(640, 40, 1.3); cloud(850, 22, 0.9);
    }
    // collines + décor de fond
    const hillCol = th.kind === 'desert' ? ['#f0c970', '#e4b55a'] : th.kind === 'night' ? ['#2e8a63', '#25704f'] : th.kind === 'dusk' ? ['#4f9a5a', '#3d8248'] : ['#6fd45a', '#58bf48'];
    ctx.fillStyle = hillCol[0];
    ctx.beginPath(); ctx.moveTo(0, 104);
    for (let x = 0; x <= W; x += 30) ctx.lineTo(x, 70 + Math.sin(x * 0.012 + 1) * 14 + Math.sin(x * 0.04) * 4);
    ctx.lineTo(W, 104); ctx.closePath(); ctx.fill();
    if (th.kind === 'desert') {
      pyramid(560, 102, 190, 96); pyramid(700, 102, 110, 56); palm(860, 104, 0.9); palm(40, 104, 0.8);
    } else {
      windmillSafe(th);
    }
    // clôture / bordure
    if (th.kind === 'desert') { for (let x = 6; x < W; x += 40) { rectOut(x, 90, 16, 14, '#e8c47a', 2.2); } }
    else fenceRow(0, W, 104, 0.6);
    ctx.fillStyle = hillCol[1]; ctx.fillRect(0, 100, W, 4);

    // chemin / côté maison
    const pathCol = th.kind === 'desert' ? ['#e2bb78', '#d4a95e'] : ['#e3bd86', '#d3a870'];
    ctx.fillStyle = pathCol[0]; ctx.fillRect(0, GY, GX, ROWS * CH);
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < 4; k++) {
      const yy = GY + r * CH + k * 25 + 2;
      ctx.fillStyle = pathCol[(r + k) % 2]; rr(4, yy, GX - 12, 21, 5); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(60,34,16,.6)'; ctx.stroke();
    }

    // pelouse : tuiles lumineuses
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS + 1; c++) {
      const x = GX + c * CW, y = GY + r * CH;
      ctx.fillStyle = (r + c) % 2 ? th.a : th.b; ctx.fillRect(x, y, CW, CH);
      const tg = ctx.createLinearGradient(x, y, x + CW, y + CH);
      tg.addColorStop(0, 'rgba(255,255,255,.18)'); tg.addColorStop(0.55, 'rgba(255,255,255,0)'); tg.addColorStop(1, 'rgba(0,40,0,.14)');
      ctx.fillStyle = tg; ctx.fillRect(x, y, CW, CH);
      for (let i = 0; i < 4; i++) tuft(x + rand(8, CW - 8), y + rand(18, CH - 6), th.tuft);
      ctx.fillStyle = 'rgba(0,50,0,.10)'; ctx.fillRect(x, y + CH - 3, CW, 3);
      ctx.strokeStyle = 'rgba(0,60,0,.13)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, CW - 1, CH - 1);
      const rn = Math.random();
      const dx = x + (Math.random() < 0.5 ? 14 : CW - 14), dy = y + (Math.random() < 0.5 ? 22 : CH - 12);
      if (c < COLS) {
        if (th.kind === 'desert') { if (rn < 0.10) cactusDeco(dx, dy); else if (rn < 0.22) rockDeco(dx, dy, '#d9b574'); }
        else if (th.kind === 'night') { if (rn < 0.18) mushroomDeco(dx, dy); else if (rn < 0.26) daisy(dx, dy); }
        else if (th.kind === 'dusk') { if (rn < 0.12) mushroomDeco(dx, dy); else if (rn < 0.24) redFlower(dx, dy); else if (rn < 0.30) rockDeco(dx, dy, '#b9b5c9'); }
        else { if (rn < 0.16) daisy(dx, dy); else if (rn < 0.28) redFlower(dx, dy); else if (rn < 0.33) rockDeco(dx, dy, '#c9c4b4'); }
      }
    }
    // rayon de soleil doux sur la pelouse
    ctx.save();
    ctx.beginPath(); ctx.rect(GX, GY, W - GX, ROWS * CH); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const bm = ctx.createLinearGradient(GX, GY, GX + 520, GY + 420);
    bm.addColorStop(0, 'rgba(' + th.glow + ',.16)'); bm.addColorStop(1, 'rgba(' + th.glow + ',0)');
    ctx.fillStyle = bm; ctx.fillRect(GX, GY, W - GX, ROWS * CH);
    ctx.restore();

    // bordure de la maison (barrière en bois)
    for (let r = 0; r < ROWS * 2; r++) {
      const yy = GY + r * 50 + 6;
      polyOut([[GX - 9, yy + 40], [GX - 9, yy + 8], [GX - 4, yy + 2], [GX + 1, yy + 8], [GX + 1, yy + 40]], '#cf8e55', 2.5);
    }
    // portes de départ à droite
    for (let r = 0; r < ROWS; r++) spawnDeco(th, W - 20, rowCY(r) + 26);

    // sol sous la pelouse
    const soil = ctx.createLinearGradient(0, LAWN_BOTTOM, 0, H);
    soil.addColorStop(0, '#9a6a3a'); soil.addColorStop(1, '#6e4524');
    ctx.fillStyle = soil; ctx.fillRect(0, LAWN_BOTTOM, W, H - LAWN_BOTTOM);
    ctx.fillStyle = OUT; ctx.fillRect(0, LAWN_BOTTOM, W, 3);
    for (let i = 0; i < 60; i++) { ctx.fillStyle = Math.random() < 0.5 ? 'rgba(60,34,16,.35)' : 'rgba(255,220,170,.25)'; ctx.beginPath(); ctx.ellipse(rand(0, W), rand(LAWN_BOTTOM + 6, H - 3), rand(2, 5), rand(1, 3), 0, 0, TAU); ctx.fill(); }
    // vignette douce
    const vg = ctx.createRadialGradient(W / 2, H / 2, 330, W / 2, H / 2, 680);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, th.kind === 'night' ? 'rgba(0,0,30,.30)' : 'rgba(0,30,0,.14)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    // sprite de brume (soir et nuit)
    ctx = mist.getContext('2d');
    ctx.clearRect(0, 0, 380, 120);
    ctx.save(); ctx.translate(190, 60); ctx.scale(1, 0.32);
    const mgr = ctx.createRadialGradient(0, 0, 4, 0, 0, 190);
    mgr.addColorStop(0, 'rgba(' + th.fog + ',.38)'); mgr.addColorStop(1, 'rgba(' + th.fog + ',0)');
    ctx.fillStyle = mgr; ctx.fillRect(-190, -190, 380, 380);
    ctx.restore();

    ctx = mainCtx;
  }
  function windmillSafe(th) {
    if (th.kind === 'farm') { windmill(70, 104, 1.0); barn(210, 104, 0.9); tree(400, 104, 0.8); tree(620, 104, 0.9, '#43b848'); tree(780, 104, 0.7); }
    else if (th.kind === 'dusk') { tree(120, 104, 0.9, '#2f7a4a'); tree(330, 104, 0.7, '#2f7a4a'); barn(520, 104, 0.8); tree(760, 104, 0.9, '#2f7a4a'); }
    else { tree(90, 104, 0.8, '#2a8a68'); tree(300, 104, 0.9, '#2a8a68'); tree(560, 104, 0.8, '#2a8a68'); tree(800, 104, 0.9, '#2a8a68'); }
  }

  // ============================================================
  // PARTICULES / EFFETS
  // ============================================================
  function puff(x, y, n, colors, sp, size, life, grav) {
    for (let i = 0; i < n; i++) {
      if (S.fx.length > 320) return;
      const a = rand(0, TAU), v = rand(sp * 0.3, sp);
      S.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * 0.2, g: grav || 0, life, max: life * rand(0.7, 1.15), size: rand(size * 0.6, size), color: colors[(Math.random() * colors.length) | 0] });
    }
  }
  function floatText(txt, x, y, color) {
    S.fx.push({ text: txt, x, y, vy: -42, life: 0.9, max: 0.9, color: color || '#ffe66d', size: 20 });
  }
  function boom(x, y, r) {
    S.shake = 0.4;
    S.fx.push({ ring: true, x, y, r: 12, maxR: r, life: 0.45, max: 0.45, color: '255,170,40' });
    S.fx.push({ ring: true, x, y, r: 6, maxR: r * 0.7, life: 0.35, max: 0.35, color: '255,240,160' });
    puff(x, y, 30, ['#ff9f1c', '#ff4d2e', '#ffd23f', '#5a3a2a'], 260, 7, 0.7, 120);
    sfx('boom', 90, 0.45, 'sawtooth', 80);
    sfx('boom2', 55, 0.5, 'square', 80);
  }

  // ============================================================
  // ENTITÉS
  // ============================================================
  function addZombie(kind, row) {
    const T = ZTYPES[kind];
    S.zombies.push({
      kind, row, x: W + 34 + rand(0, 36),
      hp: T.hp + T.armor, base: T.hp, armor: T.armor, maxHp: T.hp + T.armor,
      speed: T.speed * rand(0.93, 1.07), slow: 0, ph: rand(0, 6), flash: 0,
      eating: false, dead: false, dieT: 0, swallowed: false,
      state: 'walk', jumped: false, jt: 0, jx0: 0, jdx: 0, bite: 0
    });
  }
  function pickRow() {
    const bag = [];
    for (let r = 0; r < ROWS; r++) if (S.lastRows.indexOf(r) === -1) bag.push(r);
    const r = bag[(Math.random() * bag.length) | 0];
    S.lastRows.push(r); if (S.lastRows.length > 2) S.lastRows.shift();
    return r;
  }

  function hurt(z, dmg, ice) {
    if (z.dead) return;
    z.hp -= dmg;
    z.flash = 0.12;
    if (ice) { z.slow = 5 + upLv('myrtille', 'frost'); z.slowF = 0.5 - 0.06 * upLv('myrtille', 'frost'); }
    if (z.armor > 0 && z.hp <= z.base) {
      z.armor = 0;
      puff(z.x - 6, rowCY(z.row) - 40, 12, ['#a9b0bd', '#8a6a4f', '#cfd6e2'], 200, 5, 0.7, 500);
      sfx('armor', 260, 0.12, 'square', 60);
    }
    if (z.hp <= 0) killZombie(z);
  }
  function killZombie(z, silent) {
    if (z.dead) return;
    z.dead = true; z.dieT = 0; z.hp = 0;
    S.kills++;
    const T = ZTYPES[z.kind];
    addScore(T.score);
    const gain = Math.max(1, Math.round(T.coin * (1 + 0.1 * upLv('jardinier', 'coin'))));
    save.coins += gain; S.coinsRun += gain; saveGame();
    if (!silent) floatText('+' + gain, z.x, rowCY(z.row) - 50, '#ffd23f');
    puff(z.x, rowCY(z.row) - 10, 14, ['#b8ff6a', '#e9e2c8', '#7cff9a'], 170, 5, 0.7, 380);
    sfx('die', 150, 0.18, 'triangle', 40);
  }

  function spawnOrb(x, y, kind) {
    if (kind === 'sky') S.orbs.push({ x, y: -24, ty: y, vx: 0, vy: 55, st: 'fall', life: 10, v: 25, r: rand(0, 6) });
    else S.orbs.push({ x, y, ty: y + rand(20, 40), vx: rand(-34, 34), vy: -170, st: 'pop', life: 10, v: 25 + 5 * upLv('lumi', 'gold'), r: rand(0, 6) });
  }

  function makePlant(key, r, c) {
    const P = PLANTS[key];
    return {
      key, r, c, x: GX + c * CW, cx: GX + c * CW + CW / 2, cy: rowCY(r),
      hp: hpOf(key), maxHp: hpOf(key), age: 0, pop: 0.3,
      timer: key === 'lumi' ? rand(6, 9) : (key === 'piment' ? 0.9 : 1.0),
      burst: 0, recoil: 0, arm: key === 'radis' ? 8 - upLv('radis', 'arm') : 8, state: 'ready', chew: 0, bite: 0, hit: 0
    };
  }
  function removePlant(p) {
    S.grid[p.r][p.c] = null;
    const i = S.plants.indexOf(p);
    if (i >= 0) S.plants.splice(i, 1);
  }

  function zombieAhead(p) {
    for (const z of S.zombies) if (!z.dead && z.row === p.r && z.x > p.cx && z.x < W - 4) return true;
    return false;
  }
  function shoot(p, ice) {
    S.shots.push({ x: p.cx + 34, y: p.cy - 6, row: p.r, ice, dmg: 20 * (1 + 0.18 * upLv(p.key, 'dmg')), vx: 380, t: 0 });
    S.fx.push({ ring: true, x: p.cx + 38, y: p.cy - 6, r: 4, maxR: 18, life: 0.14, max: 0.14, color: ice ? '190,239,255' : '184,255,106' });
    p.recoil = 0.14;
    sfx(ice ? 'ice' : 'shot', ice ? 700 : 520, 0.05, ice ? 'sine' : 'square', 90);
  }

  // ============================================================
  // MISE À JOUR
  // ============================================================
  function moveFlies(dt) {
    flies.forEach(f => {
      f.a += rand(-1, 1) * dt * 2; f.x += Math.cos(f.a) * f.s * dt; f.y += Math.sin(f.a) * f.s * dt; f.p += dt * 3;
      if (f.x < GX) f.x = W; if (f.x > W) f.x = GX; if (f.y < GY) f.y = LAWN_BOTTOM; if (f.y > LAWN_BOTTOM) f.y = GY;
    });
  }

  function update(dtRaw) {
    S.anim += dtRaw;
    if (shopNoT > 0) shopNoT -= dtRaw;
    if (shopFlash) { shopFlash.t -= dtRaw; if (shopFlash.t <= 0) shopFlash = null; }
    if (mode !== 'play') { moveFlies(dtRaw); return; }
    if (S.flashT > 0) S.flashT -= dtRaw;
    if (S.noLightT > 0) S.noLightT -= dtRaw;
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dtRaw);
    if (S.banner) { S.banner.t -= dtRaw; if (S.banner.t <= 0) S.banner = null; }
    if (S.intro > 0) S.intro -= dtRaw;
    if (S.paused) return;

    const dt = dtRaw * S.speed;
    S.t += dt;
    if (!S.placed) S.hintT += dtRaw;

    // recharges
    PLANT_KEYS.forEach(k => { if (S.cd[k] > 0) S.cd[k] = Math.max(0, S.cd[k] - dt); });

    if (!S.lost && !S.won) {
      S.pt += dt;
      // lumière du ciel
      S.skyT -= dt;
      if (S.skyT <= 0) { spawnOrb(rand(110, W - 110), rand(GY + 60, LAWN_BOTTOM - 40), 'sky'); S.skyT = rand(5.5, 8.5) * (1 - 0.08 * upLv('jardinier', 'sky')); }
      // apparitions
      while (S.si < S.plan.length && S.plan[S.si].t <= S.pt) {
        const e = S.plan[S.si++];
        if (e.warn) { S.banner = { text: e.text, t: 3.4 }; sfx('warn', 200, 0.5, 'sawtooth', 500); }
        else { addZombie(e.kind, pickRow()); S.spawned++; }
      }
    }

    updatePlants(dt);
    updateZombies(dt);
    updateShots(dt);
    updateCarts(dt);
    updateOrbs(dt);
    updateFx(dt);
    moveFlies(dt);

    // victoire
    if (!S.lost && !S.won && S.si >= S.plan.length && S.zombies.every(z => z.dead)) winLevel();
    if (S.won) S.winT += dtRaw;
    if (S.lost) {
      S.loseT += dtRaw;
      if (S.loseT > 2.3 && running) {
        running = false;
        if (typeof triggerGameOver === 'function') triggerGameOver(score);
      }
    }
  }

  function updatePlants(dt) {
    for (let i = S.plants.length - 1; i >= 0; i--) {
      const p = S.plants[i];
      p.age += dt;
      if (p.pop > 0) p.pop -= dt;
      if (p.recoil > 0) p.recoil -= dt;
      if (p.hit > 0) p.hit -= dt;

      if (p.key === 'lumi') {
        p.timer -= dt;
        if (p.timer <= 0) { spawnOrb(p.cx, p.cy - 6, 'plant'); p.timer = 15 * (1 - 0.08 * upLv('lumi', 'rate')); sfx('pop', 640, 0.08, 'sine', 50); }
      } else if (p.key === 'cactus' || p.key === 'myrtille' || p.key === 'brocoli') {
        p.timer -= dt;
        if (p.burst > 0) { p.burst -= dt; if (p.burst <= 0) shoot(p, false); }
        if (p.timer <= 0 && zombieAhead(p)) {
          shoot(p, p.key === 'myrtille');
          if (p.key === 'brocoli') p.burst = 0.14;
          p.timer = 1.45 * (1 - 0.07 * upLv(p.key, 'rate'));
        } else if (p.timer < 0) p.timer = 0;
      } else if (p.key === 'piment') {
        p.timer -= dt;
        if (p.timer <= 0) {
          const R = CW * 1.6 * (1 + 0.1 * upLv('piment', 'power'));
          boom(p.cx, p.cy, R);
          S.zombies.forEach(z => {
            if (!z.dead && Math.abs(z.row - p.r) <= 1 && Math.abs(z.x - p.cx) < R) hurt(z, 1800);
          });
          removePlant(p);
        }
      } else if (p.key === 'radis') {
        if (p.arm > 0) { p.arm -= dt; if (p.arm <= 0) { floatText('Armé !', p.cx, p.cy - 20, '#ff6b6b'); sfx('arm', 900, 0.1, 'sine', 50); } }
      } else if (p.key === 'dionee') {
        if (p.bite > 0) p.bite -= dt;
        if (p.state === 'chew') {
          p.chew -= dt;
          if (p.chew <= 0) { p.state = 'ready'; sfx('burp', 120, 0.2, 'square', 50); }
        } else {
          for (const z of S.zombies) {
            if (z.dead || z.row !== p.r || z.state === 'jump') continue;
            const mouth = z.x - ZTYPES[z.kind].mouth * (ZTYPES[z.kind].scale || 1) * 0.5;
            if (mouth > p.cx + 8 && mouth < p.cx + CW * 1.25) {
              p.bite = 0.35;
              p.state = 'chew';
              sfx('chomp', 140, 0.2, 'square', 30);
              if (z.kind === 'golem') { hurt(z, 500 + 300 * upLv('dionee', 'power')); p.chew = 6; }
              else { z.swallowed = true; killZombie(z); p.chew = 14 - 2 * upLv('dionee', 'chew'); }
              puff(p.cx + 30, p.cy - 8, 10, ['#b13cff', '#ff7ad9', '#ffffff'], 150, 4, 0.5, 200);
              break;
            }
          }
        }
      }
    }
  }

  function plantTouching(z, T) {
    const mouth = z.x - T.mouth * (T.scale || 1);
    const c = Math.floor((mouth - GX) / CW);
    if (c < 0 || c >= COLS) return null;
    const p = S.grid[z.row][c];
    if (!p) return null;
    if (mouth < p.x + CW - 14 && mouth > p.x + 6) return p;
    return null;
  }

  function updateZombies(dt) {
    for (let i = S.zombies.length - 1; i >= 0; i--) {
      const z = S.zombies[i];
      const T = ZTYPES[z.kind];
      if (z.flash > 0) z.flash -= dt;
      if (z.dead) { z.dieT += dt; if (z.dieT > 0.85) S.zombies.splice(i, 1); continue; }
      if (z.slow > 0) z.slow -= dt;
      const f = z.slow > 0 ? (z.slowF || 0.5) : 1;
      z.eating = false;

      if (z.state === 'jump') {
        z.jt += dt;
        const k = clamp(z.jt / JUMP_T, 0, 1);
        z.x = z.jx0 - z.jdx * (1 - Math.pow(1 - k, 2));
        z.ph += dt * 9;
        if (k >= 1) { z.state = 'walk'; z.jumped = true; puff(z.x, rowCY(z.row) + 30, 6, ['#6b5a8a', '#3a2d58'], 90, 4, 0.4, 100); }
      } else {
        const p = plantTouching(z, T);
        if (p) {
          if (T.jumper && !z.jumped) {
            z.state = 'jump'; z.jt = 0; z.jx0 = z.x; z.jdx = CW + 30;
            sfx('jump', 420, 0.15, 'sine', 40);
          } else if (p.key === 'radis' && p.arm <= 0) {
            const rm = 1 + 0.08 * upLv('radis', 'power');
            boom(p.cx, p.cy, CW * 1.1 * rm);
            S.zombies.forEach(o => { if (!o.dead && o.row === p.r && Math.abs(o.x - p.cx) < CW * 1.05 * rm) hurt(o, 1800); });
            removePlant(p);
          } else {
            z.eating = true;
            p.hp -= T.dps * dt * f;
            const th = upLv('citrouille', 'thorns') * 14;
            if (p.key === 'citrouille' && th) { z.hp -= th * dt; z.flash = 0.05; if (z.hp <= 0) killZombie(z); }
            p.hit = 0.1;
            z.ph += dt * 7 * f;
            sfx('bite', 110, 0.06, 'square', 220);
            if (p.hp <= 0) { puff(p.cx, p.cy, 14, ['#3dd17f', '#8cffc0', '#ffffff'], 170, 5, 0.6, 250); removePlant(p); }
          }
        } else {
          z.x -= T.speed * (z.speed / T.speed) * CW * f * dt;
          z.ph += dt * 3.6 * (z.speed / 0.2) * f;
        }
      }

      // maison
      const mouth = z.x - T.mouth * (T.scale || 1);
      const cart = S.carts[z.row];
      if (mouth < GX + 2 && cart.st === 'ready') { cart.st = 'run'; sfx('cart', 180, 0.5, 'sawtooth', 100); }
      if (mouth < GX - 14 && cart.st === 'gone' && !S.lost && !S.won) {
        S.lost = true; S.loseT = 0; S.loseRow = z.row; S.shake = 0.6; saveGame();
        sfx('lose', 100, 0.8, 'sawtooth', 0);
      }
    }
  }

  function updateShots(dt) {
    for (let i = S.shots.length - 1; i >= 0; i--) {
      const s = S.shots[i];
      s.x += s.vx * dt; s.t += dt;
      let hit = null;
      for (const z of S.zombies) {
        if (z.dead || z.row !== s.row || z.state === 'jump' || z.x > W - 6) continue;
        const sc = ZTYPES[z.kind].scale || 1;
        if (s.x >= z.x - 24 * sc && s.x <= z.x + 12 * sc && (!hit || z.x < hit.x)) hit = z;
      }
      if (hit) {
        hurt(hit, s.dmg, s.ice);
        puff(s.x, s.y, 5, s.ice ? ['#bfefff', '#7cc7ff', '#ffffff'] : ['#b8ff6a', '#eafff4'], 110, 3.4, 0.3, 0);
        sfx('hit', 190, 0.05, 'triangle', 60);
        S.shots.splice(i, 1);
      } else if (s.x > W + 20) S.shots.splice(i, 1);
    }
  }

  function updateCarts(dt) {
    S.carts.forEach(c => {
      if (c.st !== 'run') return;
      c.x += 560 * dt;
      if (Math.random() < 0.6) puff(c.x - 20, rowCY(c.row) + 34, 1, ['#ffd23f', '#ff9f1c', '#ffffff'], 90, 2.6, 0.3, 200);
      S.zombies.forEach(z => { if (!z.dead && z.row === c.row && Math.abs(z.x - c.x) < 54) killZombie(z); });
      if (c.x > W + 80) c.st = 'gone';
    });
  }

  function updateOrbs(dt) {
    for (let i = S.orbs.length - 1; i >= 0; i--) {
      const o = S.orbs[i];
      o.r += dt * 1.4;
      if (o.st === 'fall') { o.y += o.vy * dt; if (o.y >= o.ty) { o.y = o.ty; o.st = 'rest'; } }
      else if (o.st === 'pop') {
        o.vy += 520 * dt; o.x += o.vx * dt; o.y += o.vy * dt;
        if (o.vy > 0 && o.y >= o.ty) { o.y = o.ty; o.st = 'rest'; }
      } else if (o.st === 'rest') {
        o.life -= dt;
        if (Math.random() < dt * 3) puff(o.x + rand(-12, 12), o.y + rand(-12, 12), 1, ['#fff3a8', '#ffffff'], 18, 2.4, 0.5, -20);
        if (o.life <= 0) S.orbs.splice(i, 1);
      } else if (o.st === 'fly') {
        o.ft += dt / 0.5;
        const k = clamp(o.ft, 0, 1), e = k * k * (3 - 2 * k);
        o.x = lerp(o.fx, ORB_TARGET.x, e); o.y = lerp(o.fy, ORB_TARGET.y, e);
        if (k >= 1) {
          S.light += o.v;
          S.fx.push({ ring: true, x: ORB_TARGET.x, y: ORB_TARGET.y, r: 8, maxR: 30, life: 0.3, max: 0.3, color: '255,214,90', fixed: true });
          S.orbs.splice(i, 1);
        }
      }
    }
  }

  function updateFx(dt) {
    for (let i = S.fx.length - 1; i >= 0; i--) {
      const f = S.fx[i];
      f.life -= dt;
      if (f.life <= 0) { S.fx.splice(i, 1); continue; }
      if (f.ring) { f.r = lerp(f.maxR, 12, Math.pow(f.life / f.max, 2)); continue; }
      if (f.text) { f.y += f.vy * dt; continue; }
      f.vy += (f.g || 0) * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
    }
  }

  function winLevel() {
    S.won = true; S.winT = 0;
    const left = S.carts.filter(c => c.st === 'ready').length;
    S.bonus = 150 * level + left * 100;
    addScore(S.bonus);
    S.coinBonus = Math.round((40 * level + left * 15) * (1 + 0.1 * upLv('jardinier', 'coin')));
    save.coins += S.coinBonus; S.coinsRun += S.coinBonus;
    save.best = Math.max(save.best, level + 1);
    saveGame();
    try { updateHighScore(currentGameId, score); } catch (e) {}
    for (let i = 0; i < 60; i++) {
      S.fx.push({ x: rand(100, W - 100), y: rand(-40, 60), vx: rand(-40, 40), vy: rand(60, 200), g: 40, life: 3, max: 3,
        size: rand(3, 6), color: ['#ffe66d', '#5effc4', '#ff7ad9', '#7cc7ff', '#b8ff6a'][(Math.random() * 5) | 0] });
    }
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => sfx('win' + i, f, 0.25, 'triangle', 0), i * 140));
  }

  // ============================================================
  // DESSIN — PLANTES
  // ============================================================
  const AURA = { lumi: '255,210,70', cactus: '60,255,170', citrouille: '255,150,40', radis: '255,90,140', piment: '255,70,70', myrtille: '110,170,255', dionee: '190,80,255', brocoli: '90,255,110' };
  const ZAUR = { momie: '255,120,80', casque: '255,170,60', chevalier: '255,70,70', vampire: '255,50,110', golem: '80,225,255' };

  // ---- aides de dessin cartoon ----
  function OF(fill, lw) { ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw || 3; ctx.strokeStyle = OUT; ctx.lineJoin = 'round'; ctx.stroke(); }
  function oCirc(x, y, r, fill, lw) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); OF(fill, lw); }
  function oEll(x, y, rx, ry, fill, rot, lw) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU); OF(fill, lw); }
  function oRR(x, y, w, h, r, fill, lw) { rr(x, y, w, h, r); OF(fill, lw); }
  function oPoly(pts, fill, lw) { ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); OF(fill, lw); }
  function limbO(x1, y1, x2, y2, w, col) { limb(x1, y1, x2, y2, w + 5, OUT); limb(x1, y1, x2, y2, w, col); }
  function gloss(x, y, rx, ry, rot, a) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,' + (a || 0.5) + ')'; ctx.fill(); }
  function lgr(x0, y0, x1, y1, c0, c1, cm) { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, c0); if (cm) g.addColorStop(0.5, cm); g.addColorStop(1, c1); return g; }
  function rgr(x, y, r, c0, c1) { const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; }

  function face(x, y, o) {
    o = o || {};
    const g = o.gap || 10, sz = o.size || 4.2, mood = o.mood || 'angry', lx = o.look === undefined ? 1.2 : o.look;
    [-1, 1].forEach(sd => {
      const ex = x + sd * g / 2;
      ctx.beginPath(); ctx.ellipse(ex, y, sz * 1.15, sz * 1.4, 0, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = OUT; ctx.stroke();
      circ(ex + lx, y + 0.8, sz * 0.74, '#1d0e06');
      circ(ex + lx + sz * 0.28, y - sz * 0.15, sz * 0.27, '#fff');
      ctx.strokeStyle = OUT; ctx.lineCap = 'round';
      if (mood === 'angry') { ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(ex + sd * sz * 1.8, y - sz * 2.8); ctx.lineTo(ex - sd * sz * 1.0, y - sz * 1.5); ctx.stroke(); }
      else if (mood === 'happy') { ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(ex - sz * 1.2, y - sz * 2.2); ctx.quadraticCurveTo(ex, y - sz * 3.1, ex + sz * 1.2, y - sz * 2.2); ctx.stroke(); }
    });
    const my = y + sz * 3.3 + (o.my || 0), mx = x + (o.mx || 0);
    if (o.mouth === 'open') {
      ctx.beginPath(); ctx.ellipse(mx, my, sz * 1.5, sz * 1.15, 0, 0, TAU); ctx.fillStyle = '#7a1414'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = OUT; ctx.stroke();
      ell(mx, my + sz * 0.55, sz * 0.9, sz * 0.5, '#ff7a8a');
    } else if (o.mouth === 'grit') {
      oRR(mx - sz * 1.5, my - sz * 0.7, sz * 3, sz * 1.5, sz * 0.5, '#ffffff', 2);
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(mx, my - sz * 0.7); ctx.lineTo(mx, my + sz * 0.8); ctx.stroke();
    } else if (o.mouth === 'smile') {
      ctx.beginPath(); ctx.arc(mx, my - sz * 0.9, sz * 1.5, 0.2 * Math.PI, 0.8 * Math.PI); ctx.lineWidth = 2.6; ctx.strokeStyle = OUT; ctx.stroke();
    }
  }

  function drawPlant(key, x, y, t, p) {
    ctx.save();
    ctx.translate(x, y);
    const rec = p ? Math.max(0, p.recoil) / 0.14 : 0;
    switch (key) {
      case 'lumi': {
        const charge = p ? clamp(1 - p.timer / 2.2, 0, 1) * (p.timer < 2.2 ? 1 : 0) : 0;
        const bob = Math.sin(t * 2.4 + (p ? p.c : 0)) * 1.6;
        shadow(0, 37, 26);
        if (charge > 0) {
          const gr = ctx.createRadialGradient(0, -8, 4, 0, -8, 56);
          gr.addColorStop(0, 'rgba(255,230,90,' + (0.7 * charge) + ')'); gr.addColorStop(1, 'rgba(255,230,90,0)');
          ctx.fillStyle = gr; ctx.fillRect(-58, -66, 116, 116);
        }
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, 38); ctx.quadraticCurveTo(-5, 18, 0, 6 + bob);
        ctx.strokeStyle = OUT; ctx.lineWidth = 12; ctx.stroke(); ctx.strokeStyle = '#46d65f'; ctx.lineWidth = 6.5; ctx.stroke();
        oEll(-15, 27, 14, 6.5, '#46d65f', -0.5, 2.6); oEll(15, 23, 14, 6.5, '#3cc656', 0.5, 2.6);
        for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * 0.25; oEll(Math.cos(a) * 23, Math.sin(a) * 23 - 8 + bob, 13, 8.2, i % 2 ? '#ffd23f' : '#ffbf1a', a, 2.6); }
        oCirc(0, -8 + bob, 17, rgr(0, -8 + bob, 17, '#e39a52', '#8a4e1e'), 3);
        gloss(-6, -16 + bob, 6.5, 3.4, -0.5, 0.45);
        face(0, -11 + bob, { gap: 12, size: 3.3, mood: 'happy', mouth: 'smile' });
        break;
      }
      case 'cactus': {
        shadow(0, 37, 27);
        oRR(-34, -14, 15, 12, 6, '#2fcf7f', 2.8); oRR(-34, -31, 12, 22, 6, '#2fcf7f', 2.8);
        const bx = 13 - rec * 8;
        oRR(bx, -14, 33, 19, 9, lgr(0, -14, 0, 5, '#7bf5c0', '#1fa86f'), 3);
        ell(bx + 32, -4.5, 3.6, 7.5, '#0a2b1f');
        const g = ctx.createLinearGradient(-21, 0, 21, 0); g.addColorStop(0, '#1fb077'); g.addColorStop(0.4, '#5bf0b0'); g.addColorStop(1, '#1a9a66');
        oRR(-21, -35, 42, 74, 21, g, 3.2);
        ctx.strokeStyle = 'rgba(0,90,50,.35)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
        [-10, 0, 10].forEach(dx => { ctx.beginPath(); ctx.moveTo(dx, -26); ctx.lineTo(dx, 32); ctx.stroke(); });
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        [[-17, -2], [17, -24], [-16, 20], [18, 14], [2, 30]].forEach(a => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0] + (a[0] < 0 ? -5 : 5), a[1] - 3); ctx.stroke(); });
        gloss(-12, -12, 3.6, 15, 0.05, 0.35);
        for (let i = 0; i < 5; i++) oCirc(-9 + i * 4.6, -38 + (i % 2) * 2.4, 5, '#ff5fa2', 2);
        oCirc(0, -37, 4, '#ffe066', 2);
        face(2, -14, { gap: 16, size: 3.7, mood: 'angry', mouth: 'grit', my: 1 });
        break;
      }
      case 'brocoli': {
        shadow(0, 37, 27);
        oRR(-10, 2, 20, 36, 8, lgr(-10, 0, 10, 0, '#b5ee8e', '#7ccb59'), 3);
        const bx = 13 - rec * 8;
        [-23, -3].forEach(by => {
          oRR(bx, by, 29, 14, 7, lgr(0, by, 0, by + 14, '#a8ec6c', '#5ab02e'), 3);
          ell(bx + 29, by + 7, 3, 5.8, '#10300f');
        });
        [[-17, 2, 14], [17, 2, 14], [-9, 11, 13], [9, 11, 13], [-17, -14, 16], [17, -14, 16], [0, -26, 18], [0, -7, 19]].forEach((a, i) => {
          oCirc(a[0], a[1], a[2], rgr(a[0], a[1], a[2], i % 2 ? '#8af5a0' : '#5fe07f', i % 2 ? '#2aa956' : '#22a04c'), 3);
        });
        gloss(-8, -28, 6, 3.2, -0.5, 0.4);
        face(0, -8, { gap: 15, size: 3.6, mood: 'angry', mouth: 'open', my: 0 });
        break;
      }
      case 'myrtille': {
        shadow(0, 37, 27);
        oEll(-15, 32, 15, 6.5, '#3fd068', -0.3, 2.6); oEll(15, 32, 15, 6.5, '#3fd068', 0.3, 2.6);
        const bx = 18 - rec * 8;
        oRR(bx, -15, 28, 17, 8, lgr(0, -15, 0, 2, '#f2fbff', '#a9dcff'), 3);
        ell(bx + 28, -6.5, 3, 6, '#173a66');
        oCirc(0, -4, 28, rgr(0, -4, 28, '#bcd9ff', '#3558e0'), 3.4);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) { const an = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 4 : 9; ctx.lineTo(Math.cos(an) * r, -30 + Math.sin(an) * r); }
        ctx.closePath(); OF('#dff4ff', 2.4);
        gloss(-11, -17, 9, 4.2, -0.6, 0.55);
        const tw = 0.5 + 0.5 * Math.sin(t * 4);
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 + tw * 0.5) + ')'; ctx.lineWidth = 2; ctx.lineCap = 'round';
        [[-20, -8], [18, 12], [-10, 16]].forEach(a => { ctx.beginPath(); ctx.moveTo(a[0] - 4, a[1]); ctx.lineTo(a[0] + 4, a[1]); ctx.moveTo(a[0], a[1] - 4); ctx.lineTo(a[0], a[1] + 4); ctx.stroke(); });
        face(1, -7, { gap: 15, size: 3.7, mood: 'angry', mouth: 'grit', my: 1 });
        break;
      }
      case 'citrouille': {
        const hr = p ? p.hp / p.maxHp : 1;
        ctx.scale(1, p && p.hit > 0 ? 0.97 : 1);
        shadow(0, 38, 40);
        oEll(-21, 6, 19, 29, '#ff8a1f', 0, 3); oEll(21, 6, 19, 29, '#ff8a1f', 0, 3);
        oEll(-10, 6, 18, 31, '#ff9d33', 0, 3); oEll(10, 6, 18, 31, '#ff9d33', 0, 3); oEll(0, 6, 17, 32, '#ffb04a', 0, 3);
        oRR(-5, -37, 10, 13, 3, '#3dbb61', 2.6);
        ctx.strokeStyle = '#3dbb61'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(5, -33); ctx.quadraticCurveTo(15, -39, 13, -28); ctx.stroke();
        gloss(-24, -6, 5, 14, 0.2, 0.4);
        oPoly([[-20, -14], [-5, -5], [-20, -3]], '#ffe066', 2.6);
        oPoly([[20, -14], [5, -5], [20, -3]], '#ffe066', 2.6);
        oPoly([[-18, 8], [-11, 17], [-6, 9], [0, 18], [6, 9], [11, 17], [18, 8], [15, 24], [-15, 24]], '#ffe066', 2.6);
        if (hr < 0.66) { ctx.strokeStyle = '#4a1d00'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-8, -32); ctx.lineTo(-14, -20); ctx.lineTo(-7, -10); ctx.stroke(); }
        if (hr < 0.33) { ctx.strokeStyle = '#4a1d00'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(22, -10); ctx.lineTo(13, 4); ctx.lineTo(25, 14); ctx.moveTo(-28, 12); ctx.lineTo(-19, 27); ctx.stroke(); }
        break;
      }
      case 'piment': {
        const k = p ? 1 - p.timer / 0.9 : 0;
        const flash = p && p.timer < 0.5 && Math.floor(t * 18) % 2 === 0;
        ctx.scale(1 + k * 0.25, 1 + k * 0.25);
        shadow(0, 38, 25);
        ctx.save(); ctx.rotate(-0.12);
        ctx.beginPath(); ctx.moveTo(-16, -22);
        ctx.bezierCurveTo(-30, -2, -20, 28, 6, 38); ctx.bezierCurveTo(28, 42, 36, 26, 24, 22);
        ctx.bezierCurveTo(10, 14, 14, -6, 16, -20); ctx.bezierCurveTo(10, -34, -8, -34, -16, -22); ctx.closePath();
        OF(flash ? lgr(-20, -20, 20, 30, '#fff2c0', '#ffd23f') : lgr(-20, -20, 20, 30, '#ff7a7a', '#d3061f'), 3.2);
        gloss(-13, -8, 3.6, 12, 0.15, 0.45);
        oRR(-7, -43, 14, 15, 5, '#2ecc71', 2.8);
        ctx.restore();
        face(1, -12, { gap: 15, size: 3.6, mood: 'angry', mouth: 'grit', my: 0 });
        if (p) {
          const fl = 6 + Math.sin(t * 25) * 3;
          oPoly([[-8, -44], [0, -44 - fl - k * 20], [8, -44]], '#ffb02e', 2.4);
        }
        break;
      }
      case 'dionee': {
        let gape = 0.5 + Math.sin(t * 3) * 0.08;
        if (p) {
          if (p.bite > 0) gape = 0.05 + (1 - p.bite / 0.35) * 0.5;
          else if (p.state === 'chew') gape = 0.08 + Math.abs(Math.sin(t * 9)) * 0.1;
        }
        shadow(0, 38, 27);
        ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-6, 38); ctx.quadraticCurveTo(-12, 20, -4, 6);
        ctx.strokeStyle = OUT; ctx.lineWidth = 13; ctx.stroke(); ctx.strokeStyle = '#46d65f'; ctx.lineWidth = 7.5; ctx.stroke();
        oEll(-19, 32, 13, 6, '#46d65f', -0.4, 2.6);
        ctx.save(); ctx.translate(-14, -4);
        ctx.beginPath(); ctx.ellipse(18, 0, 25, Math.max(2, gape * 34), 0, 0, TAU); ctx.fillStyle = lgr(0, -10, 0, 12, '#6a0f4f', '#c0287f'); ctx.fill();
        ctx.save(); ctx.rotate(gape);
        ctx.beginPath(); ctx.ellipse(18, 0, 28, 17, 0, 0, Math.PI); ctx.closePath(); OF(lgr(0, 0, 0, 17, '#b04ae6', '#8a2fc6'), 3);
        ctx.fillStyle = '#fff'; ctx.lineWidth = 1.6; ctx.strokeStyle = OUT;
        for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-4 + i * 9, 0); ctx.lineTo(1 + i * 9, -8); ctx.lineTo(6 + i * 9, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        ctx.restore();
        ctx.save(); ctx.rotate(-gape);
        ctx.beginPath(); ctx.ellipse(18, 0, 28, 22, 0, Math.PI, TAU); ctx.closePath(); OF(lgr(0, -22, 0, 0, '#d46bff', '#a23fe0'), 3);
        ctx.fillStyle = '#fff'; ctx.lineWidth = 1.6; ctx.strokeStyle = OUT;
        for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-4 + i * 9, 0); ctx.lineTo(1 + i * 9, 8); ctx.lineTo(6 + i * 9, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        circ(8, -13, 3.2, '#ff7ad9'); circ(26, -17, 2.8, '#ff7ad9'); circ(36, -9, 2.2, '#ff7ad9');
        gloss(10, -17, 8, 2.8, -0.2, 0.5);
        face(15, -9, { gap: 9, size: 3, mood: 'angry', look: 1.6 });
        ctx.restore();
        ctx.restore();
        break;
      }
      case 'radis': {
        const armed = p ? p.arm <= 0 : true;
        oEll(0, 28, 31, 11, '#7a4a24', 0, 3); oEll(0, 25, 26, 8, '#9a6534', 0, 2); ell(-8, 24, 5, 2, '#b58250');
        if (armed) {
          oEll(-9, 5, 6, 14, '#46d65f', -0.5, 2.6); oEll(9, 5, 6, 14, '#3cc656', 0.5, 2.6); oEll(0, 1, 6, 15, '#52e46b', 0, 2.6);
          oCirc(0, 16, 15, rgr(0, 16, 15, '#ff9ab8', '#d9254a'), 3);
          gloss(-6, 10, 4.4, 2.6, -0.5, 0.5);
          face(0, 14, { gap: 11, size: 2.6, mood: 'angry', mouth: 'grit', my: 0 });
          const on = Math.floor(t * 4) % 2 === 0;
          limb(0, 0, 0, -16, 2.4, OUT);
          oCirc(0, -18, on ? 4.6 : 3, on ? '#ff3b3b' : '#8a1a1a', 2);
          if (on) { ctx.fillStyle = 'rgba(255,60,60,.28)'; ctx.beginPath(); ctx.arc(0, -18, 13, 0, TAU); ctx.fill(); }
        } else {
          oEll(-5, 19, 4.5, 9, '#46d65f', -0.4, 2.4); oEll(1, 18, 4.5, 10, '#52e46b', 0, 2.4); oEll(7, 19, 4.5, 9, '#3cc656', 0.4, 2.4);
          oRR(-13, 35, 26, 5, 2.5, 'rgba(255,255,255,.5)', 1.8);
          ctx.fillStyle = '#ffd23f'; rr(-13, 35, 26 * (1 - (p ? p.arm : 8) / 8), 5, 2.5); ctx.fill();
        }
        break;
      }
    }
    ctx.restore();
  }

  // ============================================================
  // DESSIN — MONSTRES
  // ============================================================
  function drawEnemy(z, gyO, mul) {
    const T = ZTYPES[z.kind];
    const sc = (T.scale || 1) * (mul || 1);
    const gy = gyO !== undefined ? gyO : rowCY(z.row) + 30;
    let yo = 0;
    if (z.state === 'jump') yo = -Math.sin(Math.PI * clamp(z.jt / JUMP_T, 0, 1)) * 64;
    if (z.swallowed) return;

    ctx.save();
    ctx.translate(z.x, gy + 2); ctx.scale(1, 0.34);
    const zg = ctx.createRadialGradient(0, 0, 2, 0, 0, 44 * sc);
    zg.addColorStop(0, 'rgba(' + ZAUR[z.kind] + ',.40)'); zg.addColorStop(1, 'rgba(' + ZAUR[z.kind] + ',0)');
    ctx.fillStyle = zg; ctx.fillRect(-46 * sc, -46 * sc, 92 * sc, 92 * sc);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.32)';
    ctx.beginPath(); ctx.ellipse(z.x, gy + 1, 24 * sc, 7 * sc, 0, 0, TAU); ctx.fill();
    ctx.translate(z.x + (z.eating ? Math.sin(z.ph * 3) * 1.3 : 0), gy + yo);
    if (z.dead) {
      const k = clamp(z.dieT / 0.8, 0, 1);
      ctx.rotate(k * 1.4); ctx.translate(0, k * 8); ctx.globalAlpha = 1 - k * k;
    }
    ctx.scale(sc, sc);
    if (z.slow > 0) {
      ell(0, -38, 30, 50, 'rgba(120,220,255,.16)');
      ctx.fillStyle = 'rgba(190,240,255,.8)';
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-18 + i * 12, 0); ctx.lineTo(-14 + i * 12, -9); ctx.lineTo(-10 + i * 12, 0); ctx.closePath(); ctx.fill(); }
    }
    paintEnemy(z);
    if (z.flash > 0 && !z.dead) {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5;
      paintEnemy(z);
    }
    ctx.restore();
  }

  function paintEnemy(z) {
    const sw = Math.sin(z.ph) * 7;
    const ay = -46 + Math.sin(z.ph * (z.eating ? 2.2 : 1)) * 3;
    const k = z.kind;

    if (k === 'momie') {
      const band = lgr(-15, -58, 15, -22, '#fbefcf', '#dccb9c');
      limbO(4, -26, 4 + sw, -4, 11, '#d9c895'); oEll(5 + sw, -2, 9.5, 4.8, '#d9c895', 0, 2.6);
      limbO(-4, -26, -4 - sw, -4, 11, '#f1e3bd'); oEll(-6 - sw, -2, 9.5, 4.8, '#f1e3bd', 0, 2.6);
      limbO(2, -46, -30, ay + 6, 9, '#d6c598');
      oRR(-16, -59, 32, 37, 11, band, 3.2);
      ctx.strokeStyle = 'rgba(110,80,30,.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-14, -54 + i * 7); ctx.lineTo(14, -47 + i * 7); ctx.stroke(); }
      gloss(-9, -48, 3, 9, 0.1, 0.4);
      limbO(-8, -50, -42, ay, 9.5, '#f1e3bd'); oCirc(-46, ay, 6.5, '#fbefcf', 2.8); oCirc(-37, ay - 4, 3.4, '#fbefcf', 2); oCirc(-37, ay + 5, 3.4, '#fbefcf', 2);
      ctx.strokeStyle = OUT; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(11, -66);
      for (let i = 1; i <= 5; i++) ctx.lineTo(11 + i * 6, -66 + Math.sin(z.ph * 2 + i) * 4 + i * 2); ctx.stroke();
      ctx.strokeStyle = '#f1e3bd'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(11, -66);
      for (let i = 1; i <= 5; i++) ctx.lineTo(11 + i * 6, -66 + Math.sin(z.ph * 2 + i) * 4 + i * 2); ctx.stroke();
      oCirc(-2, -72, 17, rgr(-2, -72, 17, '#fff6dc', '#dcc99a'), 3.2);
      ctx.save(); ctx.beginPath(); ctx.arc(-2, -72, 16, 0, TAU); ctx.clip();
      ctx.strokeStyle = 'rgba(110,80,30,.5)'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-20, -86 + i * 7); ctx.lineTo(18, -79 + i * 7); ctx.stroke(); }
      ctx.restore();
      oRR(-17, -80, 27, 11, 5.5, '#2a0f0a', 2.6);
      ctx.fillStyle = 'rgba(255,60,40,.35)'; ctx.beginPath(); ctx.arc(-9, -75, 8, 0, TAU); ctx.arc(2, -75, 8, 0, TAU); ctx.fill();
      oEll(-9, -75, 4.4, 3.8, '#ff3b2f', 0, 1.6); oEll(2, -75, 4.4, 3.8, '#ff3b2f', 0, 1.6);
      circ(-8, -75, 1.5, '#ffd0a0'); circ(3, -75, 1.5, '#ffd0a0');
      ctx.strokeStyle = OUT; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-16, -84); ctx.lineTo(-5, -78.5); ctx.moveTo(10, -84); ctx.lineTo(-1, -78.5); ctx.stroke();
      oEll(-5, -63, 5.6, 4.6, '#3a0d0d', 0, 2.2);
      return;
    }

    if (k === 'casque' || k === 'chevalier') {
      const bone = '#faf5e6', boneD = '#d8d0b8';
      limbO(3, -28, 3 + sw, -4, 6, boneD); oEll(5 + sw, -2, 8.5, 4.2, boneD, 0, 2.4);
      limbO(-3, -28, -3 - sw, -4, 6, bone); oEll(-6 - sw, -2, 8.5, 4.2, bone, 0, 2.4);
      limbO(2, -46, -30, ay + 6, 5, boneD);
      oRR(-11, -34, 22, 9, 3.5, bone, 2.6);
      oRR(-15, -61, 30, 29, 9, '#3a2150', 3);
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(0, -55 + i * 6.4, 13 - i * 1.1, 3.4, 0, 0, TAU); ctx.strokeStyle = OUT; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = bone; ctx.lineWidth = 3; ctx.stroke(); }
      limbO(0, -33, 0, -62, 4.5, bone);
      limbO(-8, -52, -40, ay, 5.5, bone); oCirc(-42, ay, 5, bone, 2.4); oCirc(-32, ay + 6, 4, boneD, 2);
      oCirc(-2, -73, 15, rgr(-2, -73, 15, '#ffffff', '#e2d9bd'), 3.2);
      oRR(-12, -66, 17, 9, 3.5, bone, 2.4);
      oEll(-8.5, -75, 4.8, 5.6, '#1a1226', 0, 2); oEll(1.5, -75, 4.8, 5.6, '#1a1226', 0, 2);
      circ(-8.5, -75, 2.2, '#ff9f1c'); circ(1.5, -75, 2.2, '#ff9f1c');
      ctx.strokeStyle = OUT; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-15, -82); ctx.lineTo(-5, -77); ctx.moveTo(11, -82); ctx.lineTo(1, -77); ctx.stroke();
      ctx.fillStyle = '#1a1226'; ctx.beginPath(); ctx.moveTo(-3.5, -70); ctx.lineTo(-1, -66.5); ctx.lineTo(-6, -66.5); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-10 + i * 4.2, -63); ctx.lineTo(-10 + i * 4.2, -59.5); ctx.stroke(); }

      if (z.armor > 0) {
        const cracked = z.hp - z.base < z.armor * 0.5;
        if (k === 'casque') {
          ctx.beginPath(); ctx.arc(-2, -75, 18, Math.PI, 0); ctx.lineTo(16, -72); ctx.lineTo(-20, -72); ctx.closePath();
          OF(lgr(-18, -92, 14, -72, '#d6a06e', '#8a5a36'), 3.2);
          oRR(-22, -76, 40, 7, 3.5, '#b07a4a', 2.8);
          circ(-10, -85, 1.8, '#2c1d12'); circ(6, -85, 1.8, '#2c1d12');
          gloss(-9, -86, 7, 2.6, -0.4, 0.5);
          if (cracked) { ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(2, -92); ctx.lineTo(-2, -84); ctx.lineTo(4, -78); ctx.stroke(); }
        } else {
          const sg = ctx.createLinearGradient(-16, 0, 16, 0); sg.addColorStop(0, '#e6ebf5'); sg.addColorStop(0.5, '#a5afc2'); sg.addColorStop(1, '#6f7a8e');
          oRR(-17, -92, 34, 32, 10, sg, 3.2);
          oRR(-15, -78, 28, 7, 3, '#100c18', 2.4);
          ctx.fillStyle = '#ff3b3b'; ctx.fillRect(-12, -76.5, 7, 4); ctx.fillRect(-1, -76.5, 7, 4);
          ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-1, -92); ctx.lineTo(-1, -79); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-2, -92); ctx.quadraticCurveTo(14, -114 + Math.sin(z.ph * 2) * 2, 30, -86); ctx.quadraticCurveTo(14, -98, 4, -90); ctx.closePath(); OF('#b84cff', 2.8);
          oRR(-16, -62, 32, 29, 8, sg, 3.2);
          ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-9, -57); ctx.lineTo(-9, -40); ctx.stroke();
          oEll(-15, -60, 10, 6.5, '#b4bdcd', 0, 2.8); oEll(15, -60, 9, 6.5, '#9aa4b6', 0, 2.8);
          gloss(-8, -88, 4, 7, 0.1, 0.5);
          if (cracked) { ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(5, -63); ctx.lineTo(0, -52); ctx.lineTo(8, -44); ctx.stroke(); }
        }
      }
      return;
    }

    if (k === 'vampire') {
      const jumping = z.state === 'jump';
      if (jumping) {
        const fl = Math.sin(z.ph * 2.2) * 10;
        oPoly([[8, -56], [48, -86 + fl], [40, -62], [52, -48 + fl], [30, -44], [16, -36]], '#40125c', 3);
        oPoly([[-6, -56], [-30, -84 - fl], [-26, -60], [-34, -48 - fl], [-16, -44]], '#40125c', 3);
      } else {
        ctx.beginPath(); ctx.moveTo(8, -60); ctx.quadraticCurveTo(38 + Math.sin(z.ph) * 3, -40, 31, -6); ctx.lineTo(8, -10); ctx.closePath(); OF('#40125c', 3);
        ctx.beginPath(); ctx.moveTo(8, -56); ctx.quadraticCurveTo(26, -40, 23, -12); ctx.lineTo(8, -12); ctx.closePath(); ctx.fillStyle = '#d2123f'; ctx.fill();
      }
      limbO(4, -28, 4 + sw, -4, 10, '#2a1d44'); oEll(2 + sw, -2, 9, 4.4, '#120b20', 0, 2.4);
      limbO(-4, -28, -4 - sw, -4, 10, '#3a2a5e'); oEll(-6 - sw, -2, 9, 4.4, '#120b20', 0, 2.4);
      oRR(-16, -61, 32, 37, 10, lgr(-16, -61, 16, -24, '#3d2c66', '#241a3a'), 3.2);
      oPoly([[-10, -59], [-2, -36], [6, -59]], '#fbf8ff', 2.4);
      oPoly([[-2, -57], [-10, -62], [-10, -54]], '#e0113f', 2); oPoly([[-2, -57], [6, -62], [6, -54]], '#e0113f', 2);
      limbO(-8, -52, -42, ay, 8.5, '#3d2c66'); oCirc(-45, ay, 5.5, '#efe8ff', 2.6);
      limbO(2, -46, -30, ay + 6, 8.5, '#2a1d44'); oCirc(-33, ay + 6, 5, '#e0d6f5', 2.4);
      oCirc(-2, -73, 15.5, rgr(-2, -73, 15.5, '#ffffff', '#d9cdf0'), 3.2);
      ctx.beginPath(); ctx.moveTo(-18, -74); ctx.quadraticCurveTo(-8, -98, 14, -80); ctx.lineTo(10, -74); ctx.lineTo(-2, -83); ctx.lineTo(-10, -72); ctx.closePath(); OF('#120b20', 2.8);
      oPoly([[-14, -78], [-21, -91], [-9, -82]], '#120b20', 2.4);
      oEll(-9, -74, 4.2, 4, '#ffffff', 0, 1.8); oEll(1, -74, 4.2, 4, '#ffffff', 0, 1.8);
      circ(-9.5, -74, 2.4, '#ff2e63'); circ(0.5, -74, 2.4, '#ff2e63');
      ctx.strokeStyle = OUT; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-15, -81); ctx.lineTo(-5, -77); ctx.moveTo(11, -81); ctx.lineTo(1, -77); ctx.stroke();
      oRR(-10, -67, 11, 5, 2, '#5a0f20', 1.8);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-9, -66); ctx.lineTo(-7, -60); ctx.lineTo(-5, -66); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-3, -66); ctx.lineTo(-1, -60); ctx.lineTo(1, -66); ctx.closePath(); ctx.fill(); ctx.stroke();
      return;
    }

    if (k === 'golem') {
      const stg = lgr(-26, -74, 26, -26, '#aab1c2', '#69707f');
      oRR(-23, -33, 18, 33, 5, '#737a89', 3); oRR(5 + sw * 0.4, -33, 18, 33, 5, '#8a91a1', 3);
      limbO(-22, -58, -54, ay + 4, 15, '#737a89'); oRR(-67, ay - 5, 22, 22, 7, '#8a91a1', 3);
      oRR(-27, -75, 54, 49, 10, stg, 3.4);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(77,225,255,.4)'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(-18, -70); ctx.lineTo(-8, -52); ctx.lineTo(-16, -38); ctx.moveTo(14, -72); ctx.lineTo(8, -58); ctx.lineTo(20, -44); ctx.stroke();
      ctx.strokeStyle = '#7ff0ff'; ctx.lineWidth = 2.6; ctx.stroke();
      const pul = 5.5 + Math.sin(z.ph * 1.4) * 1.2;
      ctx.fillStyle = 'rgba(77,225,255,.35)'; ctx.beginPath(); ctx.arc(0, -50, pul + 7, 0, TAU); ctx.fill();
      oCirc(0, -50, pul, '#5ae6ff', 2.4); circ(0, -50, pul * 0.45, '#ffffff');
      gloss(-18, -66, 4, 9, 0.2, 0.35);
      limbO(22, -58, 6, ay - 10, 13, '#8a91a1');
      oRR(-16, -97, 32, 25, 8, '#8f96a7', 3.2);
      oRR(-12, -90, 10, 6, 2, '#5ae6ff', 1.8); oRR(1, -90, 10, 6, 2, '#5ae6ff', 1.8);
      ctx.strokeStyle = OUT; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(-15, -95); ctx.lineTo(-3, -90); ctx.moveTo(15, -95); ctx.lineTo(3, -90); ctx.stroke();
      oRR(-9, -79, 18, 4, 1.5, '#2a2f3a', 1.8);
      return;
    }
  }

  function drawCart(c) {
    const y = rowCY(c.row) + 14, x = c.x;
    ctx.save(); ctx.translate(x, y);
    if (c.st === 'run') ctx.translate(0, Math.sin(S.anim * 60) * 1);
    shadow(0, 21, 26);
    limbO(-22, -6, -31, -24, 3.5, '#9aa3b5');
    oRR(-23, -11, 42, 28, 8, lgr(0, -11, 0, 17, '#ff6a7a', '#c4182f'), 3);
    gloss(-8, -5, 10, 3, 0, 0.45);
    ctx.fillStyle = '#ffe066'; ctx.fillRect(-21, 3, 38, 4); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.strokeRect(-21, 3, 38, 4);
    oPoly([[19, -14], [30, -18], [30, 17], [19, 17]], lgr(19, 0, 30, 0, '#e8edf7', '#a9b3c8'), 2.8);
    oCirc(-9, -15, 4.2, '#ffe066', 2);
    oCirc(-12, 18, 8, '#3a3a52', 2.8); circ(-12, 18, 3, '#c5c9db'); oCirc(12, 18, 8, '#3a3a52', 2.8); circ(12, 18, 3, '#c5c9db');
    ctx.restore();
  }

  // ============================================================
  // DESSIN — SCÈNE
  // ============================================================
  function drawOrb(x, y, a, rot) {
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha = a;
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,240,150,.85)'); g.addColorStop(1, 'rgba(255,220,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fill();
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate(i / 8 * TAU + rot);
      oPoly([[13, -4.5], [24, 0], [13, 4.5]], '#ffd23f', 2.2);
      ctx.restore();
    }
    oCirc(0, 0, 13, rgr(0, 0, 13, '#fffbb8', '#ffc21a'), 2.8);
    gloss(-4, -5, 4.5, 2.4, -0.5, 0.7);
    ctx.restore();
  }

  function drawScene() {
    const sh = S.shake > 0 ? S.shake : 0;
    ctx.save();
    if (sh) ctx.translate(rand(-1, 1) * sh * 14, rand(-1, 1) * sh * 14);
    ctx.drawImage(bg, 0, 0);

    if (theme.mist) {
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < 2; i++) {
        const mx = ((S.anim * (9 + i * 6) + i * 480) % (W + 420)) - 380;
        ctx.drawImage(mist, mx, GY + 270 + i * 160);
      }
      ctx.globalAlpha = 1;
    }

    // case survolée
    const cell = cellAt(mouse.x, mouse.y);
    if (cell && S.sel && !S.paused) {
      const occ = S.grid[cell.r][cell.c];
      ctx.fillStyle = S.sel === 'shovel' ? (occ ? 'rgba(255,80,80,.28)' : 'rgba(255,255,255,.04)') : (occ ? 'rgba(255,80,80,.2)' : 'rgba(94,255,196,.22)');
      ctx.fillRect(GX + cell.c * CW, GY + cell.r * CH, CW, CH);
      if (S.sel !== 'shovel' && !occ) {
        ctx.globalAlpha = 0.55;
        drawPlant(S.sel, GX + cell.c * CW + CW / 2, rowCY(cell.r), S.anim, null);
        ctx.globalAlpha = 1;
      }
    }
    if (S.flashT > 0 && S.flashCell) {
      ctx.fillStyle = 'rgba(255,60,60,' + (S.flashT * 0.8) + ')';
      ctx.fillRect(GX + S.flashCell.c * CW, GY + S.flashCell.r * CH, CW, CH);
    }

    // lucioles
    if (theme.fly === 'firefly') {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      flies.forEach(f => {
        const a = 0.4 + 0.5 * Math.sin(f.p);
        ctx.fillStyle = 'rgba(255,240,150,' + (a * 0.32) + ')'; ctx.beginPath(); ctx.arc(f.x, f.y, 10, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,230,' + a + ')'; ctx.beginPath(); ctx.arc(f.x, f.y, 2.2, 0, TAU); ctx.fill();
      });
      ctx.restore();
    } else {
      const cols = ['#ff8ad8', '#ffd23f', '#7cc7ff', '#ffffff', '#ff9f6b'];
      flies.forEach((f, i) => {
        if (i > 12) return;
        const fl = Math.abs(Math.sin(f.p * 2.2)), c = cols[i % cols.length];
        ctx.save(); ctx.translate(f.x, f.y);
        ctx.fillStyle = c; ctx.strokeStyle = OUT; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.ellipse(-3.5, -1, 3.8 * (0.35 + fl * 0.65), 5, -0.4, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(3.5, -1, 3.8 * (0.35 + fl * 0.65), 5, 0.4, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = OUT; ctx.fillRect(-0.8, -4, 1.6, 8);
        ctx.restore();
      });
    }

    S.carts.forEach(drawCart);

    // plantes + monstres, allée par allée (ordre de profondeur)
    for (let r = 0; r < ROWS; r++) {
      S.plants.forEach(p => {
        if (p.r !== r) return;
        ctx.save();
        { const k = p.pop > 0 ? 1 - p.pop / 0.3 : 1, sc = p.pop > 0 ? 1 + Math.sin(k * Math.PI) * 0.22 * (1 - k) : 1;
          ctx.translate(p.cx, p.cy + 36); ctx.scale(1.1 / sc * (p.pop > 0 ? 1 + (1 - k) * 0.1 : 1), 1.1 * sc); ctx.translate(-p.cx, -p.cy - 36); }
        if (p.hit > 0) ctx.globalAlpha = 0.85;
        drawPlant(p.key, p.cx, p.cy, S.t + p.c, p);
        ctx.restore();
      });
      S.zombies.forEach(z => { if (z.row === r) drawEnemy(z); });
    }

    // projectiles
    S.shots.forEach(sh => {
      for (let i = 1; i <= 3; i++) { ctx.fillStyle = (sh.ice ? 'rgba(160,215,255,' : 'rgba(255,255,255,') + (0.4 - i * 0.1) + ')'; ctx.beginPath(); ctx.arc(sh.x - i * 8, sh.y, 6 - i, 0, TAU); ctx.fill(); }
      if (sh.ice) {
        ctx.beginPath();
        for (let i = 0; i < 12; i++) { const an = i * Math.PI / 6 + sh.t * 6, r = i % 2 ? 5 : 10; ctx.lineTo(sh.x + Math.cos(an) * r, sh.y + Math.sin(an) * r); }
        ctx.closePath(); OF('#bfefff', 2.4); circ(sh.x, sh.y, 3, '#fff');
      } else {
        oCirc(sh.x, sh.y, 7, rgr(sh.x, sh.y, 7, '#e8ff9a', '#6fcf2a'), 2.6); gloss(sh.x - 2, sh.y - 2.5, 2.4, 1.4, -0.5, 0.8);
      }
    });

    // lumières
    S.orbs.forEach(o => {
      let a = 1;
      if (o.st === 'rest' && o.life < 2) a = Math.floor(o.life * 8) % 2 ? 0.4 : 1;
      const bob = o.st === 'rest' ? Math.sin(o.r * 3) * 2 : 0;
      drawOrb(o.x, o.y + bob, a, o.r);
    });

    // effets
    S.fx.forEach(f => {
      if (f.ring) {
        ctx.strokeStyle = 'rgba(' + f.color + ',' + clamp(f.life / f.max, 0, 1) + ')'; ctx.lineWidth = 5 * (f.life / f.max) + 1;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke();
      } else if (f.text) {
        ctx.globalAlpha = clamp(f.life / f.max * 1.6, 0, 1);
        ctx.font = '800 ' + f.size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
        ctx.fillStyle = f.color; ctx.fillRect(f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
        ctx.globalAlpha = 1;
      }
    });
    ctx.restore();
  }

  // ============================================================
  // DESSIN — INTERFACE
  // ============================================================
  const CARD = { x0: 134, step: 80, w: 74, h: 80, y: 10 };
  const BTN = {
    shovel: { x: 786, w: 56 }, speed: { x: 848, w: 48 }, pause: { x: 902, w: 48 }, y: 10, h: 80
  };

  function drawTopBar() {
    // plateau en bois derrière les graines
    woodPanel(126, 3, 658, 90, 16);
    // compteur de lumière
    woodPanel(10, 6, 114, 84, 14);
    drawOrb(ORB_TARGET.x, ORB_TARGET.y - 8, 1, S.anim);
    ctext('LUMIÈRE', 68, 78, 11, '#fff4d6', 'center', '800');
    ctext(String(S.light), 102, 36, 30, S.noLightT > 0 && Math.floor(S.noLightT * 14) % 2 ? '#ff6b6b' : '#fff7c2', 'center', '900');

    // cartes
    PLANT_KEYS.forEach((k, i) => {
      const x = CARD.x0 + i * CARD.step, y = CARD.y, w = CARD.w, h = CARD.h;
      const P = PLANTS[k], cost = costOf(k), afford = S.light >= cost, cd = S.cd[k], ready = afford && cd <= 0, sel = S.sel === k;
      ctx.save();
      if (sel) ctx.translate(0, -3);
      if (sel) { ctx.shadowColor = '#fff27a'; ctx.shadowBlur = 16; }
      rr(x, y, w, h, 12);
      ctx.fillStyle = lgr(0, y, 0, y + h, sel ? '#fffbe0' : '#fff6da', sel ? '#ffe27a' : '#ffe2a2'); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = sel ? 4 : 3; ctx.strokeStyle = sel ? '#ff9f1c' : '#3b2210'; ctx.stroke();
      ctx.save(); rr(x, y, w, h, 12); ctx.clip();
      ctx.save(); ctx.translate(x + w / 2, y + 33); ctx.scale(0.5, 0.5); drawPlant(k, 0, 0, S.anim, null); ctx.restore();
      if (!ready) { ctx.fillStyle = 'rgba(70,45,20,.42)'; ctx.fillRect(x, y, w, h); }
      if (cd > 0) { ctx.fillStyle = 'rgba(30,15,5,.55)'; ctx.fillRect(x, y, w, h * clamp(cd / cdOf(k), 0, 1)); }
      ctx.restore();
      rr(x + 9, y + h - 22, w - 18, 17, 8.5); ctx.fillStyle = afford ? '#ffd23f' : '#ff9a8a'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#3b2210'; ctx.stroke();
      ptext(String(cost), x + w / 2, y + h - 13.5, 14, afford ? '#4a2a10' : '#8a1a10', 'center', '900');
      ptext(String(i + 1), x + 8, y + 11, 11, '#7a5230', 'left', '900');
      ctx.restore();
    });

    // boutons
    function btn(b, sel, label, drawIcon) {
      woodPanel(b.x, BTN.y, b.w, BTN.h, 12, sel);
      if (sel) { rr(b.x, BTN.y, b.w, BTN.h, 12); ctx.lineWidth = 4; ctx.strokeStyle = '#ffe066'; ctx.stroke(); }
      ctx.save(); ctx.translate(b.x + b.w / 2, BTN.y + 34); drawIcon(); ctx.restore();
      ctext(label, b.x + b.w / 2, BTN.y + BTN.h - 11, 10, '#fff4d6', 'center', '800');
    }
    btn(BTN.shovel, S.sel === 'shovel', 'PELLE (X)', () => {
      limbO(-8, 16, 8, -14, 4, '#e6b87a'); limbO(5, -17, 13, -21, 4, '#e6b87a');
      oPoly([[-19, 2], [-4, -4], [1, 18], [-14, 24]], lgr(-19, 0, 1, 0, '#f4f7ff', '#aab5cc'), 2.6);
    });
    btn(BTN.speed, S.speed === 2, S.speed === 2 ? 'x2' : 'x1', () => {
      const c = S.speed === 2 ? '#ffe066' : '#fff4d6';
      oPoly([[-15, -12], [0, 0], [-15, 12]], c, 2.6); oPoly([[0, -12], [15, 0], [0, 12]], c, 2.6);
    });
    btn(BTN.pause, S.paused, 'PAUSE (P)', () => {
      const c = S.paused ? '#ffe066' : '#fff4d6';
      oRR(-12, -13, 9, 26, 3, c, 2.6); oRR(3, -13, 9, 26, 3, c, 2.6);
    });

    // info-bulle de la carte survolée
    const hi = cardAt(mouse.x, mouse.y);
    if (hi >= 0 && !S.paused) {
      const P = PLANTS[PLANT_KEYS[hi]];
      const txt = P.name + ' — ' + P.tip;
      ctx.font = '800 14px ' + FONT;
      const tw = ctx.measureText(txt).width + 24;
      const tx = clamp(CARD.x0 + hi * CARD.step + CARD.w / 2 - tw / 2, 8, W - tw - 8);
      rr(tx, 106, tw, 30, 10); ctx.fillStyle = '#fff6da'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#3b2210'; ctx.stroke();
      ptext(txt, tx + 12, 121, 14, '#4a2a10', 'left', '800');
    }
  }

  function drawProgress() {
    const x = 300, y = 614, w = 360, h = 16;
    rr(x, y, w, h, 8); ctx.fillStyle = '#4a2a10'; ctx.fill();
    const p = S.total ? clamp(S.spawned / S.total, 0, 1) : 0;
    if (p > 0) { rr(x + 2, y + 2, Math.max(h - 4, (w - 4) * p), h - 4, 6); ctx.fillStyle = lgr(0, y, 0, y + h, '#b6ff7a', '#4fbf2a'); ctx.fill(); }
    rr(x, y, w, h, 8); ctx.lineWidth = 3; ctx.strokeStyle = '#3b2210'; ctx.stroke();
    S.marks.forEach(m => {
      const fx = x + w * m;
      limb(fx, y - 8, fx, y + h + 2, 2.4, '#3b2210'); oPoly([[fx, y - 8], [fx + 11, y - 4], [fx, y]], '#ff4d4d', 2);
    });
    oCirc(x + 2 + (w - 4) * p, y + h / 2, 9.5, '#fbefcf', 2.6);
    ctx.fillStyle = '#c4182f'; ctx.beginPath(); ctx.arc(x + 2 + (w - 4) * p - 3, y + h / 2 - 1, 1.8, 0, TAU); ctx.arc(x + 2 + (w - 4) * p + 3, y + h / 2 - 1, 1.8, 0, TAU); ctx.fill();
    ctext('NIVEAU ' + level, 22, 625, 15, '#fff4d6', 'left');
    ctext('Vaincus : ' + S.kills, W - 22, 625, 15, '#fff4d6', 'right');
    ctext(String(save.coins), W - 150, 625, 15, '#ffe066', 'right');
    drawCoin(W - 136, 625, 9);
  }

  function bandText(text, sub, y, h, col, a) {
    ctx.save(); ctx.globalAlpha = a;
    woodPanel(W / 2 - 350, y, 700, h, 24);
    ctext(text, W / 2, y + h / 2 - (sub ? 15 : 0), 46, col, 'center', '900');
    if (sub) ctext(sub, W / 2, y + h / 2 + 30, 20, '#fff4d6', 'center', '800');
    ctx.restore();
  }

  function drawOverlays() {
    if (S.intro > 0 && !S.won) {
      const a = clamp(Math.min(S.intro, 2.6 - S.intro) * 2.2, 0, 1);
      bandText('NIVEAU ' + level, theme.name + ' — défends ton potager !', 240, 130, '#b6ff7a', a);
    }
    if (level === 1 && !S.placed && S.intro <= 0 && S.hintT < 40) {
      ctx.save(); ctx.globalAlpha = 0.8 + 0.2 * Math.sin(S.anim * 4);
      woodPanel(W / 2 - 350, 554, 700, 44, 14); ctx.restore();
      ctext('1. Ramasse les lumières   2. Choisis une graine   3. Clique sur la pelouse', W / 2, 576, 17, '#fff4d6', 'center', '800');
    }
    if (S.banner) {
      const b = S.banner, a = clamp(Math.min(b.t, 3.4 - b.t) * 3, 0, 1);
      const flick = Math.floor(S.anim * 6) % 2 ? 1 : 0.85;
      bandText(b.text, null, 262, 84, '#ff6b5b', a * flick);
    }
    if (S.paused) {
      ctx.fillStyle = 'rgba(40,22,8,.55)'; ctx.fillRect(0, BAR_H, W, H - BAR_H);
      ctext('PAUSE', W / 2, 290, 72, '#ffe066');
      ctext('Clique ou appuie sur P pour reprendre', W / 2, 360, 22, '#fff4d6', 'center', '800');
    }
    if (S.lost) {
      const a = clamp(S.loseT / 0.6, 0, 1);
      ctx.fillStyle = 'rgba(160,0,30,' + (0.28 * a + 0.1 * Math.sin(S.loseT * 12)) + ')'; ctx.fillRect(0, 0, W, H);
      bandText('ILS ONT ENVAHI TA MAISON !', 'Score : ' + score + '   •   +' + S.coinsRun + ' pièces gagnées', 240, 130, '#ff6b5b', a);
    }
    if (S.won) {
      const a = clamp(S.winT / 0.5, 0, 1);
      ctx.fillStyle = 'rgba(40,22,8,' + (0.5 * a) + ')'; ctx.fillRect(0, BAR_H, W, H - BAR_H);
      ctx.save(); ctx.globalAlpha = a;
      woodPanel(W / 2 - 330, 186, 660, 304, 26);
      ctext('NIVEAU ' + level + ' TERMINÉ !', W / 2, 236, 48, '#b6ff7a');
      ctext('Bonus : +' + S.bonus + ' points', W / 2, 296, 24, '#fff4d6', 'center', '800');
      ctext('+' + S.coinsRun + ' pièces gagnées (total : ' + save.coins + ')', W / 2, 336, 24, '#ffe066', 'center', '900');
      ctext('Score : ' + score, W / 2, 372, 20, '#fff4d6', 'center', '800');
      if (S.winT > 0.8) {
        uiButton(R.winNext, '▶ NIVEAU SUIVANT', 'primary');
        uiButton(R.winShop, 'ATELIER', 'gold', canBuyAny() ? 'des améliorations t\'attendent !' : null);
      }
      ctx.restore();
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawScene();
    if (mode === 'play') { drawTopBar(); drawProgress(); drawOverlays(); }
    else if (mode === 'title') drawTitle();
    else drawShop();
  }

  // ============================================================
  // MENUS : TITRE + ATELIER D'AMÉLIORATIONS
  // ============================================================
  const inR = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const R = {
    play:    { x: W / 2 - 150, y: 300, w: 300, h: 74 },
    shop:    { x: W / 2 - 150, y: 390, w: 300, h: 68 },
    lvPrev:  { x: W / 2 - 150, y: 476, w: 56, h: 46 },
    lvNext:  { x: W / 2 + 94, y: 476, w: 56, h: 46 },
    back:    { x: W - 190, y: 18, w: 160, h: 46 },
    winNext: { x: W / 2 - 262, y: 410, w: 240, h: 62 },
    winShop: { x: W / 2 + 22, y: 410, w: 240, h: 62 }
  };
  const SHOP = { tabX: 28, tabY: 84, tabW: 232, tabH: 52, tabGap: 6, px: 280, py: 84, pw: 652, ph: 522 };
  const tabRect = i => ({ x: SHOP.tabX, y: SHOP.tabY + i * (SHOP.tabH + SHOP.tabGap), w: SHOP.tabW, h: SHOP.tabH });
  const rowRect = i => ({ x: SHOP.px + 16, y: 236 + i * 122, w: SHOP.pw - 32, h: 110 });
  const buyRect = i => { const r = rowRect(i); return { x: r.x + r.w - 206, y: r.y + 27, w: 190, h: 56 }; };

  function drawCoin(x, y, r) {
    ctx.save();
    ctx.shadowColor = '#ffb800'; ctx.shadowBlur = r;
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, '#fff6b0'); g.addColorStop(0.6, '#ffd23f'); g.addColorStop(1, '#d98e00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#a86a00'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.stroke();
    ctx.strokeStyle = 'rgba(168,106,0,.7)'; ctx.lineWidth = Math.max(1, r * 0.1); ctx.beginPath(); ctx.arc(x, y, r * 0.64, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.ellipse(x - r * 0.36, y - r * 0.4, r * 0.18, r * 0.1, -0.6, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function uiButton(r, label, kind, sub) {
    const hot = inR(r, mouse.x, mouse.y) && kind !== 'off';
    ctx.save();
    if (hot) ctx.translate(0, -2);
    let c0 = '#aef07a', c1 = '#41b02b', cd = '#2a7d1c', txt = '#ffffff';
    if (kind === 'gold') { c0 = '#ffe673'; c1 = '#f5a000'; cd = '#b86a00'; }
    else if (kind === 'secondary') { c0 = '#8ad0ff'; c1 = '#2f7fe0'; cd = '#1f559e'; }
    else if (kind === 'off') { c0 = '#d3c3a6'; c1 = '#a08e74'; cd = '#72624b'; txt = '#f4ead4'; }
    rr(r.x, r.y + 5, r.w, r.h, 16); ctx.fillStyle = cd; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = '#3b2210'; ctx.lineJoin = 'round'; ctx.stroke();
    rr(r.x, r.y, r.w, r.h, 16); ctx.fillStyle = lgr(0, r.y, 0, r.y + r.h, c0, c1); ctx.fill(); ctx.stroke();
    if (hot) { rr(r.x, r.y, r.w, r.h, 16); ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fill(); }
    rr(r.x + 7, r.y + 5, r.w - 14, r.h * 0.34, 10); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fill();
    const size = Math.round(Math.min(28, r.h * 0.42));
    ctext(label, r.x + r.w / 2, r.y + r.h / 2 - (sub ? 8 : 0), size, txt);
    if (sub) ctext(sub, r.x + r.w / 2, r.y + r.h / 2 + 16, 13, '#fff4d6', 'center', '800');
    ctx.restore();
  }

  function coinBadge(x, y, red) {
    woodPanel(x, y, 178, 46, 23);
    drawCoin(x + 27, y + 23, 15);
    ctext(String(save.coins), x + 160, y + 24, 26, red ? '#ff7b6b' : '#fff7c2', 'right');
  }

  function drawPlantBig(key, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); drawPlant(key, 0, 0, S.anim, null); ctx.restore();
  }

  const titleZ = ['momie', 'casque', 'vampire', 'golem'].map((k, i) => {
    const T = ZTYPES[k];
    return { kind: k, row: 0, x: 0, hp: T.hp + T.armor, base: T.hp, armor: T.armor, slow: 0, flash: 0, ph: i * 1.7, eating: false, dead: false, swallowed: false, state: 'walk', jt: 0 };
  });

  const titleBg = document.createElement('canvas');
  titleBg.width = W; titleBg.height = H;
  function buildTitleBg() {
    ctx = titleBg.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 440);
    sky.addColorStop(0, '#2f9bff'); sky.addColorStop(1, '#c6edff');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    // moitié droite : désert
    bigSun(900, 120, 36); cloud(610, 70, 1.1);
    pyramid(745, 450, 340, 190); pyramid(590, 450, 170, 96);
    palm(928, 460, 1.5);
    ctx.beginPath(); ctx.moveTo(0, 480);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, 470 + Math.sin(x * 0.012) * 12);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fillStyle = lgr(0, 450, 0, H, '#f7dc90', '#e3b45a'); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke();
    // moitié gauche : ferme
    const P = [[520, 0], [485, 60], [510, 125], [455, 195], [480, 265], [425, 335], [450, 405], [395, 475], [415, 545], [385, H]];
    ctx.save();
    ctx.beginPath(); ctx.moveTo(0, 0); P.forEach(q => ctx.lineTo(q[0], q[1])); ctx.lineTo(0, H); ctx.closePath(); ctx.clip();
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    cloud(20, 84, 1.3); cloud(300, 44, 1);
    ctx.fillStyle = '#74d85a'; ctx.beginPath(); ctx.moveTo(0, 470);
    for (let x = 0; x <= 520; x += 20) ctx.lineTo(x, 400 + Math.sin(x * 0.014 + 1) * 22);
    ctx.lineTo(520, 480); ctx.closePath(); ctx.fill();
    windmill(92, 470, 1.7); barn(260, 472, 1.6); tree(410, 474, 1.3);
    fenceRow(0, 440, 482, 1.1);
    ctx.beginPath(); ctx.moveTo(0, 482);
    for (let x = 0; x <= 520; x += 20) ctx.lineTo(x, 482 + Math.sin(x * 0.02) * 6);
    ctx.lineTo(520, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fillStyle = lgr(0, 480, 0, H, '#8fe35f', '#58bf36'); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke();
    for (let i = 0; i < 40; i++) tuft(rand(0, 440), rand(500, H - 10), '#3f9e2a');
    ctx.fillStyle = lgr(0, 590, 0, H, '#9a6a3a', '#6e4524'); ctx.fillRect(0, 596, 520, H - 596);
    ctx.fillStyle = OUT; ctx.fillRect(0, 596, 520, 3);
    ctx.restore();
    // éclair doré entre les deux mondes
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
    ctx.strokeStyle = 'rgba(255,230,120,.5)'; ctx.lineWidth = 22; ctx.stroke();
    ctx.strokeStyle = OUT; ctx.lineWidth = 11; ctx.stroke();
    ctx.strokeStyle = '#fff6b0'; ctx.lineWidth = 6; ctx.stroke();
    ctx = mainCtx;
  }

  function drawTitle() {
    const t = S.anim;
    ctx.drawImage(titleBg, 0, 0);
    // personnages
    drawPlantBig('citrouille', 60, 552, 1.35);
    drawPlantBig('lumi', 152, 528, 1.9);
    drawPlantBig('cactus', 262, 534, 1.8);
    const sx = 330 + ((t * 280) % 300);
    oCirc(sx, 548, 8, rgr(sx, 548, 8, '#e8ff9a', '#6fcf2a'), 2.6);
    titleZ.forEach((z, i) => { z.ph = t * 3.6 + i * 1.7; });
    titleZ[1].x = 700 + Math.sin(t * 0.8) * 5; drawEnemy(titleZ[1], 606, 1.15);
    titleZ[0].x = 850 + Math.sin(t * 0.7) * 5; drawEnemy(titleZ[0], 618, 2.1);
    // logos
    const bob = Math.sin(t * 2) * 3;
    ctx.save(); ctx.translate(0, bob);
    ctx.save(); ctx.translate(245, 82); ctx.rotate(-0.04);
    woodPanel(-215, -54, 430, 108, 20);
    ctext('POTAGER', 0, 4, 78, lgr(0, -40, 0, 40, '#d2ff6a', '#38b01c'), 'center', '900');
    oEll(-200, -52, 22, 9, '#52d63a', -0.7, 3); oEll(-174, -62, 20, 8, '#6fe84a', -0.3, 3); oEll(200, 44, 22, 9, '#52d63a', 0.6, 3);
    ctx.restore();
    ctx.save(); ctx.translate(728, 92); ctx.rotate(0.03);
    rr(-200, -50, 400, 100, 20); ctx.fillStyle = lgr(0, -50, 0, 50, '#f4e4b4', '#cdb27a'); ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.strokeStyle = 'rgba(120,80,30,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-190, -22); ctx.lineTo(190, -22); ctx.moveTo(-190, 24); ctx.lineTo(190, 24); ctx.stroke();
    ctext('MOMIES', 0, 2, 70, '#fff7e0', 'center', '900', '#5a3a18');
    ctx.restore();
    ctx.save(); ctx.translate(490, 150);
    ctx.beginPath();
    for (let i = 0; i < 28; i++) { const an = i / 28 * TAU, r = i % 2 ? 44 : 70; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r * 0.85); }
    ctx.closePath(); OF(lgr(0, -60, 0, 60, '#fff59a', '#ffc21a'), 4);
    ctext('VS', 0, 4, 90, lgr(0, -40, 0, 40, '#fffbb0', '#ff9a1a'), 'center', '900');
    ctx.restore();
    ctx.restore();
    ctext('Défends ton jardin  •  Gagne des pièces  •  Améliore tes plantes', W / 2, 250, 20, '#ffffff', 'center', '800');
    coinBadge(W - 208, 166);
    uiButton(R.play, '▶ JOUER', 'primary', 'Niveau ' + startLevel + ' — ' + THEMES[(startLevel - 1) % THEMES.length].name);
    const nUp = SHOP_TABS.reduce((n, k) => n + totalUp(k), 0);
    uiButton(R.shop, 'ATELIER', 'gold', nUp + ' amélioration' + (nUp > 1 ? 's' : ''));
    if (canBuyAny()) {
      const pu = 1 + Math.sin(t * 6) * 0.15;
      ctx.save(); ctx.translate(R.shop.x + R.shop.w - 6, R.shop.y + 4); ctx.scale(pu, pu);
      oCirc(0, 0, 14, '#ff3b5b', 3); ctext('!', 0, 1, 18, '#ffffff', 'center', '900'); ctx.restore();
    }
    if (save.best > 1) {
      uiButton(R.lvPrev, '◀', startLevel > 1 ? 'secondary' : 'off');
      uiButton(R.lvNext, '▶', startLevel < save.best ? 'secondary' : 'off');
      ctext('Départ : niveau ' + startLevel + ' / ' + save.best, W / 2, 500, 19, '#ffffff', 'center', '800');
    }
    ctext('Entrée : jouer', W / 2, 560, 14, '#fff4d6', 'center', '800');
  }

  function drawShop() {
    ctx.fillStyle = 'rgba(30,16,6,.74)'; ctx.fillRect(0, 0, W, H);
    ctext('ATELIER', 30, 42, 44, '#ffe066', 'left');
    coinBadge(W - 400, 16, shopNoT > 0 && Math.floor(shopNoT * 14) % 2 === 0);
    uiButton(R.back, '◀ RETOUR', 'secondary');

    SHOP_TABS.forEach((k, i) => {
      const r = tabRect(i), sel = i === shopTab, hot = inR(r, mouse.x, mouse.y);
      woodPanel(r.x, r.y, r.w, r.h, 12, hot || sel);
      if (sel) { rr(r.x, r.y, r.w, r.h, 12); ctx.lineWidth = 4; ctx.strokeStyle = '#ffe066'; ctx.stroke(); }
      ctx.save(); ctx.translate(r.x + 30, r.y + 26);
      if (k === 'jardinier') drawOrb(0, 0, 1, S.anim); else { ctx.scale(0.4, 0.4); drawPlant(k, 0, 0, S.anim, null); }
      ctx.restore();
      ctext(k === 'jardinier' ? 'Jardinier' : PLANTS[k].name, r.x + 58, r.y + 19, 15, '#fff4d6', 'left', '900');
      ctext('Niveau ' + totalUp(k) + ' / ' + (UP_MAX * 3), r.x + 58, r.y + 38, 12, totalUp(k) >= UP_MAX * 3 ? '#ffe066' : '#fff4d6', 'left', '800');
    });

    const key = SHOP_TABS[shopTab];
    rr(SHOP.px, SHOP.py, SHOP.pw, SHOP.ph, 20);
    ctx.fillStyle = lgr(0, SHOP.py, 0, SHOP.py + SHOP.ph, '#fff7dd', '#ffe6a6'); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#3b2210'; ctx.stroke();
    if (key === 'jardinier') { ctx.save(); ctx.translate(SHOP.px + 90, SHOP.py + 84); ctx.scale(2, 2); drawOrb(0, 0, 1, S.anim); ctx.restore(); }
    else drawPlantBig(key, SHOP.px + 90, SHOP.py + 84, 1.55);
    ptext(key === 'jardinier' ? 'Le Jardinier' : PLANTS[key].name, SHOP.px + 190, SHOP.py + 38, 34, '#4a2a10', 'left', '900');
    ptext(key === 'jardinier' ? 'Des bonus pour toute ta partie' : PLANTS[key].tip, SHOP.px + 190, SHOP.py + 78, 17, '#7a5230', 'left', '700');
    ptext(key === 'jardinier' ? 'Les améliorations s\'appliquent au prochain niveau.' : 'Coût : ' + costOf(key) + ' lumières   •   Recharge : ' + cdOf(key).toFixed(1) + ' s', SHOP.px + 190, SHOP.py + 110, 15, '#2f7a2f', 'left', '800');

    UPGRADES[key].forEach((def, i) => {
      const r = rowRect(i), lv = upLv(key, def.id), max = lv >= UP_MAX, cost = max ? 0 : upCost(def, lv);
      const can = !max && save.coins >= cost, b = buyRect(i);
      const fl = shopFlash && shopFlash.tab === shopTab && shopFlash.i === i ? shopFlash.t / 0.6 : 0;
      rr(r.x, r.y, r.w, r.h, 14); ctx.fillStyle = '#fff0c0'; ctx.fill();
      ctx.save(); if (fl) { ctx.shadowColor = '#ffb800'; ctx.shadowBlur = 24 * fl; }
      ctx.lineWidth = fl || max ? 4 : 3; ctx.strokeStyle = fl || max ? '#f09a00' : '#3b2210'; ctx.stroke(); ctx.restore();
      ptext(def.name, r.x + 20, r.y + 24, 21, '#4a2a10', 'left', '900');
      ptext('Actuel : ' + def.desc(lv), r.x + 20, r.y + 52, 15, '#7a5230', 'left', '700');
      ptext(max ? 'Niveau maximum !' : 'Suivant : ' + def.desc(lv + 1), r.x + 20, r.y + 75, 15, max ? '#c07a00' : '#2f8a2f', 'left', '800');
      for (let j = 0; j < UP_MAX; j++) {
        const px = r.x + 28 + j * 24, py = r.y + 96;
        if (j < lv) oCirc(px, py, 7, '#ffd23f', 2.2);
        else { ctx.beginPath(); ctx.arc(px, py, 7, 0, TAU); ctx.fillStyle = '#e8d6a8'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#8a6a40'; ctx.stroke(); }
      }
      uiButton(b, max ? 'MAX' : 'AMÉLIORER', max ? 'off' : can ? 'gold' : 'off', max ? null : cost + ' pièces');
    });
  }

  // ============================================================
  // ENTRÉES
  // ============================================================
  function cellAt(x, y) {
    if (x < GX || x >= GX + COLS * CW || y < GY || y >= LAWN_BOTTOM) return null;
    return { c: Math.floor((x - GX) / CW), r: Math.floor((y - GY) / CH) };
  }
  function cardAt(x, y) {
    if (y < CARD.y || y > CARD.y + CARD.h) return -1;
    const i = Math.floor((x - CARD.x0) / CARD.step);
    if (i < 0 || i >= PLANT_KEYS.length) return -1;
    return (x - CARD.x0) - i * CARD.step <= CARD.w ? i : -1;
  }
  function inBtn(b, x, y) { return x >= b.x && x <= b.x + b.w && y >= BTN.y && y <= BTN.y + BTN.h; }
  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }

  function previewTheme() { theme = THEMES[(startLevel - 1) % THEMES.length]; buildBackground(theme); sfx('sel', 560, 0.04, 'sine', 20); }
  function startRun() {
    level = startLevel; score = 0;
    if (scoreEl) scoreEl.innerText = '0';
    newLevel(); mode = 'play';
  }
  function buyUpgrade(tab, i) {
    const key = SHOP_TABS[tab], def = UPGRADES[key][i], lv = upLv(key, def.id);
    if (lv >= UP_MAX) return;
    const cost = upCost(def, lv);
    if (save.coins < cost) { shopNoT = 0.7; sfx('no', 150, 0.1, 'square', 100); return; }
    save.coins -= cost; save.up[key + '.' + def.id] = lv + 1; saveGame();
    shopFlash = { tab, i, t: 0.6 };
    sfx('buy', 660, 0.1, 'sine', 0); setTimeout(() => sfx('buy2', 990, 0.14, 'sine', 0), 90);
  }

  function selectCard(i) {
    const key = PLANT_KEYS[i];
    if (!key || S.lost || S.won) return;
    if (S.sel === key) { S.sel = null; return; }
    if (S.cd[key] > 0) { sfx('no', 150, 0.08, 'square', 100); return; }
    if (S.light < costOf(key)) { S.noLightT = 0.6; sfx('no', 150, 0.08, 'square', 100); return; }
    S.sel = key;
    sfx('sel', 700, 0.05, 'sine', 40);
  }
  function togglePause() { S.paused = !S.paused; sfx('sel', 500, 0.06, 'sine', 40); }

  function tryPlace(r, c) {
    const key = S.sel;
    if (!key || key === 'shovel') return;
    const P = PLANTS[key];
    if (S.grid[r][c]) { S.flashCell = { r, c }; S.flashT = 0.35; sfx('no', 150, 0.08, 'square', 100); return; }
    if (S.light < costOf(key) || S.cd[key] > 0) { S.sel = null; S.noLightT = 0.6; return; }
    S.light -= costOf(key);
    S.cd[key] = cdOf(key);
    const p = makePlant(key, r, c);
    S.plants.push(p); S.grid[r][c] = p;
    S.sel = null; S.placed = true;
    puff(p.cx, p.cy + 30, 10, ['#5a3826', '#3dd17f', '#8cffc0'], 130, 4, 0.5, 260);
    sfx('plant', 300, 0.12, 'sine', 30);
  }

  function collectOrbAt(x, y) {
    if (y < BAR_H - 10) return false;
    for (let i = S.orbs.length - 1; i >= 0; i--) {
      const o = S.orbs[i];
      if (o.st === 'fly') continue;
      if (Math.hypot(o.x - x, o.y - y) < 32) {
        o.st = 'fly'; o.ft = 0; o.fx = o.x; o.fy = o.y;
        sfx('orb', 880, 0.08, 'sine', 20); setTimeout(() => sfx('orb2', 1180, 0.08, 'sine', 0), 60);
        return true;
      }
    }
    return false;
  }

  function onDown(e) {
    if (e.cancelable) e.preventDefault();
    const p = toCanvas(e);
    mouse.x = p.x; mouse.y = p.y;
    if (mode === 'title') {
      if (inR(R.play, p.x, p.y)) { sfx('sel', 700, 0.06, 'sine', 0); startRun(); }
      else if (inR(R.shop, p.x, p.y)) { shopFrom = 'title'; shopTab = 0; mode = 'shop'; sfx('sel', 600, 0.06, 'sine', 0); }
      else if (save.best > 1 && inR(R.lvPrev, p.x, p.y)) { startLevel = Math.max(1, startLevel - 1); previewTheme(); }
      else if (save.best > 1 && inR(R.lvNext, p.x, p.y)) { startLevel = Math.min(save.best, startLevel + 1); previewTheme(); }
      return;
    }
    if (mode === 'shop') {
      if (inR(R.back, p.x, p.y)) { mode = shopFrom; sfx('sel', 500, 0.05, 'sine', 0); return; }
      for (let i = 0; i < SHOP_TABS.length; i++) if (inR(tabRect(i), p.x, p.y)) { shopTab = i; sfx('sel', 640, 0.04, 'sine', 20); return; }
      for (let i = 0; i < 3; i++) if (inR(buyRect(i), p.x, p.y)) buyUpgrade(shopTab, i);
      return;
    }
    if (S.lost) return;
    if (S.won) {
      if (S.winT > 0.8) {
        if (inR(R.winNext, p.x, p.y)) { level++; newLevel(); }
        else if (inR(R.winShop, p.x, p.y)) { shopFrom = 'play'; shopTab = 0; mode = 'shop'; sfx('sel', 600, 0.06, 'sine', 0); }
      }
      return;
    }
    if (e.button === 2) { S.sel = null; return; }
    if (S.paused) { togglePause(); return; }
    if (collectOrbAt(p.x, p.y)) return;

    if (p.y < BAR_H) {
      const i = cardAt(p.x, p.y);
      if (i >= 0) { selectCard(i); return; }
      if (inBtn(BTN.shovel, p.x, p.y)) { S.sel = S.sel === 'shovel' ? null : 'shovel'; sfx('sel', 520, 0.05, 'sine', 40); return; }
      if (inBtn(BTN.speed, p.x, p.y)) { S.speed = S.speed === 1 ? 2 : 1; sfx('sel', 620, 0.05, 'sine', 40); return; }
      if (inBtn(BTN.pause, p.x, p.y)) { togglePause(); return; }
      return;
    }
    const cell = cellAt(p.x, p.y);
    if (!cell || !S.sel) return;
    if (S.sel === 'shovel') {
      const pl = S.grid[cell.r][cell.c];
      if (pl) { puff(pl.cx, pl.cy + 10, 10, ['#5a3826', '#3dd17f'], 150, 4, 0.5, 260); removePlant(pl); sfx('dig', 200, 0.1, 'triangle', 30); S.sel = null; }
      return;
    }
    tryPlace(cell.r, cell.c);
  }
  function onMove(e) { const p = toCanvas(e); mouse.x = p.x; mouse.y = p.y; }
  function onKey(e) {
    if (!running || e.repeat) return;
    if (mode === 'title') { if (e.key === 'Enter' || e.key === ' ') startRun(); return; }
    if (mode === 'shop') { if (e.key === 'Escape') mode = shopFrom; return; }
    if (S.won && e.key === 'Enter' && S.winT > 0.8) { level++; newLevel(); return; }
    if (e.key >= '1' && e.key <= '8') { if (!S.paused) selectCard(parseInt(e.key, 10) - 1); return; }
    const k = (e.key || '').toLowerCase();
    if (k === 'p' && !S.lost && !S.won) { togglePause(); }
    else if (k === 'x' && !S.paused) { S.sel = S.sel === 'shovel' ? null : 'shovel'; }
    else if (e.key === 'Escape') { S.sel = null; }
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', () => { mouse.x = -100; mouse.y = -100; });
  canvas.addEventListener('contextmenu', e => { e.preventDefault(); if (S && !S.lost) S.sel = null; });
  window.addEventListener('keydown', onKey);
  window.addEventListener('blur', () => { if (running && S && mode === 'play' && !S.lost && !S.won) S.paused = true; });

  window._potagerCleanup = function () {
    running = false;
    saveGame();
    try { canvas.style.touchAction = prevTouch; canvas.style.cursor = prevCursor; } catch (e) {}
  };

  // ============================================================
  // BOUCLE PRINCIPALE
  // ============================================================
  level = 1; startLevel = 1;
  buildTitleBg();
  newLevel();
  mode = 'title';
  if (scoreEl) scoreEl.innerText = '0';

  let last = 0;
  function frame(ts) {
    if (!running) return;
    if (!last) last = ts;
    const dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    try {
      update(dt);
      draw();
      canvas.style.cursor = (mode === 'play' ? S.sel : true) ? 'pointer' : 'default';
    } catch (err) { console.error('Potager vs Momies :', err); }
    if (running) currentGameLoop = requestAnimationFrame(frame);
  }
  currentGameLoop = requestAnimationFrame(frame);
}