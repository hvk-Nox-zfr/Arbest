/* ============================================================
   TIR AUX CIBLES — jeu d'arcade pour Arbest
   Assets : Space Shooter Redux, Kenney (CC0) — voir assets/tir/
   Contrat avec le site : window.startTirGame() + triggerGameOver(score)
   ============================================================ */
window.startTirGame = function () {
  if (window._tirCleanup) window._tirCleanup();

  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;   // 600 x 400, fixé par le site
  const DURATION = 45;                          // secondes
  const BASE = 'assets/tir/';

  /* ---------- Chargement des images et du son ---------- */
  const IMG = {};
  const SRC = {
    aim: 'aim.png', bg: 'bg.png', meteor: 'meteor.png', star: 'star_gold.png', laser: 'laser_red.png',
    enemy_black: 'enemy_black.png', enemy_blue: 'enemy_blue.png', enemy_green: 'enemy_green.png',
    enemy_red: 'enemy_red.png', ufo_yellow: 'ufo_yellow.png', ufo_red: 'ufo_red.png'
  };
  Object.keys(SRC).forEach(k => { IMG[k] = new Image(); IMG[k].src = BASE + SRC[k]; });
  const BOOM = [];
  for (let i = 0; i < 8; i++) { const im = new Image(); im.src = BASE + 'boom' + i + '.png'; BOOM.push(im); }

  const SND = { shot: BASE + 'sfx_shot.ogg', hit: BASE + 'sfx_hit.ogg', miss: BASE + 'sfx_miss.ogg', bonus: BASE + 'sfx_bonus.ogg' };
  function sfx(name, vol) {
    if (window.soundEnabled === false) return;
    try { const a = new Audio(SND[name]); a.volume = vol || 0.35; a.play().catch(() => {}); } catch (e) {}
  }

  // Police arcade du kit Kenney (repli sur une police système)
  let FONT = '"Arial Black", Arial, sans-serif';
  try {
    const ff = new FontFace('KenVectorTir', 'url(' + BASE + 'font.ttf)');
    ff.load().then(f => { document.fonts.add(f); FONT = '"KenVectorTir", sans-serif'; }).catch(() => {});
  } catch (e) {}

  /* ---------- Types de cibles ---------- */
  // pts : points ; r : rayon de clic ; speed : vitesse horizontale ; w : taille affichée
  const TYPES = [
    { img: 'enemy_black',  pts: 10,  r: 22, speed: 1.6, w: 44, weight: 30, label: '+10' },
    { img: 'enemy_blue',   pts: 20,  r: 22, speed: 2.1, w: 44, weight: 24, label: '+20' },
    { img: 'enemy_green',  pts: 35,  r: 22, speed: 2.6, w: 44, weight: 16, label: '+35' },
    { img: 'enemy_red',    pts: 50,  r: 24, speed: 2.9, w: 46, weight: 12, label: '+50' },
    { img: 'ufo_yellow',   pts: 100, r: 26, speed: 3.6, w: 52, weight: 6,  label: '+100', rare: true },
    { img: 'ufo_red',      pts: 150, r: 26, speed: 4.4, w: 52, weight: 3,  label: '+150', rare: true }
  ];
  const TOTAL_W = TYPES.reduce((s, t) => s + t.weight, 0);
  function pickType() {
    let x = Math.random() * TOTAL_W;
    for (const t of TYPES) { x -= t.weight; if (x <= 0) return t; }
    return TYPES[0];
  }

  /* ---------- État ---------- */
  let score = 0, combo = 0, bestCombo = 0, hits = 0, misses = 0;
  let timeLeft = DURATION, started = false, over = false, stopped = false;
  let targets = [], meteors = [], bonuses = [], booms = [], popups = [], shots = [];
  let spawnTimer = 0, meteorTimer = 4, bonusTimer = 12, bgX = 0, t0 = performance.now(), last = t0, raf = 0;
  const mouse = { x: W / 2, y: H / 2, in: false };
  let shake = 0;

  function multiplier() { return Math.min(5, 1 + Math.floor(combo / 5)); }

  function spawnTarget() {
    const type = pickType();
    const fromLeft = Math.random() < 0.5;
    const y = 90 + Math.random() * (H - 170);
    targets.push({
      type, x: fromLeft ? -40 : W + 40, y,
      vx: (fromLeft ? 1 : -1) * type.speed * (0.85 + Math.random() * 0.4),
      wob: Math.random() * Math.PI * 2, age: 0, alive: true
    });
  }
  function spawnMeteor() {
    const fromLeft = Math.random() < 0.5;
    meteors.push({
      x: fromLeft ? -40 : W + 40, y: 80 + Math.random() * (H - 150),
      vx: (fromLeft ? 1 : -1) * (1.2 + Math.random() * 1.2), rot: 0, alive: true
    });
  }
  function spawnBonus() {
    bonuses.push({ x: 60 + Math.random() * (W - 120), y: -30, vy: 1.4 + Math.random() * 0.6, alive: true });
  }

  function popup(x, y, text, color) { popups.push({ x, y, text, color, life: 1 }); }

  /* ---------- Tir ---------- */
  function shoot(mx, my) {
    if (!started) started = true;
    if (over) return;
    sfx('shot', 0.25);
    shots.push({ x: mx, y: my, life: 1 });

    // Bonus d'abord (plus petit, prioritaire)
    for (const b of bonuses) {
      if (!b.alive) continue;
      if (Math.hypot(mx - b.x, my - b.y) < 22) {
        b.alive = false;
        timeLeft = Math.min(DURATION + 10, timeLeft + 8);
        booms.push({ x: b.x, y: b.y, f: 0 });
        popup(b.x, b.y, '+8 s', '#46e6b5');
        sfx('bonus', 0.4);
        return;
      }
    }
    // Cibles ensuite (la plus proche touchée)
    let best = null, bestD = Infinity;
    for (const t of targets) {
      if (!t.alive) continue;
      const d = Math.hypot(mx - t.x, my - t.y);
      if (d < t.type.r && d < bestD) { best = t; bestD = d; }
    }
    if (best) {
      best.alive = false;
      combo++; bestCombo = Math.max(bestCombo, combo); hits++;
      const pts = best.type.pts * multiplier();
      score += pts;
      booms.push({ x: best.x, y: best.y, f: 0 });
      popup(best.x, best.y - 26, '+' + pts + (multiplier() > 1 ? '  x' + multiplier() : ''), '#ffd700');
      sfx('hit', 0.35);
      shake = 4;
      return;
    }
    // Météorite touchée : pénalité
    for (const m of meteors) {
      if (!m.alive) continue;
      if (Math.hypot(mx - m.x, my - m.y) < 26) {
        m.alive = false;
        score = Math.max(0, score - 30);
        combo = 0;
        booms.push({ x: m.x, y: m.y, f: 0 });
        popup(m.x, m.y - 26, '-30', '#ff0055');
        sfx('miss', 0.3);
        shake = 6;
        return;
      }
    }
    // Rien touché : combo cassé
    misses++;
    if (combo > 0) { combo = 0; popup(mx, my - 18, 'RATÉ', '#ff0055'); }
  }

  /* ---------- Entrées ---------- */
  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }
  function onMove(e) { const p = toCanvas(e); mouse.x = p.x; mouse.y = p.y; mouse.in = true; }
  function onLeave() { mouse.in = false; }
  function onDown(e) {
    if (over) return;
    const p = toCanvas(e);
    mouse.x = p.x; mouse.y = p.y;
    shoot(p.x, p.y);
    e.preventDefault();
  }
  function onKey(e) {
    if (e.code === 'Space' && !over) { shoot(mouse.x, mouse.y); e.preventDefault(); }
  }
  canvas.style.cursor = 'none';
  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('mouseleave', onLeave);
  canvas.addEventListener('mousedown', onDown);
  canvas.addEventListener('touchstart', (e) => {
    const t = e.touches[0]; const p = toCanvas(t);
    mouse.x = p.x; mouse.y = p.y; shoot(p.x, p.y); e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    const t = e.touches[0]; const p = toCanvas(t); mouse.x = p.x; mouse.y = p.y; e.preventDefault();
  }, { passive: false });
  window.addEventListener('keydown', onKey);

  /* ---------- Mise à jour ---------- */
  function update(dt) {
    const k = dt / 16.67;   // vitesses calées sur 60 fps
    bgX = (bgX + 0.4 * k) % 256;

    if (started && !over) {
      timeLeft -= dt / 1000;
      if (timeLeft <= 0) { timeLeft = 0; endGame(); }
      spawnTimer -= dt; meteorTimer -= dt; bonusTimer -= dt;
      const rate = Math.max(420, 1000 - (DURATION - timeLeft) * 12);   // se densifie avec le temps
      if (spawnTimer <= 0) { spawnTarget(); if (Math.random() < 0.35) spawnTarget(); spawnTimer = rate; }
      if (meteorTimer <= 0) { spawnMeteor(); meteorTimer = 3200 + Math.random() * 2200; }
      if (bonusTimer <= 0) { spawnBonus(); bonusTimer = 14000 + Math.random() * 8000; }
    }

    for (const t of targets) {
      t.age += k; t.wob += 0.06 * k;
      t.x += t.vx * k;
      t.y += Math.sin(t.wob) * 0.6 * k;
      if (t.x < -60 || t.x > W + 60) { if (t.alive) { t.alive = false; if (combo > 0) combo = 0; misses++; } }
    }
    for (const m of meteors) { m.x += m.vx * k; m.rot += 0.03 * k; if (m.x < -60 || m.x > W + 60) m.alive = false; }
    for (const b of bonuses) { b.y += b.vy * k; if (b.y > H + 30) b.alive = false; }

    targets = targets.filter(t => t.alive && t.x > -80 && t.x < W + 80);
    meteors = meteors.filter(m => m.alive);
    bonuses = bonuses.filter(b => b.alive);

    for (const b of booms) b.f += 0.45 * k;
    booms = booms.filter(b => b.f < 8);
    for (const p of popups) { p.life -= 0.02 * k; p.y -= 0.7 * k; }
    popups = popups.filter(p => p.life > 0);
    for (const s of shots) s.life -= 0.12 * k;
    shots = shots.filter(s => s.life > 0);
    if (shake > 0) shake = Math.max(0, shake - 0.6 * k);
  }

  /* ---------- Dessin ---------- */
  function drawImg(im, x, y, w, rot) {
    if (!im || !im.complete || !im.naturalWidth) return;
    const h = im.naturalHeight * (w / im.naturalWidth);
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(im, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    // Fond défilant
    ctx.fillStyle = '#050510';
    ctx.fillRect(-10, -10, W + 20, H + 20);
    if (IMG.bg.complete && IMG.bg.naturalWidth) {
      ctx.globalAlpha = 0.55;
      for (let x = -256 + (bgX | 0); x < W; x += 256)
        for (let y = -256; y < H; y += 256) ctx.drawImage(IMG.bg, x, y);
      ctx.globalAlpha = 1;
    }
    // Vignette néon
    const g = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, W * 0.7);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // Cibles
    for (const t of targets) {
      const bob = Math.sin(t.wob) * 3;
      ctx.save();
      ctx.shadowColor = t.type.pts >= 100 ? '#ffd700' : '#00f3ff';
      ctx.shadowBlur = 14;
      drawImg(IMG[t.type.img], t.x, t.y + bob, t.type.w, Math.sin(t.wob) * 0.12);
      ctx.restore();
    }
    // Météorites
    for (const m of meteors) drawImg(IMG.meteor, m.x, m.y, 46, m.rot);
    // Bonus temps
    for (const b of bonuses) {
      ctx.save(); ctx.shadowColor = '#46e6b5'; ctx.shadowBlur = 16;
      drawImg(IMG.star, b.x, b.y, 34, performance.now() / 300);
      ctx.restore();
    }
    // Trajectoires de tir (lasers)
    for (const s of shots) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.strokeStyle = '#ff9a3c'; ctx.lineWidth = 3; ctx.shadowColor = '#ff0055'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(s.x, H); ctx.lineTo(s.x, s.y); ctx.stroke();
      ctx.restore();
    }
    // Explosions
    for (const b of booms) {
      const im = BOOM[Math.min(7, b.f | 0)];
      if (im && im.complete) drawImg(im, b.x, b.y, im.naturalWidth * 2.6);
    }
    // Popups de score
    ctx.textAlign = 'center';
    for (const p of popups) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.font = '20px ' + FONT;
      ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 10;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;

    // Viseur
    if (mouse.in && !over) drawImg(IMG.aim, mouse.x, mouse.y, 36);

    ctx.restore();

    // HUD (sans secousse)
    drawHUD();
  }

  function drawHUD() {
    ctx.save();
    ctx.font = '14px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.fillText('TEMPS', 14, 22);
    // barre de temps
    const bw = 170, frac = Math.max(0, timeLeft / DURATION);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(14, 30, bw, 12);
    ctx.fillStyle = frac > 0.25 ? '#00f3ff' : '#ff0055';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
    ctx.fillRect(14, 30, bw * frac, 12);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = '16px ' + FONT;
    ctx.fillText(Math.ceil(timeLeft) + ' s', 14, 60);

    ctx.textAlign = 'right';
    ctx.font = '14px ' + FONT; ctx.fillStyle = '#c4c8d6';
    ctx.fillText('COMBO', W - 14, 22);
    ctx.font = '22px ' + FONT; ctx.fillStyle = combo >= 5 ? '#ffd700' : '#fff';
    ctx.fillText(combo + '  x' + multiplier(), W - 14, 48);

    if (!started && !over) {
      ctx.textAlign = 'center';
      ctx.font = '22px ' + FONT; ctx.fillStyle = '#fff';
      ctx.fillText('CLIQUE POUR COMMENCER', W / 2, H / 2 + 110);
      ctx.font = '14px ' + FONT; ctx.fillStyle = '#c4c8d6';
      ctx.fillText('Cibles = points  •  Météorites = pénalité  •  Étoiles = +8 s', W / 2, H / 2 + 138);
    }
    ctx.restore();
  }

  /* ---------- Fin de partie ---------- */
  function endGame() {
    if (over) return;
    over = true;
    if (typeof triggerGameOver === 'function') triggerGameOver(score);
  }

  /* ---------- Boucle ---------- */
  function loop(now) {
    if (stopped) return;
    const dt = Math.min(50, now - last);
    last = now;
    update(dt);
    draw();
    const el = document.getElementById('current-score');
    if (el) el.innerText = score;
    raf = requestAnimationFrame(loop);
  }

  /* ---------- Nettoyage (appelé par le site à chaque changement de jeu) ---------- */
  window._tirCleanup = function () {
    stopped = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('mouseleave', onLeave);
    canvas.removeEventListener('mousedown', onDown);
    window.removeEventListener('keydown', onKey);
    canvas.style.cursor = '';
    window._tirCleanup = null;
  };

  const sc = document.getElementById('current-score');
  if (sc) sc.innerText = '0';
  raf = requestAnimationFrame((t) => { last = t; loop(t); });
};