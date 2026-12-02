/* ============================================================
   CROC CAROTTE 3D — Adapté pour Arbest Arcade (Three.js r128)
   ============================================================ */
(function () {
  'use strict';

  const STYLE_ID = 'cc-arbest-style';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #cc-ui {
        position: absolute;
        inset: 0;
        pointer-events: none;
        font-family: 'Figtree', sans-serif;
        color: #f4efe3;
        user-select: none;
        z-index: 5;
        overflow: hidden;
      }
      #cc-ui * { box-sizing: border-box; }

      .cc-topbar {
        position: absolute;
        top: 10px;
        left: 10px;
        right: 10px;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 8px;
        flex-wrap: wrap;
      }
      .cc-players {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .cc-pchip {
        background: rgba(20, 17, 43, 0.86);
        border: 2px solid rgba(255, 255, 255, 0.16);
        border-radius: 12px;
        padding: 5px 10px;
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 0.78rem;
        font-weight: 700;
        backdrop-filter: blur(6px);
        transition: transform 0.2s, border-color 0.2s, box-shadow 0.2s;
      }
      .cc-pchip.active {
        border-color: #ffc547;
        box-shadow: 0 0 14px rgba(255, 197, 71, 0.45);
        transform: translateY(-2px);
      }
      .cc-pdot {
        width: 11px;
        height: 11px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      .cc-pawns-mini {
        display: flex;
        gap: 3px;
      }
      .cc-pawns-mini i {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        display: inline-block;
        background: rgba(255,255,255,0.2);
      }
      .cc-pawns-mini i.on { background: #46e6b5; box-shadow: 0 0 6px #46e6b5; }
      .cc-pawns-mini i.shield { background: #ffc547; box-shadow: 0 0 6px #ffc547; }

      .cc-tools {
        display: flex;
        gap: 6px;
        pointer-events: auto;
      }
      .cc-tool-btn {
        background: rgba(29, 25, 67, 0.9);
        color: #f4efe3;
        border: 1.5px solid rgba(255, 255, 255, 0.24);
        border-radius: 999px;
        padding: 5px 11px;
        font-family: 'Figtree', sans-serif;
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.18s;
      }
      .cc-tool-btn:hover {
        background: #ffc547;
        color: #14112b;
        border-color: #ffc547;
      }

      .cc-banner {
        position: absolute;
        top: 52px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(20, 17, 43, 0.88);
        border: 1.5px solid rgba(70, 230, 181, 0.45);
        color: #f4efe3;
        padding: 6px 16px;
        border-radius: 999px;
        font-size: 0.82rem;
        font-weight: 700;
        white-space: nowrap;
        max-width: 92%;
        overflow: hidden;
        text-overflow: ellipsis;
        box-shadow: 0 6px 20px rgba(0,0,0,0.4);
      }
      .cc-banner strong { color: #ffc547; }

      .cc-bottom {
        position: absolute;
        left: 10px;
        right: 10px;
        bottom: 10px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }
      .cc-rabbit-bar {
        display: flex;
        gap: 8px;
        pointer-events: auto;
      }
      .cc-rbtn {
        background: rgba(29, 25, 67, 0.92);
        border: 2px solid #46e6b5;
        color: #f4efe3;
        border-radius: 999px;
        padding: 5px 13px;
        font-size: 0.76rem;
        font-weight: 800;
        cursor: pointer;
        box-shadow: 0 4px 0 #14112b;
        transition: transform 0.15s, background 0.15s;
      }
      .cc-rbtn:hover {
        background: #46e6b5;
        color: #14112b;
        transform: translateY(-2px);
      }

      .cc-hand {
        display: flex;
        gap: 10px;
        justify-content: center;
        pointer-events: auto;
      }
      .cc-card {
        width: 148px;
        background: linear-gradient(160deg, #252054, #161334);
        border: 2.5px solid rgba(255, 255, 255, 0.25);
        border-radius: 14px;
        padding: 8px 10px;
        text-align: center;
        cursor: pointer;
        box-shadow: 0 6px 0 rgba(0, 0, 0, 0.45);
        transition: transform 0.18s, border-color 0.18s, box-shadow 0.18s;
      }
      .cc-card:hover:not(.disabled) {
        transform: translateY(-5px);
        border-color: #ffc547;
      }
      .cc-card.selected {
        transform: translateY(-7px) scale(1.04);
        border-color: #46e6b5;
        box-shadow: 0 8px 0 #1b6b53, 0 0 18px rgba(70, 230, 181, 0.5);
      }
      .cc-card.carrot-card {
        border-color: rgba(255, 107, 74, 0.65);
      }
      .cc-card.carrot-card:hover:not(.disabled) {
        border-color: #ff6b4a;
      }
      .cc-card.disabled {
        opacity: 0.45;
        cursor: default;
      }
      .cc-card-ico {
        font-size: 1.45rem;
        line-height: 1.1;
      }
      .cc-card-title {
        font-family: 'Unbounded', sans-serif;
        font-size: 0.72rem;
        font-weight: 800;
        color: #ffc547;
        margin-top: 2px;
      }
      .cc-card.carrot-card .cc-card-title { color: #ff6b4a; }
      .cc-card-sub {
        font-size: 0.7rem;
        color: #a9a3c9;
        margin-top: 2px;
      }

      /* Menu de démarrage intégré au thème Arbest */
      .cc-modal {
        position: absolute;
        inset: 0;
        background: rgba(14, 11, 32, 0.84);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        pointer-events: auto;
        z-index: 10;
      }
      .cc-modal-box {
        background: #1d1943;
        border: 2px solid rgba(255, 255, 255, 0.18);
        border-radius: 20px;
        padding: 20px 22px;
        max-width: 430px;
        width: 100%;
        text-align: center;
        box-shadow: 0 12px 0 rgba(0, 0, 0, 0.45);
      }
      .cc-modal-box h3 {
        font-family: 'Unbounded', sans-serif;
        font-size: 1.25rem;
        color: #ffc547;
        margin-bottom: 6px;
      }
      .cc-modal-box p {
        font-size: 0.84rem;
        color: #c8c3e0;
        line-height: 1.45;
        margin-bottom: 14px;
      }
      .cc-legend {
        display: flex;
        justify-content: center;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 0.72rem;
        margin-bottom: 16px;
        color: #f4efe3;
      }
      .cc-legend span {
        background: rgba(255,255,255,0.07);
        padding: 4px 9px;
        border-radius: 999px;
      }
      .cc-mode-btns {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .cc-start-btn {
        background: #ff6b4a;
        color: #fff;
        border: none;
        border-radius: 999px;
        padding: 10px 16px;
        font-family: 'Unbounded', sans-serif;
        font-size: 0.78rem;
        font-weight: 800;
        cursor: pointer;
        box-shadow: 0 5px 0 #a8371e;
        transition: transform 0.15s;
      }
      .cc-start-btn:hover { transform: translateY(-2px); }
      .cc-start-btn.alt {
        background: #46e6b5;
        color: #14112b;
        box-shadow: 0 5px 0 #1f8a69;
      }
      .cc-start-btn.purp {
        background: #7a5cff;
        color: #fff;
        box-shadow: 0 5px 0 #4630a8;
      }

      @media (max-width: 520px) {
        .cc-card { width: 128px; padding: 6px 8px; }
        .cc-banner { font-size: 0.74rem; top: 48px; }
      }
    `;
    document.head.appendChild(style);
  }

  /* ---------- Synthétiseur audio respectant window.soundEnabled ---------- */
  let localAudio = null;
  function tone(freq, dur, type, vol, delay) {
    if (window.soundEnabled === false) return;
    try {
      if (!localAudio) localAudio = new (window.AudioContext || window.webkitAudioContext)();
      if (localAudio.state === 'suspended') localAudio.resume();
      const t0 = localAudio.currentTime + (delay || 0);
      const osc = localAudio.createOscillator();
      const gain = localAudio.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(vol || 0.08, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(localAudio.destination);
      osc.start(t0);
      osc.stop(t0 + dur);
    } catch (e) {}
  }

  const SFX = {
    hop: () => { tone(360, 0.08, 'sine', 0.09); tone(540, 0.09, 'sine', 0.07, 0.05); },
    spring: () => { tone(320, 0.1, 'triangle', 0.1); tone(640, 0.14, 'triangle', 0.1, 0.07); tone(880, 0.18, 'sine', 0.09, 0.15); },
    shield: () => { tone(523, 0.12, 'sine', 0.09); tone(659, 0.12, 'sine', 0.09, 0.09); tone(784, 0.22, 'sine', 0.1, 0.18); },
    click: (i) => { tone(240 + (i || 0) * 55, 0.07, 'square', 0.07); },
    trapOpen: () => { tone(180, 0.22, 'sawtooth', 0.09); tone(110, 0.3, 'sawtooth', 0.09, 0.12); },
    fall: () => { tone(420, 0.12, 'sawtooth', 0.08); tone(260, 0.15, 'sawtooth', 0.08, 0.1); tone(130, 0.28, 'sawtooth', 0.09, 0.22); },
    win: () => { [523, 659, 784, 1046].forEach((f, idx) => tone(f, 0.22, 'triangle', 0.11, idx * 0.11)); }
  };

  /* ---------- Génération des textures de cases haute netteté ---------- */
  function createTileTexture(num, kind) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    const palettes = {
      normal: { bg1: '#f7f2e7', bg2: '#dfd5c0', ring: '#46e6b5', text: '#14112b', sub: '' },
      trap:   { bg1: '#35295e', bg2: '#201740', ring: '#ff6b4a', text: '#ffc547', sub: 'TRAPPE' },
      spring: { bg1: '#46e6b5', bg2: '#1ca67c', ring: '#ffffff', text: '#14112b', sub: '+2 SAUT' },
      shield: { bg1: '#ffc547', bg2: '#d99514', ring: '#ffffff', text: '#14112b', sub: 'BOUCLIER' },
      warp:   { bg1: '#7a5cff', bg2: '#4b32bd', ring: '#46e6b5', text: '#ffffff', sub: 'RACC. +5' },
      goal:   { bg1: '#ffc547', bg2: '#ff6b4a', ring: '#ffffff', text: '#14112b', sub: 'SOMMET' }
    };
    const p = palettes[kind] || palettes.normal;

    const grad = ctx.createRadialGradient(110, 96, 20, 128, 128, 124);
    grad.addColorStop(0, p.bg1);
    grad.addColorStop(1, p.bg2);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(128, 128, 122, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 16;
    ctx.strokeStyle = p.ring;
    ctx.beginPath();
    ctx.arc(128, 128, 112, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = p.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = p.sub ? '900 84px Arial, sans-serif' : '900 104px Arial, sans-serif';
    ctx.fillText(kind === 'goal' ? '★' : String(num), 128, p.sub ? 112 : 132);

    if (p.sub) {
      ctx.font = '800 28px Arial, sans-serif';
      ctx.fillText(p.sub, 128, 178);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  /* ---------- Point d'entrée principal appelé par main.js ---------- */
  window.startCrocCarotteGame = function () {
    if (typeof window._crocCarotteCleanup === 'function') {
      try { window._crocCarotteCleanup(); } catch (e) {}
    }

    if (window.GameMobile) GameMobile.reset();
    injectStyles();

    const canvas = document.getElementById('game-canvas');
    if (!canvas || typeof THREE === 'undefined') return;

    canvas.width = 960;
    canvas.height = 640;

    let disposed = false;
    const scoreEl = document.getElementById('current-score');
    let playerScore = 0;

    function addScore(pts) {
      playerScore = Math.max(0, playerScore + pts);
      if (scoreEl) scoreEl.textContent = String(playerScore);
    }

    /* ---------- Scène, Caméra, Rendu ---------- */
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(960, 640, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#14112b');
    scene.fog = new THREE.FogExp2('#14112b', 0.022);

    const camera = new THREE.PerspectiveCamera(42, 960 / 640, 0.1, 120);

    /* ---------- Éclairage 3 points chaleureux & lisible ---------- */
    const hemi = new THREE.HemisphereLight('#b8b0ff', '#1d1943', 0.85);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff5e0', 1.25);
    sun.position.set(11, 19, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 45;
    const d = 11;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const rimLight = new THREE.PointLight('#46e6b5', 0.9, 26);
    rimLight.position.set(-9, 8, -9);
    scene.add(rimLight);

    const peakLight = new THREE.PointLight('#ffc547', 0.85, 16);
    peakLight.position.set(0, 7.5, 0);
    scene.add(peakLight);

    /* ---------- Construction du Plateau-Îlot & Colline ---------- */
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Socle arcade flottant
    const baseMat = new THREE.MeshStandardMaterial({ color: '#1d1943', roughness: 0.55, metalness: 0.25 });
    const baseRimMat = new THREE.MeshStandardMaterial({ color: '#7a5cff', roughness: 0.35, metalness: 0.4, emissive: '#34227d', emissiveIntensity: 0.35 });
    const baseCyl = new THREE.Mesh(new THREE.CylinderGeometry(8.3, 7.4, 1.3, 48), baseMat);
    baseCyl.position.y = -0.65;
    baseCyl.receiveShadow = true;
    worldGroup.add(baseCyl);

    const neonRing = new THREE.Mesh(new THREE.TorusGeometry(8.32, 0.11, 12, 64), baseRimMat);
    neonRing.rotation.x = Math.PI / 2;
    neonRing.position.y = 0.02;
    worldGroup.add(neonRing);

    // Terrasses de la colline en dégradé vert menthe / émeraude
    const tierSpecs = [
      { rTop: 7.5, rBot: 8.1, h: 0.85, y: 0.42, col: '#2b8a6d' },
      { rTop: 5.9, rBot: 6.7, h: 1.05, y: 1.35, col: '#34a380' },
      { rTop: 4.3, rBot: 5.1, h: 1.05, y: 2.38, col: '#3eb891' },
      { rTop: 2.7, rBot: 3.5, h: 1.05, y: 3.40, col: '#46e6b5' }
    ];
    tierSpecs.forEach((t) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(t.rTop, t.rBot, t.h, 40),
        new THREE.MeshStandardMaterial({ color: t.col, roughness: 0.72, metalness: 0.05 })
      );
      m.position.y = t.y;
      m.receiveShadow = true;
      m.castShadow = true;
      worldGroup.add(m);
    });

    // Étoiles / cristaux décoratifs en arrière-plan
    const starsGeo = new THREE.BufferGeometry();
    const starCount = 160;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 16 + Math.random() * 22;
      starPos[i * 3] = Math.cos(ang) * rad;
      starPos[i * 3 + 1] = -2 + Math.random() * 20;
      starPos[i * 3 + 2] = Math.sin(ang) * rad;
    }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starsMat = new THREE.PointsMaterial({ color: '#ffc547', size: 0.22, transparent: true, opacity: 0.85 });
    scene.add(new THREE.Points(starsGeo, starsMat));

    /* ---------- Carotte Géante au Sommet ---------- */
    const carrotGroup = new THREE.Group();
    carrotGroup.position.set(0, 4.15, 0);
    worldGroup.add(carrotGroup);

    const carrotBody = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 2.7, 24),
      new THREE.MeshStandardMaterial({ color: '#ff6b4a', roughness: 0.35, metalness: 0.08, emissive: '#7a2008', emissiveIntensity: 0.2 })
    );
    carrotBody.rotation.x = Math.PI;
    carrotBody.position.y = 1.25;
    carrotBody.castShadow = true;
    carrotGroup.add(carrotBody);

    // Anneaux sculptés sur la carotte
    [0.7, 1.2, 1.7].forEach((yy, idx) => {
      const r = 0.38 + idx * 0.18;
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.045, 8, 24),
        new THREE.MeshStandardMaterial({ color: '#d94826', roughness: 0.5 })
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = yy;
      carrotGroup.add(band);
    });

    // Feuillage touffu
    const leafMat = new THREE.MeshStandardMaterial({ color: '#46e6b5', roughness: 0.4, emissive: '#135e47', emissiveIntensity: 0.25 });
    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.35, 10), leafMat);
      const a = (i / 5) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.25, 2.95, Math.sin(a) * 0.25);
      leaf.rotation.z = Math.cos(a) * 0.35;
      leaf.rotation.x = Math.sin(a) * 0.35;
      leaf.castShadow = true;
      carrotGroup.add(leaf);
    }

    /* ---------- 24 Cases en Spirale ultra-lisibles ---------- */
    const TOTAL_TILES = 24;
    const TRAP_INDICES = new Set([3, 6, 9, 12, 15, 17, 20, 22]);
    const SPRING_INDICES = new Set([4, 11, 18]);
    const SHIELD_INDICES = new Set([7, 14]);
    const WARP_INDEX = 8; // Propulse de 8 -> 13 (case 9 -> case 14)

    const tiles = [];
    const tileMeshes = [];

    for (let i = 0; i < TOTAL_TILES; i++) {
      const t = i / (TOTAL_TILES - 1);
      const angle = t * Math.PI * 4.25 + 0.4;
      const radius = 6.75 * (1 - t) + 1.85 * t;
      const y = 0.92 + t * 3.22;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      let kind = 'normal';
      if (i === TOTAL_TILES - 1) kind = 'goal';
      else if (TRAP_INDICES.has(i)) kind = 'trap';
      else if (SPRING_INDICES.has(i)) kind = 'spring';
      else if (SHIELD_INDICES.has(i)) kind = 'shield';
      else if (i === WARP_INDEX) kind = 'warp';

      const holder = new THREE.Group();
      holder.position.set(x, y, z);
      worldGroup.add(holder);

      // Socle pierre épais
      const stoneMat = new THREE.MeshStandardMaterial({
        color: kind === 'trap' ? '#251c47' : '#3a3375',
        roughness: 0.55,
        metalness: 0.15
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.70, 0.34, 24), stoneMat);
      base.position.y = -0.14;
      base.castShadow = true;
      base.receiveShadow = true;
      holder.add(base);

      // Dessus de case texturé et numéroté
      const topTex = createTileTexture(i + 1, kind);
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.35,
        metalness: 0.08
      });
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.08, 24), topMat);
      lid.position.y = 0.05;
      lid.receiveShadow = true;
      holder.add(lid);

      // Trou sombre sous les trappes
      let holeMesh = null;
      if (kind === 'trap') {
        holeMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.50, 0.42, 0.12, 20),
          new THREE.MeshBasicMaterial({ color: '#090614' })
        );
        holeMesh.position.y = 0.02;
        holeMesh.visible = false;
        holder.add(holeMesh);
      }

      tiles.push({
        index: i,
        pos: new THREE.Vector3(x, y + 0.09, z),
        kind,
        holder,
        lid,
        holeMesh,
        isOpen: false
      });
      tileMeshes.push(lid);
    }

    // Pierres de liaison lumineuses entre chaque case pour lire le chemin instantanément
    const stepMat = new THREE.MeshStandardMaterial({
      color: '#ffc547',
      emissive: '#ff8c00',
      emissiveIntensity: 0.35,
      roughness: 0.4
    });
    for (let i = 0; i < TOTAL_TILES - 1; i++) {
      const a = tiles[i].pos;
      const b = tiles[i + 1].pos;
      [0.36, 0.64].forEach((alpha) => {
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.08, 12), stepMat);
        dot.position.lerpVectors(a, b, alpha);
        dot.position.y -= 0.05;
        worldGroup.add(dot);
      });
    }

    /* ---------- Anneau de prévisualisation de destination ---------- */
    const targetBeacon = new THREE.Group();
    const beaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.07, 10, 32),
      new THREE.MeshBasicMaterial({ color: '#46e6b5' })
    );
    beaconRing.rotation.x = Math.PI / 2;
    targetBeacon.add(beaconRing);

    const beaconArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.52, 14),
      new THREE.MeshBasicMaterial({ color: '#ffc547' })
    );
    beaconArrow.rotation.x = Math.PI;
    beaconArrow.position.y = 1.15;
    targetBeacon.add(beaconArrow);
    targetBeacon.visible = false;
    worldGroup.add(targetBeacon);

    /* ---------- Particules 3D ---------- */
    const particles = [];
    const partGeo = new THREE.OctahedronGeometry(0.12, 0);
    function spawnBurst(origin, colorHex, count) {
      for (let i = 0; i < (count || 14); i++) {
        const m = new THREE.Mesh(
          partGeo,
          new THREE.MeshBasicMaterial({ color: colorHex })
        );
        m.position.copy(origin);
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 2.6;
        worldGroup.add(m);
        particles.push({
          mesh: m,
          vx: Math.cos(ang) * spd,
          vy: 2.2 + Math.random() * 3.0,
          vz: Math.sin(ang) * spd,
          life: 0.75 + Math.random() * 0.35
        });
      }
    }

    /* ---------- Création des Lapins 3D articulés ---------- */
    const PLAYER_THEMES = [
      { name: 'Toi', color: '#ff6b4a', accent: '#fff4d6', isBot: false },
      { name: 'Bot Menthe', color: '#46e6b5', accent: '#14112b', isBot: true },
      { name: 'Bot Violet', color: '#9d85ff', accent: '#ffc547', isBot: true }
    ];

    function buildRabbitMesh(themeColor, accentColor) {
      const root = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: themeColor, roughness: 0.35, metalness: 0.05 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
      const eyeMat = new THREE.MeshBasicMaterial({ color: '#14112b' });
      const noseMat = new THREE.MeshStandardMaterial({ color: '#ff9ebb', roughness: 0.3 });

      // Corps dodu
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), bodyMat);
      body.scale.set(0.95, 1.15, 0.95);
      body.position.y = 0.36;
      body.castShadow = true;
      root.add(body);

      // Queue pompon
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), whiteMat);
      tail.position.set(0, 0.25, -0.32);
      root.add(tail);

      // Tête
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 16), bodyMat);
      head.position.set(0, 0.78, 0.06);
      head.castShadow = true;
      root.add(head);

      // Yeux & museau
      [-0.1, 0.1].forEach((ex) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), eyeMat);
        eye.position.set(ex, 0.82, 0.29);
        root.add(eye);
      });
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), noseMat);
      nose.position.set(0, 0.74, 0.32);
      root.add(nose);

      // Oreilles
      const ears = [];
      [-0.11, 0.11].forEach((ox, idx) => {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.48, 12), bodyMat);
        ear.position.set(ox, 1.16, 0.02);
        ear.rotation.z = idx === 0 ? 0.14 : -0.14;
        ear.castShadow = true;
        root.add(ear);
        ears.push(ear);
      });

      // Anneau de sélection au sol + bouclier
      const selRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.05, 8, 24),
        new THREE.MeshBasicMaterial({ color: accentColor })
      );
      selRing.rotation.x = Math.PI / 2;
      selRing.position.y = 0.04;
      selRing.visible = false;
      root.add(selRing);

      const shieldDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 18, 14),
        new THREE.MeshBasicMaterial({ color: '#ffc547', wireframe: true, transparent: true, opacity: 0.45 })
      );
      shieldDome.position.y = 0.55;
      shieldDome.visible = false;
      root.add(shieldDome);

      return { root, ears, selRing, shieldDome };
    }

    /* ---------- État de la Partie ---------- */
    let players = [];
    let rabbits = [];
    let clickableRabbitMeshes = [];
    let turnIndex = 0;
    let hand = [];
    let selectedCardIdx = 0;
    let phase = 'menu'; // 'menu' | 'choose' | 'anim' | 'gameover'
    let hoveredRabbit = null;
    let openTrapCount = 0;

    function campPosition(pIdx, rIdx) {
      const baseAng = -0.55 + pIdx * 0.42;
      const ang = baseAng + (rIdx - 0.5) * 0.22;
      const rad = 7.45;
      return new THREE.Vector3(Math.cos(ang) * rad, 0.85, Math.sin(ang) * rad);
    }

    function clearRabbits() {
      rabbits.forEach((r) => worldGroup.remove(r.mesh.root));
      rabbits = [];
      clickableRabbitMeshes = [];
    }

    function resetBoardTraps() {
      openTrapCount = 0;
      tiles.forEach((t) => {
        t.isOpen = false;
        t.lid.visible = true;
        t.lid.position.y = 0.05;
        t.lid.rotation.x = 0;
        if (t.holeMesh) t.holeMesh.visible = false;
      });
    }

    const CARD_DECK = [
      { type: 'move', steps: 1, icon: '🐾', title: 'BOND +1', sub: 'Avance de 1 case' },
      { type: 'move', steps: 2, icon: '🐇', title: 'DOUBLE +2', sub: 'Avance de 2 cases' },
      { type: 'move', steps: 2, icon: '🐇', title: 'DOUBLE +2', sub: 'Avance de 2 cases' },
      { type: 'move', steps: 3, icon: '🚀', title: 'TURBO +3', sub: 'Grand saut de 3 cases' },
      { type: 'carrot', twists: 1, icon: '🥕', title: 'CAROTTE ×1', sub: 'Tourne la carotte !' },
      { type: 'carrot', twists: 2, icon: '🌪️', title: 'CAROTTE ×2', sub: 'Double tour piégé !' }
    ];

    function drawCard() {
      const tpl = CARD_DECK[Math.floor(Math.random() * CARD_DECK.length)];
      return Object.assign({}, tpl);
    }

    function rollNewHand() {
      hand = [drawCard(), drawCard()];
      // Évite deux carottes simultanées pour toujours laisser un choix de mouvement
      if (hand[0].type === 'carrot' && hand[1].type === 'carrot') {
        hand[1] = { type: 'move', steps: 2, icon: '🐇', title: 'DOUBLE +2', sub: 'Avance de 2 cases' };
      }
      selectedCardIdx = 0;
    }

    // Calcule la case d'arrivée en sautant par-dessus les lapins déjà posés sur le chemin
    function computeTargetTile(startTileIdx, steps, movingRabbit) {
      let idx = startTileIdx;
      let remaining = steps;
      while (remaining > 0 && idx < TOTAL_TILES - 1) {
        idx++;
        const occupied = rabbits.some((r) => r !== movingRabbit && r.tileIdx === idx);
        if (!occupied || idx === TOTAL_TILES - 1) {
          remaining--;
        }
      }
      return Math.min(idx, TOTAL_TILES - 1);
    }

    /* ---------- Interface HTML superposée ---------- */
    const uiRoot = document.createElement('div');
    uiRoot.id = 'cc-ui';
    canvas.parentElement.appendChild(uiRoot);

    let topView = false;
    let camYaw = 0.55;
    let camPitch = 0.88; // Angle haut bien dégagé pour voir toutes les cases
    let camDist = 18.5;
    let targetYaw = camYaw;
    let targetPitch = camPitch;
    let targetDist = camDist;

    function renderUI(bannerHtml) {
      if (disposed) return;
      const curPlayer = players[turnIndex];
      const isHumanTurn = phase === 'choose' && curPlayer && !curPlayer.isBot;
      const selCard = hand[selectedCardIdx];

      const chipsHtml = players.map((p, idx) => {
        const pRabs = rabbits.filter((r) => r.owner === idx);
        const dots = pRabs.map((r) => {
          const cls = r.shield ? 'shield' : (r.tileIdx >= 0 ? 'on' : '');
          return `<i class="${cls}"></i>`;
        }).join('');
        return `
          <div class="cc-pchip ${idx === turnIndex && phase !== 'menu' ? 'active' : ''}">
            <span class="cc-pdot" style="background:${p.color}"></span>
            <span>${p.name}</span>
            <span class="cc-pawns-mini">${dots}</span>
          </div>
        `;
      }).join('');

      let rabbitBtnsHtml = '';
      if (isHumanTurn && selCard && selCard.type === 'move') {
        const myRabs = rabbits.filter((r) => r.owner === turnIndex);
        rabbitBtnsHtml = myRabs.map((r, idx) => {
          const dest = computeTargetTile(r.tileIdx, selCard.steps, r);
          const loc = r.tileIdx < 0 ? 'Camp' : `Case ${r.tileIdx + 1}`;
          return `<button class="cc-rbtn" data-ridx="${r.globalIdx}">Lapin ${idx + 1} (${loc} → ${dest + 1})</button>`;
        }).join('');
      }

      const handHtml = (phase === 'choose' || phase === 'anim') && curPlayer ? hand.map((c, idx) => {
        const isSel = idx === selectedCardIdx && isHumanTurn;
        const cls = [
          'cc-card',
          c.type === 'carrot' ? 'carrot-card' : '',
          isSel ? 'selected' : '',
          !isHumanTurn ? 'disabled' : ''
        ].join(' ');
        return `
          <div class="${cls}" data-cidx="${idx}">
            <div class="cc-card-ico">${c.icon}</div>
            <div class="cc-card-title">${c.title}</div>
            <div class="cc-card-sub">${c.sub}</div>
          </div>
        `;
      }).join('') : '';

      const modalHtml = phase === 'menu' ? `
        <div class="cc-modal">
          <div class="cc-modal-box">
            <h3>🥕 CROC CAROTTE 3D</h3>
            <p>Grimpe jusqu'à la <strong>Case 24</strong> avant tes adversaires ! Saute par-dessus les lapins occupés et méfie-toi des trappes quand la carotte tourne.</p>
            <div class="cc-legend">
              <span>🟢 +2 Ressort</span>
              <span>🟡 Bouclier</span>
              <span>🟣 Raccourci +5</span>
              <span>🔴 Trappe</span>
            </div>
            <div class="cc-mode-btns">
              <button class="cc-start-btn" data-mode="1v1">▶ JOUEUR VS 1 BOT</button>
              <button class="cc-start-btn alt" data-mode="1v2">▶ JOUEUR VS 2 BOTS (CHAOS)</button>
              <button class="cc-start-btn purp" data-mode="2p">▶ 2 JOUEURS (LOCAL)</button>
            </div>
          </div>
        </div>
      ` : '';

      uiRoot.innerHTML = `
        <div class="cc-topbar">
          <div class="cc-players">${chipsHtml}</div>
          <div class="cc-tools">
            <button class="cc-tool-btn" id="cc-cam-btn">${topView ? '🎥 Vue 3D' : '🗺️ Vue Haut'}</button>
            ${phase !== 'menu' ? '<button class="cc-tool-btn" id="cc-reset-btn">↺ Mode</button>' : ''}
          </div>
        </div>
        ${bannerHtml ? `<div class="cc-banner">${bannerHtml}</div>` : ''}
        <div class="cc-bottom">
          ${rabbitBtnsHtml ? `<div class="cc-rabbit-bar">${rabbitBtnsHtml}</div>` : ''}
          ${handHtml ? `<div class="cc-hand">${handHtml}</div>` : ''}
        </div>
        ${modalHtml}
      `;

      // Événements UI
      uiRoot.querySelector('#cc-cam-btn')?.addEventListener('click', () => {
        topView = !topView;
        if (topView) {
          targetPitch = 1.32;
          targetDist = 19.5;
        } else {
          targetPitch = 0.88;
          targetDist = 18.5;
        }
        renderUI(lastBanner);
      });

      uiRoot.querySelector('#cc-reset-btn')?.addEventListener('click', () => {
        phase = 'menu';
        targetBeacon.visible = false;
        renderUI('');
      });

      uiRoot.querySelectorAll('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => startMatch(btn.getAttribute('data-mode')));
      });

      uiRoot.querySelectorAll('[data-cidx]').forEach((el) => {
        el.addEventListener('click', () => {
          if (!isHumanTurn) return;
          const idx = parseInt(el.getAttribute('data-cidx'), 10);
          selectedCardIdx = idx;
          const card = hand[idx];
          if (card.type === 'carrot') {
            executeCarrotCard(card);
          } else {
            updateSelectionVisuals();
            renderUI(`<strong>${curPlayer.name}</strong> : clique sur un de tes lapins !`);
          }
        });
      });

      uiRoot.querySelectorAll('[data-ridx]').forEach((el) => {
        el.addEventListener('click', () => {
          if (!isHumanTurn) return;
          const rIdx = parseInt(el.getAttribute('data-ridx'), 10);
          const rab = rabbits[rIdx];
          if (rab && rab.owner === turnIndex && selCard && selCard.type === 'move') {
            executeMoveCard(rab, selCard);
          }
        });
      });
    }

    let lastBanner = '';
    function setBanner(html) {
      lastBanner = html;
      renderUI(html);
    }

    /* ---------- Démarrage d'une partie ---------- */
    function startMatch(mode) {
      playerScore = 0;
      if (scoreEl) scoreEl.textContent = '0';
      resetBoardTraps();
      clearRabbits();

      if (mode === '1v1') {
        players = [
          { name: 'Toi', color: '#ff6b4a', isBot: false },
          { name: 'Bot Menthe', color: '#46e6b5', isBot: true }
        ];
      } else if (mode === '1v2') {
        players = [
          { name: 'Toi', color: '#ff6b4a', isBot: false },
          { name: 'Bot Menthe', color: '#46e6b5', isBot: true },
          { name: 'Bot Violet', color: '#9d85ff', isBot: true }
        ];
      } else {
        players = [
          { name: 'Joueur 1', color: '#ff6b4a', isBot: false },
          { name: 'Joueur 2', color: '#46e6b5', isBot: false }
        ];
      }

      // 2 lapins par joueur pour des parties nerveuses et tactiques
      let gIdx = 0;
      players.forEach((p, pIdx) => {
        for (let r = 0; r < 2; r++) {
          const accent = pIdx === 0 ? '#ffc547' : '#ffffff';
          const meshObj = buildRabbitMesh(p.color, accent);
          const home = campPosition(pIdx, r);
          meshObj.root.position.copy(home);
          meshObj.root.lookAt(0, home.y, 0);
          worldGroup.add(meshObj.root);

          const rab = {
            globalIdx: gIdx++,
            owner: pIdx,
            localIdx: r,
            tileIdx: -1,
            shield: false,
            homePos: home,
            mesh: meshObj
          };
          meshObj.root.traverse((child) => { child.userData.rabbit = rab; });
          clickableRabbitMeshes.push(meshObj.root);
          rabbits.push(rab);
        }
      });

      turnIndex = 0;
      beginTurn();
    }

    function updateSelectionVisuals() {
      const curPlayer = players[turnIndex];
      const isHumanTurn = phase === 'choose' && curPlayer && !curPlayer.isBot;
      const selCard = hand[selectedCardIdx];

      rabbits.forEach((r) => {
        const selectable = isHumanTurn && r.owner === turnIndex && selCard && selCard.type === 'move';
        r.mesh.selRing.visible = selectable;
        r.mesh.shieldDome.visible = r.shield;
      });

      if (isHumanTurn && selCard && selCard.type === 'move') {
        const previewRab = (hoveredRabbit && hoveredRabbit.owner === turnIndex)
          ? hoveredRabbit
          : rabbits.find((r) => r.owner === turnIndex);
        if (previewRab) {
          const destIdx = computeTargetTile(previewRab.tileIdx, selCard.steps, previewRab);
          targetBeacon.position.copy(tiles[destIdx].pos);
          targetBeacon.visible = true;
        }
      } else {
        targetBeacon.visible = false;
      }
    }

    function beginTurn() {
      if (disposed) return;
      phase = 'choose';
      rollNewHand();
      updateSelectionVisuals();

      const p = players[turnIndex];
      if (p.isBot) {
        setBanner(`Tour de <strong>${p.name}</strong>… réflexion`);
        setTimeout(() => {
          if (disposed || phase !== 'choose') return;
          runBotTurn();
        }, 750);
      } else {
        setBanner(`Tour de <strong>${p.name}</strong> : choisis une carte ou un lapin !`);
      }
    }

    function nextTurn() {
      if (disposed) return;
      turnIndex = (turnIndex + 1) % players.length;
      beginTurn();
    }

    /* ---------- IA du Bot ---------- */
    function runBotTurn() {
      const myRabs = rabbits.filter((r) => r.owner === turnIndex);
      const humanAhead = rabbits.some((r) => r.owner === 0 && r.tileIdx >= 14);
      const carrotCard = hand.find((c) => c.type === 'carrot');
      const moveCard = hand.find((c) => c.type === 'move');

      if (carrotCard && (humanAhead || !moveCard || Math.random() < 0.32)) {
        selectedCardIdx = hand.indexOf(carrotCard);
        executeCarrotCard(carrotCard);
        return;
      }

      const card = moveCard || hand[0];
      selectedCardIdx = hand.indexOf(card);
      // Choisit le lapin qui atteint la case la plus haute sans tomber dans une trappe ouverte
      let bestRab = myRabs[0];
      let bestScore = -999;
      myRabs.forEach((r) => {
        const dest = computeTargetTile(r.tileIdx, card.steps, r);
        let sc = dest * 10;
        if (tiles[dest].isOpen && !r.shield) sc -= 120;
        if (tiles[dest].kind === 'spring' || tiles[dest].kind === 'warp') sc += 25;
        if (sc > bestScore) { bestScore = sc; bestRab = r; }
      });
      executeMoveCard(bestRab, card);
    }

    /* ---------- Animations de saut & effets de case ---------- */
    const activeTweens = [];
    function tweenJump(rab, targetPos, duration, onDone) {
      const startPos = rab.mesh.root.position.clone();
      const startTime = performance.now();
      activeTweens.push({
        update(now) {
          const u = Math.min(1, (now - startTime) / duration);
          rab.mesh.root.position.lerpVectors(startPos, targetPos, u);
          rab.mesh.root.position.y += Math.sin(u * Math.PI) * 0.85;
          // Squash & stretch
          const stretch = 1 + Math.sin(u * Math.PI) * 0.22;
          rab.mesh.root.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
          rab.mesh.root.lookAt(targetPos.x, rab.mesh.root.position.y, targetPos.z);
          if (u >= 1) {
            rab.mesh.root.scale.set(1, 1, 1);
            if (onDone) onDone();
            return true;
          }
          return false;
        }
      });
    }

    function executeMoveCard(rab, card) {
      phase = 'anim';
      targetBeacon.visible = false;
      rabbits.forEach((r) => { r.mesh.selRing.visible = false; });

      const destIdx = computeTargetTile(rab.tileIdx, card.steps, rab);
      const path = [];
      let cur = rab.tileIdx;
      while (cur < destIdx) {
        cur++;
        const occupied = rabbits.some((r) => r !== rab && r.tileIdx === cur);
        if (!occupied || cur === destIdx) path.push(cur);
      }

      const isHuman = !players[rab.owner].isBot;
      if (isHuman) addScore(path.length * 25);

      setBanner(`<strong>${players[rab.owner].name}</strong> avance vers la Case ${destIdx + 1} !`);

      function stepNext(i) {
        if (disposed) return;
        if (i >= path.length) {
          resolveTileLanding(rab);
          return;
        }
        const nextTileIdx = path[i];
        rab.tileIdx = nextTileIdx;
        SFX.hop();
        spawnBurst(tiles[nextTileIdx].pos, players[rab.owner].color, 6);
        tweenJump(rab, tiles[nextTileIdx].pos, 230, () => stepNext(i + 1));
      }

      stepNext(0);
    }

    function resolveTileLanding(rab) {
      const tile = tiles[rab.tileIdx];
      const isHuman = !players[rab.owner].isBot;

      // 1) Victoire au sommet !
      if (rab.tileIdx >= TOTAL_TILES - 1) {
        SFX.win();
        spawnBurst(tile.pos, '#ffc547', 36);
        if (isHuman) addScore(500);
        phase = 'gameover';
        setBanner(`🏆 <strong>${players[rab.owner].name}</strong> atteint la Carotte d'Or !`);
        setTimeout(() => {
          if (!disposed && typeof window.triggerGameOver === 'function') {
            window.triggerGameOver(playerScore);
          }
        }, 1200);
        return;
      }

      // 2) Trappe déjà ouverte !
      if (tile.isOpen) {
        triggerRabbitFall(rab, () => nextTurn());
        return;
      }

      // 3) Case Ressort (+2)
      if (tile.kind === 'spring') {
        SFX.spring();
        spawnBurst(tile.pos, '#46e6b5', 18);
        if (isHuman) addScore(60);
        const bonusIdx = computeTargetTile(rab.tileIdx, 2, rab);
        setBanner(`🟢 Ressort ! <strong>${players[rab.owner].name}</strong> bondit à la Case ${bonusIdx + 1} !`);
        rab.tileIdx = bonusIdx;
        tweenJump(rab, tiles[bonusIdx].pos, 340, () => resolveTileLanding(rab));
        return;
      }

      // 4) Case Raccourci (+5)
      if (tile.kind === 'warp') {
        SFX.spring();
        spawnBurst(tile.pos, '#7a5cff', 22);
        if (isHuman) addScore(100);
        const warpDest = computeTargetTile(rab.tileIdx, 5, rab);
        setBanner(`🟣 Raccourci magique vers la Case ${warpDest + 1} !`);
        rab.tileIdx = warpDest;
        tweenJump(rab, tiles[warpDest].pos, 420, () => resolveTileLanding(rab));
        return;
      }

      // 5) Case Bouclier
      if (tile.kind === 'shield' && !rab.shield) {
        rab.shield = true;
        rab.mesh.shieldDome.visible = true;
        SFX.shield();
        spawnBurst(tile.pos, '#ffc547', 18);
        if (isHuman) addScore(80);
        setBanner(`🛡️ <strong>${players[rab.owner].name}</strong> gagne un Bouclier anti-trappe !`);
        setTimeout(nextTurn, 650);
        return;
      }

      setTimeout(nextTurn, 380);
    }

    function triggerRabbitFall(rab, onDone) {
      if (rab.shield) {
        rab.shield = false;
        rab.mesh.shieldDome.visible = false;
        SFX.shield();
        spawnBurst(rab.mesh.root.position, '#ffc547', 22);
        if (!players[rab.owner].isBot) addScore(120);
        setBanner(`🛡️ Le Bouclier sauve le lapin de <strong>${players[rab.owner].name}</strong> !`);
        setTimeout(() => { if (onDone) onDone(); }, 650);
        return;
      }

      SFX.fall();
      spawnBurst(rab.mesh.root.position, '#ff6b4a', 18);
      setBanner(`🕳️ Oups ! Un lapin de <strong>${players[rab.owner].name}</strong> tombe dans le terrier !`);
      const dropStart = rab.mesh.root.position.clone();
      const t0 = performance.now();

      activeTweens.push({
        update(now) {
          const u = Math.min(1, (now - t0) / 420);
          rab.mesh.root.position.y = dropStart.y - u * 1.4;
          rab.mesh.root.rotation.y += 0.25;
          if (u >= 1) {
            rab.tileIdx = -1;
            rab.mesh.root.position.copy(rab.homePos);
            rab.mesh.root.rotation.set(0, 0, 0);
            rab.mesh.root.lookAt(0, rab.homePos.y, 0);
            if (onDone) onDone();
            return true;
          }
          return false;
        }
      });
    }

    /* ---------- Tourner la Carotte (ouverture des trappes) ---------- */
    function executeCarrotCard(card) {
      phase = 'anim';
      targetBeacon.visible = false;
      rabbits.forEach((r) => { r.mesh.selRing.visible = false; });

      const twists = card.twists || 1;
      setBanner(`🥕 <strong>${players[turnIndex].name}</strong> tourne la Carotte (${twists}×) !`);

      let step = 0;
      function doOneTwist() {
        if (disposed) return;
        step++;
        SFX.click(step);
        spawnBurst(new THREE.Vector3(0, 6.2, 0), '#ff6b4a', 14);

        const startRot = carrotGroup.rotation.y;
        const endRot = startRot + Math.PI * 0.75;
        const t0 = performance.now();

        activeTweens.push({
          update(now) {
            const u = Math.min(1, (now - t0) / 360);
            const ease = 1 - Math.pow(1 - u, 3);
            carrotGroup.rotation.y = startRot + (endRot - startRot) * ease;
            carrotGroup.position.y = 4.15 + Math.sin(u * Math.PI) * 0.22;
            if (u >= 1) {
              carrotGroup.position.y = 4.15;
              if (step < twists) {
                setTimeout(doOneTwist, 160);
              } else {
                toggleTrapsAfterTwist();
              }
              return true;
            }
            return false;
          }
        });
      }

      doOneTwist();
    }

    function toggleTrapsAfterTwist() {
      const trapTiles = tiles.filter((t) => t.kind === 'trap');
      // Ferme les anciennes trappes puis en ouvre 2 nouvelles (max 3 actives pour garder le plateau lisible)
      trapTiles.forEach((t) => {
        t.isOpen = false;
        t.lid.visible = true;
        t.lid.position.y = 0.05;
        t.lid.rotation.x = 0;
        if (t.holeMesh) t.holeMesh.visible = false;
      });

      const shuffled = trapTiles.slice().sort(() => Math.random() - 0.5);
      const newlyOpened = shuffled.slice(0, 2);
      SFX.trapOpen();

      newlyOpened.forEach((t) => {
        t.isOpen = true;
        t.lid.visible = false;
        if (t.holeMesh) t.holeMesh.visible = true;
        spawnBurst(t.pos, '#ff6b4a', 14);
      });

      // Vérifie si des lapins se trouvent sur les trappes ouvertes
      const victims = rabbits.filter((r) => r.tileIdx >= 0 && tiles[r.tileIdx].isOpen);
      if (victims.length === 0) {
        if (!players[turnIndex].isBot) addScore(35);
        setBanner(`CLIC-CLAC ! Les cases ${newlyOpened.map((t) => t.index + 1).join(' et ')} s'ouvrent !`);
        setTimeout(nextTurn, 850);
        return;
      }

      let vIdx = 0;
      function dropNextVictim() {
        if (vIdx >= victims.length) {
          setTimeout(nextTurn, 450);
          return;
        }
        triggerRabbitFall(victims[vIdx++], dropNextVictim);
      }
      dropNextVictim();
    }

    /* ---------- Contrôles Caméra Orbitale + Clic 3D sur les Lapins ---------- */
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dragging = false;
    let dragMoved = false;
    let prevX = 0;
    let prevY = 0;

    function updatePointer(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    }

    function pickRabbit(clientX, clientY) {
      updatePointer(clientX, clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableRabbitMeshes, true);
      for (let i = 0; i < hits.length; i++) {
        if (hits[i].object.userData && hits[i].object.userData.rabbit) {
          return hits[i].object.userData.rabbit;
        }
      }
      return null;
    }

    function onPointerDown(e) {
      dragging = true;
      dragMoved = false;
      prevX = e.clientX;
      prevY = e.clientY;
    }

    function onPointerMove(e) {
      if (dragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        if (Math.abs(dx) + Math.abs(dy) > 4) dragMoved = true;
        targetYaw -= dx * 0.008;
        targetPitch = Math.max(0.45, Math.min(1.42, targetPitch + dy * 0.006));
        prevX = e.clientX;
        prevY = e.clientY;
        return;
      }
      const rab = pickRabbit(e.clientX, e.clientY);
      if (rab !== hoveredRabbit) {
        hoveredRabbit = rab;
        canvas.style.cursor = (rab && phase === 'choose' && rab.owner === turnIndex && !players[turnIndex].isBot) ? 'pointer' : 'grab';
        updateSelectionVisuals();
      }
    }

    function onPointerUp(e) {
      if (!dragging) return;
      dragging = false;
      if (dragMoved) return;

      const rab = pickRabbit(e.clientX, e.clientY);
      const curPlayer = players[turnIndex];
      const selCard = hand[selectedCardIdx];
      if (rab && phase === 'choose' && curPlayer && !curPlayer.isBot && rab.owner === turnIndex && selCard && selCard.type === 'move') {
        executeMoveCard(rab, selCard);
      }
    }

    function onWheel(e) {
      e.preventDefault();
      targetDist = Math.max(12.5, Math.min(25, targetDist + e.deltaY * 0.01));
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    /* ---------- Boucle d'animation 60 FPS ---------- */
    let lastTime = performance.now();
    function animate(now) {
      if (disposed) return;
      requestAnimationFrame(animate);

      // Garde le HUD synchronisé si GameMobile déplace le canvas en plein écran
      if (canvas.parentElement && uiRoot.parentElement !== canvas.parentElement) {
        canvas.parentElement.appendChild(uiRoot);
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Caméra douce
      camYaw += (targetYaw - camYaw) * 0.12;
      camPitch += (targetPitch - camPitch) * 0.12;
      camDist += (targetDist - camDist) * 0.12;

      const lookY = 2.35;
      camera.position.set(
        Math.sin(camYaw) * Math.cos(camPitch) * camDist,
        lookY + Math.sin(camPitch) * camDist,
        Math.cos(camYaw) * Math.cos(camPitch) * camDist
      );
      camera.lookAt(0, lookY, 0);

      // Respiration des lapins & rotation des anneaux
      const tSec = now * 0.001;
      rabbits.forEach((r, idx) => {
        r.mesh.ears[0].rotation.x = Math.sin(tSec * 3.2 + idx) * 0.08;
        r.mesh.ears[1].rotation.x = -Math.sin(tSec * 3.2 + idx) * 0.08;
        if (r.mesh.selRing.visible) {
          const s = 1 + Math.sin(tSec * 6) * 0.12;
          r.mesh.selRing.scale.set(s, s, 1);
        }
        if (r.mesh.shieldDome.visible) {
          r.mesh.shieldDome.rotation.y += dt * 1.4;
        }
      });

      if (targetBeacon.visible) {
        beaconArrow.position.y = 1.15 + Math.sin(tSec * 5.5) * 0.18;
        beaconRing.rotation.z += dt * 2.2;
      }

      // Mise à jour des sauts & particules
      for (let i = activeTweens.length - 1; i >= 0; i--) {
        if (activeTweens[i].update(now)) activeTweens.splice(i, 1);
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        p.vy -= 9.5 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(Math.max(0.01, p.life));
        if (p.life <= 0) {
          worldGroup.remove(p.mesh);
          particles.splice(i, 1);
        }
      }

      renderer.render(scene, camera);
    }

    renderUI('');
    requestAnimationFrame(animate);

    if (window.GameMobile) {
      GameMobile.start('croc-carotte', { fluid: true, hint: false });
    }

    /* ---------- Nettoyage complet quand on quitte le jeu ---------- */
    window._crocCarotteCleanup = function () {
      disposed = true;
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      if (uiRoot.parentNode) uiRoot.parentNode.removeChild(uiRoot);
      try { renderer.dispose(); } catch (e) {}
    };
  };
})();