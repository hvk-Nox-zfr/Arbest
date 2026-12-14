/* ============================================================
   ARBEST CITY — GTA-like 3D en monde ouvert (Three.js r128)
   Fichier : js/games/gta.js   |   Init : startGTAGame()
   v29 : continuité des avatars, chute visuelle sans retour au mannequin et accessoire main
   ============================================================ */
function startGTAGame() {
  'use strict';
  if (typeof THREE === 'undefined') { console.error('[GTA] Three.js manquant'); return; }
  if (typeof window._gtaCleanup === 'function') window._gtaCleanup();

  // ---------- Helpers ----------
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const R = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  let seed = 20261017;
  const wr = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let dseed = 987654321;
  const dr = () => { dseed = (dseed + 0x6D2B79F5) | 0; let t = Math.imul(dseed ^ (dseed >>> 15), 1 | dseed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const s2l = v => Math.pow(v, 2.2);
  const hex2rgb = h => [s2l(((h >> 16) & 255) / 255), s2l(((h >> 8) & 255) / 255), s2l((h & 255) / 255)];
  const lin = h => new THREE.Color(h).convertSRGBToLinear();
  const snd = (f, d, t) => { try { if (typeof playSound === 'function') playSound(f, d, t); } catch (e) {} };
  const isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
  let qPref = null; try { qPref = localStorage.getItem('gta_q'); } catch (e) {}
  const qHigh = (qPref || (isTouch ? 'low' : 'high')) === 'high';
  // Sur ordinateur, les vraies ombres restent actives même avec le préréglage
  // graphique normal. Sur écran tactile, elles suivent le choix de qualité.
  const useRealShadows = !isTouch || qHigh;
  const disposables = [];

  // ---------- Canvas neuf (un canvas WebGL ne peut pas redevenir 2D) ----------
  const oldCanvas = document.getElementById('game-canvas');
  const container = oldCanvas.parentElement;
  const canvas = document.createElement('canvas');
  canvas.id = 'game-canvas'; canvas.width = 960; canvas.height = 540;
  container.replaceChild(canvas, oldCanvas);
  container.style.maxWidth = '960px';
  const scanEl = (document.querySelector && document.querySelector('.scanline-overlay')) || null, scanPrev = scanEl ? scanEl.style.display : '';
  if (scanEl) scanEl.style.display = 'none';

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: qHigh, powerPreference: 'high-performance' });
  // Résolution réelle plus élevée sur ordinateur : le canvas garde son format 960x540
  // logique, mais rend jusqu'à 2x plus de pixels pour éviter le flou d'agrandissement.
  const renderScale = qHigh ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1;
  renderer.setPixelRatio(renderScale);
  renderer.setSize(960, 540, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  // Ombres dynamiques réelles en qualité élevée ; les ombres blob restent le fallback mobile.
  renderer.shadowMap.enabled = !!useRealShadows;
  renderer.shadowMap.autoUpdate = !!useRealShadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const aniso = Math.min(8, +renderer.capabilities.getMaxAnisotropy() || 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 960 / 540, 0.6, 3200);
  const skyCol = new THREE.Color(0x87c3ff);
  scene.background = skyCol;
  scene.fog = new THREE.Fog(0xbcd4ee, 320, 1900);
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x7a786d, 1.15); scene.add(hemi);
  const ambientFill = new THREE.AmbientLight(0xffffff, 0.85); scene.add(ambientFill);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.position.set(120, 200, 80); scene.add(sun); scene.add(sun.target);
  if (useRealShadows) {
    sun.castShadow = true; sun.shadow.mapSize.set(qHigh ? 3072 : 2048, qHigh ? 3072 : 2048);
    const sc = sun.shadow.camera;
    // Frustum large et centré sur le joueur dans afterCamera() : les bâtiments,
    // les véhicules et les personnages proches restent dans la carte d'ombres.
    sc.left = -92; sc.right = 92; sc.top = 92; sc.bottom = -92; sc.near = 1; sc.far = 460;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.00022; sun.shadow.normalBias = 0.028; sun.shadow.radius = 3.0;
  }

  // ---------- Ciel (dégradé, soleil, nuages, étoiles) ----------
  const SKY_FRAG = `
    uniform vec3 uSun; uniform float uDay; uniform vec3 uHorizon; uniform vec3 uZenith; uniform float uTime; uniform float uLinear; uniform float uWet; uniform float uSkyline;
    varying vec3 vDir;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
    float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
    void main(){
      vec3 d = normalize(vDir);
      float h = clamp(d.y, 0.0, 1.0);
      vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
      float sd = max(dot(d, uSun), 0.0);
      vec3 sunCol = mix(vec3(1.0,0.5,0.25), vec3(1.0,0.93,0.78), clamp(uSun.y*2.0,0.0,1.0));
      col += sunCol * (pow(sd, 900.0) * 4.0 + pow(sd, 18.0) * 0.28) * smoothstep(-0.05, 0.1, uSun.y) * (1.0 - uWet * 0.92);
      if (d.y > 0.0) {
        vec2 uv = d.xz / (d.y + 0.18) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
        float c = smoothstep(0.48 - uWet * 0.32, 0.85 - uWet * 0.3, fbm(uv));
        vec3 cc = mix(vec3(0.10,0.11,0.17), mix(vec3(0.95,0.7,0.6), vec3(1.0,0.99,0.97), clamp(uSun.y*2.5,0.0,1.0)), uDay);
        cc = mix(cc, uHorizon, 0.25);
        cc = mix(cc, vec3(0.32,0.34,0.38) * (0.35 + 0.65 * uDay), uWet * 0.8);
        col = mix(col, cc, c * smoothstep(0.0, 0.2, d.y) * 0.9);
        float st = step(0.9965, hash(floor(d.xz / (d.y + 1.0) * 220.0)));
        col += vec3(st) * (1.0 - uDay) * smoothstep(0.08, 0.35, d.y) * 0.9;
      }
      col = mix(col, vec3(dot(col, vec3(0.33))) * 0.8, uWet * 0.6);
      if (uSkyline > 0.5) {
        float az = atan(d.z, d.x), cell = floor(az * 20.0);
        float bh = 0.025 + 0.3 * pow(hash(vec2(cell, 3.7)), 1.7);
        float dk = 0.35 + 0.65 * uDay;
        vec3 bc = vec3(0.34, 0.37, 0.42) * (0.7 + 0.3 * hash(vec2(cell, 9.1))) * dk;
        vec2 wp = vec2(az * 100.0, d.y * 46.0);
        float win = step(0.45, fract(wp.x)) * step(0.4, fract(wp.y));
        float lit = step(0.8, hash(floor(wp) + cell)) * (1.0 - uDay * 0.8);
        bc = mix(bc, vec3(0.12, 0.17, 0.24) * dk, win * 0.55);
        bc += vec3(1.0, 0.8, 0.45) * win * lit * 0.8;
        col = mix(col, bc, step(d.y, bh) * step(-0.03, d.y));
        col = mix(col, vec3(0.46, 0.47, 0.5) * dk, 1.0 - smoothstep(-0.03, 0.0, d.y));
      }
      if (uLinear > 0.5) col = pow(col, vec3(2.2)) * 1.2;
      gl_FragColor = vec4(col, 1.0);
    }`;
  const SKY_VERT = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  function makeSkyMat() {
    return new THREE.ShaderMaterial({
      uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uDay: { value: 1 }, uHorizon: { value: new THREE.Vector3(0.72, 0.84, 0.96) }, uZenith: { value: new THREE.Vector3(0.25, 0.5, 0.9) }, uTime: { value: 0 }, uLinear: { value: 0 }, uWet: { value: 0 }, uSkyline: { value: 0 } },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false
    });
  }
  const skyMat = makeSkyMat();
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), skyMat);
  skyMesh.frustumCulled = false; skyMesh.renderOrder = -10; scene.add(skyMesh);
  disposables.push(skyMesh.geometry, skyMat);
  const envMats = [];
  // Pas d'environnement HDR/PMREM : sur certains navigateurs il assombrit les matériaux PBR.
  // L'éclairage direct + ambiant suffit pour garder les façades et véhicules lisibles.
  scene.environment = null;

  // ---------- Batch de géométrie : tout dans un seul mesh ----------
  let XF = null;   // {cx, cz, c, s, dy} : rotation autour de Y + décalage vertical appliqués à toute géométrie émise
  function Batch() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; this.si = []; this.sw = []; this.sk = -1; }
  Batch.prototype.quad = function (v, n, rgb, uv) {
    const o = this.p.length / 3, X = XF;
    for (let k = 0; k < 4; k++) {
      let px = v[k][0], py = v[k][1], pz = v[k][2], nx = n[0], ny = n[1], nz = n[2];
      if (X) { const dx = px - X.cx, dz = pz - X.cz; px = X.cx + dx * X.c + dz * X.s; pz = X.cz - dx * X.s + dz * X.c; py += X.dy; const tx = nx * X.c + nz * X.s; nz = -nx * X.s + nz * X.c; nx = tx; }
      this.p.push(px, py, pz); this.n.push(nx, ny, nz);
      this.c.push(rgb[0], rgb[1], rgb[2]); this.u.push(uv[k][0], uv[k][1]);
      if (this.sk >= 0) { this.si.push(this.sk, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
    }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const ZUV = [[0, 0], [0, 0], [0, 0], [0, 0]];
  // o : { tu, tv (mètres par unité UV), uo, vo, top (UV planaires sur le dessus), shade }
  Batch.prototype.box = function (cx, cy, cz, sx, sy, sz, color, o) {
    o = o || {};
    const base = Array.isArray(color) ? color : hex2rgb(color);
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, tu = o.tu || 0, tv = o.tv || tu;
    const F = [
      [[1, 0, 0], [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]], sz, sy],
      [[-1, 0, 0], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]], sz, sy],
      [[0, 1, 0], [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]], sx, sz],
      [[0, -1, 0], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]], sx, sz],
      [[0, 0, 1], [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], sx, sy],
      [[0, 0, -1], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]], sx, sy]
    ];
    for (const f of F) {
      const n = f[0], v = f[1].map(a => [a[0] + cx, a[1] + cy, a[2] + cz]);
      const sh = o.shade ? (n[1] === 1 ? 0.8 : n[1] === -1 ? 0.4 : 1) : 1;
      const col = sh === 1 ? base : [base[0] * sh, base[1] * sh, base[2] * sh];
      let uv = ZUV;
      if (tu) {
        if (n[1] === 0) { const a = f[2] / tu, b = f[3] / tv, uo = o.uo || 0, vo = o.vo || 0; uv = [[uo, vo], [uo + a, vo], [uo + a, vo + b], [uo, vo + b]]; }
        else if (o.top && n[1] === 1) uv = v.map(p => [p[0] / tu, p[2] / tv]);
      }
      this.quad(v, n, col, uv);
    }
  };
  Batch.prototype.flat = function (cx, cy, cz, sx, sz, color, tu) {
    const c = Array.isArray(color) ? color : hex2rgb(color);
    const hx = sx / 2, hz = sz / 2;
    const v = [[cx - hx, cy, cz + hz], [cx + hx, cy, cz + hz], [cx + hx, cy, cz - hz], [cx - hx, cy, cz - hz]];
    this.quad(v, [0, 1, 0], c, tu ? v.map(p => [p[0] / tu, p[2] / tu]) : ZUV);
  };
  // maillage lisse : V = sommets, T = triangles, dir(c) = direction « vers l'extérieur » au centre du triangle
  Batch.prototype.emit = function (V, T, color, dir, colFn, skinFn, uvFn) {
    const base = Array.isArray(color) ? color : hex2rgb(color);
    const o = this.p.length / 3, nrm = V.map(() => [0, 0, 0]);
    for (const t of T) {
      const a = V[t[0]], b = V[t[1]], c = V[t[2]];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const d = dir([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
      if (nx * d[0] + ny * d[1] + nz * d[2] < 0) { const tmp = t[1]; t[1] = t[2]; t[2] = tmp; nx = -nx; ny = -ny; nz = -nz; }
      for (let k = 0; k < 3; k++) { const q = nrm[t[k]]; q[0] += nx; q[1] += ny; q[2] += nz; }
    }
    for (let i = 0; i < V.length; i++) {
      const q = nrm[i], l = Math.hypot(q[0], q[1], q[2]) || 1, c = colFn ? colFn(V[i]) : base;
      let px = V[i][0], py = V[i][1], pz = V[i][2], nx = q[0] / l, ny = q[1] / l, nz = q[2] / l;
      if (XF) { const dx = px - XF.cx, dz = pz - XF.cz; px = XF.cx + dx * XF.c + dz * XF.s; pz = XF.cz - dx * XF.s + dz * XF.c; py += XF.dy; const tx = nx * XF.c + nz * XF.s; nz = -nx * XF.s + nz * XF.c; nx = tx; }
      this.p.push(px, py, pz); this.n.push(nx, ny, nz);
      this.c.push(c[0], c[1], c[2]);
      if (uvFn) { const t = uvFn(V[i]); this.u.push(t[0], t[1]); } else this.u.push(0, 0);
      if (skinFn) { const sk = skinFn(V[i]); this.si.push(sk[0], sk[1], 0, 0); this.sw.push(sk[2], 1 - sk[2], 0, 0); }
      else if (this.sk >= 0) { this.si.push(this.sk, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
    }
    for (const t of T) this.i.push(o + t[0], o + t[1], o + t[2]);
  };
  // cylindre d'axe Y (rayons elliptiques bas/haut)
  Batch.prototype.cyl = function (cx, yb, cz, rxb, rzb, rxt, rzt, h, seg, color, caps) {
    const V = [], T = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, ca = Math.cos(a), sa = Math.sin(a);
      V.push([cx + ca * rxb, yb, cz + sa * rzb], [cx + ca * rxt, yb + h, cz + sa * rzt]);
    }
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; T.push([i * 2, j * 2, j * 2 + 1], [i * 2, j * 2 + 1, i * 2 + 1]); }
    this.emit(V, T, color, c => [c[0] - cx, 0, c[2] - cz]);
    if (caps !== false) {
      for (const top of [true, false]) {
        const y = top ? yb + h : yb, rx = top ? rxt : rxb, rz = top ? rzt : rzb, W = [[cx, y, cz]], U = [];
        for (let i = 0; i < seg; i++) { const a = i / seg * TAU; W.push([cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz]); }
        for (let i = 0; i < seg; i++) U.push([0, 1 + i, 1 + (i + 1) % seg]);
        this.emit(W, U, color, () => [0, top ? 1 : -1, 0]);
      }
    }
  };
  Batch.prototype.sphere = function (cx, cy, cz, rx, ry, rz, color, sw, sh, jit) {
    sw = sw || 8; sh = sh || 6;
    const V = [], T = [];
    for (let j = 0; j <= sh; j++) {
      const v = j / sh * Math.PI, y = Math.cos(v), r = Math.sin(v);
      for (let i = 0; i < sw; i++) {
        const a = i / sw * TAU, k = jit ? 1 + (wr() - 0.5) * jit : 1;
        V.push([cx + Math.cos(a) * r * rx * k, cy + y * ry * k, cz + Math.sin(a) * r * rz * k]);
      }
    }
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
      const a = j * sw + i, b = j * sw + (i + 1) % sw, c = (j + 1) * sw + i, d = (j + 1) * sw + (i + 1) % sw;
      T.push([a, b, d], [a, d, c]);
    }
    this.emit(V, T, color, c => [c[0] - cx, c[1] - cy, c[2] - cz]);
  };
  // roue : axe X (pneu à épaules arrondies, flanc, jante à branches, disque de frein, étrier)
  Batch.prototype.wheel = function (cx, cy, cz, r, hw, seg, tire, rim) {
    seg = Math.max(seg, 24);
    const sgn = cx >= 0 ? 1 : -1, rimR = r * 0.64, xo = cx + sgn * hw;
    const prof = [[-hw, r * 0.72], [-hw * 0.93, r * 0.94], [-hw * 0.6, r * 0.995], [hw * 0.6, r * 0.995], [hw * 0.93, r * 0.94], [hw, r * 0.72]];
    const V = [], T = [];
    for (let k = 0; k < prof.length; k++) for (let i = 0; i < seg; i++) { const a = i / seg * TAU; V.push([cx + prof[k][0], cy + Math.cos(a) * prof[k][1], cz + Math.sin(a) * prof[k][1]]); }
    for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, a = k * seg + i, b = k * seg + j, c = (k + 1) * seg + i, d = (k + 1) * seg + j; T.push([a, b, d], [a, d, c]); }
    this.emit(V, T, tire, c => [0, c[1] - cy, c[2] - cz]);
    const ring = (x, r0, r1, col) => {
      const A = [], U = [];
      for (let m = 0; m < 2; m++) for (let i = 0; i < seg; i++) { const a = i / seg * TAU, rr = m ? r1 : r0; A.push([x, cy + Math.cos(a) * rr, cz + Math.sin(a) * rr]); }
      for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; U.push([i, j, seg + j], [i, seg + j, seg + i]); }
      this.emit(A, U, col, () => [sgn, 0, 0]);
    };
    const disc = (x, rr, col) => {
      const A = [[x, cy, cz]], U = [];
      for (let i = 0; i < seg; i++) { const a = i / seg * TAU; A.push([x, cy + Math.cos(a) * rr, cz + Math.sin(a) * rr]); }
      for (let i = 0; i < seg; i++) U.push([0, 1 + i, 1 + (i + 1) % seg]);
      this.emit(A, U, col, () => [sgn, 0, 0]);
    };
    const sw = [tire[0] * 1.35 + 0.004, tire[1] * 1.35 + 0.004, tire[2] * 1.35 + 0.004];
    ring(xo, r * 0.72, rimR + 0.004, sw);                       // flanc du pneu
    disc(xo - sgn * 0.04, rimR * 0.94, [0.012, 0.012, 0.014]);   // fond de jante sombre
    disc(xo - sgn * 0.025, rimR * 0.8, [0.2, 0.2, 0.215]);       // disque de frein
    this.box(xo - sgn * 0.03, cy - rimR * 0.5, cz + rimR * 0.18, 0.05, rimR * 0.34, rimR * 0.3, [0.55, 0.06, 0.05]); // étrier
    ring(xo + sgn * 0.006, rimR * 0.9, rimR, rim);               // lèvre de jante
    const NS = 5;
    for (let sp = 0; sp < NS; sp++) {
      const a = sp / NS * TAU + 0.3, ca = Math.cos(a), sa = Math.sin(a), pa = -sa, pb = ca, ri = rimR * 0.17, ro = rimR * 0.93, wi = rimR * 0.1, wo = rimR * 0.06, x = xo + sgn * 0.012;
      const Q = [[x, cy + ca * ri - pa * wi, cz + sa * ri - pb * wi], [x, cy + ca * ro - pa * wo, cz + sa * ro - pb * wo], [x, cy + ca * ro + pa * wo, cz + sa * ro + pb * wo], [x, cy + ca * ri + pa * wi, cz + sa * ri + pb * wi]];
      this.emit(Q, [[0, 1, 2], [0, 2, 3]], rim, () => [sgn, 0, 0]);
    }
    disc(xo + sgn * 0.02, rimR * 0.22, rim);                     // cache moyeu
    disc(xo + sgn * 0.024, rimR * 0.09, [0.05, 0.05, 0.055]);
  };
  // passage de roue (secteur sombre au-dessus de la roue)
  Batch.prototype.arch = function (x, cy, cz, r1, r2, sgn, color) {
    const n = 14, V = [], T = [];
    for (let k = 0; k <= n; k++) { const a = 0.05 * Math.PI + (k / n) * 0.9 * Math.PI; for (const r of [r1, r2]) V.push([x, cy + Math.sin(a) * r, cz + Math.cos(a) * r]); }
    for (let k = 0; k < n; k++) T.push([k * 2, k * 2 + 1, k * 2 + 3], [k * 2, k * 2 + 3, k * 2 + 2]);
    this.emit(V, T, color, () => [sgn, 0, 0]);
  };
  Batch.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.si.length) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); }
    g.setIndex(this.i);
    disposables.push(g);
    return g;
  };
  // découpe en tuiles spatiales : chaque morceau a sa propre boîte englobante (culling efficace)
  Batch.prototype.tiles = function (mat, cast, recv, T) {
    T = T || 150; const P = this.p, N = this.n, C = this.c, U = this.u, I = this.i, groups = new Map(), out = [];
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k], b = I[k + 1], c = I[k + 2], key = Math.floor((P[a * 3] + P[b * 3] + P[c * 3]) / (3 * T)) * 4096 + Math.floor((P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / (3 * T));
      let g = groups.get(key); if (!g) groups.set(key, g = []); g.push(a, b, c);
    }
    for (const idx of groups.values()) {
      const map = new Map(), B = new Batch(), ni = [];
      for (const v of idx) {
        let nv = map.get(v);
        if (nv === undefined) { nv = B.p.length / 3; map.set(v, nv); B.p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); B.n.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); B.c.push(C[v * 3], C[v * 3 + 1], C[v * 3 + 2]); B.u.push(U[v * 2], U[v * 2 + 1]); }
        ni.push(nv);
      }
      B.i = ni; out.push(B.mesh(mat, cast, recv));
    }
    return out;
  };
  Batch.prototype.mesh = function (mat, cast, recv) {
    const m = new THREE.Mesh(this.geo(), mat);
    if (useRealShadows) { m.castShadow = !!cast; m.receiveShadow = !!recv; }
    return m;
  };

  // ---------- Textures procédurales ----------
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  function tex(c, srgb) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    if (srgb !== false) t.encoding = THREE.sRGBEncoding;
    disposables.push(t); return t;
  }
  const hashLit = (r, c, k) => ((r * 31 + c * 17 + r * c * 7 + k * 13) % 7);
  function paintWindow(g, x, y, w, h, lit, emissive, shine) {
    if (emissive) {
      if (!lit) return;
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, lit === 2 ? '#fff4d0' : '#ffd98a'); gr.addColorStop(1, lit === 2 ? '#e8d8b0' : '#e0a050');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y, w * 0.18, h);
      return;
    }
    // verre : intérieur sombre, reflet du ciel en dégradé, bande lumineuse, ombre de feuillure
    const gr = g.createLinearGradient(x, y, x + w * 0.5, y + h);
    if (lit) { gr.addColorStop(0, '#6e5a3a'); gr.addColorStop(1, '#2f2517'); } else { gr.addColorStop(0, '#24323f'); gr.addColorStop(1, '#0d141b'); }
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    const rf = g.createLinearGradient(x, y, x + w, y + h * 0.9);
    rf.addColorStop(0, shine ? 'rgba(160,195,225,.42)' : 'rgba(140,175,210,.34)'); rf.addColorStop(0.55, 'rgba(110,140,170,.12)'); rf.addColorStop(1, 'rgba(20,30,45,0)');
    g.fillStyle = rf; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.moveTo(x + w * 0.1, y + h); g.lineTo(x + w * 0.55, y); g.lineTo(x + w * 0.7, y); g.lineTo(x + w * 0.25, y + h); g.fill();
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, w, Math.max(2, h * 0.07)); g.fillRect(x, y, Math.max(2, w * 0.06), h);
  }
  function dressWindow(g, x, y, w, h, hl) {
    const r = (hl * 37) % 10;
    if (r < 3) {   // store à lamelles, baissé en partie
      const hh = h * (0.18 + (hl % 5) * 0.12);
      g.fillStyle = 'rgba(176,168,148,.82)'; g.fillRect(x, y, w, hh);
      g.fillStyle = 'rgba(70,64,52,.45)'; for (let yy = y + 2; yy < y + hh; yy += 3) g.fillRect(x, yy, w, 1);
      g.fillStyle = 'rgba(40,36,30,.6)'; g.fillRect(x, y + hh, w, 2);
    } else if (r < 5) {   // rideaux sur les côtés
      g.fillStyle = ['#7a343a', '#a89878', '#3c566e', '#8a8374'][hl % 4]; g.globalAlpha = 0.85; g.fillRect(x, y, w * 0.26, h); g.fillRect(x + w * 0.74, y, w * 0.26, h); g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,.18)'; for (let xx = x + 2; xx < x + w * 0.26; xx += 4) { g.fillRect(xx, y, 1, h); g.fillRect(xx + w * 0.74, y, 1, h); }
    }
    g.fillStyle = 'rgba(0,0,0,.09)'; g.fillRect(x + 2, y + h + 8, w - 4, 22);
  }
  function facadeTex(style, emissive) {
    // Cette texture décrit uniquement le matériau du mur. Aucune fenêtre ni porte
    // n'est dessinée dans une image : elles sont désormais des volumes 3D générés
    // par buildDetail() pour les façades proches du joueur.
    const S = 1024, c = mkCanvas(S, S), g = c.getContext('2d');
    if (emissive) { g.fillStyle = '#000'; g.fillRect(0, 0, S, S); return tex(c, false); }
    if (style === 'brick') {
      g.fillStyle = '#b7a99a'; g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 24) {
        const off = ((y / 24) % 2) ? 24 : 0;
        for (let x = -48; x < S; x += 48) {
          const v = wr();
          g.fillStyle = 'rgb(' + (126 + v * 52 | 0) + ',' + (59 + v * 31 | 0) + ',' + (42 + v * 23 | 0) + ')';
          g.fillRect(x + off + 1, y + 1, 46, 21);
        }
      }
      g.fillStyle = 'rgba(255,255,255,.07)';
      for (let i = 0; i < 1800; i++) g.fillRect(wr() * S, wr() * S, 2 + wr() * 9, 1 + wr() * 3);
    } else if (style === 'concrete') {
      g.fillStyle = '#aeb3b8'; g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 128) {
        g.fillStyle = 'rgba(35,42,49,.16)'; g.fillRect(0, y, S, 3);
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, y + 4, S, 2);
      }
      for (let x = 0; x < S; x += 256) { g.fillStyle = 'rgba(30,35,40,.14)'; g.fillRect(x, 0, 2, S); }
      for (let i = 0; i < 5200; i++) {
        const a = 0.025 + wr() * 0.055;
        g.fillStyle = wr() < 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + a + ')';
        g.fillRect(wr() * S, wr() * S, 2 + wr() * 9, 2 + wr() * 6);
      }
    } else if (style === 'glass') {
      g.fillStyle = '#344b60'; g.fillRect(0, 0, S, S);
      for (let x = 0; x < S; x += 128) {
        g.fillStyle = 'rgba(10,22,34,.34)'; g.fillRect(x, 0, 5, S);
        g.fillStyle = 'rgba(190,220,240,.12)'; g.fillRect(x + 7, 0, 2, S);
      }
      for (let y = 0; y < S; y += 128) { g.fillStyle = 'rgba(8,18,28,.32)'; g.fillRect(0, y, S, 4); }
      const refl = g.createLinearGradient(0, 0, S, S);
      refl.addColorStop(0, 'rgba(220,240,255,.13)'); refl.addColorStop(.5, 'rgba(220,240,255,0)'); refl.addColorStop(1, 'rgba(8,18,30,.18)');
      g.fillStyle = refl; g.fillRect(0, 0, S, S);
    } else {
      g.fillStyle = '#e5dfd3'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 7000; i++) {
        const a = 0.02 + wr() * 0.045;
        g.fillStyle = wr() < 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(70,58,43,' + a + ')';
        g.fillRect(wr() * S, wr() * S, 2 + wr() * 7, 2 + wr() * 6);
      }
      for (let y = 0; y < S; y += 128) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(0, y + 120, S, 5); }
    }
    return tex(c, true);
  }
  function shopTex(emissive) {
    // Le rez-de-chaussée reçoit une matière de façade sobre. Les vitrines, cadres
    // et portes sont construits séparément en géométrie dans buildDetail().
    const c = mkCanvas(512, 256), g = c.getContext('2d');
    g.fillStyle = emissive ? '#000000' : '#817c73'; g.fillRect(0, 0, 512, 256);
    if (!emissive) {
      g.fillStyle = '#e6e1d8'; g.fillRect(0, 0, 512, 34);
      g.fillStyle = 'rgba(25,28,32,.48)'; g.fillRect(0, 34, 512, 7);
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, 44, 512, 3);
      for (let i = 0; i < 1800; i++) {
        const a = 0.025 + wr() * 0.06;
        g.fillStyle = wr() < 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + a + ')';
        g.fillRect(wr() * 512, 46 + wr() * 210, 2 + wr() * 7, 2 + wr() * 5);
      }
      g.fillStyle = 'rgba(15,18,22,.20)'; g.fillRect(0, 248, 512, 8);
    }
    return tex(c, true);
  }
  function asphaltTex() {
    const c = mkCanvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#3c3e43'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const v = 40 + wr() * 50 | 0; g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 4) + ',' + (0.25 + wr() * 0.4) + ')'; g.fillRect(wr() * 512, wr() * 512, 1 + wr() * 3, 1 + wr() * 3); }
    for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(15,15,18,.45)'; g.lineWidth = 1 + wr(); g.beginPath(); let x = wr() * 512, y = wr() * 512; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (wr() - 0.5) * 60; y += (wr() - 0.5) * 60; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(20,20,22,.18)'; g.beginPath(); g.ellipse(wr() * 512, wr() * 512, 20 + wr() * 40, 10 + wr() * 25, wr() * 3, 0, TAU); g.fill(); }
    for (let i = 0; i < 5; i++) { const w = 30 + dr() * 90, hh = 20 + dr() * 70, x = dr() * 480, y = dr() * 480, v = 36 + dr() * 14 | 0; g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 3) + ',.55)'; g.fillRect(x, y, w, hh); g.strokeStyle = 'rgba(10,10,12,.35)'; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, w, hh); }
    for (let i = 0; i < 22; i++) { g.strokeStyle = 'rgba(8,8,10,.4)'; g.lineWidth = 0.6 + dr() * 0.8; g.beginPath(); let x = dr() * 512, y = dr() * 512; g.moveTo(x, y); for (let k = 0; k < 10; k++) { x += (dr() - 0.5) * 26; y += (dr() - 0.5) * 26; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 4; i++) { const ox = 40 + dr() * 430, oy = 40 + dr() * 430, rr = 18 + dr() * 30, gr = g.createRadialGradient(ox, oy, 0, ox, oy, rr); gr.addColorStop(0, 'rgba(10,10,14,.5)'); gr.addColorStop(1, 'rgba(10,10,14,0)'); g.fillStyle = gr; g.fillRect(ox - rr, oy - rr, rr * 2, rr * 2); }
    for (let i = 0; i < 2500; i++) { const v = 95 + dr() * 70 | 0; g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.2 + dr() * 0.3) + ')'; g.fillRect(dr() * 512, dr() * 512, 1, 1); }
    return tex(c);
  }
  function walkTex() {
    const c = mkCanvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#85847f'; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const v = 124 + wr() * 16 | 0; g.fillStyle = 'rgb(' + v + ',' + (v - 1) + ',' + (v - 6) + ')'; g.fillRect(x * 256 + 3, y * 256 + 3, 250, 250); }
    for (let i = 0; i < 5000; i++) { g.fillStyle = 'rgba(' + (wr() < 0.5 ? '255,255,255' : '0,0,0') + ',' + (0.04 + wr() * 0.05) + ')'; g.fillRect(wr() * 512, wr() * 512, 1 + wr() * 3, 1 + wr() * 3); }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(48,46,44,.5)'; g.beginPath(); g.arc(dr() * 512, dr() * 512, 1 + dr() * 1.5, 0, TAU); g.fill(); }
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.07)'; g.beginPath(); g.ellipse(dr() * 512, dr() * 512, 20 + dr() * 40, 12 + dr() * 25, dr() * 3, 0, TAU); g.fill(); }
    for (let i = 0; i < 10; i++) { g.strokeStyle = 'rgba(30,30,28,.4)'; g.lineWidth = 0.8; g.beginPath(); let x = dr() * 512, y = dr() * 512; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (dr() - 0.5) * 30; y += (dr() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
    return tex(c);
  }
  function grassTex() {
    const c = mkCanvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#3d672d'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 14000; i++) { const v = wr(); g.fillStyle = 'rgba(' + (50 + v * 60 | 0) + ',' + (100 + v * 70 | 0) + ',' + (40 + v * 30 | 0) + ',.55)'; g.fillRect(wr() * 512, wr() * 512, 1 + wr() * 2, 2 + wr() * 4); }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(70,90,40,.15)'; g.beginPath(); g.ellipse(wr() * 512, wr() * 512, 30 + wr() * 50, 20 + wr() * 40, wr() * 3, 0, TAU); g.fill(); }
    for (let i = 0; i < 9000; i++) { const v = dr(); g.fillStyle = 'rgba(' + (70 + v * 80 | 0) + ',' + (120 + v * 90 | 0) + ',' + (40 + v * 30 | 0) + ',.5)'; g.fillRect(dr() * 512, dr() * 512, 1, 3 + dr() * 5); }
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(150,140,60,.16)'; g.beginPath(); g.ellipse(dr() * 512, dr() * 512, 25 + dr() * 45, 15 + dr() * 30, dr() * 3, 0, TAU); g.fill(); }
    for (let i = 0; i < 160; i++) { g.fillStyle = dr() < 0.6 ? 'rgba(255,255,255,.75)' : 'rgba(250,220,60,.75)'; g.fillRect(dr() * 512, dr() * 512, 2, 2); }
    return tex(c);
  }
  function leafTex() {
    const c = mkCanvas(128, 128), g = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const x = 20 + Math.random() * 88, y = 20 + Math.random() * 88, a = Math.random() * TAU, v = 0.55 + Math.random() * 0.45;
      g.fillStyle = 'rgb(' + (62 * v | 0) + ',' + (135 * v | 0) + ',' + (45 * v | 0) + ')';
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 11, 5.5, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(30,70,25,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-10, 0); g.lineTo(10, 0); g.stroke(); g.restore();
    }
    return tex(c, true);
  }
  function glowTex() {
    const c = mkCanvas(64, 64), g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,230,170,.6)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return tex(c, false);
  }

  // ---------- Matériaux ----------
  function ormTex(style) {
    const S = 1024, c = mkCanvas(S, S), g = c.getContext('2d');
    g.fillStyle = 'rgb(255,215,0)'; g.fillRect(0, 0, S, S);
    for (let r = 0; r < 8; r++) for (let col = 0; col < 8; col++) {
      const x0 = col * 128, y0 = r * 128; g.fillStyle = 'rgb(255,24,150)';
      if (style === 'brick') g.fillRect(x0 + 32, y0 + 34, 64, 66);
      else if (style === 'concrete') { for (let k = 0; k < 3; k++) g.fillRect(x0 + 6 + k * 40, y0 + 24, 36, 68); }
      else if (style === 'glass') { g.fillRect(x0, y0, 128, 100); g.fillStyle = 'rgb(255,120,150)'; g.fillRect(x0, y0 + 100, 128, 28); }
      else g.fillRect(x0 + 32, y0 + 32, 64, 64);
    }
    return tex(c, false);
  }
  const facade = {};
  for (const k of ['brick', 'concrete', 'glass', 'stucco']) {
    const dif = facadeTex(k, false), em = facadeTex(k, true);
    facade[k] = { b: new Batch(), mat: new THREE.MeshStandardMaterial({ map: dif, emissiveMap: em, emissive: new THREE.Color(0, 0, 0), vertexColors: true, roughness: 0.96, metalness: 0.0, bumpMap: k === 'glass' ? null : dif, bumpScale: k === 'brick' ? 0.10 : 0.05 }) };
    disposables.push(facade[k].mat); envMats.push(facade[k].mat);
  }
  const leafB = new Batch();
  // Les couronnes d'arbres utilisent maintenant des volumes 3D groupés,
  // séparés des cartes de feuilles réservées aux palmiers.
  const canopyB = new Batch();
  const canopyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0.0 });
  disposables.push(canopyMat); envMats.push(canopyMat);
  const leafMap = leafTex();
  const leafMat = new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85 });
  disposables.push(leafMap, leafMat); envMats.push(leafMat);
  const shopB = new Batch(), plainB = new Batch(), walkB = new Batch(), roadB = new Batch(), markB = new Batch(), grassB = new Batch(), lampB = new Batch();
  const shopMat = new THREE.MeshStandardMaterial({ map: shopTex(false), emissiveMap: shopTex(true), emissive: new THREE.Color(0, 0, 0), vertexColors: true, roughness: 0.9, metalness: 0.0 });
  const plainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 });
  const asphaltMap = asphaltTex();
  const roadMat = new THREE.MeshStandardMaterial({ map: asphaltMap, bumpMap: asphaltMap, bumpScale: 0.6, vertexColors: true, roughness: 0.88, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const walkMap = walkTex();
  const walkMat = new THREE.MeshStandardMaterial({ map: walkMap, bumpMap: walkMap, bumpScale: 0.5, vertexColors: true, roughness: 0.9 });
  const grassMap = grassTex();
  const grassMat = new THREE.MeshStandardMaterial({ map: grassMap, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  disposables.push(shopMat, plainMat, roadMat, markMat, walkMat, grassMat, lampMat, asphaltMap, walkMap, grassMap);
  envMats.push(shopMat, plainMat, roadMat, walkMat);

  // ---------- Dimensions : réseau hiérarchisé (autoroute, avenues, rues, ruelles) ----------
  const NX = 9, NZ = 9;
  const BWX = [124, 100, 76, 62, 58, 64, 78, 100, 124], BWZ = BWX.slice().reverse();
  const RW = [38, 12, 18, 26, 18, 18, 26, 18, 12, 38];      // largeur des routes (0 et 9 = autoroute)
  const mkLines = bw => { const xs = [0]; for (let i = 0; i < bw.length; i++) xs.push(xs[i] + RW[i] / 2 + bw[i] + RW[i + 1] / 2); const c = xs[xs.length - 1] / 2; return xs.map(v => v - c); };
  const XS = mkLines(BWX), ZS = mkLines(BWZ), HALF = XS[NX], LIM = HALF + 360;
  // L'île jouable dépasse maintenant le noyau urbain : la ville reste centrée,
  // mais le littoral et les nouveaux reliefs forment un seul espace explorable.
  const WORLD_LIMIT = 1300; // réserve de marge pour la navigation autour des biomes extérieurs
  const coastRadius = a => 1390 + 58 * Math.sin(3 * a + 0.65) + 31 * Math.sin(7 * a + 1.7) + 17 * Math.sin(13 * a + 0.2);
  const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  // Relief montagneux jouable au nord-ouest : les routes et le sol utilisent
  // exactement la même fonction de hauteur pour éviter les personnages flottants.
  function mountainHeight(x, z) {
    const dx = (x + 665) / 305, dz = (z + 625) / 335;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= 1.06) return 0;
    const env = Math.pow(smooth01((1.06 - d) / 1.06), 1.12);
    const p1 = Math.exp(-(((x + 710) / 105) ** 2 + ((z + 650) / 125) ** 2) * 1.2);
    const p2 = Math.exp(-(((x + 560) / 115) ** 2 + ((z + 555) / 100) ** 2) * 1.35);
    const ridge = 0.5 + 0.25 * Math.sin(x * 0.043 + Math.sin(z * 0.021) * 2.1) + 0.25 * Math.cos(z * 0.039 - x * 0.014);
    const detail = 5.5 * Math.sin(x * 0.09 + z * 0.052) * Math.cos(z * 0.075 - x * 0.031);
    return Math.max(0, env * (35 + 42 * ridge + 46 * p1 + 34 * p2 + detail));
  }
  function clampToIsland(x, z, margin) {
    const a = Math.atan2(z, x), r = Math.hypot(x, z), maxR = coastRadius(a) - (margin || 34);
    if (r <= maxR) return [x, z];
    const k = maxR / Math.max(r, 1e-5); return [x * k, z * k];
  }
  const RAMPS = [2, 6];
  const rclass = w => (w >= 36 ? 'hw' : w >= 24 ? 'av' : w >= 16 ? 'st' : 'ln');
  const RSPEED = { hw: 30, av: 17, st: 12, ln: 9 };
  const BL = [];
  for (let i = 0; i < NX; i++) {
    BL[i] = [];
    for (let j = 0; j < NZ; j++) {
      const x0 = XS[i] + RW[i] / 2, x1 = XS[i + 1] - RW[i + 1] / 2, z0 = ZS[j] + RW[j] / 2, z1 = ZS[j + 1] - RW[j + 1] / 2;
      BL[i][j] = { i, j, x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, type: '' };
    }
  }
  function blockAt(x, z) {
    let i = -1, j = -1;
    for (let k = 0; k < NX; k++) if (x >= BL[k][0].x0 && x <= BL[k][0].x1) { i = k; break; }
    if (i < 0) return null;
    for (let k = 0; k < NZ; k++) if (z >= BL[0][k].z0 && z <= BL[0][k].z1) { j = k; break; }
    return j < 0 ? null : BL[i][j];
  }
  function nearestBlock(x, z) {
    let i = 0; while (i < NX - 1 && x > XS[i + 1]) i++;
    let j = 0; while (j < NZ - 1 && z > ZS[j + 1]) j++;
    return BL[i][j];
  }
  // collisions statiques : tables de hachage spatiales
  const CELL = 40, rectMap = new Map(), EMPTYR = [];
  const ckey = (ix, iz) => (ix + 200) * 1000 + (iz + 200);
  function addRect(x0, x1, z0, z1, h) {
    const r = { x0, x1, z0, z1, h }, m = 3;
    let bx0 = x0, bx1 = x1, bz0 = z0, bz1 = z1;
    if (XF) {
      r.a = { cx: XF.cx, cz: XF.cz, c: XF.c, s: XF.s, dy: XF.dy }; bx0 = bz0 = 1e9; bx1 = bz1 = -1e9;
      for (const [px, pz] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) { const dx = px - XF.cx, dz = pz - XF.cz, wx = XF.cx + dx * XF.c + dz * XF.s, wz = XF.cz - dx * XF.s + dz * XF.c; bx0 = Math.min(bx0, wx); bx1 = Math.max(bx1, wx); bz0 = Math.min(bz0, wz); bz1 = Math.max(bz1, wz); }
    }
    for (let ix = Math.floor((bx0 - m) / CELL); ix <= Math.floor((bx1 + m) / CELL); ix++) for (let iz = Math.floor((bz0 - m) / CELL); iz <= Math.floor((bz1 + m) / CELL); iz++) {
      const k = ckey(ix, iz); let a = rectMap.get(k); if (!a) { a = []; rectMap.set(k, a); } a.push(r);
    }
  }
  const rectsAt = (x, z) => rectMap.get(ckey(Math.floor(x / CELL), Math.floor(z / CELL))) || EMPTYR;
  const markers = [];
  const labels = [];
  const glowPts = [];
  const BLD = [];
  const WHITE = [1, 1, 1];

  function roofDetails(cx, cz, sx, sz, top, style) {
    plainB.box(cx, top + 0.08, cz, sx - 0.3, 0.16, sz - 0.3, 0x4a4d52);
    if (style !== 'glass') {
      plainB.box(cx, top + 0.5, cz - sz / 2 + 0.15, sx, 0.9, 0.3, 0xcfc9bd); plainB.box(cx, top + 0.5, cz + sz / 2 - 0.15, sx, 0.9, 0.3, 0xcfc9bd);
      plainB.box(cx - sx / 2 + 0.15, top + 0.5, cz, 0.3, 0.9, sz, 0xcfc9bd); plainB.box(cx + sx / 2 - 0.15, top + 0.5, cz, 0.3, 0.9, sz, 0xcfc9bd);
    }
    const n = 1 + Math.floor(wr() * 3);
    for (let k = 0; k < n; k++) {
      const ax = cx + (wr() - 0.5) * (sx - 8), az = cz + (wr() - 0.5) * (sz - 8);
      plainB.box(ax, top + 0.9, az, 2.4, 1.5, 1.8, 0x8f959b); plainB.box(ax, top + 1.8, az, 1.6, 0.25, 1.2, 0x5d6268);
    }
    if (wr() < 0.35) { const ax = cx + (wr() - 0.5) * (sx - 8), az = cz + (wr() - 0.5) * (sz - 8); plainB.cyl(ax, top + 0.2, az, 1.5, 1.5, 1.5, 1.5, 2.8, 10, 0x7a5a3c); plainB.cyl(ax, top + 3, az, 1.6, 1.6, 0.1, 0.1, 1.1, 10, 0x4a4036); }
    if (wr() < 0.3) { const ax = cx + (wr() - 0.5) * (sx - 6), az = cz + (wr() - 0.5) * (sz - 6); plainB.box(ax, top + 4.5, az, 0.18, 9, 0.18, 0x666a70); lampB.box(ax, top + 9.2, az, 0.4, 0.4, 0.4, 0xff3030); glowPts.push([ax, top + 9.2, az, 1]); }
    if (wr() < 0.12 && sx > 20) { const ax = cx, az = cz + sz / 2 - 3; plainB.box(ax, top + 3.4, az, 11, 5, 0.4, 0x2a2a2e); plainB.box(ax, top + 3.4, az + 0.25, 10.2, 4.2, 0.1, [0xe74c3c, 0x2e86de, 0xf1c40f, 0x27ae60][(wr() * 4) | 0]); plainB.box(ax - 3, top + 0.8, az - 0.1, 0.3, 1.6, 0.3, 0x333333); plainB.box(ax + 3, top + 0.8, az - 0.1, 0.3, 1.6, 0.3, 0x333333); }
  }

  // ---------- Éléments d'architecture ----------
  const SHOP_TINTS = [[1, 1, 1], hex2rgb(0xffe0d0), hex2rgb(0xd8e8ff), hex2rgb(0xe8ffe0), hex2rgb(0xfff0b8)];
  const TINTS = {
    glass: [0xffffff, 0xd8ecff, 0xc8eee6, 0xe6e6f4],
    concrete: [0xffffff, 0xece6dc, 0xdadfe4],
    brick: [0xffffff, 0xf3d9c6, 0xdcb9a0, 0xffe7d2],
    stucco: [0xfff1d6, 0xf8d9d2, 0xd8e8f2, 0xe3efd1, 0xf4e4ff]
  };
  function facePoly(B, pts, out, color) {
    const T = [];
    for (let i = 1; i < pts.length - 1; i++) T.push([0, i, i + 1]);
    B.emit(pts, T, color, () => out);
  }
  function pyramid(cx, cz, sx, sz, y, h, color) {
    const V = [[cx - sx / 2, y, cz - sz / 2], [cx + sx / 2, y, cz - sz / 2], [cx + sx / 2, y, cz + sz / 2], [cx - sx / 2, y, cz + sz / 2], [cx, y + h, cz]];
    plainB.emit(V, [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], color, c => [c[0] - cx, c[1] - (y + h * 0.3), c[2] - cz]);
  }
  function gableRoof(cx, cz, sx, sz, y, h, tile, wall) {
    const alongX = sx >= sz, hx = sx / 2 + 0.3, hz = sz / 2 + 0.3;
    if (alongX) {
      const r0 = [cx - hx, y + h, cz], r1 = [cx + hx, y + h, cz];
      facePoly(plainB, [[cx - hx, y, cz + hz], [cx + hx, y, cz + hz], r1, r0], [0, hz, h], tile);
      facePoly(plainB, [[cx + hx, y, cz - hz], [cx - hx, y, cz - hz], r0, r1], [0, hz, -h], tile);
      facePoly(plainB, [[cx + sx / 2, y, cz - sz / 2], [cx + sx / 2, y, cz + sz / 2], [cx + sx / 2, y + h * 0.96, cz]], [1, 0, 0], wall);
      facePoly(plainB, [[cx - sx / 2, y, cz + sz / 2], [cx - sx / 2, y, cz - sz / 2], [cx - sx / 2, y + h * 0.96, cz]], [-1, 0, 0], wall);
      plainB.box(cx + sx * 0.25, y + h * 0.7, cz + hz * 0.2, 0.9, h * 0.9, 0.9, 0x8a5a44);
    } else {
      const r0 = [cx, y + h, cz - hz], r1 = [cx, y + h, cz + hz];
      facePoly(plainB, [[cx + hx, y, cz + hz], [cx + hx, y, cz - hz], r0, r1], [hx, h, 0], tile);
      facePoly(plainB, [[cx - hx, y, cz - hz], [cx - hx, y, cz + hz], r1, r0], [-hx, h, 0], tile);
      facePoly(plainB, [[cx - sx / 2, y, cz + sz / 2], [cx + sx / 2, y, cz + sz / 2], [cx, y + h * 0.96, cz + sz / 2]], [0, 0, 1], wall);
      facePoly(plainB, [[cx + sx / 2, y, cz - sz / 2], [cx - sx / 2, y, cz - sz / 2], [cx, y + h * 0.96, cz - sz / 2]], [0, 0, -1], wall);
      plainB.box(cx + hx * 0.2, y + h * 0.7, cz + sz * 0.25, 0.9, h * 0.9, 0.9, 0x8a5a44);
    }
  }
  function addBalconies(x0, x1, z0, z1, ybot, h, faces) {
    const nf = Math.floor(h / 4), RAIL = 0x2c3036, SLAB = 0xcfc9bd;
    for (const face of faces) {
      const horiz = face === '+z' || face === '-z', len = horiz ? x1 - x0 : z1 - z0;
      for (let f = 1; f < nf; f += 2) {
        const yy = ybot + f * 4 + 0.78;
        for (let d = 2; d < len - 1; d += 4) {
          let bx, bz, sx = 3.0, sz = 0.9, ox = 0, oz = 0;
          if (face === '+z') { bx = x0 + d; bz = z1; oz = 1; }
          else if (face === '-z') { bx = x1 - d; bz = z0; oz = -1; }
          else if (face === '+x') { bx = x1; bz = z1 - d; ox = 1; sx = 0.9; sz = 3.0; }
          else { bx = x0; bz = z0 + d; ox = -1; sx = 0.9; sz = 3.0; }
          const cx = bx + ox * 0.45, cz = bz + oz * 0.45;
          plainB.box(cx, yy, cz, sx, 0.14, sz, SLAB);
          if (horiz) {
            plainB.box(cx, yy + 0.5, bz + oz * 0.88, sx, 0.9, 0.05, RAIL);
            plainB.box(cx - sx / 2 + 0.03, yy + 0.5, cz, 0.05, 0.9, sz, RAIL); plainB.box(cx + sx / 2 - 0.03, yy + 0.5, cz, 0.05, 0.9, sz, RAIL);
          } else {
            plainB.box(bx + ox * 0.88, yy + 0.5, cz, 0.05, 0.9, sz, RAIL);
            plainB.box(cx, yy + 0.5, cz - sz / 2 + 0.03, sx, 0.9, 0.05, RAIL); plainB.box(cx, yy + 0.5, cz + sz / 2 - 0.03, sx, 0.9, 0.05, RAIL);
          }
        }
      }
    }
  }
  function addAwnings(x0, x1, z0, z1, faces) {
    for (const face of faces) {
      const horiz = face === '+z' || face === '-z', len = horiz ? x1 - x0 : z1 - z0, n = Math.max(1, Math.floor(len / 4));
      for (let k = 0; k < n; k++) {
        const col = (k % 2) ? 0xe9e4d8 : [0xc0392b, 0x2c6fbb, 0x2e8b57, 0xd9a21b][(wr() * 4) | 0];
        const t0 = len / n * k, t1 = len / n * (k + 1);
        let a, b, c, d, out;
        if (face === '+z') { a = [x0 + t0, 3.75, z1]; b = [x0 + t1, 3.75, z1]; c = [x0 + t1, 3.1, z1 + 1.1]; d = [x0 + t0, 3.1, z1 + 1.1]; out = [0, 1, 0.6]; }
        else if (face === '-z') { a = [x1 - t0, 3.75, z0]; b = [x1 - t1, 3.75, z0]; c = [x1 - t1, 3.1, z0 - 1.1]; d = [x1 - t0, 3.1, z0 - 1.1]; out = [0, 1, -0.6]; }
        else if (face === '+x') { a = [x1, 3.75, z1 - t0]; b = [x1, 3.75, z1 - t1]; c = [x1 + 1.1, 3.1, z1 - t1]; d = [x1 + 1.1, 3.1, z1 - t0]; out = [0.6, 1, 0]; }
        else { a = [x0, 3.75, z0 + t0]; b = [x0, 3.75, z0 + t1]; c = [x0 - 1.1, 3.1, z0 + t1]; d = [x0 - 1.1, 3.1, z0 + t0]; out = [-0.6, 1, 0]; }
        facePoly(plainB, [a, b, c, d], out, col);
        facePoly(plainB, [d, c, b, a], [-out[0], -out[1], -out[2]], 0x2a2a2a);
      }
    }
  }
  function addBladeSign(x0, x1, z0, z1, faces) {
    if (!faces.length) return;
    const face = faces[(wr() * faces.length) | 0], col = [0xff3b6b, 0x35e0ff, 0xffd23b, 0x7dff6b, 0xff8a1f][(wr() * 5) | 0];
    let x, z, ox = 0, oz = 0;
    if (face === '+z') { x = x0 + 1 + wr() * (x1 - x0 - 2); z = z1; oz = 1; }
    else if (face === '-z') { x = x0 + 1 + wr() * (x1 - x0 - 2); z = z0; oz = -1; }
    else if (face === '+x') { z = z0 + 1 + wr() * (z1 - z0 - 2); x = x1; ox = 1; }
    else { z = z0 + 1 + wr() * (z1 - z0 - 2); x = x0; ox = -1; }
    plainB.box(x + ox * 0.5, 3.9, z + oz * 0.5, ox ? 1 : 0.06, 0.06, oz ? 1 : 0.06, 0x2c3036);
    const sx = x + ox * 1.0, sz = z + oz * 1.0;
    lampB.box(sx, 3.9, sz, ox ? 0.12 : 0.6, 0.9, oz ? 0.12 : 0.6, col);
    glowPts.push([sx, 3.9, sz, 2]);
  }
  function addCylTower(cx, cz, r, h, yb, tint) {
    const seg = 28, y0 = 0.18 + yb, V = [], T = [], col = hex2rgb(tint), F = facade.glass.b;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, u = i / seg * TAU * r / 32;
      V.push([x, y0, z, col, null, [u, 0]], [x, y0 + h, z, col, null, [u, h / 32]]);
    }
    for (let i = 0; i < seg; i++) { const a = i * 2; T.push([a, a + 2, a + 3], [a, a + 3, a + 1]); }
    F.emit(V, T, col, c => [c[0] - cx, 0, c[2] - cz], v => v[3], null, v => v[5]);
    plainB.cyl(cx, y0 + h, cz, r, r, r * 0.96, r * 0.96, 0.8, 28, 0x555a60);
    plainB.cyl(cx, y0 + h + 0.8, cz, 0.3, 0.3, 0.2, 0.2, 9, 8, 0x777b80);
    lampB.box(cx, y0 + h + 9.8, cz, 0.4, 0.4, 0.4, 0xff3030); glowPts.push([cx, y0 + h + 9.8, cz, 1]);
    addRect(cx - r * 0.8, cx + r * 0.8, cz - r * 0.8, cz + r * 0.8, h + yb);
  }
  function pickStyle(dc) {
    const r = wr();
    if (dc < 2.4) return r < 0.5 ? 'glass' : r < 0.85 ? 'concrete' : 'brick';
    if (dc < 4.2) return r < 0.3 ? 'concrete' : r < 0.65 ? 'brick' : r < 0.9 ? 'stucco' : 'glass';
    return r < 0.55 ? 'brick' : r < 0.95 ? 'stucco' : 'concrete';
  }
  function podiumTower(l, dc) {
    const hb = 9 + wr() * 5, ht = 40 + wr() * 45 + Math.max(0, 3.5 - dc) * 10;
    addBuilding(l[0], l[1], l[2], l[3], hb, pick(['concrete', 'brick']), pick(TINTS.concrete), { noTier: true, balc: false });
    addBuilding(l[0] + 4, l[1] - 4, l[2] + 4, l[3] - 4, ht, 'glass', pick(TINTS.glass), { yBase: hb, noTier: true });
  }
  function crownTower(l) {
    let x0 = l[0], x1 = l[1], z0 = l[2], z1 = l[3], yb = 0;
    const style = pick(['concrete', 'glass']), tint = pick(TINTS[style]);
    const tiers = [[0, 30 + wr() * 30], [3.5, 12 + wr() * 10], [3.5, 8 + wr() * 8]];
    for (const t of tiers) {
      x0 += t[0]; x1 -= t[0]; z0 += t[0]; z1 -= t[0];
      addBuilding(x0, x1, z0, z1, t[1], style, tint, { yBase: yb, noTier: true, roof: 'none', noShop: yb > 0 });
      yb += t[1];
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    pyramid(cx, cz, x1 - x0, z1 - z0, 0.18 + yb, 8, 0x5b8f7a);
    plainB.box(cx, 0.18 + yb + 13, cz, 0.35, 10, 0.35, 0x777b80);
    lampB.box(cx, 0.18 + yb + 18.2, cz, 0.4, 0.4, 0.4, 0xff3030); glowPts.push([cx, 0.18 + yb + 18.2, cz, 1]);
  }
  function cylTower(l, dc) {
    const cx = (l[0] + l[1]) / 2, cz = (l[2] + l[3]) / 2, r = Math.min(l[1] - l[0], l[3] - l[2]) / 2 - 1.2, h = 40 + wr() * 50 + Math.max(0, 3 - dc) * 10;
    plainB.cyl(cx, 0.18, cz, r + 1, r + 1, r + 0.8, r + 0.8, 6, 28, 0x8d9298);
    addCylTower(cx, cz, r, h, 6, pick(TINTS.glass));
  }
  function lShape(l, dc) {
    const w = l[1] - l[0], d = l[3] - l[2], st = pickStyle(dc), tint = pick(TINTS[st]), h = 14 + wr() * 22;
    addBuilding(l[0], l[0] + w * 0.58, l[2], l[3], h, st, tint, { balc: true });
    addBuilding(l[0] + w * 0.58, l[1], l[2], l[2] + d * 0.55, h * 0.7, st, tint, { balc: wr() < 0.5 });
  }
  function house(l) {
    const st = wr() < 0.5 ? 'stucco' : 'brick', h = 7 + wr() * 6;
    addBuilding(l[0], l[1], l[2], l[3], h, st, pick(TINTS[st]), { roof: 'gable', balc: wr() < 0.5 });
  }
  function warehouse(l) {
    const h = 8 + wr() * 3;
    addBuilding(l[0], l[1], l[2], l[3], h, 'concrete', pick(TINTS.concrete), { noShop: true });
    const cx = (l[0] + l[1]) / 2, n = Math.max(2, Math.floor((l[1] - l[0]) / 8));
    for (let k = 0; k < n; k++) plainB.box(l[0] + (k + 0.5) * (l[1] - l[0]) / n, 2.0, l[3] + 0.1, 4, 3.6, 0.2, 0x4a525a);
  }
  function placeBuilding(bi, bj, l, dc) {
    const w = l[1] - l[0], d = l[3] - l[2], r = wr(), big = w > 22 && d > 22;
    if (dc < 2.6) {
      if (big && r < 0.18) return podiumTower(l, dc);
      if (big && r < 0.38) return crownTower(l);
      if (big && r < 0.55) return cylTower(l, dc);
    } else if (dc < 4.4) {
      if (big && r < 0.1) return podiumTower(l, dc);
      if (big && r < 0.24) return lShape(l, dc);
      if (r < 0.42 && w < 40 && d < 40) return house(l);
      if (r > 0.9) return warehouse(l);
    } else {
      if (r < 0.3 && w < 40 && d < 40) return house(l);
      if (r < 0.45) return warehouse(l);
      if (big && r < 0.6) return lShape(l, dc);
    }
    const st = pickStyle(dc);
    const base = st === 'glass' ? 30 + wr() * 40 : st === 'brick' || st === 'stucco' ? 12 + wr() * 16 : 16 + wr() * 30;
    const h = Math.max(10, base + Math.max(0, 4.6 - dc) * (st === 'glass' ? 9 : 5));
    addBuilding(l[0], l[1], l[2], l[3], h, st, pick(TINTS[st]), { balc: st !== 'glass' && wr() < 0.55 });
  }
  function streetFaces(x0, x1, z0, z1) {
    const bl = blockAt((x0 + x1) / 2, (z0 + z1) / 2), f = [];
    if (!bl) return f;
    if (z1 > bl.z1 - 8) f.push('+z'); if (z0 < bl.z0 + 8) f.push('-z'); if (x1 > bl.x1 - 8) f.push('+x'); if (x0 < bl.x0 + 8) f.push('-x');
    return f;
  }
  function addBuilding(x0, x1, z0, z1, h, style, tint, o) {
    const before = importedCitySlots.length;
    addBuildingBase(x0, x1, z0, z1, h, style, tint, o);
    // Les immeubles remplacés par des GLB reçoivent leurs détails dans le modèle lui-même.
    if (importedCitySlots.length === before) { try { buildingExtras(x0, x1, z0, z1, h, style, o); } catch (e) {} }
  }

  // Maisons GLB externes avec fallback local : le jeu reste jouable si le CDN
  // est indisponible. Les modèles importés sont des shells 3D, pas des façades-image.
  const importedHouseSlots = [];
  // Modèles 3D CC0 réellement publiés (Kenney / TGE) et voiture détaillée CC0.
  // Les fallbacks locaux restent visibles tant que les GLB ne sont pas chargés.
  const importedTreeSlots = [];
  const importedCitySlots = [];
  const treeFallbackMats = {
    bark: new THREE.MeshStandardMaterial({ color: lin(0x62452f), roughness: 0.96 }),
    leafA: new THREE.MeshStandardMaterial({ color: lin(0x2f7137), roughness: 0.92 }),
    leafB: new THREE.MeshStandardMaterial({ color: lin(0x4c8a42), roughness: 0.9 })
  };
  disposables.push(...Object.values(treeFallbackMats));
  function addTreeAssetSlot(x, z, sc, type) {
    const root = new THREE.Group(); root.position.set(x, 0.18, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.23 * sc, 0.38 * sc, 3.3 * sc, 10), treeFallbackMats.bark);
    trunk.position.y = 1.65 * sc; trunk.castShadow = !!useRealShadows; root.add(trunk);
    if (type === 'palm') {
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * TAU, frond = new THREE.Mesh(new THREE.ConeGeometry(0.38 * sc, 4.7 * sc, 5), treeFallbackMats.leafA);
        frond.position.set(Math.cos(a) * 1.35 * sc, 4.1 * sc, Math.sin(a) * 1.35 * sc);
        frond.rotation.z = Math.cos(a) * 0.72; frond.rotation.x = Math.sin(a) * 0.72; frond.castShadow = !!useRealShadows; root.add(frond);
      }
    } else {
      const clusters = [[0,4.7,0,2.4],[ -1.05,4.25,.25,1.7],[1.0,4.35,-.2,1.75],[.1,5.55,.3,1.6],[.1,3.8,.85,1.55]];
      clusters.forEach((v,i)=>{ const leaf = new THREE.Mesh(new THREE.SphereGeometry(v[3]*sc, 12, 9), i%2?treeFallbackMats.leafB:treeFallbackMats.leafA); leaf.position.set(v[0]*sc,v[1]*sc,v[2]*sc); leaf.scale.set(1,0.82,0.92); leaf.castShadow=!!useRealShadows; leaf.receiveShadow=!!useRealShadows; root.add(leaf); });
    }
    scene.add(root); importedTreeSlots.push({ root, x, z, sc, type });
    return root;
  }
  const houseFallbackMats = {
    wall: new THREE.MeshStandardMaterial({ color: lin(0xd8d0c0), roughness: 0.92 }),
    roof: new THREE.MeshStandardMaterial({ color: lin(0x65463b), roughness: 0.9 }),
    frame: new THREE.MeshStandardMaterial({ color: lin(0xf0eee6), roughness: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: lin(0x526d7e), metalness: 0.08, roughness: 0.28 }),
    door: new THREE.MeshStandardMaterial({ color: lin(0x68452e), roughness: 0.76 }),
    dark: new THREE.MeshStandardMaterial({ color: lin(0x25282c), roughness: 0.85 })
  };
  disposables.push(...Object.values(houseFallbackMats));
  function addImportedHouse(r, front, style) {
    const x0 = r[0], x1 = r[1], z0 = r[2], z1 = r[3], w = x1 - x0, d = z1 - z0;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const yaw = front === '-z' ? Math.PI : front === '+x' ? Math.PI / 2 : front === '-x' ? -Math.PI / 2 : 0;
    const root = new THREE.Group(); root.position.set(cx, 0.18, cz); root.rotation.y = yaw; scene.add(root);
    const fallback = new THREE.Group(); root.add(fallback);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(Math.max(7, w - 0.8), 5.7, Math.max(6, d - 0.8)), houseFallbackMats.wall); wall.position.y = 2.85; wall.castShadow = !!useRealShadows; wall.receiveShadow = !!useRealShadows; fallback.add(wall);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.68, 1.9, 4), houseFallbackMats.roof); roof.position.y = 6.65; roof.rotation.y = Math.PI / 4; roof.castShadow = !!useRealShadows; fallback.add(roof);
    const fw = Math.max(6, w - 1.2), fd = Math.max(5, d - 1.2), frontZ = fd / 2 + 0.035;
    for (const sx of [-1, 1]) {
      const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(Math.min(1.5, fw * 0.22), 1.15, 0.09), houseFallbackMats.glass);
      windowMesh.position.set(sx * fw * 0.25, 3.65, frontZ); fallback.add(windowMesh);
      for (const ox of [-1, 1]) { const frame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.28, 0.12), houseFallbackMats.frame); frame.position.set(sx * fw * 0.25 + ox * 0.76, 3.65, frontZ + 0.02); fallback.add(frame); }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.08, 0.18), houseFallbackMats.frame); sill.position.set(sx * fw * 0.25, 3.02, frontZ + 0.03); fallback.add(sill);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.25, 0.11), houseFallbackMats.door); door.position.set(0, 1.125, frontZ + 0.025); fallback.add(door);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), houseFallbackMats.frame); knob.position.set(0.32, 1.1, frontZ + 0.1); fallback.add(knob);
    const porch = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w - 1, 5), 0.22, 1.25), houseFallbackMats.frame); porch.position.set(0, 0.22, fd / 2 + 0.58); fallback.add(porch);
    addRect(x0, x1, z0, z1, 7.8);
    importedHouseSlots.push({ root, fallback, w: w - 0.6, d: d - 0.6, front, style, x: cx, z: cz });
  }
  function buildingExtras(x0, x1, z0, z1, h, style, o) {
    if (typeof o !== 'object' || o === null) o = { noShop: !!o };
    if (o.roof === 'gable' || o.roof === 'none' || style === 'glass') return;
    const yb = o.yBase || 0, y0 = 0.18 + yb, noShop = o.noShop || yb > 0, SF = noShop ? 0 : Math.min(4.6, h);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = x1 - x0, sz = z1 - z0;
    if (h >= 10 && h <= 40 && sx > 6 && sz > 6) {
      const lc = style === 'brick' ? 0xc9b9a6 : 0xd8d2c6;
      for (let y = y0 + SF + 4; y < y0 + h - 1.5; y += 4) plainB.box(cx, y, cz, sx + 0.16, 0.16, sz + 0.16, lc);
    }
    if (h <= 36 && sx > 8 && sz > 8) {
      const top = y0 + h + 0.2;
      if (dr() < 0.45) { const ax = cx + (dr() - 0.5) * (sx - 8), az = cz + (dr() - 0.5) * (sz - 8); plainB.cyl(ax, top, az, 0.05, 0.05, 0.05, 0.05, 1.3, 6, 0x777b80); plainB.sphere(ax, top + 1.4, az, 0.7, 0.14, 0.7, 0xe8e8e8, 10, 4); }
      if (dr() < 0.35) { const ax = cx + (dr() - 0.5) * (sx - 10), az = cz + (dr() - 0.5) * (sz - 10); plainB.box(ax, top + 0.12, az, 2.2, 0.24, 1.6, 0x4a4f55); plainB.box(ax, top + 0.26, az, 2.0, 0.05, 1.4, 0x5f86a8); }
      if (h > 16 && dr() < 0.2) {
        const ax = cx + (dr() - 0.5) * (sx - 10), az = cz + (dr() - 0.5) * (sz - 10);
        for (const px of [-1, 1]) for (const pz of [-1, 1]) plainB.box(ax + px * 1.1, top + 1.2, az + pz * 1.1, 0.14, 2.4, 0.14, 0x4a3a2a);
        plainB.cyl(ax, top + 2.4, az, 1.4, 1.4, 1.4, 1.4, 2.2, 12, 0x7a5a3c); plainB.cyl(ax, top + 4.6, az, 1.45, 1.45, 0.2, 0.2, 0.6, 12, 0x4a3a2a);
      }
    }
  }
  function addBuildingBase(x0, x1, z0, z1, h, style, tint, o) {
    if (typeof o !== 'object' || o === null) o = { noShop: !!o };
    const yb = o.yBase || 0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = x1 - x0, sz = z1 - z0, y0 = 0.18 + yb;
    const noShop = o.noShop || yb > 0, SF = noShop ? 0 : Math.min(4.6, h), F = facade[style].b, col = tint || 0xffffff;
    const faces = streetFaces(x0, x1, z0, z1), bodyH = h - SF, uo = Math.floor(wr() * 8) / 8;
    const wantsRealBuilding = importedCitySlots.length < 20 && Math.hypot(cx - spawnPt.x, cz - spawnPt.z) < 330 && bodyH >= 12 && sx >= 15 && sz >= 13 && !o.noDetail && o.roof !== 'gable' && o.roof !== 'none';
    const det = bodyH >= 8 && !o.noDetail && sx > 6 && sz > 6 && !wantsRealBuilding, inset = det ? 0.32 : 0;
    if (!noShop) shopB.box(cx, y0 + SF / 2, cz, sx, SF, sz, pick(SHOP_TINTS), { tu: 8, tv: SF, uo: Math.floor(wr() * 4) / 4 });
    if (bodyH > 0 && wantsRealBuilding) {
      const root = new THREE.Group(); root.position.set(cx, y0 + SF, cz);
      const fallbackMat = new THREE.MeshStandardMaterial({ color: lin(col), roughness: 0.9, metalness: 0.02 }); disposables.push(fallbackMat);
      const fallback = new THREE.Mesh(new THREE.BoxGeometry(Math.max(4, sx - 0.55), bodyH, Math.max(4, sz - 0.55)), fallbackMat);
      fallback.position.y = bodyH / 2; fallback.castShadow = !!useRealShadows; fallback.receiveShadow = !!useRealShadows; root.add(fallback); scene.add(root);
      importedCitySlots.push({ root, fallback, w: Math.max(4, sx - 0.55), d: Math.max(4, sz - 0.55), h: bodyH, style, x: cx, z: cz, seed: importedCitySlots.length });
    } else if (bodyH > 0) F.box(cx, y0 + SF + bodyH / 2, cz, sx - inset * 2, bodyH, sz - inset * 2, col, { tu: 32, tv: 32, uo, vo: 0, shade: 1 });
    if (det) BLD.push({ x0, x1, z0, z1, cx, cz, y0: y0 + SF, h: bodyH, style, tint: col, front: o.front || null, shopY: y0, shopH: noShop ? 0 : SF, seed: (wr() * 1000) | 0, det: null });
    if (style !== 'glass') {
      if (!noShop) plainB.box(cx, y0 + SF + 0.12, cz, sx + 0.4, 0.4, sz + 0.4, 0xcfc9bd);
      plainB.box(cx, y0 + h - 0.3, cz, sx + 0.6, 0.6, sz + 0.6, 0xd6d0c4);
      for (const px of [x0, x1]) for (const pz of [z0, z1]) plainB.box(px, y0 + h / 2, pz, 0.6, h, 0.6, 0xc8c2b6);
    }
    addRect(x0, x1, z0, z1, h + yb);
    if (!noShop) { if (o.awn !== false) addAwnings(x0, x1, z0, z1, faces); if (wr() < 0.5) addBladeSign(x0, x1, z0, z1, faces); }
    if (o.balc && style !== 'glass' && bodyH > 9) addBalconies(x0, x1, z0, z1, y0 + SF, bodyH, faces);
    if (!noShop && style !== 'glass' && faces.length && bodyH > 8 && wr() < 0.6) {
      for (let k = 0; k < 2 + ((wr() * 4) | 0); k++) {
        const face = faces[(wr() * faces.length) | 0], horiz = face === '+z' || face === '-z', len = horiz ? sx : sz, t = 2 + Math.floor(wr() * Math.max(1, (len - 4) / 4)) * 4;
        const yy = y0 + SF + 4 * (1 + Math.floor(wr() * Math.max(1, bodyH / 4 - 1))) + 0.55;
        let ax, az, ox = 0, oz = 0;
        if (face === '+z') { ax = x0 + t; az = z1; oz = 1; } else if (face === '-z') { ax = x1 - t; az = z0; oz = -1; } else if (face === '+x') { ax = x1; az = z1 - t; ox = 1; } else { ax = x0; az = z0 + t; ox = -1; }
        plainB.box(ax + ox * 0.28, yy, az + oz * 0.28, ox ? 0.5 : 0.8, 0.55, oz ? 0.5 : 0.8, 0xb8bcc0);
        plainB.box(ax + ox * 0.55, yy, az + oz * 0.55, ox ? 0.04 : 0.6, 0.4, oz ? 0.04 : 0.6, 0x3a3d42);
      }
    }
    let top = y0 + h, tsx = sx, tsz = sz, tcx = cx, tcz = cz;
    if (o.roof === 'gable') { const gh = 2.6 + Math.min(sx, sz) * 0.18; gableRoof(cx, cz, sx, sz, top, gh, wr() < 0.5 ? 0x9a4a33 : 0x4b4f58, 0xe7dfd0); addRect(x0, x1, z0, z1, h + yb + gh * 0.5); return; }
    if (o.roof === 'none') return;
    if (!o.noTier && h > 36 && sx > 22 && sz > 22) {
      const k = 0.62 + wr() * 0.12, h2 = 8 + wr() * 14, nx = sx * k, nz = sz * k;
      tcx = cx + (wr() - 0.5) * (sx - nx) * 0.6; tcz = cz + (wr() - 0.5) * (sz - nz) * 0.6;
      roofDetails(cx, cz, sx, sz, top, 'glass');
      F.box(tcx, top + h2 / 2, tcz, nx, h2, nz, col, { tu: 32, tv: 32, uo: Math.floor(wr() * 8) / 8, vo: 0, shade: 1 });
      top += h2; tsx = nx; tsz = nz;
      addRect(tcx - nx / 2, tcx + nx / 2, tcz - nz / 2, tcz + nz / 2, h + yb + h2);
    }
    roofDetails(tcx, tcz, tsx, tsz, top, style);
  }
  function fillRegion(bi, bj, x0, x1, z0, z1) {
    const w = x1 - x0, d = z1 - z0, g = 3, L = [], bl = BL[bi][bj], dc = Math.hypot(bl.cx, bl.cz) / 82;
    let m = wr();
    if (w < 8 || d < 8) return;
    if (dc > 4.4 && w > 40 && wr() < 0.55) m = 0.9;
    if (m < 0.3) L.push([x0, x1, z0, z1]);
    else if (m < 0.58) { const a = x0 + w * (0.35 + wr() * 0.3); L.push([x0, a - g / 2, z0, z1], [a + g / 2, x1, z0, z1]); }
    else if (m < 0.82) { const a = z0 + d * (0.35 + wr() * 0.3); L.push([x0, x1, z0, a - g / 2], [x0, x1, a + g / 2, z1]); }
    else { const ax = x0 + w * 0.5, az = z0 + d * 0.5; L.push([x0, ax - g / 2, z0, az - g / 2], [ax + g / 2, x1, z0, az - g / 2], [x0, ax - g / 2, az + g / 2, z1], [ax + g / 2, x1, az + g / 2, z1]); }
    for (const l of L) placeBuilding(bi, bj, l, dc);
  }

  // ---------- Mobilier urbain ----------
  function addLamp(x, z, nx, nz) {
    const tc = hex2rgb(0x3b3f45);
    plainB.cyl(x, 0.18, z, 0.2, 0.2, 0.15, 0.15, 0.55, 10, 0x2a2d32);
    plainB.cyl(x, 0.73, z, 0.115, 0.115, 0.07, 0.07, 6.4, 10, 0x3b3f45);
    plainB.cyl(x, 0.73, z, 0.125, 0.125, 0.125, 0.125, 0.12, 10, 0x4a4f56);
    const arm = [[0, 7.1], [0.25, 7.55], [0.75, 7.88], [1.35, 7.95], [1.9, 7.78]];
    for (let k = 0; k < arm.length - 1; k++) branch(plainB, x + nx * arm[k][0], arm[k][1], z + nz * arm[k][0], x + nx * arm[k + 1][0], arm[k + 1][1], z + nz * arm[k + 1][0], 0.07 - k * 0.006, 0.065 - k * 0.006, tc);
    const ax = x + nx * 1.9, az = z + nz * 1.9;
    plainB.box(ax, 7.82, az, 0.84, 0.1, 0.46, 0x2f3338);
    lampB.box(ax, 7.72, az, 0.7, 0.1, 0.38, 0xfff1c8);
    glowPts.push([ax, 7.6, az, 0]);
    addRect(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 7);
  }
  function branch(B, x0, y0, z0, x1, y1, z1, r0, r1, col) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz) || 1, ux = dx / L, uy = dy / L, uz = dz / L;
    const rf = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let px = uy * rf[2] - uz * rf[1], py = uz * rf[0] - ux * rf[2], pz = ux * rf[1] - uy * rf[0];
    const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px, seg = 6, V = [], T = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, ca = Math.cos(a), sa = Math.sin(a);
      V.push([x0 + (px * ca + qx * sa) * r0, y0 + (py * ca + qy * sa) * r0, z0 + (pz * ca + qz * sa) * r0], [x1 + (px * ca + qx * sa) * r1, y1 + (py * ca + qy * sa) * r1, z1 + (pz * ca + qz * sa) * r1]);
    }
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; T.push([i * 2, j * 2, j * 2 + 1], [i * 2, j * 2 + 1, i * 2 + 1]); }
    B.emit(V, T, col, c => { const wx = c[0] - x0, wy = c[1] - y0, wz = c[2] - z0, d = wx * ux + wy * uy + wz * uz; return [wx - d * ux, wy - d * uy, wz - d * uz]; });
  }
  function addTree(x, z, sc) {
    if (importedTreeSlots.length < 32 && Math.hypot(x - spawnPt.x, z - spawnPt.z) < 235) {
      addTreeAssetSlot(x, z, sc, 'oak'); addRect(x - 0.55, x + 0.55, z - 0.55, z + 0.55, 5); return;
    }
    const h = (3.4 + wr() * 1.2) * sc;
    const lean = (wr() - 0.5) * 0.55;
    const tx = x + lean * 0.5, tz = z + lean * 0.35, cy = 0.18 + h;
    const bark = hex2rgb(pick([0x4a3828, 0x59432d, 0x6a5036]));
    branch(plainB, x, 0.18, z, tx, cy, tz, 0.30 * sc, 0.15 * sc, bark);
    // Quelques branches visibles sous le feuillage donnent une vraie profondeur au houppier.
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * TAU + wr() * 0.25;
      const len = (1.45 + wr() * 0.8) * sc;
      branch(plainB, tx, cy - 0.38 * sc, tz,
        tx + Math.cos(a) * len, cy + (0.25 + wr() * 0.45) * sc,
        tz + Math.sin(a) * len, 0.095 * sc, 0.035 * sc, bark);
    }
    const crownY = cy + 1.55 * sc, radius = 2.3 * sc;
    const greens = [[0.10,0.30,0.105],[0.12,0.34,0.12],[0.15,0.37,0.13],[0.18,0.39,0.15],[0.09,0.27,0.09]];
    // 8 volumes chevauchés, légèrement déformés et teintés séparément :
    // la silhouette n'est plus composée de grands rectangles plats.
    const clusters = [
      [0, 0.10, 0, 1.00, 0.78, 0.92],
      [-0.62, 0.02, 0.05, 0.70, 0.62, 0.74],
      [0.58, 0.05, -0.12, 0.73, 0.64, 0.73],
      [0.02, 0.02, 0.62, 0.72, 0.61, 0.68],
      [-0.10, -0.02, -0.62, 0.72, 0.64, 0.69],
      [-0.35, 0.52, -0.25, 0.62, 0.54, 0.61],
      [0.42, 0.48, 0.28, 0.66, 0.55, 0.62],
      [0.05, 0.58, 0.0, 0.62, 0.52, 0.63]
    ];
    for (let k = 0; k < clusters.length; k++) {
      const q = clusters[k], c = greens[(k + ((wr() * greens.length) | 0)) % greens.length];
      const tint = 0.82 + wr() * 0.28;
      const col = [s2l(Math.min(1, c[0] * tint)), s2l(Math.min(1, c[1] * tint)), s2l(Math.min(1, c[2] * tint))];
      canopyB.sphere(
        tx + q[0] * radius, crownY + q[1] * radius * 0.68, tz + q[2] * radius,
        radius * q[3], radius * q[4] * 0.88, radius * q[5], col, 9, 6, 0.10
      );
    }
    // Petits bourgeons périphériques pour casser la forme trop régulière des sphères.
    for (let k = 0; k < 9; k++) {
      const a = wr() * TAU, r = radius * (0.58 + wr() * 0.34), yy = crownY + (wr() - 0.35) * radius * 0.85;
      const c = greens[k % greens.length], tint = 0.78 + wr() * 0.32;
      canopyB.sphere(tx + Math.cos(a) * r, yy, tz + Math.sin(a) * r,
        0.50 * sc, 0.42 * sc, 0.48 * sc,
        [s2l(c[0] * tint), s2l(c[1] * tint), s2l(c[2] * tint)], 7, 5, 0.08);
    }
    addRect(x - 0.5, x + 0.5, z - 0.5, z + 0.5, 4);
  }
  function leafCard(cx, cy, cz, nx, ny, nz, sz, col, sn) {
    let ux = -nz, uy = 0, uz = nx; const ul = Math.hypot(ux, uy, uz);
    if (ul < 1e-3) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    leafB.quad([[cx - ux * sz - vx * sz, cy - uy * sz - vy * sz, cz - uz * sz - vz * sz], [cx + ux * sz - vx * sz, cy + uy * sz - vy * sz, cz + uz * sz - vz * sz],
      [cx + ux * sz + vx * sz, cy + uy * sz + vy * sz, cz + uz * sz + vz * sz], [cx - ux * sz + vx * sz, cy - uy * sz + vy * sz, cz - uz * sz + vz * sz]], sn, col, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  function treeExtra(x, z, tx, tz, cy2, Rr, sc, tint) {
    // Gardé pour compatibilité avec les anciens appels d'arbres : les détails
    // secondaires sont désormais des grappes volumétriques, pas des billboards.
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU, r = Rr * (0.52 + wr() * 0.22), py = (wr() - 0.5) * Rr * 0.8;
      const lt = 0.82 + wr() * 0.22;
      canopyB.sphere(tx + Math.cos(a) * r, cy2 + py, tz + Math.sin(a) * r,
        0.82 * sc, 0.64 * sc, 0.78 * sc,
        [s2l(tint[0] * lt), s2l(tint[1] * lt), s2l(tint[2] * lt)], 8, 5, 0.08);
    }
  }
  function addTrafficLight(x, z, sx, sz, greenAxisX) {
    plainB.cyl(x, 0.18, z, 0.1, 0.1, 0.07, 0.07, 5.4, 8, 0x30343a);
    plainB.box(x - sx * 0.9, 5.4, z - sz * 0.9, Math.abs(sx) * 1.8 + 0.14, 0.14, Math.abs(sz) * 1.8 + 0.14, 0x30343a);
    const hx = x - sx * 1.8, hz = z - sz * 1.8;
    plainB.box(hx, 5.0, hz, 0.42, 1.2, 0.42, 0x1a1c20);
    lampB.box(hx, 5.4, hz, 0.22, 0.22, 0.45, greenAxisX ? 0x30e060 : 0xff3030);
    lampB.box(hx, 5.0, hz, 0.22, 0.22, 0.45, 0x403a10);
    lampB.box(hx, 4.6, hz, 0.22, 0.22, 0.45, greenAxisX ? 0x103a18 : 0x401010);
    addRect(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 5);
  }


  // ---------- Trottoirs : lampadaires, arbres, accessoires ----------
  function sidesOf(bl) {
    return [
      { s: 'N', hw: bl.j === 0, ax: 'x', a0: bl.x0, a1: bl.x1, e: bl.z0, nx: 0, nz: -1 },
      { s: 'S', hw: bl.j === NZ - 1, ax: 'x', a0: bl.x0, a1: bl.x1, e: bl.z1, nx: 0, nz: 1 },
      { s: 'W', hw: bl.i === 0, ax: 'z', a0: bl.z0, a1: bl.z1, e: bl.x0, nx: -1, nz: 0 },
      { s: 'E', hw: bl.i === NX - 1, ax: 'z', a0: bl.z0, a1: bl.z1, e: bl.x1, nx: 1, nz: 0 }
    ];
  }
  const sidePt = (sd, t, inset) => (sd.ax === 'x' ? [t, sd.e - sd.nz * inset] : [sd.e - sd.nx * inset, t]);
  function furniture(bl, type) {
    for (const sd of sidesOf(bl)) {
      if (sd.hw) continue;
      for (let t = sd.a0 + 16; t < sd.a1 - 8; t += 34) { const p = sidePt(sd, t, 1.3); addLamp(p[0], p[1], sd.nx, sd.nz); }
      if (type === 'down' || type === 'mid') for (let t = sd.a0 + 9 + wr() * 6; t < sd.a1 - 8; t += 26) { const p = sidePt(sd, t, 2.8); addTree(p[0], p[1], 0.8 + wr() * 0.3); }
      for (let k = 0; k < 3; k++) {
        if (wr() > 0.45) continue;
        const t = sd.a0 + 8 + wr() * (sd.a1 - sd.a0 - 16), p = sidePt(sd, t, 1.5), r = wr(), px = p[0], pz = p[1];
        if (r < 0.34) { plainB.cyl(px, 0.18, pz, 0.13, 0.13, 0.11, 0.11, 0.55, 8, 0xc0392b); plainB.cyl(px, 0.73, pz, 0.15, 0.15, 0.15, 0.15, 0.1, 8, 0xa93226); addRect(px - 0.2, px + 0.2, pz - 0.2, pz + 0.2, 0.8); }
        else if (r < 0.67) { plainB.cyl(px, 0.18, pz, 0.28, 0.26, 0.26, 0.26, 0.85, 10, 0x2f4f3f); plainB.cyl(px, 1.03, pz, 0.3, 0.3, 0.3, 0.3, 0.07, 10, 0x1f3a2c); addRect(px - 0.3, px + 0.3, pz - 0.3, pz + 0.3, 1); }
        else { plainB.cyl(px, 0.18, pz, 0.04, 0.04, 0.04, 0.04, 1.15, 6, 0x555a60); plainB.box(px, 1.4, pz, 0.2, 0.28, 0.12, 0x2d3036); }
      }
      if (sd.ax === 'x' && type !== 'suburb' && wr() < 0.4) {
        const t = sd.a0 + 20 + wr() * (sd.a1 - sd.a0 - 40), p = sidePt(sd, t, 1.6), sx = p[0], sz = p[1], k = -sd.nz;
        plainB.box(sx, 2.55, sz, 3.6, 0.1, 1.5, 0x2c3036);
        for (const e of [-1.6, 1.6]) plainB.box(sx + e, 1.35, sz, 0.08, 2.4, 0.08, 0x2c3036);
        plainB.box(sx, 1.4, sz - k * 0.65, 3.2, 2.2, 0.04, 0x6f8a99);
        plainB.box(sx, 0.62, sz - k * 0.3, 2.6, 0.08, 0.4, 0x7a5a3c);
        addRect(sx - 1.8, sx + 1.8, sz - 0.9, sz + 0.9, 2.5);
      }
    }
  }

  // ---------- Données des lieux ----------
  const SPECIAL = {
    '4,4': 'bank', '5,3': 'police', '3,5': 'hospital', '3,3': 'gun', '2,2': 'store0', '6,3': 'store1', '5,6': 'store2', '4,2': 'jewel',
    '2,4': 'park', '6,5': 'park', '4,6': 'park', '1,3': 'park', '7,2': 'park', '3,1': 'park'
  };
  const HEISTS = {
    store0: { name: 'SUPÉRETTE', col: 0x2ecc71, min: 300, max: 900, dur: 6, heat: 34, roof: 0xd8f0dc },
    store1: { name: 'STATION SERVICE', col: 0xe67e22, min: 400, max: 1100, dur: 7, heat: 36, roof: 0xf8dcc0 },
    store2: { name: 'SUPÉRETTE', col: 0x3498db, min: 300, max: 900, dur: 6, heat: 34, roof: 0xd0e4f8 },
    jewel: { name: 'BIJOUTERIE', col: 0xb86bff, min: 1800, max: 3600, dur: 9, heat: 55, roof: 0xe8d8f8 },
    bank: { name: 'BANQUE', col: 0x2ecc71, min: 7000, max: 13000, dur: 14, heat: 95, roof: 0xefe3c9 }
  };
  function makeLabel(text, color, w) {
    const cv = mkCanvas(512, 128), g = cv.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(4, 4, 504, 120);
    g.fillStyle = '#fff'; g.font = 'bold 60px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 256, 68);
    const t = tex(cv);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
    sp.scale.set(w, w / 4, 1);
    disposables.push(sp.material);
    return sp;
  }
  function addLabel(x, y, z, text, color, w) { const s = makeLabel(text, color, w); s.position.set(x, y, z); scene.add(s); labels.push(s); }
  function addMarker(o) {
    const m = Object.assign({ cool: 0, r: 3.4 }, o);
    const ring = new THREE.Mesh(new THREE.RingGeometry(m.r - 0.5, m.r, 40), new THREE.MeshBasicMaterial({ color: lin(m.color), transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(m.x, 0.34, m.z);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(m.r * 0.85, m.r * 0.85, 16, 20, 1, true), new THREE.MeshBasicMaterial({ color: lin(m.color), transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(m.x, 8, m.z);
    scene.add(ring); scene.add(beam);
    m.ring = ring; m.beam = beam;
    disposables.push(ring.geometry, ring.material, beam.geometry, beam.material);
    markers.push(m); return m;
  }
  let respawnHosp = { x: 0, z: 0 }, respawnPolice = { x: 0, z: 0 }, spawnPt = { x: 0, z: 0 }, STARTER = { x: 0, z: 0, ang: 0 };

  function specialBlock(bl, t) {
    const hz = HEISTS[t], mx = bl.cx, ix0 = bl.x0 + 4, ix1 = bl.x1 - 4, iz0 = bl.z0 + 4;
    const fw = Math.min(t === 'gun' ? 18 : 24, bl.hx - 5), fd = Math.min(25, bl.hz * 2 - 18), fz1 = bl.z1 - 6, fz0 = fz1 - fd, mz = bl.z1 - 2;
    const backFill = () => { if (fz0 - 3 - iz0 >= 10) fillRegion(bl.i, bl.j, ix0, ix1, iz0, fz0 - 3); };
    if (t === 'bank') {
      const hw = Math.min(27, bl.hx - 5), z0 = bl.z0 + 5, z1 = bl.z1 - 8;
      addBuilding(mx - hw, mx + hw, z0, z1, 26, 'concrete', 0xf2e8d0, { noShop: true });
      for (let k = -2; k <= 2; k++) { const cxk = mx + k * (hw / 2.7); plainB.cyl(cxk, 0.18, z1 + 1.5, 0.9, 0.9, 0.9, 0.9, 15.6, 14, 0xf4f1ea); addRect(cxk - 0.9, cxk + 0.9, z1 + 0.6, z1 + 2.4, 15); }
      plainB.box(mx, 16.4, z1 + 1, hw * 2 - 4, 1, 3.6, 0xdcd2b8); plainB.box(mx, 0.35, z1 + 3, hw * 2, 0.4, 7, 0xd8d2c4); plainB.box(mx, 0.55, z1 + 4.5, hw * 1.1, 0.4, 3, 0xd8d2c4);
      addLabel(mx, 21, z1 + 2.5, 'BANQUE ARBEST', '#2ecc71', 22);
      addMarker({ type: 'heist', key: 'bank', x: mx, z: mz, color: 0x2ecc71, name: hz.name });
    } else if (hz) {
      backFill();
      addBuilding(mx - fw, mx + fw, fz0, fz1, 9, t === 'jewel' ? 'concrete' : 'stucco', hz.roof, { noDetail: true });
      plainB.box(mx, 4.9, fz1 + 1.2, fw * 2 + 1, 0.3, 2.4, 0x2a2a2e);
      addLabel(mx, 13, fz1 + 1.5, hz.name, '#' + hz.col.toString(16).padStart(6, '0'), 16);
      addMarker({ type: 'heist', key: t, x: mx, z: mz, color: hz.col, name: hz.name });
    } else if (t === 'gun') {
      backFill();
      addBuilding(mx - fw, mx + fw, fz0, fz1, 8, 'brick', 0xb86868, { noDetail: true });
      addLabel(mx, 12, fz1 + 1.5, 'ARMURERIE', '#ff5533', 15);
      addMarker({ type: 'shop', x: mx, z: mz, color: 0xff5533, name: 'ARMURERIE' });
    } else if (t === 'hospital') {
      backFill();
      const hw = Math.min(27, bl.hx - 5);
      addBuilding(mx - hw, mx + hw, fz0, fz1, 20, 'concrete', 0xffffff, {});
      plainB.box(mx, 21.3, (fz0 + fz1) / 2, 12, 0.5, 3, 0xe53935); plainB.box(mx, 21.3, (fz0 + fz1) / 2, 3, 0.5, 12, 0xe53935);
      addLabel(mx, 24, fz1 + 1.5, 'HÔPITAL', '#ff4d4d', 16);
      addMarker({ type: 'hospital', x: mx, z: mz, color: 0xff4d4d, name: 'HÔPITAL' });
      respawnHosp = { x: mx, z: mz };
    } else if (t === 'police') {
      backFill();
      const hw = Math.min(27, bl.hx - 5);
      addBuilding(mx - hw, mx + hw, fz0, fz1, 14, 'concrete', 0x9fb4d8, {});
      addLabel(mx, 18, fz1 + 1.5, 'POLICE', '#4da3ff', 14);
      addMarker({ type: 'police', x: mx, z: mz, color: 0x4da3ff, name: 'POLICE' });
      respawnPolice = { x: mx, z: mz };
    }
  }

  function parkBlock(bl) {
    const ix0 = bl.x0 + 4, ix1 = bl.x1 - 4, iz0 = bl.z0 + 4, iz1 = bl.z1 - 4, w = ix1 - ix0, d = iz1 - iz0, cx = bl.cx, cz = bl.cz;
    grassB.flat(cx, 0.19, cz, w, d, WHITE, 6);
    { const p1 = [], p2 = [], pc = hex2rgb(0xb9a98b); for (let k = 0; k <= 16; k++) { const u = k / 16 - 0.5; p1.push([cx + u * w, cz + Math.sin(u * 7) * d * 0.09 + u * d * 0.1]); p2.push([cx + Math.sin(u * 6 + 1) * w * 0.08 - u * w * 0.06, cz + u * d]); }
      ribbon(plainB, p1, 1.8, 0.2, pc, 0, false); ribbon(plainB, p2, 1.8, 0.2, pc, 0, false); }
    plainB.cyl(cx, 0.2, cz, 5, 5, 5, 5, 0.5, 20, 0xa9a9a4); plainB.cyl(cx, 0.7, cz, 4.2, 4.2, 4.2, 4.2, 0.12, 20, 0x2b6e9e);
    plainB.cyl(cx, 0.7, cz, 0.5, 0.5, 0.3, 0.3, 2.2, 8, 0xc9c9c4); addRect(cx - 5, cx + 5, cz - 5, cz + 5, 1);
    const px = cx + w * 0.25, pz = cz - d * 0.22;
    if (w > 50) { plainB.cyl(px, 0.19, pz, 9, 7, 9, 7, 0.12, 24, 0x3b84b8); addRect(px - 7, px + 7, pz - 5.5, pz + 5.5, 0.3); }
    if (w > 70 && d > 50) {
      const fx = cx - w * 0.25, fz = cz + d * 0.22, L = 36, Wd = 22;
      plainB.flat(fx, 0.21, fz, L + 4, Wd + 4, 0x3f7a35);
      for (const s of [-1, 1]) { plainB.flat(fx, 0.22, fz + s * Wd / 2, L, 0.25, 0xf2f2f2); plainB.flat(fx + s * L / 2, 0.22, fz, 0.25, Wd, 0xf2f2f2); plainB.box(fx + s * (L / 2 + 0.1), 1.2, fz, 0.15, 2.4, 7, 0xeeeeee); }
      plainB.flat(fx, 0.22, fz, 0.25, Wd, 0xf2f2f2);
    }
    const n = Math.floor(w * d / 110);
    for (let k = 0; k < n; k++) {
      const tx = ix0 + 3 + wr() * (w - 6), tz = iz0 + 3 + wr() * (d - 6);
      if (Math.abs(tx - cx) < 7 && Math.abs(tz - cz) < 7) continue;
      if (Math.abs(tx - cx) < 2.5 || Math.abs(tz - cz) < 2.5) continue;
      if (w > 50 && Math.hypot(tx - px, tz - pz) < 11) continue;
      if (w > 70 && Math.abs(tx - (cx - w * 0.25)) < 21 && Math.abs(tz - (cz + d * 0.22)) < 14) continue;
      addTree(tx, tz, 0.9 + wr() * 0.6);
    }
    for (const s of [-1, 1]) { plainB.box(cx + s * 9, 0.7, cz + 2.2, 2, 0.12, 0.6, 0x7a5a3c); plainB.box(cx + s * 9, 1.1, cz + 2.5, 2, 0.5, 0.1, 0x7a5a3c); plainB.box(cx + s * 9 - 0.8, 0.45, cz + 2.2, 0.1, 0.5, 0.5, 0x333333); plainB.box(cx + s * 9 + 0.8, 0.45, cz + 2.2, 0.1, 0.5, 0.5, 0x333333); }

    // Refonte visible du parc principal : abords pavés, jardin planté et abri-bus 3D.
    if (bl.i === 2 && bl.j === 4) {
      const plazaX = cx + 1.5, plazaZ = cz - 1.0;
      plainB.cyl(plazaX, 0.18, plazaZ, 8.0, 8.0, 7.8, 7.8, 0.16, 40, 0xb9b8b2);
      plainB.cyl(plazaX, 0.31, plazaZ, 6.7, 6.7, 6.6, 6.6, 0.07, 40, 0xd5d1c8);
      // Assises et jardinières en pierre, en alternance autour de la fontaine existante.
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * TAU, bx = plazaX + Math.cos(a) * 10.6, bz = plazaZ + Math.sin(a) * 10.6;
        plainB.box(bx, 0.48, bz, 2.7, 0.38, 0.62, 0x8c8d89);
        plainB.box(bx, 0.70, bz - 0.03, 2.55, 0.09, 0.55, 0x70543b);
      }
      for (const side of [-1, 1]) {
        const px = cx - 17, pz = cz + side * 17;
        plainB.box(px, 0.42, pz, 10.5, 0.48, 3.2, 0x777d70);
        plainB.box(px, 0.69, pz, 10.0, 0.12, 2.7, 0x3f6840);
        for (let k = 0; k < 7; k++) {
          const fx = px - 4.2 + k * 1.4;
          canopyB.sphere(fx, 1.05 + wr() * 0.18, pz + (wr() - 0.5) * 1.2, 0.48, 0.42, 0.46,
            [s2l(0.13), s2l(0.34 + wr() * 0.08), s2l(0.12)], 7, 5, 0.05);
        }
        addRect(px - 5.3, px + 5.3, pz - 1.6, pz + 1.6, 1.0);
      }
      // Abribus contemporain : vitrage réel, montants métalliques, toit, banc et panneau.
      const shelter = new THREE.Group();
      const sx = cx + w * 0.39, sz = cz - 5.5;
      shelter.position.set(sx, 0.18, sz);
      const metal = new THREE.MeshStandardMaterial({ color: lin(0x303a42), metalness: 0.72, roughness: 0.32 });
      const glass = new THREE.MeshPhysicalMaterial({ color: lin(0x9fc1d1), metalness: 0.08, roughness: 0.16, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
      const seat = new THREE.MeshStandardMaterial({ color: lin(0x76583d), roughness: 0.72 });
      const signMat = new THREE.MeshStandardMaterial({ color: lin(0x173b4a), roughness: 0.55, metalness: 0.16 });
      disposables.push(metal, glass, seat, signMat);
      const part = (geo, material, x, y, z, cast=true, receive=true) => {
        const mesh = new THREE.Mesh(geo, material); mesh.position.set(x, y, z);
        mesh.castShadow = !!useRealShadows && cast; mesh.receiveShadow = !!useRealShadows && receive;
        shelter.add(mesh); disposables.push(geo); return mesh;
      };
      // Structure d'environ 2,8 x 7,2 mètres.
      for (const xx of [-1.25, 1.25]) for (const zz of [-3.15, 3.15])
        part(new THREE.BoxGeometry(0.10, 2.55, 0.10), metal, xx, 1.28, zz);
      part(new THREE.BoxGeometry(2.85, 0.16, 7.35), metal, 0, 2.58, 0);
      part(new THREE.BoxGeometry(2.72, 0.07, 7.18), new THREE.MeshStandardMaterial({ color: lin(0x59636a), roughness: 0.7 }), 0, 2.69, 0);
      // Panneau arrière et parois latérales vitrées, légèrement ajourées côté trottoir.
      part(new THREE.BoxGeometry(0.045, 2.0, 6.05), glass, -1.20, 1.32, 0);
      part(new THREE.BoxGeometry(2.35, 2.0, 0.045), glass, 0, 1.32, -3.08);
      part(new THREE.BoxGeometry(2.35, 2.0, 0.045), glass, 0, 1.32, 3.08);
      part(new THREE.BoxGeometry(1.75, 0.12, 5.45), seat, 0.36, 0.66, 0);
      for (const zz of [-2.4, 2.4]) part(new THREE.BoxGeometry(0.10, 0.55, 0.10), metal, 0.36, 0.35, zz);
      part(new THREE.BoxGeometry(0.9, 1.15, 0.07), signMat, 1.52, 1.75, 2.55);
      part(new THREE.BoxGeometry(0.66, 0.04, 0.04), metal, 1.52, 2.39, 2.60);
      scene.add(shelter);
      addRect(sx - 1.45, sx + 1.45, sz - 3.7, sz + 3.7, 2.8);
      // Bande de pavés guidant le passage vers l'abri.
      plainB.box(sx - 3.8, 0.205, sz, 4.0, 0.035, 8.6, 0xbcb9b1);
    }
  }

  function suburbLot(side, base, a0, wl, D, ix0, ix1, iz0, iz1) {
    const tf = (a, b) => (side === 'N' ? [base + a0 + a, iz0 + b] : side === 'S' ? [base + a0 + a, iz1 - b] : side === 'W' ? [ix0 + b, base + a0 + a] : [ix1 - b, base + a0 + a]);
    const rect = (aa, bb, b0, b1) => { const p = tf(aa, b0), q = tf(bb, b1); return [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])]; };
    const front = side === 'N' ? '-z' : side === 'S' ? '+z' : side === 'W' ? '-x' : '+x';
    const hd = 8 + wr() * 4, st = wr() < 0.5 ? 'stucco' : 'brick', R = rect(3.5, wl - 3.5, 8, 8 + hd);
    addImportedHouse(R, front, st);
    if (wl > 19) {
      const G = rect(wl - 3.4, wl - 0.4, 8, 15), gx = (G[0] + G[1]) / 2, gz = (G[2] + G[3]) / 2;
      plainB.box(gx, 1.7, gz, G[1] - G[0], 3.4, G[3] - G[2], 0xe8e2d6); plainB.box(gx, 3.5, gz, G[1] - G[0] + 0.3, 0.2, G[3] - G[2] + 0.3, 0x6a6e74);
      addRect(G[0], G[1], G[2], G[3], 3.5);
      if (side === 'N') plainB.box(gx, 1.3, G[2] - 0.03, 2.5, 2.4, 0.06, 0x7a7f86); else if (side === 'S') plainB.box(gx, 1.3, G[3] + 0.03, 2.5, 2.4, 0.06, 0x7a7f86);
      else if (side === 'W') plainB.box(G[0] - 0.03, 1.3, gz, 0.06, 2.4, 2.5, 0x7a7f86); else plainB.box(G[1] + 0.03, 1.3, gz, 0.06, 2.4, 2.5, 0x7a7f86);
      const V = rect(wl - 3.2, wl - 0.5, 0, 8); plainB.flat((V[0] + V[1]) / 2, 0.2, (V[2] + V[3]) / 2, V[1] - V[0], V[3] - V[2], 0x8d8b86);
    }
    for (const aa of [0, wl]) { const F = rect(aa - 0.05, aa + 0.05, 8, D); plainB.box((F[0] + F[1]) / 2, 0.55, (F[2] + F[3]) / 2, F[1] - F[0], 1.1, F[3] - F[2], 0xf3f1ea); }
    if (wr() < 0.75) { const p = tf(wl * (0.2 + wr() * 0.25), 3.5 + wr() * 2); addTree(p[0], p[1], 0.8 + wr() * 0.3); }
    if (wr() < 0.6) { const p = tf(wl * 0.5, D - 5); addTree(p[0], p[1], 0.9 + wr() * 0.3); }
    { const p = tf(wl * 0.45, 0.9); plainB.cyl(p[0], 0.18, p[1], 0.04, 0.04, 0.04, 0.04, 1.0, 6, 0x555a60); plainB.box(p[0], 1.28, p[1], 0.34, 0.26, 0.2, 0x2c6fbb); }
    if (wr() < 0.25) { const P = rect(5, wl - 5, 17, 25); plainB.flat((P[0] + P[1]) / 2, 0.22, (P[2] + P[3]) / 2, P[1] - P[0], P[3] - P[2], 0x2b9ad8); }
  }
  function suburbBlock(bl) {
    const ix0 = bl.x0 + 4, ix1 = bl.x1 - 4, iz0 = bl.z0 + 4, iz1 = bl.z1 - 4, D = 30;
    grassB.flat((ix0 + ix1) / 2, 0.19, (iz0 + iz1) / 2, ix1 - ix0, iz1 - iz0, WHITE, 6);
    const defs = [['N', ix0, ix1 - ix0, bl.j === 0], ['S', ix0, ix1 - ix0, bl.j === NZ - 1], ['W', iz0 + D, iz1 - iz0 - 2 * D, bl.i === 0], ['E', iz0 + D, iz1 - iz0 - 2 * D, bl.i === NX - 1]];
    for (const [side, base, len, hw] of defs) {
      if (len < 18) continue;
      if (hw) continue;
      let a0 = 0;
      while (a0 < len - 13) {
        const wl = Math.min(len - a0, 17 + wr() * 7);
        if (wl < 13) break;
        suburbLot(side, base, a0, wl, D, ix0, ix1, iz0, iz1);
        a0 += wl;
      }
    }
    const cw = ix1 - ix0 - 2 * D, cd = iz1 - iz0 - 2 * D;
    if (cw > 8 && cd > 8) for (let k = 0; k < cw * cd / 160; k++) addTree(ix0 + D + wr() * cw, iz0 + D + wr() * cd, 0.9 + wr() * 0.5);
    for (const sd of sidesOf(bl)) if (sd.hw) for (let t = sd.a0 + 8; t < sd.a1 - 6; t += 9 + wr() * 4) { const p = sidePt(sd, t, 3.2); addTree(p[0], p[1], 1 + wr() * 0.4); }
  }

  function industrialBlock(bl) {
    const ix0 = bl.x0 + 4, ix1 = bl.x1 - 4, iz0 = bl.z0 + 4, iz1 = bl.z1 - 4, w = ix1 - ix0, d = iz1 - iz0;
    plainB.flat(bl.cx, 0.2, bl.cz, w, d, 0x4a4c50);
    for (const s of [-1, 1]) { plainB.box(bl.cx, 1.1, bl.cz + s * (d / 2 - 0.5), w, 2.2, 0.1, 0x6b7078); plainB.box(bl.cx + s * (w / 2 - 0.5), 1.1, bl.cz, 0.1, 2.2, d, 0x6b7078); }
    for (let t = ix0; t < ix1; t += 6) for (const s of [-1, 1]) plainB.box(t, 1.15, bl.cz + s * (d / 2 - 0.5), 0.15, 2.3, 0.15, 0x555a60);
    const half = d > 60 ? 2 : 1;
    for (let k = 0; k < half; k++) {
      const z0 = iz0 + 3 + k * (d / half), z1 = z0 + Math.min(34, d / half - 18), x0 = ix0 + 6, x1 = ix0 + 6 + Math.min(w * 0.5, 56);
      warehouse([x0, x1, z0, z1]);
    }
    const cx0 = ix0 + Math.min(w * 0.5, 56) + 14;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const x = cx0 + c * 13.5, z = iz0 + 8 + r * 7;
      if (x + 6.5 > ix1 - 2) continue;
      const stack = 1 + ((wr() * 3) | 0), col = [0xc0392b, 0x2c6fbb, 0x2e8b57, 0xd9a21b, 0x8e5bb0, 0xe0e0e0][(wr() * 6) | 0];
      for (let s = 0; s < stack; s++) plainB.box(x, 0.2 + 1.3 + s * 2.6, z, 12.2, 2.5, 2.4, col);
      addRect(x - 6.1, x + 6.1, z - 1.2, z + 1.2, stack * 2.6);
    }
    for (let k = 0; k < 2; k++) { const tx = ix1 - 12 - k * 15, tz = iz1 - 12; if (tx > ix0 + 20) { plainB.cyl(tx, 0.2, tz, 6, 6, 6, 6, 12, 18, 0xc8ccd0); plainB.cyl(tx, 12.2, tz, 6, 6, 4.5, 4.5, 1.2, 18, 0xb0b4b8); addRect(tx - 6, tx + 6, tz - 6, tz + 6, 13); } }
    const chx = ix1 - 8, chz = iz0 + 12;
    plainB.cyl(chx, 0.2, chz, 2.2, 2.2, 1.5, 1.5, 32, 14, 0xb8b2a8); plainB.cyl(chx, 28, chz, 1.55, 1.55, 1.55, 1.55, 3, 14, 0xc0392b); lampB.box(chx, 35.5, chz, 0.5, 0.5, 0.5, 0xff3030); glowPts.push([chx, 35.5, chz, 1]);
    addRect(chx - 2.2, chx + 2.2, chz - 2.2, chz + 2.2, 32);
  }

  function buildBlock(bl) {
    bl.type = SPECIAL[bl.i + ',' + bl.j] || (() => {
      const e = Math.min(bl.i, NX - 1 - bl.i, bl.j, NZ - 1 - bl.j);
      if (e === 0) return 'suburb';
      if (bl.i >= 6 && bl.j >= 6) return 'industrial';
      if (e === 1) return wr() < 0.55 ? 'suburb' : 'mid';
      return (Math.abs(bl.i - 4) <= 1 && Math.abs(bl.j - 4) <= 1) ? 'down' : 'mid';
    })();
    const t = bl.type;
    walkB.box(bl.cx, 0.09, bl.cz, 2 * bl.hx, 0.18, 2 * bl.hz, WHITE, { tu: 4, top: true });
    furniture(bl, t);
    // murs anti-bruit côté autoroute
    for (const sd of sidesOf(bl)) if (sd.hw) {
      const len = sd.a1 - sd.a0, mid = (sd.a0 + sd.a1) / 2;
      if (sd.ax === 'x') { plainB.box(mid, 1.7, sd.e - sd.nz * -0.0 + sd.nz * 0.3, len, 3.4, 0.5, 0xb9b6ae); plainB.box(mid, 3.5, sd.e + sd.nz * 0.3, len, 0.2, 0.7, 0x9a978f); addRect(sd.a0, sd.a1, sd.e + sd.nz * 0.3 - 0.3, sd.e + sd.nz * 0.3 + 0.3, 3.4); }
      else { plainB.box(sd.e + sd.nx * 0.3, 1.7, mid, 0.5, 3.4, len, 0xb9b6ae); plainB.box(sd.e + sd.nx * 0.3, 3.5, mid, 0.7, 0.2, len, 0x9a978f); addRect(sd.e + sd.nx * 0.3 - 0.3, sd.e + sd.nx * 0.3 + 0.3, sd.a0, sd.a1, 3.4); }
    }
    if (t === 'down' || t === 'mid') fillRegion(bl.i, bl.j, bl.x0 + 4, bl.x1 - 4, bl.z0 + 4, bl.z1 - 4);
    else if (t === 'suburb') suburbBlock(bl);
    else if (t === 'industrial') industrialBlock(bl);
    else if (t === 'park') parkBlock(bl);
    else specialBlock(bl, t);
  }
  { const pk = BL[2][4]; spawnPt = { x: pk.x1 - 2.5, z: pk.cz - 6 }; STARTER = { x: XS[3] - RW[3] / 4, z: pk.cz + 10, ang: 0 }; }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) buildBlock(BL[i][j]);
  realismPass();

  // ---------- Passe de réalisme : bornes, bancs, poubelles, jardinières, parcmètres, panneaux ----------
  function realismPass() {
    const greens = [0x2f5a2a, 0x3b6d30, 0x2a4f27, 0x4a7a38], flowers = [0xe84a6a, 0xf1c40f, 0xffffff, 0xb06ae0, 0xff8a2a];
    const solid = (px, pz, r, h) => addRect(px - r, px + r, pz - r, pz + r, h);
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const bl = BL[i][j], t = bl.type;
      for (const sd of sidesOf(bl)) {
        if (sd.hw) continue;
        const len = sd.a1 - sd.a0; if (len < 30) continue;
        const at = inset => sidePt(sd, sd.a0 + 6 + dr() * (len - 12), inset), alongX = sd.ax === 'x';
        if (dr() < 0.4) {
          const p = at(0.9);
          plainB.cyl(p[0], 0.18, p[1], 0.15, 0.15, 0.13, 0.13, 0.62, 10, 0xc0281f); plainB.cyl(p[0], 0.8, p[1], 0.14, 0.14, 0.14, 0.14, 0.05, 10, 0x9a1d16);
          plainB.sphere(p[0], 0.86, p[1], 0.12, 0.09, 0.12, 0xc0281f, 8, 5);
          plainB.box(p[0], 0.55, p[1], 0.46, 0.1, 0.1, 0xb0231b); plainB.box(p[0], 0.55, p[1], 0.1, 0.1, 0.46, 0xb0231b);
          solid(p[0], p[1], 0.25, 0.9);
        }
        if (dr() < 0.55) {
          const p = at(1.9);
          plainB.cyl(p[0], 0.18, p[1], 0.26, 0.24, 0.26, 0.24, 0.9, 12, 0x34383d); plainB.cyl(p[0], 1.08, p[1], 0.28, 0.28, 0.24, 0.24, 0.07, 12, 0x1f2226);
          plainB.cyl(p[0], 0.55, p[1], 0.265, 0.265, 0.265, 0.265, 0.06, 12, 0x2f6f3f);
          solid(p[0], p[1], 0.3, 1.1);
        }
        if (t !== 'suburb' && t !== 'industrial' && dr() < 0.35) {
          const p = at(2.4), lx = alongX ? 1.8 : 0.5, lz = alongX ? 0.5 : 1.8;
          plainB.box(p[0], 0.62, p[1], lx, 0.06, lz, 0x8b5a2b);
          plainB.box(p[0] - sd.nx * 0.22, 0.95, p[1] - sd.nz * 0.22, alongX ? 1.8 : 0.05, 0.4, alongX ? 0.05 : 1.8, 0x8b5a2b);
          for (const e of [-0.8, 0.8]) plainB.box(p[0] + (alongX ? e : 0), 0.4, p[1] + (alongX ? 0 : e), alongX ? 0.07 : 0.46, 0.44, alongX ? 0.46 : 0.07, 0x2a2d32);
          addRect(p[0] - lx / 2, p[0] + lx / 2, p[1] - lz / 2, p[1] + lz / 2, 0.9);
        }
        if ((t === 'down' || t === 'mid') && dr() < 0.3) {
          const p = at(2.1);
          plainB.box(p[0], 0.43, p[1], 1.4, 0.5, 0.7, 0xa8a49c); plainB.box(p[0], 0.7, p[1], 1.3, 0.06, 0.6, 0x3a2a1c);
          for (let k = 0; k < 3; k++) plainB.sphere(p[0] + (k - 1) * 0.45, 0.95, p[1] + (dr() - 0.5) * 0.15, 0.32, 0.26, 0.3, greens[(dr() * 4) | 0], 7, 5);
          for (let k = 0; k < 7; k++) plainB.sphere(p[0] + (dr() - 0.5) * 1.2, 1.12 + dr() * 0.15, p[1] + (dr() - 0.5) * 0.4, 0.05, 0.05, 0.05, flowers[(dr() * 5) | 0], 4, 3);
          solid(p[0], p[1], 0.75, 0.9);
        }
        if (t === 'down' && dr() < 0.5) {
          const base = sd.a0 + 8 + dr() * (len - 30);
          for (let k = 0; k < 3; k++) {
            const p = sidePt(sd, base + k * 6, 0.7);
            plainB.cyl(p[0], 0.18, p[1], 0.04, 0.04, 0.035, 0.035, 1.15, 6, 0x5a5f66); plainB.box(p[0], 1.42, p[1], 0.2, 0.3, 0.14, 0x2d3036); plainB.box(p[0], 1.46, p[1] - sd.nz * 0.075, 0.12, 0.1, 0.01, 0x7fb0a0);
            solid(p[0], p[1], 0.12, 1.5);
          }
        }
        if (dr() < 0.4) {
          const p = at(1.1), col = [0xc0392b, 0x2e6fd0, 0xf1c40f, 0x2f7a4a][(dr() * 4) | 0];
          plainB.cyl(p[0], 0.18, p[1], 0.035, 0.035, 0.035, 0.035, 2.5, 6, 0x55595f);
          plainB.box(p[0], 2.5, p[1], alongX ? 0.03 : 0.6, 0.6, alongX ? 0.6 : 0.03, col); plainB.box(p[0], 2.5, p[1], alongX ? 0.034 : 0.42, 0.42, alongX ? 0.42 : 0.034, 0xf2f2f2);
          solid(p[0], p[1], 0.1, 2.8);
        }
      }
    }
  }

  // ============================================================
  //  MONDE EXTÉRIEUR : corniche sinueuse, port, lac, forêt, plage, champs
  // ============================================================
  const mapShapes = [];
  function quadUp(B, a, b, c, d, y, col, tu) {
    let v = [[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]]];
    const ux = v[1][0] - v[0][0], uz = v[1][2] - v[0][2], vx = v[2][0] - v[0][0], vz = v[2][2] - v[0][2];
    if (uz * vx - ux * vz < 0) v = [v[0], v[3], v[2], v[1]];
    B.quad(v, [0, 1, 0], col, tu ? v.map(p => [p[0] / tu, p[2] / tu]) : ZUV);
  }
  function offsetLine(pts, d, closed) {
    const n = pts.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
      out.push([pts[i][0] - tz / l * d, pts[i][1] + tx / l * d]);
    }
    return out;
  }
  function ribbon(B, pts, hw, y, col, tu, closed, dash) {
    const L = offsetLine(pts, hw, closed), Rr = offsetLine(pts, -hw, closed), n = pts.length, m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) { if (dash && i % dash[0] >= dash[1]) continue; const j = (i + 1) % n; quadUp(B, L[i], Rr[i], Rr[j], L[j], y, col, tu); }
  }
  function scalePoly(pts, f) {
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
    return pts.map(p => [cx + (p[0] - cx) * f, cz + (p[1] - cz) * f]);
  }
  function polyShape(pts, y, mat) {
    const sh = new THREE.Shape(); pts.forEach((p, i) => (i ? sh.lineTo(p[0], -p[1]) : sh.moveTo(p[0], -p[1])));
    const g = new THREE.ShapeGeometry(sh), m = new THREE.Mesh(g, mat); m.rotation.x = -Math.PI / 2; m.position.y = y;
    if (useRealShadows) m.receiveShadow = false;
    scene.add(m); disposables.push(g);
  }
  // collisions d'un plan d'eau : bandes de rectangles (balayage en z), en sautant les jetées
  function waterBlock(pts, skipZ) {
    let z0 = 1e9, z1 = -1e9; for (const p of pts) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let zc = z0 + 3; zc < z1; zc += 6) {
      if (skipZ && skipZ.some(q => Math.abs(zc - q) < 4.4)) continue;
      const xs = [];
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[1] <= zc) !== (b[1] <= zc)) xs.push(a[0] + (zc - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) addRect(xs[k], xs[k + 1], zc - 3, zc + 3, 0.3);
    }
  }
  function addPine(x, z, sc) {
    const h = (7 + dr() * 5) * sc, g = [0x24492a, 0x2b5530, 0x1f4024][(dr() * 3) | 0];
    plainB.cyl(x, 0.18, z, 0.28 * sc, 0.28 * sc, 0.18 * sc, 0.18 * sc, h * 0.4, 6, 0x4a3626);
    for (let k = 0; k < 4; k++) { const r = (2.5 - k * 0.5) * sc; plainB.cyl(x, 0.18 + h * 0.16 + k * h * 0.2, z, r, r, 0.05, 0.05, h * 0.32, 8, g); }
    addRect(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 3);
  }
  function addPalm(x, z, sc) {
    if (importedTreeSlots.length < 44 && Math.hypot(x - spawnPt.x, z - spawnPt.z) < 280) {
      addTreeAssetSlot(x, z, sc, 'palm'); addRect(x - 0.5, x + 0.5, z - 0.5, z + 0.5, 6); return;
    }
    const h = (6.5 + dr() * 2.5) * sc, lean = (dr() - 0.5) * 1.6, tc = hex2rgb(0x7a5a3a), pts = [];
    for (let k = 0; k <= 4; k++) { const t = k / 4; pts.push([x + lean * t * t * 1.6, 0.18 + h * t, z + lean * 0.4 * t * t]); }
    for (let k = 0; k < 4; k++) branch(plainB, pts[k][0], pts[k][1], pts[k][2], pts[k + 1][0], pts[k + 1][1], pts[k + 1][2], 0.22 * sc - k * 0.03 * sc, 0.2 * sc - k * 0.03 * sc, tc);
    const top = pts[4];
    for (let f = 0; f < 8; f++) {
      const a = f / 8 * TAU + dr() * 0.4, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, len = (3.4 + dr() * 0.8) * sc, tint = 0.8 + dr() * 0.3;
      const col = [s2l(0.55 * tint), s2l(0.95 * tint), s2l(0.45 * tint)];
      for (let sg = 0; sg < 3; sg++) {
        const t0 = sg / 3, t1 = (sg + 1) / 3, y0 = top[1] + Math.sin(Math.PI * t0 * 0.9) * 0.9 * sc - t0 * t0 * 1.7 * sc + 0.3 * sc, y1 = top[1] + Math.sin(Math.PI * t1 * 0.9) * 0.9 * sc - t1 * t1 * 1.7 * sc + 0.3 * sc;
        const wdt = (0.55 - t0 * 0.3) * sc, ax = top[0] + dx * len * t0, az = top[2] + dz * len * t0, bx = top[0] + dx * len * t1, bz = top[2] + dz * len * t1;
        leafB.quad([[ax - px * wdt, y0, az - pz * wdt], [bx - px * wdt * 0.7, y1, bz - pz * wdt * 0.7], [bx + px * wdt * 0.7, y1, bz + pz * wdt * 0.7], [ax + px * wdt, y0, az + pz * wdt]], [0, 1, 0], col, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
    }
    addRect(x - 0.35, x + 0.35, z - 0.35, z + 0.35, 4);
  }
  function addBoat(x, z, L, col) {
    const W = L * 0.34, wc = hex2rgb(col);
    plainB.box(x, 0.32, z, L * 0.7, 0.9, W, wc); plainB.box(x + L * 0.42, 0.4, z, L * 0.2, 0.8, W * 0.7, wc); plainB.box(x + L * 0.55, 0.45, z, L * 0.1, 0.7, W * 0.4, wc);
    plainB.box(x, 0.78, z, L * 0.7, 0.08, W + 0.1, 0xf2f2f2); plainB.box(x - L * 0.08, 1.4, z, L * 0.3, 0.9, W * 0.6, 0xf4f4f0); plainB.box(x - L * 0.08, 1.9, z, L * 0.32, 0.1, W * 0.64, 0x2a2d33);
    plainB.box(x - L * 0.08, 1.45, z, L * 0.31, 0.3, W * 0.62 + 0.02, 0x2a4458);
    if (L > 8) { plainB.box(x + L * 0.1, 3.4, z, 0.1, 4.5, 0.1, 0xcfd3d8); plainB.box(x + L * 0.1, 5.4, z, 0.5, 0.3, 0.02, 0xe74c3c); }
    addRect(x - L * 0.4, x + L * 0.6, z - W / 2, z + W / 2, 2);
  }
  function addFerris(x, z, R, cy) {
    const N = 28, pts = [];
    for (let k = 0; k < N; k++) { const a = k / N * TAU; pts.push([x, cy + Math.sin(a) * R, z + Math.cos(a) * R]); }
    const rc = hex2rgb(0xe8e8ee), sc = hex2rgb(0xb8bcc8);
    for (let k = 0; k < N; k++) { const p = pts[k], q = pts[(k + 1) % N]; branch(plainB, p[0] - 1.2, p[1], p[2], q[0] - 1.2, q[1], q[2], 0.18, 0.18, rc); branch(plainB, p[0] + 1.2, p[1], p[2], q[0] + 1.2, q[1], q[2], 0.18, 0.18, rc); if (k % 2 === 0) branch(plainB, x, cy, z, p[0], p[1], p[2], 0.1, 0.1, sc); branch(plainB, p[0] - 1.2, p[1], p[2], p[0] + 1.2, p[1], p[2], 0.09, 0.09, sc); }
    const cabs = [0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71, 0xe67e22, 0x9b59b6, 0xffffff];
    for (let k = 0; k < N; k += 2) { const p = pts[k]; plainB.box(p[0], p[1] - 1.3, p[2], 2.2, 1.7, 1.9, cabs[(k / 2) % cabs.length]); plainB.box(p[0], p[1] - 0.35, p[2], 2.4, 0.12, 2.1, 0x333840); lampB.box(p[0], p[1] - 0.4, p[2], 0.3, 0.3, 0.3, 0xffe9b0); if (k % 4 === 0) glowPts.push([p[0], p[1] - 0.4, p[2], 0]); }
    plainB.box(x, cy, z, 2.4, 2.4, 2.4, 0x777c84);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) branch(plainB, x + sx * 1.8, cy, z, x + sx * 1.8, 0.2, z + sz * 17, 0.28, 0.4, hex2rgb(0xc0392b));
    for (const sz of [-1, 1]) addRect(x - 3, x + 3, z + sz * 17 - 1, z + sz * 17 + 1, 4);
    glowPts.push([x, cy + 0.5, z, 0]);
  }
  function addLighthouse(x, z) {
    plainB.cyl(x, 0.18, z, 6, 6, 6.4, 6.4, 1.2, 14, 0x777c82);
    for (let k = 0; k < 6; k++) { const r = 4.6 - k * 0.38; plainB.cyl(x, 1.38 + k * 5.2, z, r, r, r - 0.38, r - 0.38, 5.2, 14, k % 2 ? 0xc0392b : 0xf2f2ee); }
    plainB.cyl(x, 32.6, z, 4.3, 4.3, 4.3, 4.3, 0.5, 14, 0x2a2d33); plainB.cyl(x, 33.1, z, 2.1, 2.1, 2.1, 2.1, 2.6, 12, 0xfff3c4); plainB.cyl(x, 35.7, z, 3, 3, 0.2, 0.2, 2.2, 12, 0xc0392b);
    glowPts.push([x, 34.3, z, 0], [x, 34.3, z, 0]); addRect(x - 6, x + 6, z - 6, z + 6, 36);
  }
  function buildOuterWorld() {
    const s0 = seed, wh = hex2rgb(0xf2f2f2), ye = hex2rgb(0xe8c200), WOOD = 0x8a6a45;
    const R0 = HALF + 150, N = 300, loop = [];
    const sq = t => Math.pow(Math.pow(Math.abs(Math.cos(t)), 4.2) + Math.pow(Math.abs(Math.sin(t)), 4.2), -1 / 4.2);
    for (let i = 0; i < N; i++) { const t = i / N * TAU, r = R0 * sq(t) * (1 + 0.075 * Math.sin(3 * t + 0.6) + 0.04 * Math.sin(7 * t + 2) + 0.02 * Math.sin(13 * t)); loop.push([Math.cos(t) * r, Math.sin(t) * r]); }
    ribbon(roadB, loop, 6.5, 0.07, WHITE, 8, true);
    ribbon(markB, offsetLine(loop, 0.25, true), 0.07, 0.1, ye, 0, true); ribbon(markB, offsetLine(loop, -0.25, true), 0.07, 0.1, ye, 0, true);
    ribbon(markB, offsetLine(loop, 5.8, true), 0.09, 0.1, wh, 0, true); ribbon(markB, offsetLine(loop, -5.8, true), 0.09, 0.1, wh, 0, true);
    mapShapes.push({ line: loop, w: 13, c: '#8d939c', closed: true }); LOOPPTS = loop;
    const inw = i => { const a = loop[(i + N - 1) % N], b = loop[(i + 1) % N], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1; return [-tz / l, tx / l]; };
    for (let i = 0, kk = 0; i < N; i += 3, kk++) {
      const p = loop[i], n = inw(i), sgn = kk % 2 ? 1 : -1;
      addLamp(p[0] - sgn * n[0] * 8.3, p[1] - sgn * n[1] * 8.3, sgn * n[0], sgn * n[1]);
    }
    const conn = (x0, z0, x1, z1) => {
      const pts = []; for (let k = 0; k <= 14; k++) pts.push([lerp(x0, x1, k / 14), lerp(z0, z1, k / 14)]);
      ribbon(roadB, pts, 6, 0.07, WHITE, 8, false); ribbon(markB, pts, 0.1, 0.1, wh, 0, false, [2, 1]);
      mapShapes.push({ line: pts, w: 12, c: '#8d939c' });
    };
    { let p = loop[0]; conn(HALF + 20, p[1], p[0], p[1]); p = loop[N / 4]; conn(p[0], HALF + 20, p[0], p[1]); p = loop[N / 2]; conn(-(HALF + 20), p[1], p[0], p[1]); p = loop[N * 3 / 4]; conn(p[0], -(HALF + 20), p[0], p[1]); }
    const nearLoop = (x, z, d) => { for (let i = 0; i < N; i += 2) if (Math.hypot(loop[i][0] - x, loop[i][1] - z) < d) return true; return false; };

    // ----- port (est) : baie, jetées, bateaux, conteneurs, grue, grande roue -----
    const bay = [[748, -250], [762, -215], [752, -182], [774, -142], [768, -96], [790, -58], [806, -22], [836, 8], [888, 38], [960, 40], [960, -300], [888, -292], [800, -282]];
    const bayMat = new THREE.MeshStandardMaterial({ color: lin(0x1f7aa8), roughness: 0.12, metalness: 0.35 }), sandMat = new THREE.MeshStandardMaterial({ color: lin(0xdcca98), roughness: 1 });
    disposables.push(bayMat, sandMat); envMats.push(bayMat);
    polyShape(scalePoly(bay, 1.07), 0.08, sandMat); polyShape(bay, 0.12, bayMat);
    mapShapes.push({ poly: scalePoly(bay, 1.07), c: '#c9b88a' }, { poly: bay, c: '#1d5f8a' });
    const piers = [-205, -160, -118];
    waterBlock(bay, piers);
    for (const pz of piers) {
      const px = 742, PL = 74;
      plainB.box(px + PL / 2, 0.42, pz, PL, 0.14, 5.6, WOOD);
      for (let k = 0; k <= PL; k += 6) for (const sz of [-1, 1]) { plainB.box(px + k, 0.0, pz + sz * 2.7, 0.3, 1.2, 0.3, 0x4a3626); plainB.box(px + k, 1.1, pz + sz * 2.7, 0.12, 1.0, 0.12, 0xb5b2aa); }
      for (const sz of [-1, 1]) { plainB.box(px + PL / 2, 1.55, pz + sz * 2.7, PL, 0.07, 0.07, 0xb5b2aa); addRect(px + 14, px + PL + 1, pz + sz * 2.9 - 0.25, pz + sz * 2.9 + 0.25, 1.2); }
      addRect(px + PL, px + PL + 1.2, pz - 3, pz + 3, 1.2);
      lampB.box(px + PL - 1, 1.6, pz, 0.4, 0.4, 0.4, 0xfff1c8); glowPts.push([px + PL - 1, 1.6, pz, 0]);
      for (const sz of [-1, 1]) addBoat(px + 14 + dr() * 40, pz + sz * 6.4, 7 + dr() * 5, [0xf2f2f2, 0x2e6fd0, 0xc0392b, 0x2f7a4a, 0xf1c40f][(dr() * 5) | 0]);
    }
    const ccol = [0xc0392b, 0x2e6fd0, 0xe67e22, 0x27ae60, 0xecf0f1, 0x8e44ad, 0xf1c40f];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 11; c++) {
      if (dr() < 0.12) continue;
      const cx = 758 + c * 7.2, cz = -312 - r * 6.6, hgt = 1 + ((dr() * 3) | 0), col = ccol[(dr() * 7) | 0];
      for (let y = 0; y < hgt; y++) { plainB.box(cx, 0.18 + 1.3 + y * 2.62, cz, 6.1, 2.6, 2.45, col); plainB.box(cx, 0.18 + 1.3 + y * 2.62, cz, 6.15, 0.12, 2.5, 0x222428); }
      addRect(cx - 3.05, cx + 3.05, cz - 1.25, cz + 1.25, hgt * 2.62);
    }
    { const gx = 822, gz0 = -296, red = 0xd2402a;
      for (const sx of [-1, 1]) for (const sz of [0, -9]) { plainB.box(gx + sx * 7, 19, gz0 + sz, 1, 38, 1, red); addRect(gx + sx * 7 - 0.6, gx + sx * 7 + 0.6, gz0 + sz - 0.6, gz0 + sz + 0.6, 38); }
      plainB.box(gx, 38.5, gz0 - 4.5, 16, 1.4, 12, red); plainB.box(gx, 40, gz0 + 22, 3, 2.4, 80, red); plainB.box(gx, 36, gz0 + 30, 3.4, 3.4, 3.4, 0x333840); plainB.box(gx, 33, gz0 + 30, 0.1, 6, 0.1, 0x222428); plainB.box(gx, 30, gz0 + 30, 4, 2.6, 2.4, 0xe67e22);
      lampB.box(gx, 41.5, gz0 + 62, 0.5, 0.5, 0.5, 0xff3030); glowPts.push([gx, 41.5, gz0 + 62, 1]); }
    addFerris(790, 120, 20, 24);
    mapShapes.push({ rect: [770, 100, 40, 40], c: '#caa84a' });

    // ----- lac (nord) -----
    { const lake = [], lc = [-120, -(LIM - 62)];
      for (let k = 0; k < 20; k++) { const a = k / 20 * TAU, r = 38 * (0.8 + 0.22 * Math.sin(3 * a + 1) + 0.1 * Math.sin(5 * a)); lake.push([lc[0] + Math.cos(a) * r * 1.35, lc[1] + Math.sin(a) * r * 0.9]); }
      polyShape(scalePoly(lake, 1.08), 0.08, sandMat); polyShape(lake, 0.12, bayMat);
      mapShapes.push({ poly: scalePoly(lake, 1.08), c: '#c9b88a' }, { poly: lake, c: '#1d5f8a' });
      waterBlock(lake, null);
      plainB.cyl(lc[0] + 6, 0.12, lc[1] - 2, 7, 5, 6, 4, 0.6, 12, 0x6a8a4a);
      for (let k = 0; k < 5; k++) addTree(lc[0] + 6 + (dr() - 0.5) * 8, lc[1] - 2 + (dr() - 0.5) * 5, 0.8 + dr() * 0.4);
      for (let k = 0; k < 18; k++) { const a = dr() * TAU, r = 58 + dr() * 14; addTree(lc[0] + Math.cos(a) * r * 1.3, lc[1] + Math.sin(a) * r * 0.85, 0.9 + dr() * 0.5); } }

    // ----- forêt (ouest) avec sentier, cabane et feu de camp -----
    { const tx = z => -784 + 10 * Math.sin(z / 25), trail = [];
      for (let z = -300; z <= 300; z += 15) trail.push([tx(z), z]);
      ribbon(plainB, trail, 1.6, 0.1, hex2rgb(0x8a7a5a), 0, false);
      mapShapes.push({ rect: [-816, -320, 64, 640], c: '#2f5a2a' }, { line: trail, w: 3, c: '#8a7a5a' });
      for (let k = 0; k < 110; k++) { const z = -320 + dr() * 640, x = -815 + dr() * 63; if (Math.abs(x - tx(z)) < 4 || Math.hypot(x + 780, z - 40) < 15 || roadDist(x, z) < 11) continue; addPine(x, z, 0.8 + dr() * 0.7); }
      addBuilding(-790, -774, 32, 48, 4.5, 'brick', 0x8a5a3a, { noShop: true, roof: 'gable', noDetail: true });
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; plainB.box(-768 + Math.cos(a) * 0.6, 0.3, 40 + Math.sin(a) * 0.6, 0.9, 0.18, 0.18, 0x4a3626); }
      lampB.box(-768, 0.55, 40, 0.6, 0.5, 0.6, 0xff8a2a); glowPts.push([-768, 0.9, 40, 0]); addRect(-768.6, -767.4, 39.4, 40.6, 0.5); }

    // ----- plage (sud) : promenade en bois, palmiers, parasols, cabines, poste de secours -----
    { const bz = coastRadius(Math.PI / 2) - 200;
      plainB.box(0, 0.22, bz, 900, 0.16, 7, WOOD); for (let x = -445; x <= 445; x += 8) plainB.box(x, 0.05, bz + 3.4, 0.3, 0.4, 0.3, 0x4a3626);
      mapShapes.push({ rect: [-450, bz - 3, 900, 6], c: '#8a6a45' });
      for (let x = -430; x <= 430; x += 26) addPalm(x + dr() * 6, bz - 7, 0.9 + dr() * 0.4);
      const ucol = [0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71, 0xffffff, 0xe67e22];
      for (let k = 0; k < 34; k++) { const ux = -330 + dr() * 660, uz = bz + 30 + dr() * 14, c = ucol[(dr() * 6) | 0]; plainB.cyl(ux, 0.04, uz, 0.04, 0.04, 0.04, 0.04, 2.3, 5, 0xcfd3d8); plainB.cyl(ux, 2.0, uz, 1.7, 1.7, 0.06, 0.06, 0.5, 10, c); plainB.box(ux + 1.5, 0.25, uz + 0.4, 0.8, 0.2, 1.8, 0xf2f2f2); }
      for (let k = 0; k < 7; k++) { const hx = -300 + k * 100 + dr() * 20, c = ucol[k % 6]; plainB.box(hx, 1.2, bz + 16, 3.2, 2.4, 3, c); plainB.box(hx, 2.55, bz + 16, 3.6, 0.2, 3.4, 0xf2f2f2); plainB.box(hx, 1.0, bz + 17.55, 1.0, 1.9, 0.08, 0x3a2a1c); addRect(hx - 1.7, hx + 1.7, bz + 14.4, bz + 17.6, 2.6); }
      for (const lx of [-180, 60, 250]) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) plainB.box(lx + sx * 1.2, 1.3, bz + 26 + sz * 1.2, 0.18, 2.6, 0.18, 0xf2f2f2); plainB.box(lx, 2.8, bz + 26, 3.2, 0.2, 3.2, 0xe74c3c); plainB.box(lx, 3.5, bz + 26, 3, 1.1, 0.1, 0xe74c3c); addRect(lx - 1.6, lx + 1.6, bz + 24.4, bz + 27.6, 3); }
      for (const vx of [-90, 150]) { for (const e of [-3.5, 3.5]) plainB.box(vx + e, 1.4, bz + 34, 0.12, 2.8, 0.12, 0xcfd3d8); plainB.box(vx, 2.2, bz + 34, 7, 1.2, 0.04, 0xf2f2f2); } }

    // ----- phare (nord-est) -----
    addLighthouse(LIM - 70, -(LIM - 70));

    // ----- champs, fermes et moulin entre l'autoroute et la corniche -----
    const bad = (x, z, r) => {
      if (Math.max(Math.abs(x), Math.abs(z)) < HALF + 34 || Math.max(Math.abs(x), Math.abs(z)) > LIM - 70) return true;
      if (nearLoop(x, z, r + 12)) return true;
      if (x > 720 && z > -330 && z < 160) return true;
      if (x < -735) return true;
      if (z < -690 && Math.abs(x + 120) < 90) return true;
      if (roadDist(x, z) < r + 18) return true;
      if (Math.hypot((x + 665) / 305, (z + 625) / 335) < 1.12) return true;
      return false;
    };
    let nf = 0;
    for (let tries = 0; tries < 160 && nf < 16; tries++) {
      const x = (dr() * 2 - 1) * (LIM - 120), z = (dr() * 2 - 1) * (LIM - 120), fw = 34 + dr() * 20, fd = 22 + dr() * 14;
      if (bad(x, z, 0) || bad(x - fw / 2, z - fd / 2, 0) || bad(x + fw / 2, z - fd / 2, 0) || bad(x - fw / 2, z + fd / 2, 0) || bad(x + fw / 2, z + fd / 2, 0)) continue;
      nf++;
      const fc = hex2rgb([0x6d8f3a, 0xb8a040, 0x5c7a32, 0x8a6a3a][(dr() * 4) | 0]);
      plainB.flat(x, 0.1, z, fw, fd, fc);
      for (let k = -fw / 2 + 2; k < fw / 2; k += 3) plainB.flat(x + k, 0.11, z, 0.5, fd - 1, shade(fc, 0.72));
      mapShapes.push({ rect: [x - fw / 2, z - fd / 2, fw, fd], c: '#6d7f3a' });
      if (nf % 5 === 1) addBuilding(x + fw / 2 + 4, x + fw / 2 + 20, z - 6, z + 6, 7, 'stucco', 0xb03a2e, { noShop: true, roof: 'gable', noDetail: true });
    }
    for (let tries = 0; tries < 240; tries++) { const x = (dr() * 2 - 1) * (LIM - 100), z = (dr() * 2 - 1) * (LIM - 100); if (!bad(x, z, 8) && roadDist(x, z) > 14) addTree(x, z, 0.9 + dr() * 0.5); }
    for (let i = 0; i < N; i += 7) { const p = loop[i], n = inw(i), sg = (i / 7) % 2 ? 1 : -1; addTree(p[0] + sg * n[0] * 13, p[1] + sg * n[1] * 13, 0.9 + dr() * 0.4); }
    { const mx = -560, mz = 460; if (!bad(mx, mz, 10)) {
      plainB.cyl(mx, 0.18, mz, 3.6, 3.6, 2.2, 2.2, 14, 10, 0xe8dcc4); plainB.cyl(mx, 14.2, mz, 2.6, 2.6, 0.2, 0.2, 3, 10, 0x8a4a33);
      plainB.box(mx, 15, mz + 2.4, 0.5, 17, 0.2, 0xcfc4a8); plainB.box(mx, 15, mz + 2.4, 17, 0.5, 0.2, 0xcfc4a8); plainB.box(mx, 15, mz + 2.2, 1.2, 1.2, 0.8, 0x4a3626); addRect(mx - 3.8, mx + 3.8, mz - 3.8, mz + 3.8, 14); } }
    seed = s0;
  }

  // ---------- Routes (par tronçon) ----------
  const YEL = 0xe8c200, WHT = 0xf2f2f2;
  function roadMarks(axis, line, k) {
    const W = RW[line], cl = rclass(W);
    const a = (axis === 'z' ? ZS[k] + RW[k] / 2 : XS[k] + RW[k] / 2) + 0.8, b = (axis === 'z' ? ZS[k + 1] - RW[k + 1] / 2 : XS[k + 1] - RW[k + 1] / 2) - 0.8;
    if (b - a < 4) return;
    const c0 = axis === 'z' ? XS[line] : ZS[line];
    const L = (off, wd, col, dashed) => {
      if (!dashed) { const mid = (a + b) / 2, len = b - a; if (axis === 'z') markB.flat(c0 + off, 0.09, mid, wd, len, col); else markB.flat(mid, 0.09, c0 + off, len, wd, col); }
      else for (let t = a; t < b - 3.5; t += 8) { const m = t + 1.75; if (axis === 'z') markB.flat(c0 + off, 0.09, m, wd, 3.5, col); else markB.flat(m, 0.09, c0 + off, 3.5, wd, col); }
    };
    if (cl === 'hw') {
      for (const s of [-1, 1]) { L(s * (W / 2 - 0.7), 0.2, WHT, false); L(s * 2.9, 0.2, YEL, false); L(s * (2.9 + (W / 2 - 3.6) / 3), 0.16, WHT, true); L(s * (2.9 + 2 * (W / 2 - 3.6) / 3), 0.16, WHT, true); }
    } else if (cl === 'av') {
      L(-0.25, 0.14, YEL, false); L(0.25, 0.14, YEL, false);
      for (const s of [-1, 1]) { L(s * (W / 2 - 0.7), 0.16, WHT, false); L(s * W / 4, 0.14, WHT, true); }
    } else if (cl === 'st') {
      L(0, 0.2, YEL, true); for (const s of [-1, 1]) L(s * (W / 2 - 0.7), 0.15, WHT, false);
    } else L(0, 0.14, WHT, true);
  }
  for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) { roadB.flat(XS[i], 0.06, (ZS[j] + ZS[j + 1]) / 2, RW[i], ZS[j + 1] - ZS[j], WHITE, 8); roadMarks('z', i, j); }
  for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) { roadB.flat((XS[i] + XS[i + 1]) / 2, 0.06, ZS[j], XS[i + 1] - XS[i], RW[j], WHITE, 8); roadMarks('x', j, i); }
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) roadB.flat(XS[i], 0.06, ZS[j], RW[i], RW[j], WHITE, 8);
  // passages piétons, lignes d'arrêt, feux
  for (let i = 1; i < NX; i++) for (let j = 1; j < NZ; j++) {
    const cx = XS[i], cz = ZS[j], hx = RW[i] / 2, hz = RW[j] / 2;
    for (let s = -(hz - 1.4); s <= hz - 1.4; s += 1.7) { markB.flat(cx + hx + 2, 0.09, cz + s, 2.2, 0.8, WHT); markB.flat(cx - hx - 2, 0.09, cz + s, 2.2, 0.8, WHT); }
    for (let s = -(hx - 1.4); s <= hx - 1.4; s += 1.7) { markB.flat(cx + s, 0.09, cz + hz + 2, 0.8, 2.2, WHT); markB.flat(cx + s, 0.09, cz - hz - 2, 0.8, 2.2, WHT); }
    markB.flat(cx + hx + 4.8, 0.09, cz + hz / 2, 0.5, hz - 0.8, WHT); markB.flat(cx - hx - 4.8, 0.09, cz - hz / 2, 0.5, hz - 0.8, WHT);
    markB.flat(cx - hx / 2, 0.09, cz + hz + 4.8, hx - 0.8, 0.5, WHT); markB.flat(cx + hx / 2, 0.09, cz - hz - 4.8, hx - 0.8, 0.5, WHT);
    const qx = hx + 1.3, qz = hz + 1.3;
    addTrafficLight(cx + qx, cz + qz, 1, 0, false); addTrafficLight(cx - qx, cz - qz, -1, 0, false);
    addTrafficLight(cx + qx, cz - qz, 0, -1, true); addTrafficLight(cx - qx, cz + qz, 0, 1, true);
  }

  // ---------- Autoroute : séparateur central, glissières, éclairage, portiques ----------
  const GANTRY_TXT = ['A1 · CENTRE-VILLE', 'SORTIE 2 · ZONE EST', 'A1 · PORT', 'SORTIE 6 · AÉROPORT', 'PÉRIPHÉRIQUE', 'A1 · NORD'];
  function highwayLine(axis, line) {
    const W = RW[line], c = axis === 'z' ? XS[line] : ZS[line];
    const a = axis === 'z' ? ZS[0] + RW[0] / 2 : XS[0] + RW[0] / 2, b = axis === 'z' ? ZS[NZ] - RW[NZ] / 2 : XS[NX] - RW[NX] / 2, len = b - a, mid = (a + b) / 2;
    const bx = (off, y, wd, h, ln, col, p) => { if (axis === 'z') plainB.box(c + off, y, p, wd, h, ln, col); else plainB.box(p, y, c + off, ln, h, wd, col); };
    const pt = (off, p) => (axis === 'z' ? [c + off, p] : [p, c + off]);
    bx(0, 0.5, 1.1, 0.95, len, 0xb5b2aa, mid);
    if (axis === 'z') addRect(c - 0.55, c + 0.55, a, b, 1); else addRect(a, b, c - 0.55, c + 0.55, 1);
    for (const s of [-1, 1]) {
      bx(s * (W / 2 - 0.3), 0.6, 0.14, 0.6, len, 0x9aa0a6, mid);
      for (let t = a + 4; t < b; t += 9) bx(s * (W / 2 - 0.3), 0.5, 0.12, 0.9, 0.12, 0x70757c, t);
    }
    for (let t = a + 22; t < b - 10; t += 44) {
      const p = pt(0, t);
      plainB.cyl(p[0], 0.18, p[1], 0.16, 0.16, 0.1, 0.1, 10, 8, 0x4a4f55); addRect(p[0] - 0.3, p[0] + 0.3, p[1] - 0.3, p[1] + 0.3, 10);
      for (const s of [-1, 1]) {
        const q = pt(s * 2.6, t), e = pt(s * 5, t);
        if (axis === 'z') plainB.box(q[0], 10.1, q[1], 5.2, 0.14, 0.14, 0x4a4f55); else plainB.box(q[0], 10.1, q[1], 0.14, 0.14, 5.2, 0x4a4f55);
        lampB.box(e[0], 10, e[1], axis === 'z' ? 0.8 : 0.4, 0.14, axis === 'z' ? 0.4 : 0.8, 0xfff1c8); glowPts.push([e[0], 9.9, e[1], 0]);
      }
    }
    [0.25, 0.5, 0.75].forEach((f, idx) => {
      const p = a + len * f;
      for (const s of [-1, 1]) { bx(s * (W / 2 - 1.2), 3.8, 0.5, 7.6, 0.5, 0x777c82, p); const q = pt(s * (W / 2 - 1.2), p); addRect(q[0] - 0.3, q[0] + 0.3, q[1] - 0.3, q[1] + 0.3, 7.6); }
      bx(0, 7.7, W - 1, 0.7, 0.6, 0x777c82, p);
      for (const s of [-1, 1]) { const q = pt(s * W / 4, p); addLabel(q[0], 9.6, q[1], GANTRY_TXT[(line * 2 + idx + (s > 0 ? 1 : 0)) % GANTRY_TXT.length], '#1f9d55', 11); }
    });
  }
  highwayLine('z', 0); highwayLine('z', NX); highwayLine('x', 0); highwayLine('x', NZ);
  // barrières aux rues sans accès à l'autoroute
  for (let i = 1; i < NX; i++) if (!RAMPS.includes(i)) for (const z of [ZS[0] + RW[0] / 2 + 0.5, ZS[NZ] - RW[NZ] / 2 - 0.5]) {
    plainB.box(XS[i], 0.5, z, RW[i], 1, 0.8, 0xb5b2aa); plainB.box(XS[i], 1.05, z, RW[i], 0.1, 0.82, 0xff7a1a); addRect(XS[i] - RW[i] / 2, XS[i] + RW[i] / 2, z - 0.4, z + 0.4, 1);
  }
  for (let j = 1; j < NZ; j++) if (!RAMPS.includes(j)) for (const x of [XS[0] + RW[0] / 2 + 0.5, XS[NX] - RW[NX] / 2 - 0.5]) {
    plainB.box(x, 0.5, ZS[j], 0.8, 1, RW[j], 0xb5b2aa); plainB.box(x, 1.05, ZS[j], 0.82, 0.1, RW[j], 0xff7a1a); addRect(x - 0.4, x + 0.4, ZS[j] - RW[j] / 2, ZS[j] + RW[j] / 2, 1);
  }

  // ============================================================
  //  NATURE & ROUTES DE L'ÎLE (posées sur le relief existant : mountainHeight)
  // ============================================================
  const SQ = LIM + 24, TOWN = { x: -1030, z: 330, flat: 235, h: 0 };
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hsh = (x, z) => { let h = Math.imul((x | 0) * 374761393 + (z | 0) * 668265263, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vnoise = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf); return lerp(lerp(hsh(xi, zi), hsh(xi + 1, zi), u), lerp(hsh(xi, zi + 1), hsh(xi + 1, zi + 1), u), v); };
  const fbm = (x, z, o) => { let a = 0.5, s = 0, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, z * f); a *= 0.5; f *= 2.03; } return s; };
  const terrainH = (x, z) => mountainHeight(x, z);
  function terrainN(x, z) { const e = 1.5, gx = (terrainH(x + e, z) - terrainH(x - e, z)) / (2 * e), gz = (terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; }
  function catmull(pts, step) {
    const out = [], P = [pts[0], ...pts, pts[pts.length - 1]];
    for (let i = 1; i < P.length - 2; i++) {
      const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2], len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(2, Math.ceil(len / step));
      for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(c => 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3))); }
    }
    out.push(pts[pts.length - 1]); return out;
  }
  function wave(base, amp, wl) {   // lacets : décalage latéral sinusoïdal (nul aux extrémités)
    const d = [0]; let s = 0;
    for (let i = 1; i < base.length; i++) { s += Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1]); d.push(s); }
    return base.map((p, i) => {
      const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, ramp = smooth(0, 120, i === 0 ? 0 : (i === base.length - 1 ? 0 : Math.min(d[i], s - d[i]))), o = amp * ramp * Math.sin(d[i] / wl * TAU);
      return [p[0] - tz / l * o, p[1] + tx / l * o];
    });
  }
  let LOOPPTS = null, _IR = null, _RG = null;
  function islandRoads() {
    if (_IR) return _IR;
    const dens = (pts, step) => { const o = []; for (let i = 0; i < pts.length - 1; i++) { const n = Math.max(1, Math.ceil(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) / step)); for (let k = 0; k < n; k++) o.push([lerp(pts[i][0], pts[i + 1][0], k / n), lerp(pts[i][1], pts[i + 1][1], k / n)]); } o.push(pts[pts.length - 1]); return o; };
    const r1 = catmull(wave(dens([[-592, 0], [-690, 100], [-790, 205], [-880, 262], [-960, 290], [-1030, 302]], 12), 18, 240), 10);
    _IR = [{ name: 'Route du Village', pts: r1, hw: 6.5, kind: 'main' }]; return _IR;
  }
  function roadDist(x, z) {   // distance à la route du village (grille de hachage)
    if (!_RG) { _RG = new Map(); for (const r of islandRoads()) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1], k = Math.floor((a[0] + b[0]) / 400) + ',' + Math.floor((a[1] + b[1]) / 400); let l = _RG.get(k); if (!l) _RG.set(k, l = []); l.push([a[0], a[1], b[0], b[1]]); } }
    let best = 1e9; const cx = Math.floor(x / 100), cz = Math.floor(z / 100);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const l = _RG.get(Math.floor((cx + i) / 2) + ',' + Math.floor((cz + j) / 2)); if (!l) continue; for (const s of l) { const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz || 1, t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / l2, 0, 1), d = Math.hypot(x - (s[0] + dx * t), z - (s[1] + dz * t)); if (d < best) best = d; } }
    return best;
  }
  // ruban de route à hauteur du relief
  function ribbonT(B, pts, hw, off, col, tu, dash) {
    const L = offsetLine(pts, hw, false), Rr = offsetLine(pts, -hw, false);
    for (let i = 0; i < pts.length - 1; i++) {
      if (dash && i % dash[0] >= dash[1]) continue;
      const q = [L[i], Rr[i], Rr[i + 1], L[i + 1]], v = q.map(p => [p[0], terrainH(p[0], p[1]) + off, p[1]]);
      const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
      let vv = v; if (n[1] < 0) { vv = [v[0], v[3], v[2], v[1]]; n = [-n[0], -n[1], -n[2]]; }
      B.quad(vv, n, col, tu ? vv.map(p => [p[0] / tu, p[2] / tu]) : ZUV);
    }
  }
  // ---------- nature : forêts, prairies et rochers sur l'anneau extérieur de l'île (tuiles pour le culling) ----------
  const TILE = 320, tiles = new Map();
  function tileAt(x, z) { const k = Math.floor(x / TILE) + ',' + Math.floor(z / TILE); let t = tiles.get(k); if (!t) tiles.set(k, t = { p: new Batch() }); return t; }
  function pineT(x, z, sc) {
    const T = tileAt(x, z).p, y = terrainH(x, z) - 0.1, h = (7 + dr() * 6) * sc, g = [0x24492a, 0x2b5530, 0x1f4024, 0x2e5a2c][(dr() * 4) | 0];
    T.cyl(x, y, z, 0.3 * sc, 0.3 * sc, 0.18 * sc, 0.18 * sc, h * 0.4, 5, 0x4a3626, false);
    for (let k = 0; k < 3; k++) { const r = (2.5 - k * 0.7) * sc; T.cyl(x, y + h * 0.2 + k * h * 0.26, z, r, r, 0.05, 0.05, h * 0.38, 6, g, false); }
  }
  function oakT(x, z, sc) {
    const t = tileAt(x, z), y = terrainH(x, z) - 0.1, h = (3.6 + dr() * 1.6) * sc, g = [0x3d6b2a, 0x4a7a32, 0x35602a][(dr() * 3) | 0];
    t.p.cyl(x, y, z, 0.32 * sc, 0.32 * sc, 0.2 * sc, 0.2 * sc, h, 5, 0x5a4330, false);
    for (let k = 0; k < 3; k++) { const a = dr() * TAU, r = (k ? 1.6 : 0) * sc; t.p.sphere(x + Math.cos(a) * r, y + h + (k ? 0.6 : 1.3) * sc, z + Math.sin(a) * r, 2.3 * sc, 1.8 * sc, 2.3 * sc, g, 6, 4); }
  }
  function rockT(x, z, sc) { const t = tileAt(x, z).p, y = terrainH(x, z); t.sphere(x, y + 0.25 * sc, z, 1.4 * sc, 0.8 * sc, 1.2 * sc, [0x77736b, 0x8a857b, 0x6a665f][(dr() * 3) | 0], 6, 4, 0.5); }
  const inPort = (x, z) => x > 690 && z > -340 && z < 180, inBeach = (x, z) => z > 780 && Math.abs(x) < 560;
  function ringForest(x, z) {   // densité 0..1 des zones boisées
    const r = Math.hypot(x, z), a = Math.atan2(z, x), coast = coastRadius(a);
    if (Math.max(Math.abs(x), Math.abs(z)) < SQ + 50 || r > coast - 120) return 0;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.flat + 40) return 0;
    if (Math.hypot((x + 665) / 305, (z + 625) / 335) < 1.25) return 0;
    if (inPort(x, z) || inBeach(x, z)) return 0;
    if (Math.hypot(x - (LIM - 70), z + (LIM - 70)) < 90) return 0;    // phare
    if (roadDist(x, z) < 12) return 0;
    return clamp((fbm(x * 0.0032 + 4, z * 0.0032 - 2, 4) - 0.47) * 3.4, 0, 1);
  }
  function scatterNature() {
    const q = qHigh ? 1 : 0.6, step = 19;
    for (let z = -1400; z < 1400; z += step) for (let x = -1420; x < 1420; x += step) {
      const px = x + dr() * step, pz = z + dr() * step, f = ringForest(px, pz);
      if (f > 0.06 && dr() < f * 0.95 * q) { if (dr() < 0.7) pineT(px, pz, 0.8 + dr() * 0.8); else oakT(px, pz, 0.8 + dr() * 0.6); }
      else if (f <= 0.06 && Math.max(Math.abs(px), Math.abs(pz)) > SQ + 60 && Math.hypot(px - TOWN.x, pz - TOWN.z) > TOWN.flat + 25 && !inPort(px, pz) && !inBeach(px, pz) && Math.hypot((px + 665) / 305, (pz + 625) / 335) > 1.25) {
        const r = Math.hypot(px, pz), coast = coastRadius(Math.atan2(pz, px));
        if (r < coast - 140 && dr() < 0.006 * q) { const fc = [0xe84a6a, 0xf1c40f, 0xffffff, 0xb06ae0, 0xff8a2a][(dr() * 5) | 0], t = tileAt(px, pz).p; for (let k = 0; k < 6; k++) t.sphere(px + (dr() - 0.5) * 4, 0.25, pz + (dr() - 0.5) * 4, 0.1, 0.1, 0.1, fc, 4, 3); }
        else if (r > coast - 220 && r < coast - 90 && dr() < 0.012 * q) rockT(px, pz, 0.8 + dr() * 2.4);
      }
    }
  }
  function buildIsland() {
    const s0 = seed, wh = hex2rgb(0xf2f2f2), ye = hex2rgb(0xe8c200);
    for (const r of islandRoads()) {
      ribbonT(roadB, r.pts, r.hw, 0.1, WHITE, 8);
      ribbonT(markB, offsetLine(r.pts, 0.2, false), 0.06, 0.14, ye, 0); ribbonT(markB, offsetLine(r.pts, -0.2, false), 0.06, 0.14, ye, 0);
      ribbonT(markB, offsetLine(r.pts, r.hw - 0.6, false), 0.07, 0.14, wh, 0); ribbonT(markB, offsetLine(r.pts, -(r.hw - 0.6), false), 0.07, 0.14, wh, 0);
      mapShapes.push({ line: r.pts, w: 11, c: '#9a968e' });
    }
    scatterNature();
    mapShapes.push({ rect: [TOWN.x - TOWN.flat, TOWN.z - TOWN.flat, TOWN.flat * 2, TOWN.flat * 2], c: '#8a8f78' });
    for (const t of tiles.values()) if (t.p.p.length) scene.add(t.p.mesh(plainMat, qHigh, false));
    seed = s0;
  }
  // ============================================================
  //  VILLAGE DE ROCHE-FLEURIE : rues courbes, ruelles, maisons variées, place, marquages
  // ============================================================
  const VST = [], VLOTS = [];
  const SUPER = { x0: -1154, x1: -1110, z0: 340, z1: 370 };   // supermarché (aligné sur la rue du Marché)
  function sampleAlong(pts, step) {
    const out = []; let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / (l || 1), tz = (b[1] - a[1]) / (l || 1);
      let s = (acc === 0 ? 0 : step - acc); while (s < l) { out.push({ x: a[0] + tx * s, z: a[1] + tz * s, tx, tz }); s += step; } acc = (acc + l) % step;
    }
    return out;
  }
  function streetClear(x, z, skip) {   // marge entre le point et la route la plus proche (distance - demi-largeur)
    let best = 1e9;
    for (let k = 0; k < VST.length; k++) {
      if (k === skip) continue; const st = VST[k], P = st.pts;
      for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1), d = Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)) - st.hw; if (d < best) best = d; }
    }
    return best;
  }
  function obbCorners(cx, cz, w, d, a) { const c = Math.cos(a), s = Math.sin(a), out = []; for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) out.push([cx + lx * c + lz * s, cz - lx * s + lz * c]); return out; }
  function obbOverlap(A, B, m) {   // SAT avec marge
    for (const P of [A, B]) for (let i = 0; i < 4; i++) {
      const a = P[i], b = P[(i + 1) % 4], nx = a[1] - b[1], nz = b[0] - a[0], l = Math.hypot(nx, nz) || 1; let minA = 1e9, maxA = -1e9, minB = 1e9, maxB = -1e9;
      for (const p of A) { const v = (p[0] * nx + p[1] * nz) / l; minA = Math.min(minA, v); maxA = Math.max(maxA, v); }
      for (const p of B) { const v = (p[0] * nx + p[1] * nz) / l; minB = Math.min(minB, v); maxB = Math.max(maxB, v); }
      if (maxA + m < minB || maxB + m < minA) return false;
    }
    return true;
  }
  function villageLayout() {
    if (VST.length) return;
    const T = TOWN, add = (name, ctrl, hw, kind) => VST.push({ name, pts: catmull(ctrl, 8), hw, kind });
    const ring = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU; ring.push([T.x + Math.cos(a) * 28, T.z + Math.sin(a) * 28]); }
    VST.push({ name: 'Place du Marché', pts: ring, hw: 4.5, kind: 'ring' });
    add('Rue du Marché', [[-1058, 330], [-1100, 330], [-1160, 330], [-1215, 316], [-1262, 284], [-1290, 236]], 5, 'main');
    add("Rue de l'Église", [[-1016, 354], [-996, 400], [-984, 452], [-1000, 502], [-1034, 540]], 5, 'main');
    add('Corniche', [[-1002, 330], [-950, 340], [-890, 372], [-835, 420], [-805, 485]], 5, 'main');
    add('Chemin des Lilas', [[-950, 340], [-930, 298], [-898, 266], [-862, 262], [-840, 292], [-856, 332], [-889, 360]], 4, 'res');
    add('Rue des Pêcheurs', [[-1092, 330], [-1094, 382], [-1114, 432], [-1160, 474]], 4, 'res');
    add('Ruelle du Four', [[-1130, 325], [-1126, 285], [-1102, 252]], 2, 'alley');
    add('Ruelle des Chats', [[-1040, 356], [-1058, 398], [-1056, 432]], 2, 'alley');
    add('Venelle Sud', [[-994, 428], [-1030, 440], [-1076, 444]], 2, 'alley');
    // lots réservés (bâtiments spéciaux)
    const SP = [];
    const reserve = (cx, cz, w, d, a, type, extra) => { const L = Object.assign({ cx, cz, w, d, a, type, fz: 1, h: 10 }, extra || {}); VLOTS.push(L); SP.push(obbCorners(cx, cz, w + 6, d + 6, a)); return L; };
    reserve((SUPER.x0 + SUPER.x1) / 2, (SUPER.z0 + SUPER.z1) / 2, SUPER.x1 - SUPER.x0, SUPER.z1 - SUPER.z0, 0, 'super', { h: 6.5 });
    const faceA = (cx, cz) => Math.atan2(-(T.x - cx) * 0 - (T.z - cz) * 0, 1);   // (non utilisé)
    // mairie + église + station-service + café
    reserve(-1078, 288, 22, 14, 0.5, 'hall', { h: 13 });
    reserve(-1096, 398, 16, 28, 0.25, 'church', { h: 14 });
    reserve(-938, 392, 22, 14, -0.45, 'gas', { h: 4.5 });
    // maisons le long des rues
    for (let si = 1; si < VST.length; si++) {
      const st = VST[si], L = st.pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - st.pts[i - 1][0], p[1] - st.pts[i - 1][1]) : 0, 0), samples = sampleAlong(st.pts, 2);
      for (const side of [1, -1]) {
        let k = 6;
        while (k < samples.length - 6) {
          const p = samples[k], nx = -p.tz * side, nz = p.tx * side, dc = Math.hypot(p.x - T.x, p.z - T.z);
          let type, w, d, h;
          if (st.kind === 'alley') { type = 'shed'; w = 4 + dr() * 3; d = 4 + dr() * 3; h = 3.5 + dr() * 2; }
          else if (dc < 90 && st.kind !== 'res') { type = dr() < 0.2 ? 'apt' : 'shop'; w = type === 'apt' ? 13 + dr() * 6 : 7 + dr() * 3; d = type === 'apt' ? 12 : 9 + dr() * 2; h = type === 'apt' ? 14 + dr() * 6 : 8.5 + dr() * 5; }
          else if (dc < 150) { type = dr() < 0.25 ? 'villa' : 'house'; w = type === 'villa' ? 13 + dr() * 3 : 8 + dr() * 3; d = type === 'villa' ? 11 + dr() * 2 : 8 + dr() * 2; h = type === 'villa' ? 7 + dr() * 1.5 : 5.2 + dr() * 2; }
          else { type = dr() < 0.5 ? 'villa' : 'house'; w = 9 + dr() * 6; d = 8 + dr() * 3; h = 5.5 + dr() * 2.5; }
          const setb = st.hw + 3.5 + (type === 'shop' || type === 'apt' ? 0.4 : (st.kind === 'alley' ? 0.8 : 1.5 + dr() * 4)), off = setb + d / 2, cx = p.x + nx * off, cz = p.z + nz * off, a = Math.atan2(-p.tz, p.tx) + (side < 0 ? 0 : 0);
          const cor = obbCorners(cx, cz, w, d, a); let ok = Math.hypot(cx - T.x, cz - T.z) < TOWN.flat - 14;
          if (ok) for (const [x, z] of cor.concat(cor.map((q, i) => [(q[0] + cor[(i + 1) % 4][0]) / 2, (q[1] + cor[(i + 1) % 4][1]) / 2]), [[cx, cz]])) if (streetClear(x, z, -1) < 2.4 + (st.kind === 'alley' ? -0.8 : 0)) { ok = false; break; }
          if (ok) for (const o of SP) if (obbOverlap(cor, o, 0)) { ok = false; break; }
          if (ok) for (const o of VLOTS) if (obbOverlap(cor, obbCorners(o.cx, o.cz, o.w, o.d, o.a), type === 'shop' ? 0.1 : 1.2)) { ok = false; break; }
          if (ok) { VLOTS.push({ cx, cz, w, d, a, type, fz: side > 0 ? -1 : 1, h }); k += Math.ceil((w + (type === 'shop' ? 0.2 : 1 + dr() * 3)) / 2); } else k += 2;
        }
      }
    }
  }
  const PAL = { stucco: [0xe8d9b5, 0xd9c7a0, 0xe9b8a0, 0xb8d0c8, 0xf0e6d2, 0xd8a07a, 0x9fb8d0, 0xe6c8c0], brick: [0xb5654a, 0xa6583e, 0x93513c, 0xc27a5c], concrete: [0xcfcfc8, 0xc4c8cc, 0xd8d4c8] };
  function withXF(cx, cz, a, dy, fn) { const prev = XF; XF = { cx, cz, c: Math.cos(a), s: Math.sin(a), dy }; try { fn(); } finally { XF = prev; } }
  // feux tricolores animés de la place
  const VTL = { mats: null, heads: 0 };
  function addVTL(x, z, tx, tz, grp) {
    if (!VTL.mats) { VTL.mats = {}; for (const g of ['A', 'B']) for (const c of ['r', 'y', 'g']) { VTL.mats[g + c] = new THREE.MeshBasicMaterial({ color: 0x331111 }); disposables.push(VTL.mats[g + c]); } VTL.geo = new THREE.SphereGeometry(0.13, 8, 6); disposables.push(VTL.geo); VTL.t = 0; }
    const y = TOWN.h;
    withXF(x, z, 0, 0, () => { plainB.cyl(x, 0.18 + y - 0.18, z, 0.1, 0.1, 0.07, 0.07, 3.6, 8, 0x3b3f45); plainB.box(x + tx * 0.2, y + 3.9, z + tz * 0.2, 0.42, 1.2, 0.42, 0x1b1d20); addRect(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 4); });
    [['r', 4.35], ['y', 3.9], ['g', 3.45]].forEach(([c, hh]) => { const m = new THREE.Mesh(VTL.geo, VTL.mats[grp + c]); m.position.set(x + tx * 0.45, y + hh, z + tz * 0.45); scene.add(m); disposables.push(); });
    VTL.heads++;
  }
  function updateVTL(dt) {
    if (!VTL.mats) return; VTL.t = (VTL.t + dt) % 14;
    const t = VTL.t, A = t < 6 ? 'g' : t < 7 ? 'y' : 'r', B = t < 7 ? 'r' : t < 13 ? 'g' : 'y', col = { r: [0xff2a2a, 0x331111], y: [0xffc020, 0x332a10], g: [0x30ff60, 0x103318] };
    for (const [grp, st] of [['A', A], ['B', B]]) for (const c of ['r', 'y', 'g']) VTL.mats[grp + c].color.setHex(col[c][c === st ? 0 : 1]);
  }
  function addStopSign(x, z, tx, tz) {
    const y = TOWN.h; withXF(x, z, 0, 0, () => { plainB.cyl(x, y - 0.18 + 0.18, z, 0.04, 0.04, 0.04, 0.04, 2.3, 6, 0x6a6f76); plainB.cyl(x + tx * 0.06, y + 2.1, z + tz * 0.06, 0.38, 0.38, 0.38, 0.38, 0.04, 8, 0xc0281f); addRect(x - 0.15, x + 0.15, z - 0.15, z + 0.15, 2.5); });
  }
  function buildVillageLot(L) {
    const y = TOWN.h, hw = L.w / 2, hd = L.d / 2, pal = L.type === 'apt' ? PAL.concrete : (dr() < 0.3 ? PAL.brick : PAL.stucco), col = pal[(dr() * pal.length) | 0];
    withXF(L.cx, L.cz, L.a, y - 0.18, () => {
      const x0 = L.cx - hw, x1 = L.cx + hw, z0 = L.cz - hd, z1 = L.cz + hd, fz = L.fz;
      if (L.type === 'super') return;
      if (L.type === 'gas') {
        addBuilding(x0 + 2, x0 + 9, z0 + 1, z0 + 7, 3.4, 'concrete', 0xd8d4c8, { noShop: true, noDetail: true });
        plainB.box(L.cx + 2, 5.4, L.cz + 3, 16, 0.5, 10, 0xd0302a); plainB.box(L.cx + 2, 5.0, L.cz + 3, 16, 0.12, 10, 0xf2f2f2);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) plainB.box(L.cx + 2 + sx * 7, 2.8, L.cz + 3 + sz * 4, 0.35, 5.2, 0.35, 0xd8d8d8);
        for (const sx of [-4, 4]) { plainB.box(L.cx + 2 + sx, 1.0, L.cz + 3, 0.7, 1.7, 0.45, 0xd0302a); plainB.box(L.cx + 2 + sx, 1.4, L.cz + 3.24, 0.4, 0.5, 0.05, 0x2a2d33); addRect(L.cx + 1.6 + sx, L.cx + 2.4 + sx, L.cz + 2.7, L.cz + 3.3, 1.8); }
        lampB.box(L.cx + 2, 5.15, L.cz + 3, 6, 0.1, 0.4, 0xfff1c8);
        return;
      }
      if (L.type === 'church') {
        addBuilding(x0, x1, z0 + 8, z1, 11, 'stucco', 0xe9e2d0, { noShop: true, roof: 'gable', noDetail: true });
        addBuilding(x0 + 4, x0 + 12, z0, z0 + 9, 24, 'stucco', 0xe9e2d0, { noShop: true, noDetail: true, noTier: true });
        plainB.box(x0 + 8, 26.5, z0 + 4.5, 0.4, 3, 0.4, 0xd4af37); plainB.box(x0 + 8, 27.2, z0 + 4.5, 2, 0.4, 0.4, 0xd4af37);
        return;
      }
      if (L.type === 'hall') {
        addBuilding(x0, x1, z0, z1, 11, 'brick', 0xd6c7a8, { noShop: true, noDetail: true });
        plainB.box(L.cx, 14.5, L.cz, 5, 5, 5, 0xe4dccb); plainB.cyl(L.cx, 17, L.cz, 3, 3, 0.1, 0.1, 3, 8, 0x4a6a58);
        plainB.box(L.cx, 15.2, L.cz + hd * fz + 2.6 * fz, 3, 3, 0.25, 0xf2f2e8); lampB.box(L.cx, 15.2, L.cz + 2.7, 2, 2, 0.1, 0xfff1c8);
        for (let k = -2; k <= 2; k++) plainB.box(L.cx + k * 3.2, 3.8, z1 + 0.9, 0.9, 7.6, 0.9, 0xe9e5da);
        return;
      }
      const style = L.type === 'apt' ? 'concrete' : (pal === PAL.brick ? 'brick' : 'stucco');
      addBuilding(x0, x1, z0, z1, L.h, style, col, { noShop: L.type !== 'shop', roof: (L.type === 'house' || L.type === 'villa' || L.type === 'shed') ? 'gable' : undefined, noDetail: true, noTier: true });
      const fzz = fz > 0 ? z1 : z0;
      if (L.type === 'shop') {   // auvent + enseigne
        const ac = [0xc0392b, 0x2e6fd0, 0x2f7a4a, 0xe67e22, 0x8e44ad][(dr() * 5) | 0];
        plainB.box(L.cx, y + 3.6 - 0.18 + 0.18 - y + y, fzz + fz * 1.3, L.w * 0.9, 0.18, 2.6, ac);
        lampB.box(L.cx, 3.0, fzz + fz * 0.08, L.w * 0.55, 0.5, 0.06, 0xfff1c8);
      } else if (L.type === 'house' || L.type === 'villa') {
        plainB.box(L.cx + L.w * 0.25 * (dr() < 0.5 ? 1 : -1), 0.5, fzz + fz * 1.2, 2.6, 0.2, 2.2, 0xcfc8b8);                 // perron
        plainB.box(L.cx + 1.5, 1.45, fzz + fz * 0.05, 0.9, 1.7, 0.08, [0x6a3b22, 0x2c4a6e, 0x2f5a40, 0xa03a2a][(dr() * 4) | 0]);   // porte
        plainB.box(L.cx - hw * 0.5, L.h + 1.2, L.cz - hd * 0.3, 0.9, 2.4, 0.9, 0x8a5a3a);                                          // cheminée
        for (let k = -1; k <= 1; k += 2) plainB.box(L.cx + k * (hw * 0.7), 0.5, fzz + fz * 4.2, 0.1, 1, 0.1, 0xf2f2f2);
        plainB.box(L.cx, 0.45, fzz + fz * 4.2, L.w * 1.0, 0.07, 0.07, 0xf2f2f2); plainB.box(L.cx, 0.2, fzz + fz * 4.2, L.w, 0.35, 0.05, 0x8fb46a);
        if (L.type === 'villa') { plainB.box(L.cx, 0.1, L.cz - hd - 5.5, 6, 0.12, 4, 0x38a3d8); plainB.box(L.cx, 0.07, L.cz - hd - 5.5, 6.6, 0.1, 4.6, 0xe6e2d6); }
        addTree(L.cx + hw + 2.5, L.cz - hd * 0.5, 0.8 + dr() * 0.4);
      }
    });
  }
  function buildVillage() {
    const s0 = seed; villageLayout();
    const wh = hex2rgb(0xf2f2f2), ye = hex2rgb(0xe8c200), T = TOWN;
    // routes, trottoirs, marquages
    VST.forEach((st, si) => {
      ribbonT(roadB, st.pts, st.hw, 0.1, WHITE, 8);
      mapShapes.push({ line: st.pts, w: st.hw * 1.6, c: st.kind === 'alley' ? '#7e8086' : '#9a968e' });
      if (st.kind === 'main') { ribbonT(markB, offsetLine(st.pts, 0.2, false), 0.06, 0.14, ye, 0); ribbonT(markB, offsetLine(st.pts, -0.2, false), 0.06, 0.14, ye, 0); }
      else if (st.kind === 'res' || st.kind === 'ring') ribbonT(markB, st.pts, 0.08, 0.14, wh, 0, [3, 2]);
      if (st.kind !== 'alley') { ribbonT(markB, offsetLine(st.pts, st.hw - 0.5, false), 0.07, 0.14, wh, 0); ribbonT(markB, offsetLine(st.pts, -(st.hw - 0.5), false), 0.07, 0.14, wh, 0); }
      for (const side of [1, -1]) {   // trottoirs, interrompus aux carrefours
        const off = offsetLine(st.pts, side * (st.hw + 1.75), false); let run = [];
        const flush = () => { if (run.length > 1) ribbonT(walkB, run, 1.75, 0.2, WHITE, 4); run = []; };
        off.forEach((p, i) => { if (streetClear(p[0], p[1], si) > 0.6 || st.kind === 'ring') run.push(p); else flush(); }); flush();
      }
    });
    // place pavée, fontaine
    plainB.cyl(T.x, T.h - 0.1, T.z, 24, 24, 24, 24, 0.24, 28, 0xb9ae9a);
    plainB.cyl(T.x, T.h + 0.14, T.z, 6.5, 6.5, 6.5, 6.5, 0.7, 20, 0xcfc8b8); plainB.cyl(T.x, T.h + 0.5, T.z, 5.7, 5.7, 5.7, 5.7, 0.3, 20, 0x3a95c8);
    plainB.cyl(T.x, T.h + 0.5, T.z, 0.5, 0.5, 0.35, 0.35, 2.4, 10, 0xcfc8b8); plainB.sphere(T.x, T.h + 3.1, T.z, 1.1, 0.5, 1.1, 0x3a95c8, 10, 5); addRect(T.x - 6.6, T.x + 6.6, T.z - 6.6, T.z + 6.6, 1);
    withXF(T.x, T.z, 0, T.h - 0.18, () => {
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; plainB.box(T.x + Math.cos(a) * 15, 0.55, T.z + Math.sin(a) * 15, 2.2, 0.12, 0.6, 0x8b5a2b); plainB.box(T.x + Math.cos(a) * 15, 0.3, T.z + Math.sin(a) * 15, 2.0, 0.4, 0.5, 0x4a3a2a); addRect(T.x + Math.cos(a) * 15 - 1.1, T.x + Math.cos(a) * 15 + 1.1, T.z + Math.sin(a) * 15 - 0.4, T.z + Math.sin(a) * 15 + 0.4, 0.9); }
      for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.8, x = T.x + Math.cos(a) * 19, z = T.z + Math.sin(a) * 19; plainB.box(x, 1.3, z, 3.2, 0.1, 2.2, [0xc0392b, 0x2e6fd0, 0xf1c40f, 0x2f7a4a][k]); for (const sx of [-1, 1]) plainB.box(x + sx * 1.4, 0.7, z + 0.9, 0.08, 1.4, 0.08, 0x5a4a3a); plainB.box(x, 0.55, z, 2.6, 0.5, 1.6, 0xa88a5a); addRect(x - 1.6, x + 1.6, z - 1.1, z + 1.1, 1.4); }
    });
    // feux tricolores aux entrées de la place + passages piétons + lignes d'arrêt
    const entries = [['N', T.x, T.z - 28, 0, -1, 'A'], ['W', T.x - 28, T.z, -1, 0, 'B'], ['E', T.x + 28, T.z, 1, 0, 'B'], ['S', T.x + 14, T.z + 24.2, 0.5, 0.87, 'A']];
    for (const [nm, ex, ez, dx, dz, grp] of entries) {
      const px = ex + dx * 13, pz = ez + dz * 13, nx = -dz, nz = dx;
      addVTL(px + nx * 7.2, pz + nz * 7.2, -dx, -dz, grp);
      ribbonT(markB, [[px + nx * -5, pz + nz * -5], [px + nx * 5, pz + nz * 5]], 0.3, 0.14, wh, 0);                 // ligne d'arrêt
      for (let k = -4; k <= 4; k += 1.6) ribbonT(markB, [[px + dx * 2.2 + nx * k, pz + dz * 2.2 + nz * k], [px + dx * 5.6 + nx * k, pz + dz * 5.6 + nz * k]], 0.45, 0.14, wh, 0);   // passage piéton
    }
    // panneaux stop + lampadaires
    for (let si = 1; si < VST.length; si++) {
      const st = VST[si], P = st.pts, a = P[0], b = P[1], tx = (b[0] - a[0]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1), tz = (b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
      if (si > 3 || st.kind === 'res') { const e = P[P.length - 1], p = P[P.length - 2], l = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1; addStopSign(a[0] + tx * 6 - tz * (st.hw + 1.2), a[1] + tz * 6 + tx * (st.hw + 1.2), tz, -tx); if (st.kind !== 'alley') { ribbonT(markB, [[a[0] + tx * 6 - tz * st.hw, a[1] + tz * 6 + tx * st.hw], [a[0] + tx * 6, a[1] + tz * 6]], 0.3, 0.14, wh, 0); } }
      if (st.kind === 'alley') continue;
      const sm = sampleAlong(P, 30); sm.forEach((p, i) => { if (i < 1) return; const sg = i % 2 ? 1 : -1, nx = -p.tz * sg, nz = p.tx * sg; if (streetClear(p.x + nx * (st.hw + 1), p.z + nz * (st.hw + 1), si) < 4) return; withXF(0, 0, 0, T.h - 0.18, () => addLamp(p.x + nx * (st.hw + 1.2), p.z + nz * (st.hw + 1.2), -nx, -nz)); });
    }
    VLOTS.forEach(buildVillageLot);
    for (const L of VLOTS) { if (L.type === 'super') continue; const c = obbCorners(L.cx, L.cz, L.w, L.d, L.a); mapShapes.push({ poly: c, c: L.type === 'shop' || L.type === 'apt' ? '#7c7f88' : '#8a7f70' }); }
    mapShapes.push({ poly: [[SUPER.x0, SUPER.z0], [SUPER.x1, SUPER.z0], [SUPER.x1, SUPER.z1], [SUPER.x0, SUPER.z1]], c: '#d0483a' });
    seed = s0;
  }
  // ---------- SUPERMARCHÉ « SUPER SOLEIL » (intérieur complet : rayons, produits, caisses, congélateurs) ----------
  const SMR = { roof: null };
  function buildSupermarket() {
    const W = SUPER, y0 = TOWN.h + 0.1, cx = (W.x0 + W.x1) / 2, H = 6.2, roofB = new Batch();
    const prodCols = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0xe67e22, 0x9b59b6, 0xf2f2f2, 0xd35400, 0x16a085, 0xfdcb6e, 0xff6b81, 0x6c5ce7];
    withXF(0, 0, 0, y0, () => {
      for (let x = W.x0; x < W.x1; x += 4) for (let z = W.z0; z < W.z1; z += 4) plainB.flat(x + 2, 0.02, z + 2, 4, 4, (((x - W.x0) / 4 + (z - W.z0) / 4) | 0) % 2 ? 0xe9e6dc : 0xc9ccd1);
      const wc = 0xe9e5da, tt = 0.4;
      // façade nord : soubassement, bandeau vitré ouvert (montants), linteau, entrée
      for (const [xa, xb] of [[W.x0, cx - 2.2], [cx + 2.2, W.x1]]) {
        const mx = (xa + xb) / 2, len = xb - xa;
        plainB.box(mx, 0.55, W.z0, len, 1.1, tt, wc); plainB.box(mx, (3.4 + H) / 2, W.z0, len, H - 3.4, tt, wc); plainB.box(mx, H - 0.5, W.z0 - 0.1, len, 0.9, 0.2, 0xd0483a);
        for (let x = xa; x <= xb + 0.01; x += 3.6) plainB.box(x, 2.25, W.z0, 0.16, 2.3, 0.2, 0x555a62);
        addRect(xa, xb, W.z0 - 0.2, W.z0 + 0.2, 1.1);
      }
      plainB.box(cx, (3.4 + H) / 2, W.z0, 4.4, H - 3.4, tt, wc);
      for (const sx of [-2.3, 2.3]) plainB.box(cx + sx, 1.8, W.z0, 0.2, 3.6, 0.3, 0x555a62);
      // autres murs
      plainB.box(W.x0, H / 2, (W.z0 + W.z1) / 2, tt, H, W.z1 - W.z0, wc); addRect(W.x0 - 0.2, W.x0 + 0.2, W.z0, W.z1, H);
      plainB.box(W.x1, H / 2, (W.z0 + W.z1) / 2, tt, H, W.z1 - W.z0, wc); addRect(W.x1 - 0.2, W.x1 + 0.2, W.z0, W.z1, H);
      plainB.box(cx, H / 2, W.z1, W.x1 - W.x0, H, tt, wc); addRect(W.x0, W.x1, W.z1 - 0.2, W.z1 + 0.2, H);
      // toit amovible (masqué quand on entre)
      roofB.box(cx, H + 0.2, (W.z0 + W.z1) / 2, W.x1 - W.x0 + 0.6, 0.4, W.z1 - W.z0 + 0.6, 0xb8b4aa);
      roofB.box(cx, H + 0.55, W.z0 - 0.2, W.x1 - W.x0 + 0.6, 0.5, 0.3, 0xd0483a);
      // éclairage plafond
      for (let x = W.x0 + 4; x < W.x1; x += 6) for (let z = W.z0 + 5; z < W.z1; z += 6) { lampB.box(x, H - 0.1, z, 2.6, 0.08, 0.5, 0xfff6e0); }
      for (let x = W.x0 + 8; x < W.x1; x += 12) for (let z = W.z0 + 5; z < W.z1; z += 12) glowPts.push([x, y0 + H - 0.5, z, 0]);
      // rayons : 3 gondoles à produits
      const rows = [352, 357.5, 363], xs = [W.x0 + 5, W.x1 - 5], names = ['FRUITS & LÉGUMES', 'ÉPICERIE', 'BOISSONS'];
      rows.forEach((rz, ri) => {
        const len = xs[1] - xs[0], mx = (xs[0] + xs[1]) / 2;
        plainB.box(mx, 0.15, rz, len, 0.3, 1.0, 0x3a3d44); plainB.box(mx, 2.15, rz, len, 0.25, 1.0, [0x2f7a4a, 0xc0392b, 0x2e6fd0][ri]);
        for (let x = xs[0]; x <= xs[1] + 0.01; x += 6) plainB.box(x, 1.1, rz, 0.08, 2.0, 1.0, 0x6a6f76);
        for (const sd of [-1, 1]) for (let lv = 0; lv < 4; lv++) {
          const sy = 0.35 + lv * 0.5; plainB.box(mx, sy, rz + sd * 0.27, len, 0.04, 0.46, 0xaab0b8);
          for (let x = xs[0] + 0.3; x < xs[1] - 0.2; x += 0.42) {
            const col = prodCols[(dr() * prodCols.length) | 0], hh = 0.18 + dr() * 0.22;
            if (dr() < 0.2) plainB.cyl(x, sy + 0.02, rz + sd * 0.27, 0.07, 0.07, 0.07, 0.07, hh, 6, col, false);
            else plainB.box(x, sy + 0.02 + hh / 2, rz + sd * 0.27, 0.16 + dr() * 0.16, hh, 0.2 + dr() * 0.08, col);
          }
        }
        addRect(xs[0], xs[1], rz - 0.55, rz + 0.55, 2.3);
        addLabel(mx, y0 + 3.4, rz, names[ri], '#ffffff', 14);
      });
      // fruits & légumes (cagettes) contre le mur ouest
      for (let k = 0; k < 6; k++) { const bx = W.x0 + 2.2, bz = W.z0 + 9 + k * 2.2; plainB.box(bx, 0.35, bz, 1.4, 0.7, 1.8, 0x9a7a4a); for (let m = 0; m < 10; m++) plainB.sphere(bx + (dr() - 0.5) * 1.0, 0.78, bz + (dr() - 0.5) * 1.5, 0.1, 0.1, 0.1, [0xd63031, 0xe67e22, 0x2ecc71, 0xf1c40f][k % 4], 5, 4); addRect(bx - 0.8, bx + 0.8, bz - 1, bz + 1, 0.8); }
      // congélateurs (mur sud)
      for (let x = W.x0 + 3; x < W.x1 - 6; x += 7) { plainB.box(x + 3, 1.0, W.z1 - 1.0, 6.6, 2.0, 1.4, 0xe8eef2); plainB.box(x + 3, 1.1, W.z1 - 1.72, 6.2, 1.5, 0.05, 0x2a4a60); for (let m = 0; m < 10; m++) plainB.box(x + 0.7 + m * 0.6, 0.9 + (m % 3) * 0.4, W.z1 - 1.68, 0.4, 0.3, 0.06, prodCols[(m * 5 + x) % prodCols.length | 0]); addRect(x, x + 6.6, W.z1 - 1.7, W.z1, 2); }
      // caisses
      for (const [ax, bx] of [[W.x0 + 4, W.x0 + 11], [W.x1 - 11, W.x1 - 4]]) {
        const mx = (ax + bx) / 2;
        plainB.box(mx, 0.5, 346.1, bx - ax, 1.0, 1.2, 0x8a8f96); plainB.box(mx, 1.03, 346.1, bx - ax, 0.06, 1.25, 0x3a3d44); plainB.box(mx - 1.2, 1.1, 345.7, 3.2, 0.06, 0.55, 0x15161a);
        plainB.box(mx + 2.5, 1.2, 346.5, 0.55, 0.35, 0.45, 0x2a2d33); plainB.box(mx + 2.5, 1.5, 346.4, 0.4, 0.3, 0.05, 0x7fd4ff);
        for (let k = 0; k < 4; k++) plainB.box(mx + 1.4 + k * 0.02, 1.15 + k * 0.1, 346.8, 0.5, 0.1, 0.35, 0xd0483a);
        lampB.box(mx, 3.2, 346.1, 1.2, 0.5, 0.1, 0x7fff9a); addRect(ax, bx, 345.4, 346.8, 1.2);
      }
      for (let k = 0; k < 3; k++) { plainB.box(W.x0 + 18 + k * 1.1, 0.5, 343.2, 0.7, 0.9, 1.0, 0x9aa0a8); addRect(W.x0 + 17.6 + k * 1.1, W.x0 + 18.4 + k * 1.1, 342.7, 343.7, 0.9); }
    });
    SMR.roof = roofB.mesh(plainMat, true, true); scene.add(SMR.roof);
    addLabel(cx, y0 + 8.4, W.z0 - 0.6, 'SUPER SOLEIL', '#ffd23f', 24);
    // parking devant : bitume + places
    ribbonT(roadB, [[W.x0 - 6, 334.2], [W.x1 + 6, 334.2]], 3.4, 0.1, WHITE, 8);
  }
  buildOuterWorld();
  buildIsland(); buildVillage(); buildSupermarket();

  // ---------- Terrain, mer, plage, collines ----------
  // Sol insulaire à côte irrégulière : fini le grand carré d'herbe qui coupe la mer.
  const groundMap = grassTex(); groundMap.wrapS = groundMap.wrapT = THREE.RepeatWrapping;
  groundMap.repeat.set(1, 1);
  function radialIslandGeometry(innerT, outerT, rings, segments, y) {
    const g = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const t = innerT + (outerT - innerT) * (r / rings);
      for (let j = 0; j <= segments; j++) {
        const a = j / segments * TAU, rr = coastRadius(a) * t;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        pos.push(x, y, z); uv.push(x / 8, z / 8);
      }
    }
    for (let r = 0; r < rings; r++) for (let j = 0; j < segments; j++) {
      const a = r * (segments + 1) + j, b = a + segments + 1;
      idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const ground = new THREE.Mesh(radialIslandGeometry(0, 0.956, 32, 240, 0.005), new THREE.MeshStandardMaterial({ map: groundMap, roughness: 1 }));
  const coastSandMat = new THREE.MeshStandardMaterial({ color: lin(0xd8c49a), roughness: 1 });
  const coastSand = new THREE.Mesh(radialIslandGeometry(0.94, 1.0, 9, 240, 0.012), coastSandMat);
  const seaMat = new THREE.MeshStandardMaterial({ color: lin(0x1d6a96), roughness: 0.15, metalness: 0.3 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), seaMat);
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8;
  if (useRealShadows) { ground.receiveShadow = true; coastSand.receiveShadow = true; }
  disposables.push(ground.geometry, ground.material, coastSand.geometry, coastSand.material, sea.geometry, seaMat, groundMap); envMats.push(seaMat);
  scene.add(ground); scene.add(coastSand); scene.add(sea);
  const coastOutline = [];
  for (let i = 0; i < 180; i++) { const a = i / 180 * TAU, rr = coastRadius(a); coastOutline.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
  mapShapes.push({ poly: coastOutline, c: '#5d9860' });
  const hillB = new Batch();
  for (const lay of [[LIM * 1.42 + 220, 1.6, 0.0], [LIM * 1.42 + 320, 2.4, 2.0]]) {
    const segs = 160, V = [], T = [], r0 = lay[0];
    for (let i = 0; i < segs; i++) {
      const a = i / segs * TAU, hh = Math.max(30, (80 + 42 * Math.sin(3 * a + lay[2]) + 26 * Math.sin(7 * a + 1 + lay[2]) + 14 * Math.sin(13 * a + 2) + 8 * Math.sin(29 * a)) * lay[1]);
      V.push([Math.cos(a) * r0, -10, Math.sin(a) * r0], [Math.cos(a) * (r0 - hh * 0.9), hh, Math.sin(a) * (r0 - hh * 0.9)]);
    }
    for (let i = 0; i < segs; i++) { const j = (i + 1) % segs; T.push([i * 2, j * 2, j * 2 + 1], [i * 2, j * 2 + 1, i * 2 + 1]); }
    hillB.emit(V, T, 0x3d5a3c, c => [-c[0], 30, -c[2]], v => (v[1] > 60 ? hex2rgb(0x587a52) : hex2rgb(0x34502f)));
  }
  const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  disposables.push(hillMat);
  scene.add(hillB.mesh(hillMat, false, false));

  // Biome montagne : relief maillé, route sinueuse, pins, rochers et belvédère.
  {
    const x0 = -1000, x1 = -320, z0 = -1000, z1 = -245, nx = 96, nz = 104;
    const V = [], C = [], UV = [], I = [], H = [];
    for (let iz = 0; iz <= nz; iz++) for (let ix = 0; ix <= nx; ix++) {
      const x = lerp(x0, x1, ix / nx), z = lerp(z0, z1, iz / nz), y = mountainHeight(x, z);
      V.push(x, y, z); H.push(y); UV.push(x / 24, z / 24);
      const rock = smooth01((y - 55) / 75), grass = [0.20, 0.34, 0.17], stone = [0.39, 0.41, 0.40];
      C.push(lerp(grass[0], stone[0], rock), lerp(grass[1], stone[1], rock), lerp(grass[2], stone[2], rock));
    }
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const a = iz * (nx + 1) + ix, b = a + nx + 1;
      // Ne pas dessiner le rectangle plat autour du relief : le gazon de l'île
      // reste visible sous le bord naturel de la montagne.
      const hmax = Math.max(H[a], H[a + 1], H[b], H[b + 1]);
      if (hmax < 1.15) continue;
      I.push(a, b, b + 1, a, b + 1, a + 1);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    mg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    mg.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    mg.setIndex(I); mg.computeVertexNormals();
    const mm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, flatShading: false });
    const mountain = new THREE.Mesh(mg, mm); mountain.receiveShadow = !!useRealShadows; mountain.castShadow = !!useRealShadows;
    scene.add(mountain); disposables.push(mg, mm);

    const addMountainRoad = (pts, halfWidth, color) => {
      const B = new Batch();
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
        const nxr = -dz / L, nzr = dx / L;
        const p0 = [a[0] + nxr * halfWidth, mountainHeight(a[0] + nxr * halfWidth, a[1] + nzr * halfWidth) + 0.28, a[1] + nzr * halfWidth];
        const p1 = [a[0] - nxr * halfWidth, mountainHeight(a[0] - nxr * halfWidth, a[1] - nzr * halfWidth) + 0.28, a[1] - nzr * halfWidth];
        const p2 = [b[0] - nxr * halfWidth, mountainHeight(b[0] - nxr * halfWidth, b[1] - nzr * halfWidth) + 0.28, b[1] - nzr * halfWidth];
        const p3 = [b[0] + nxr * halfWidth, mountainHeight(b[0] + nxr * halfWidth, b[1] + nzr * halfWidth) + 0.28, b[1] + nzr * halfWidth];
        const u0 = k * L / 8, u1 = u0 + L / 8;
        B.quad([p0, p1, p2, p3], [0, 1, 0], hex2rgb(color), [[0, u0], [1, u0], [1, u1], [0, u1]]);
      }
      const mesh = B.mesh(roadMat, false, true); mesh.receiveShadow = !!useRealShadows; scene.add(mesh);
    };
    const road = [];
    for (let k = 0; k <= 64; k++) {
      const t = k / 64;
      road.push([-485 - 205 * t + 22 * Math.sin(t * Math.PI * 3), -468 - 192 * t + 40 * Math.sin(t * Math.PI * 2)]);
    }
    addMountainRoad(road, 4.1, 0x777a78);
    const loopRoad = [];
    for (let k = 0; k <= 88; k++) {
      const a = k / 88 * TAU, rr = 118 + 10 * Math.sin(3 * a + 0.5);
      loopRoad.push([-665 + Math.cos(a) * rr, -625 + Math.sin(a) * rr * 0.92]);
    }
    addMountainRoad(loopRoad, 3.2, 0x777a78);
    mapShapes.push({ line: road, w: 8, c: '#777a78' }, { line: loopRoad, w: 6, c: '#777a78' });
    const mountainPoly = [];
    for (let k = 0; k < 48; k++) { const a = k / 48 * TAU; mountainPoly.push([-665 + Math.cos(a) * 320, -625 + Math.sin(a) * 345]); }
    mapShapes.push({ poly: mountainPoly, c: '#657b68' });

    const trunkMat = new THREE.MeshStandardMaterial({ color: lin(0x5a402a), roughness: 1 });
    const pineMats = [0x294a32, 0x315b38, 0x3c6740].map(c => new THREE.MeshStandardMaterial({ color: lin(c), roughness: 1 }));
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 2.0, 7);
    const pineGeo = [new THREE.ConeGeometry(1.45, 3.1, 8), new THREE.ConeGeometry(1.12, 2.7, 8), new THREE.ConeGeometry(0.78, 2.2, 8)];
    const pineGroup = new THREE.Group(); scene.add(pineGroup);
    for (let k = 0; k < 82; k++) {
      const a = wr() * TAU, rr = 165 + wr() * 150, x = -665 + Math.cos(a) * rr, z = -625 + Math.sin(a) * rr * 1.05;
      if (mountainHeight(x, z) < 8) continue;
      const sc = 0.72 + wr() * 0.65, y = mountainHeight(x, z);
      const tree = new THREE.Group(); tree.position.set(x, y, z); tree.scale.setScalar(sc); tree.rotation.y = wr() * TAU;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat); trunk.position.y = 1.0; trunk.castShadow = !!useRealShadows; tree.add(trunk);
      for (let j = 0; j < 3; j++) { const crown = new THREE.Mesh(pineGeo[j], pineMats[(k + j) % pineMats.length]); crown.position.y = 1.55 + j * 1.1; crown.castShadow = !!useRealShadows; crown.receiveShadow = !!useRealShadows; tree.add(crown); }
      pineGroup.add(tree);
      addRect(x - 0.42 * sc, x + 0.42 * sc, z - 0.42 * sc, z + 0.42 * sc, y + 7.0 * sc);
    }
    const rockMat = new THREE.MeshStandardMaterial({ color: lin(0x777a76), roughness: 1 });
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    for (let k = 0; k < 42; k++) {
      const a = wr() * TAU, rr = 90 + wr() * 235, x = -665 + Math.cos(a) * rr, z = -625 + Math.sin(a) * rr;
      const y = mountainHeight(x, z); if (y < 12) continue;
      const rock = new THREE.Mesh(rockGeo, rockMat); rock.position.set(x, y + 0.7, z); rock.scale.set(1.2 + wr() * 2.8, 0.8 + wr() * 2.2, 1.1 + wr() * 2.4); rock.rotation.set(wr(), wr() * TAU, wr());
      rock.castShadow = !!useRealShadows; rock.receiveShadow = !!useRealShadows; scene.add(rock);
      addRect(x - 1.4, x + 1.4, z - 1.4, z + 1.4, y + 3.5);
    }
    // Belvédère accessible au sommet, avec plateforme, garde-corps et bancs.
    const lx = -665, lz = -625, ly = mountainHeight(lx, lz) + 2.2;
    const deckMat = new THREE.MeshStandardMaterial({ color: lin(0x80664c), roughness: 0.86 });
    const railMat = new THREE.MeshStandardMaterial({ color: lin(0x50565a), metalness: 0.55, roughness: 0.4 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(15, 0.45, 12), deckMat); deck.position.set(lx, ly, lz); deck.castShadow = !!useRealShadows; deck.receiveShadow = !!useRealShadows; scene.add(deck);
    addRect(lx - 7.5, lx + 7.5, lz - 6, lz + 6, ly + 1.35);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.16), railMat); post.position.set(lx + sx * 7.1, ly + 0.8, lz + sz * 5.6); scene.add(post); }
    for (const sz of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.12, 0.12), railMat); rail.position.set(lx, ly + 1.35, lz + sz * 5.6); scene.add(rail); }
    for (const sx of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 11.2), railMat); rail.position.set(lx + sx * 7.1, ly + 1.35, lz); scene.add(rail); }
    disposables.push(trunkMat, ...pineMats, trunkGeo, ...pineGeo, rockMat, rockGeo, deckMat, railMat);
  }

  const addTiled = (b, mat, cast, recv) => { if (b.p.length) for (const m of b.tiles(mat, cast, recv, 150)) scene.add(m); };
  for (const k in facade) addTiled(facade[k].b, facade[k].mat, true, true);
  addTiled(shopB, shopMat, true, true); addTiled(plainB, plainMat, true, true);
  addTiled(walkB, walkMat, false, true); addTiled(roadB, roadMat, false, true);
  addTiled(markB, markMat, false, true); addTiled(grassB, grassMat, false, true);
  addTiled(lampB, lampMat, false, false); addTiled(leafB, leafMat, true, false);
  addTiled(canopyB, canopyMat, true, true);
  const glowArr = []; for (const p of glowPts) glowArr.push(p[0], p[1], p[2]);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowArr, 3));
  const glowMat = new THREE.PointsMaterial({ map: glowTex(), size: 4.5, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: lin(0xffd9a0), opacity: 0 });
  scene.add(new THREE.Points(glowGeo, glowMat));
  disposables.push(glowGeo, glowMat);

  // ---------- Collisions statiques ----------
  function pushCircle(x, z, r) {
    let ox = 0, oz = 0, hit = false;
    for (const q of rectsAt(x, z)) {
      let lx = x, lz = z; const A = q.a;
      if (A) { const ex = x - A.cx, ez = z - A.cz; lx = A.cx + ex * A.c - ez * A.s; lz = A.cz + ex * A.s + ez * A.c; }
      const px = clamp(lx, q.x0, q.x1), pz = clamp(lz, q.z0, q.z1);
      const dx = lx - px, dz = lz - pz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        let qx = 0, qz = 0;
        if (d2 > 1e-6) { const d = Math.sqrt(d2), pen = r - d; qx = dx / d * pen; qz = dz / d * pen; }
        else {
          const l = lx - q.x0, rr = q.x1 - lx, t = lz - q.z0, b = q.z1 - lz, m = Math.min(l, rr, t, b);
          if (m === l) qx = -(l + r); else if (m === rr) qx = rr + r; else if (m === t) qz = -(t + r); else qz = b + r;
        }
        if (A) { ox += qx * A.c + qz * A.s; oz += -qx * A.s + qz * A.c; } else { ox += qx; oz += qz; }
        hit = true;
      }
    }
    return hit ? [ox, oz] : null;
  }
  const _tq = new THREE.Quaternion(), _tUp = new THREE.Vector3(0, 1, 0), _tN = new THREE.Vector3();
  function groundY(x, z) { const b = blockAt(x, z); return b ? 0.18 : mountainHeight(x, z); }
  function camBlocked(x, y, z) {
    for (const q of rectsAt(x, z)) {
      let lx = x, lz = z; if (q.a) { const ex = x - q.a.cx, ez = z - q.a.cz; lx = q.a.cx + ex * q.a.c - ez * q.a.s; lz = q.a.cz + ex * q.a.s + ez * q.a.c; }
      if (q.h > 3.5 && y < q.h + 0.3 + (q.a ? q.a.dy : 0) && lx > q.x0 - 0.5 && lx < q.x1 + 0.5 && lz > q.z0 - 0.5 && lz < q.z1 + 0.5) return true;
    }
    return false;
  }

  // ---------- Détail 3D des fenêtres près du joueur ----------
  function wallTexture(style) {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    if (style === 'brick') {
      g.fillStyle = '#b4a592'; g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 12) { const off = ((y / 12) % 2) ? 16 : 0; for (let x = -32; x < 256; x += 32) { const v = Math.random(); g.fillStyle = 'rgb(' + (140 + v * 50 | 0) + ',' + (68 + v * 30 | 0) + ',' + (48 + v * 22 | 0) + ')'; g.fillRect(x + off + 1, y + 1, 30, 10); } }
    } else if (style === 'concrete') {
      g.fillStyle = '#b3b6ba'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1500; i++) { g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255' : '0,0,0') + ',' + (0.03 + Math.random() * 0.05) + ')'; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 8, 2 + Math.random() * 4); }
      g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, 0, 2, 256); g.fillRect(128, 0, 2, 256);
    } else if (style === 'glass') {
      g.fillStyle = '#344b60'; g.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 64) { g.fillStyle = 'rgba(8,18,28,.28)'; g.fillRect(x, 0, 3, 256); }
      for (let y = 0; y < 256; y += 64) { g.fillStyle = 'rgba(8,18,28,.30)'; g.fillRect(0, y, 256, 3); }
    } else {
      g.fillStyle = '#efe6d6'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2500; i++) { g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255' : '90,70,50') + ',' + (0.03 + Math.random() * 0.05) + ')'; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 4, 2 + Math.random() * 4); }
    }
    return tex(c, true);
  }
  const wallMats = {};
  for (const k of ['brick', 'concrete', 'stucco', 'glass']) {
    const m = wallTexture(k);
    wallMats[k] = new THREE.MeshStandardMaterial({ map: m, bumpMap: m, bumpScale: k === 'brick' ? 1.4 : 0.5, vertexColors: true, roughness: 0.9 });
    disposables.push(m, wallMats[k]); envMats.push(wallMats[k]);
  }
  const winGlassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.12, transparent: true, opacity: 0.84, depthWrite: false, side: THREE.DoubleSide });
  const litMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: new THREE.Color(1, 0.8, 0.5), emissiveIntensity: 0 });
  disposables.push(winGlassMat, litMat); envMats.push(winGlassMat);
  const CURT = [0x201c18, 0x3a2f28, 0xcfc4a8, 0x5a6e86, 0x8a3b3b, 0xe8e4da, 0x2a3a2e].map(hex2rgb);
  function Qd(B, a, b2, c, d, n, col, uv) {
    const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) B.quad([a, b2, c, d], n, col, uv || ZUV);
    else B.quad([d, c, b2, a], n, col, uv ? [uv[3], uv[2], uv[1], uv[0]] : ZUV);
  }
  function buildDetail(b) {
    const Wb = new Batch(), Fb = new Batch(), Ib = new Batch(), Lb = new Batch(), Gb = new Batch();
    const wallC = hex2rgb(b.tint), stone = hex2rgb(0xcfc9bd), frameC = hex2rgb([0xf1eee6, 0x2e3238, 0xe4dccb][b.seed % 3]), glassC = hex2rgb(0x2a4258), litC = hex2rgb(0xffd98a), doorC = hex2rgb(0x4a2f20);
    const nf = Math.floor(b.h / 4), top = b.y0 + b.h;
    const faces = [{ o: [b.x0, b.z1], t: [1, 0], n: [0, 1], L: b.x1 - b.x0, key: '+z' }, { o: [b.x1, b.z0], t: [-1, 0], n: [0, -1], L: b.x1 - b.x0, key: '-z' },
      { o: [b.x1, b.z1], t: [0, -1], n: [1, 0], L: b.z1 - b.z0, key: '+x' }, { o: [b.x0, b.z0], t: [0, 1], n: [-1, 0], L: b.z1 - b.z0, key: '-x' }];
    for (const fc of faces) {
      const L = fc.L; if (L < 5) continue;
      const O = fc.o, T = fc.t, Nn = fc.n, nrm = [Nn[0], 0, Nn[1]], nL = [-T[0], 0, -T[1]], nR = [T[0], 0, T[1]];
      const P = (u, v, w) => [O[0] + T[0] * u + Nn[0] * w, v, O[1] + T[1] * u + Nn[1] * w];
      const wbox = (B, u0, u1, v0, v1, w0, w1, col, m, tile) => {
        const mk = m || [1, 1, 1, 1, 1], t8 = tile ? 1 / 8 : 0;
        const uvO = t8 ? [[u0 * t8, v0 * t8], [u1 * t8, v0 * t8], [u1 * t8, v1 * t8], [u0 * t8, v1 * t8]] : null;
        const uvS = t8 ? [[w0 * t8, v0 * t8], [w1 * t8, v0 * t8], [w1 * t8, v1 * t8], [w0 * t8, v1 * t8]] : null;
        const uvT = t8 ? [[u0 * t8, w0 * t8], [u1 * t8, w0 * t8], [u1 * t8, w1 * t8], [u0 * t8, w1 * t8]] : null;
        if (mk[0]) Qd(B, P(u0, v0, w1), P(u1, v0, w1), P(u1, v1, w1), P(u0, v1, w1), nrm, col, uvO);
        if (mk[1]) Qd(B, P(u0, v0, w0), P(u0, v0, w1), P(u0, v1, w1), P(u0, v1, w0), nL, col, uvS);
        if (mk[2]) Qd(B, P(u1, v0, w1), P(u1, v0, w0), P(u1, v1, w0), P(u1, v1, w1), nR, col, uvS);
        if (mk[3]) Qd(B, P(u0, v1, w1), P(u1, v1, w1), P(u1, v1, w0), P(u0, v1, w0), [0, 1, 0], col, uvT);
        if (mk[4]) Qd(B, P(u0, v0, w0), P(u1, v0, w0), P(u1, v0, w1), P(u0, v0, w1), [0, -1, 0], col, uvT);
      };
      const nb = Math.max(0, Math.floor((L - 3.6) / 4) + 1), uc = k => 2 + 4 * k;
      const k0 = Math.floor(nb / 2), isFront = (b.front || '+z') === fc.key;

      // Rez-de-chaussée : vitrine et porte en volumes 3D, jamais en image de façade.
      // Une seule façade reçoit l'entrée principale ; les autres restent en matériau mural.
      if (b.shopH > 1.2 && isFront && L > 6.5) {
        const shopBottom = b.shopY + 0.22;
        const shopTop = b.shopY + Math.min(b.shopH - 0.22, 3.55);
        const doorW = 1.16, doorH = Math.min(2.42, shopTop - shopBottom - 0.10);
        const doorC = L * ((b.seed & 1) ? 0.72 : 0.28);
        const du0 = clamp(doorC - doorW * 0.5, 1.1, L - doorW - 1.1), du1 = du0 + doorW;
        const frontDepth = 0.075;
        // Soubassement et linteau au-dessus de la vitrine.
        wbox(Wb, 0, L, b.shopY, shopBottom, -0.34, 0, wallC, [1, 1, 1, 1, 0], true);
        wbox(Wb, 0, L, shopTop, b.shopY + b.shopH, -0.34, 0, wallC, [1, 1, 1, 1, 0], true);
        // Retours latéraux entre la porte et les bords.
        wbox(Wb, 0, 0.55, shopBottom, shopTop, -0.34, 0, wallC, [1, 1, 1, 1, 0], true);
        wbox(Wb, L - 0.55, L, shopBottom, shopTop, -0.34, 0, wallC, [1, 1, 1, 1, 0], true);
        // Panneaux vitrés : plans séparés, légèrement en retrait, avec une vraie épaisseur de cadre.
        const panes = [[0.62, du0 - 0.16], [du1 + 0.16, L - 0.62]];
        for (const pane of panes) {
          const pu0 = pane[0], pu1 = pane[1];
          if (pu1 - pu0 < 0.55) continue;
          const paneTop = shopBottom + doorH;
          Qd(Ib, P(pu0 + 0.04, shopBottom + 0.08, 0.018), P(pu1 - 0.04, shopBottom + 0.08, 0.018), P(pu1 - 0.04, paneTop - 0.04, 0.018), P(pu0 + 0.04, paneTop - 0.04, 0.018), nrm, hex2rgb(0x202a32));
          Qd(Gb, P(pu0, shopBottom + 0.12, frontDepth), P(pu1, shopBottom + 0.12, frontDepth), P(pu1, paneTop, frontDepth), P(pu0, paneTop, frontDepth), nrm, hex2rgb(0x7897ad));
          // Montants, traverse haute/basse et meneau vertical.
          wbox(Fb, pu0 - 0.055, pu0 + 0.055, shopBottom, paneTop, 0.035, 0.16, frameC);
          wbox(Fb, pu1 - 0.055, pu1 + 0.055, shopBottom, paneTop, 0.035, 0.16, frameC);
          wbox(Fb, pu0, pu1, shopBottom - 0.04, shopBottom + 0.055, 0.035, 0.16, frameC);
          wbox(Fb, pu0, pu1, paneTop - 0.055, paneTop + 0.055, 0.035, 0.16, frameC);
          const mid = (pu0 + pu1) * 0.5;
          wbox(Fb, mid - 0.035, mid + 0.035, shopBottom, paneTop, 0.035, 0.16, frameC);
          // Petit reflet géométrique discret sur la vitre.
          Qd(Gb, P(pu0 + 0.12, paneTop - 0.12, frontDepth + 0.004), P(Math.min(pu0 + 0.42, pu1 - 0.08), paneTop - 0.12, frontDepth + 0.004), P(Math.min(pu0 + 0.42, pu1 - 0.08), shopBottom + 0.3, frontDepth + 0.004), P(pu0 + 0.12, shopBottom + 0.3, frontDepth + 0.004), nrm, hex2rgb(0xa6c2d4));
        }
        // Porte indépendante, poignée et imposte vitrée.
        const doorTop = shopBottom + doorH;
        wbox(Fb, du0 - 0.075, du0 + 0.045, shopBottom, doorTop + 0.06, 0.035, 0.18, frameC);
        wbox(Fb, du1 - 0.045, du1 + 0.075, shopBottom, doorTop + 0.06, 0.035, 0.18, frameC);
        wbox(Fb, du0 - 0.075, du1 + 0.075, doorTop - 0.05, doorTop + 0.08, 0.035, 0.18, frameC);
        wbox(Ib, du0 + 0.055, du1 - 0.055, shopBottom + 0.03, doorTop - 0.06, 0.025, 0.075, doorC);
        const glassTop = shopBottom + Math.min(0.62, doorH * 0.28);
        Qd(Gb, P(du0 + 0.13, doorTop - 0.12, 0.085), P(du1 - 0.13, doorTop - 0.12, 0.085), P(du1 - 0.13, doorTop - glassTop, 0.085), P(du0 + 0.13, doorTop - glassTop, 0.085), nrm, hex2rgb(0x55758c));
        wbox(Fb, du1 - 0.20, du1 - 0.14, shopBottom + 0.95, shopBottom + 1.08, 0.14, 0.22, hex2rgb(0xb9b8b2));
        // Marquise et enseigne : volumes fins au-dessus de la vitrine.
        wbox(Fb, 0.35, L - 0.35, shopTop + 0.08, shopTop + 0.20, 0.06, 0.62, hex2rgb(0xe4e0d6));
      }

      for (let f = 0; f < nf; f++) {
        const v0 = b.y0 + 4 * f, vs = v0 + 0.875, vt = vs + 2.06;
        wbox(Wb, 0, L, v0, vs, -0.34, 0, wallC, [1, 1, 1, 1, 0], true);
        wbox(Wb, 0, L, vt, v0 + 4, -0.34, 0, wallC, [1, 1, 1, 0, 1], true);
        for (let k = 0; k <= nb; k++) {
          const ua = k === 0 ? 0 : uc(k - 1) + 1, ub = k === nb ? L : uc(k) - 1;
          if (ub - ua > 0.05) wbox(Wb, ua, ub, vs, vt, -0.34, 0, wallC, [1, k > 0 ? 1 : 0, k < nb ? 1 : 0, 0, 0], true);
        }
        for (let k = 0; k < nb; k++) {
          const u = uc(k), u0 = u - 1, u1 = u + 1;
          if (isFront && f === 0 && k === k0) {
            wbox(Wb, u0, u1, vs, vt, -0.34, -0.1, wallC, [1, 0, 0, 0, 0], true);
            wbox(Fb, u - 0.55, u + 0.55, b.y0, b.y0 + 2.15, 0, 0.07, doorC);
            wbox(Fb, u - 0.66, u - 0.55, b.y0, b.y0 + 2.26, 0, 0.1, frameC); wbox(Fb, u + 0.55, u + 0.66, b.y0, b.y0 + 2.26, 0, 0.1, frameC); wbox(Fb, u - 0.66, u + 0.66, b.y0 + 2.15, b.y0 + 2.26, 0, 0.1, frameC);
            wbox(Fb, u - 1.5, u + 1.5, b.y0 - 0.15, b.y0 + 0.06, 0.07, 1.5, stone); wbox(Fb, u - 1.3, u + 1.3, b.y0 - 0.3, b.y0 - 0.15, 0.5, 1.9, stone);
            wbox(Fb, u - 1.5, u + 1.5, b.y0 + 2.5, b.y0 + 2.64, 0, 1.6, hex2rgb(0x4b4f58));
            continue;
          }
          const lit = ((f * 31 + k * 17 + f * k * 7 + b.seed) % 7) < 2;
          Qd(Gb, P(u0, vs, -0.18), P(u1, vs, -0.18), P(u1, vt, -0.18), P(u0, vt, -0.18), nrm, glassC);
          if (lit) Qd(Lb, P(u0, vs, -0.145), P(u1, vs, -0.145), P(u1, vt, -0.145), P(u0, vt, -0.145), nrm, litC);
          else {
            const cc = CURT[(f * 5 + k * 3 + b.seed) % CURT.length];
            Qd(Ib, P(u0, vs, -0.3), P(u1, vs, -0.3), P(u1, vt, -0.3), P(u0, vt, -0.3), nrm, cc);
            if ((f + k + b.seed) % 3 === 0) Qd(Ib, P(u0, vs + 1.2, -0.28), P(u1, vs + 1.2, -0.28), P(u1, vt, -0.28), P(u0, vt, -0.28), nrm, CURT[5]);
          }
          const fw = 0.07;
          Qd(Fb, P(u0, vs, -0.12), P(u0 + fw, vs, -0.12), P(u0 + fw, vt, -0.12), P(u0, vt, -0.12), nrm, frameC);
          Qd(Fb, P(u1 - fw, vs, -0.12), P(u1, vs, -0.12), P(u1, vt, -0.12), P(u1 - fw, vt, -0.12), nrm, frameC);
          Qd(Fb, P(u0, vs, -0.12), P(u1, vs, -0.12), P(u1, vs + fw, -0.12), P(u0, vs + fw, -0.12), nrm, frameC);
          Qd(Fb, P(u0, vt - fw, -0.12), P(u1, vt - fw, -0.12), P(u1, vt, -0.12), P(u0, vt, -0.12), nrm, frameC);
          Qd(Fb, P(u - 0.03, vs, -0.12), P(u + 0.03, vs, -0.12), P(u + 0.03, vt, -0.12), P(u - 0.03, vt, -0.12), nrm, frameC);
          wbox(Fb, u0 - 0.1, u1 + 0.1, vs - 0.07, vs + 0.03, -0.1, 0.14, stone);

          // Balcons en saillie : présents sur certaines façades résidentielles
          // pour casser l'aspect répétitif des fenêtres plates.
          if (b.style !== 'glass' && b.h > 15 && ((b.seed + f * 7 + k * 11) % 9 === 0)) {
            const bu0 = u0 - 0.20, bu1 = u1 + 0.20, out = 0.88;
            const floorY = vs - 0.13, railTop = vs + 0.88;
            // Dalle, nez de dalle et deux consoles porteuses.
            wbox(Fb, bu0, bu1, floorY, floorY + 0.12, 0.04, out, stone);
            wbox(Fb, bu0 + 0.12, bu0 + 0.22, floorY - 0.12, floorY, 0.10, 0.62, frameC);
            wbox(Fb, bu1 - 0.22, bu1 - 0.12, floorY - 0.12, floorY, 0.10, 0.62, frameC);
            // Garde-corps avec panneau vitré et montants métalliques.
            Qd(Gb, P(bu0 + 0.08, floorY + 0.12, out - 0.035), P(bu1 - 0.08, floorY + 0.12, out - 0.035),
              P(bu1 - 0.08, railTop - 0.10, out - 0.035), P(bu0 + 0.08, railTop - 0.10, out - 0.035), nrm, hex2rgb(0x9cb8c5));
            wbox(Fb, bu0, bu0 + 0.075, floorY + 0.08, railTop, out - 0.07, out, frameC);
            wbox(Fb, bu1 - 0.075, bu1, floorY + 0.08, railTop, out - 0.07, out, frameC);
            wbox(Fb, bu0, bu1, railTop - 0.08, railTop, out - 0.09, out + 0.025, frameC);
            wbox(Fb, (bu0 + bu1) * 0.5 - 0.035, (bu0 + bu1) * 0.5 + 0.035,
              floorY + 0.08, railTop, out - 0.07, out, frameC);
          }
        }
      }
      const rem = top - (b.y0 + 4 * nf);
      if (rem > 0.3) wbox(Wb, 0, L, b.y0 + 4 * nf, top, -0.34, 0, wallC, [1, 1, 1, 1, 0], true);
    }
    const out = [];
    const add = (B, mat) => { if (!B.i.length) return; const m = new THREE.Mesh(B.geo(), mat); if (useRealShadows) { m.castShadow = true; m.receiveShadow = true; } scene.add(m); out.push(m); };
    add(Wb, wallMats[b.style] || wallMats.stucco); add(Fb, plainMat); add(Ib, plainMat); add(Lb, litMat); add(Gb, winGlassMat);
    return out;
  }
  let detailCount = 0;
  const DR_BUILD = useRealShadows ? 148 : 58, DR_DROP = useRealShadows ? 190 : 82, DMAX = useRealShadows ? 64 : 22;
  const rectDist = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
  function dropDetail(b) {
    if (!b.det) return;
    for (const m of b.det) { scene.remove(m); if (m.geometry) m.geometry.dispose(); }
    b.det = null; detailCount--;
  }
  function updateDetail() {
    let best = null, bd = DR_BUILD, far = null, fd = 0;
    for (const b of BLD) {
      const d = rectDist(b, P.x, P.z);
      if (b.det) { if (d > DR_DROP) dropDetail(b); else if (d > fd) { fd = d; far = b; } }
      else if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      if (detailCount >= DMAX) { if (far && fd > bd + 8) dropDetail(far); else return; }
      best.det = buildDetail(best); detailCount++;
    }
  }
  function disposeDetail() { for (const b of BLD) dropDetail(b); }
  function prebuildSpawnFacades() {
    const candidates = BLD.map(b => ({ b, d: rectDist(b, STARTER.x, STARTER.z) }))
      .filter(q => q.d < 205).sort((a, b) => a.d - b.d).slice(0, useRealShadows ? 24 : 10);
    for (const q of candidates) { if (detailCount >= DMAX) break; if (!q.b.det) { q.b.det = buildDetail(q.b); detailCount++; } }
  }

  // ---------- Matériaux / géométries partagés ----------
  const matCache = {}, bmatCache = {};
  const mat = h => { if (!matCache[h]) { matCache[h] = new THREE.MeshStandardMaterial({ color: lin(h), roughness: 0.8, metalness: 0.05 }); disposables.push(matCache[h]); } return matCache[h]; };
  const bmat = h => { if (!bmatCache[h]) { bmatCache[h] = new THREE.MeshBasicMaterial({ color: lin(h) }); disposables.push(bmatCache[h]); } return bmatCache[h]; };
  const wreckMat = new THREE.MeshStandardMaterial({ color: lin(0x1b1b1b), roughness: 0.95, metalness: 0.1 });
  const paintMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08, clearcoat: 0.12, clearcoatRoughness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.0, transparent: true, opacity: 0.48, depthWrite: false });
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const humanMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, skinning: true });
  const CAR_MATS = [paintMat, glassMat, trimMat, lightMat];
  disposables.push(wreckMat, paintMat, glassMat, trimMat, lightMat, humanMat);
  envMats.push(paintMat, glassMat, trimMat);
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  const shadowCanvas = mkCanvas(128, 128), shadowCtx = shadowCanvas.getContext('2d');
  const shadowGrad = shadowCtx.createRadialGradient(64, 64, 3, 64, 64, 62);
  shadowGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
  shadowGrad.addColorStop(0.42, 'rgba(0,0,0,0.20)');
  shadowGrad.addColorStop(0.78, 'rgba(0,0,0,0.055)');
  shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shadowCtx.fillStyle = shadowGrad; shadowCtx.fillRect(0, 0, 128, 128);
  const shadowTexture = tex(shadowCanvas, false);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture, color: 0xffffff, transparent: true, opacity: 0.88, depthWrite: false });
  const gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.12 });
  const flashMat = new THREE.MeshBasicMaterial({ color: lin(0xffc060), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  const flashGeoA = new THREE.ConeGeometry(0.055, 0.3, 7), flashGeoB = new THREE.SphereGeometry(0.06, 6, 5);
  disposables.push(gunMat, flashMat, flashGeoA, flashGeoB); envMats.push(gunMat);
  const WGEO = {};
  function weaponGeo(key) {
    if (WGEO[key]) return WGEO[key];
    const B = new Batch(), st = hex2rgb(0x2b2e33), dk = hex2rgb(0x121315), po = hex2rgb(0x1c1d20), wd = hex2rgb(0x6b4426), ch = hex2rgb(0x9aa0a8), br = hex2rgb(0xc9a24a);
    let mz = 0.2, my = 0.05;
    if (key === 'pistol') {
      B.box(0, 0.052, 0.085, 0.03, 0.036, 0.19, st); B.box(0, 0.074, 0.03, 0.022, 0.004, 0.07, dk);
      B.box(0, 0.05, 0.195, 0.012, 0.012, 0.02, dk); B.box(0, 0.022, 0.065, 0.028, 0.022, 0.15, po);
      B.box(0, -0.012, -0.004, 0.03, 0.07, 0.05, po); B.box(0, -0.066, -0.016, 0.03, 0.06, 0.05, po);
      for (const sx of [-1, 1]) B.box(sx * 0.016, -0.04, -0.01, 0.004, 0.1, 0.04, dk);
      B.box(0, 0.0, 0.052, 0.022, 0.006, 0.055, po); B.box(0, 0.012, 0.079, 0.022, 0.024, 0.006, po); B.box(0, 0.012, 0.04, 0.006, 0.02, 0.006, st);
      B.box(0, 0.078, 0.172, 0.006, 0.012, 0.006, dk); B.box(0, 0.076, 0.0, 0.02, 0.008, 0.008, dk); B.box(0, -0.098, -0.02, 0.028, 0.012, 0.045, st);
      mz = 0.2; my = 0.052;
    } else if (key === 'smg') {
      B.box(0, 0.04, 0.12, 0.048, 0.07, 0.3, dk); B.box(0, 0.08, 0.12, 0.04, 0.012, 0.26, st);
      B.box(0, 0.045, 0.3, 0.02, 0.02, 0.1, st); B.box(0, 0.045, 0.355, 0.03, 0.03, 0.03, st);
      B.box(0, 0.035, 0.24, 0.05, 0.06, 0.1, po); B.box(0, -0.03, 0.22, 0.03, 0.08, 0.04, po);
      B.box(0, -0.03, -0.005, 0.032, 0.1, 0.045, po); B.box(0, -0.085, -0.012, 0.032, 0.03, 0.045, po);
      B.box(0, -0.1, 0.08, 0.03, 0.15, 0.04, st); B.box(0, -0.17, 0.095, 0.03, 0.04, 0.04, st);
      B.box(0, 0.04, -0.12, 0.025, 0.04, 0.14, st); B.box(0, 0.035, -0.2, 0.03, 0.06, 0.02, dk);
      B.box(0, 0.095, 0.25, 0.006, 0.02, 0.006, dk); B.box(0, 0.093, 0.02, 0.02, 0.015, 0.008, dk); B.box(0.03, 0.06, 0.0, 0.01, 0.01, 0.02, st);
      B.box(0, 0.0, 0.07, 0.022, 0.006, 0.07, po);
      mz = 0.375; my = 0.045;
    } else if (key === 'rifle') {
      B.box(0, 0.04, 0.1, 0.045, 0.08, 0.34, dk); B.box(0, 0.085, 0.12, 0.04, 0.02, 0.36, st);
      B.box(0, 0.04, 0.36, 0.055, 0.07, 0.28, po); for (let k = 0; k < 4; k++) B.box(0, 0.04, 0.26 + k * 0.07, 0.058, 0.03, 0.02, dk);
      B.box(0, 0.05, 0.6, 0.018, 0.018, 0.2, st); B.box(0, 0.05, 0.715, 0.03, 0.03, 0.05, dk); B.box(0, 0.095, 0.62, 0.008, 0.04, 0.008, dk);
      B.box(0, 0.075, 0.4, 0.014, 0.014, 0.2, st);
      B.box(0, -0.04, -0.01, 0.034, 0.1, 0.05, po); B.box(0, -0.11, 0.11, 0.034, 0.17, 0.05, st); B.box(0, -0.2, 0.14, 0.034, 0.05, 0.05, st);
      B.box(0, 0.03, -0.2, 0.04, 0.075, 0.22, po); B.box(0, 0.02, -0.32, 0.045, 0.11, 0.025, dk);
      B.box(0, 0.12, 0.16, 0.036, 0.04, 0.12, dk); B.box(0, 0.12, 0.225, 0.028, 0.03, 0.008, hex2rgb(0x3a7aa8));
      B.box(0, 0.0, 0.07, 0.022, 0.006, 0.07, po);
      mz = 0.745; my = 0.05;
    } else {
      B.box(0, 0.045, 0.05, 0.045, 0.07, 0.22, st); B.box(0, 0.06, 0.42, 0.026, 0.026, 0.52, st); B.box(0, 0.025, 0.4, 0.024, 0.024, 0.46, st);
      B.box(0, 0.012, 0.31, 0.05, 0.05, 0.16, wd); for (let k = 0; k < 4; k++) B.box(0, 0.012, 0.25 + k * 0.04, 0.054, 0.052, 0.008, hex2rgb(0x4a2c14));
      B.box(0, 0.082, 0.685, 0.006, 0.012, 0.006, br);
      B.box(0, 0.03, -0.2, 0.045, 0.09, 0.3, wd); B.box(0, 0.02, -0.355, 0.05, 0.12, 0.025, dk);
      B.box(0, -0.03, -0.02, 0.032, 0.08, 0.05, wd); B.box(0, 0.0, 0.05, 0.022, 0.006, 0.07, po);
      for (let k = 0; k < 3; k++) B.box(0.026, 0.05, 0.0 + k * 0.03, 0.008, 0.02, 0.022, hex2rgb(0xb33a2a));
      mz = 0.7; my = 0.06;
    }
    WGEO[key] = { geo: B.geo(), mz, my };
    return WGEO[key];
  }
  function weaponModel(key) {
    const w = weaponGeo(key), g = new THREE.Group();
    g.add(new THREE.Mesh(w.geo, gunMat));
    const fl = new THREE.Group(), c = new THREE.Mesh(flashGeoA, flashMat), sp = new THREE.Mesh(flashGeoB, flashMat);
    c.rotation.x = Math.PI / 2; c.position.z = 0.15; fl.add(c); fl.add(sp);
    fl.position.set(0, w.my, w.mz); fl.visible = false; g.add(fl); g.userData.flash = fl;
    g.visible = false;
    return g;
  }
  const barGeo = new THREE.BoxGeometry(0.5, 0.16, 0.3);
  const gunGeo = new THREE.BoxGeometry(0.07, 0.1, 0.32), phoneGeo = new THREE.BoxGeometry(0.05, 0.1, 0.012);
  disposables.push(shadowGeo, shadowMat, barGeo, gunGeo);
  function makeShadow(w, l) { const s = new THREE.Mesh(shadowGeo, shadowMat); s.rotation.x = -Math.PI / 2; s.scale.set(w, l, 1); s.position.y = 0.018; s.visible = !useRealShadows; s.renderOrder = 1; return s; }

  // ---------- Voitures (carrosserie lissée par sections) ----------
  const STYLES = {
    sedan: { L: 4.6, W: 1.85, y0: 0.3, hood: 0.86, belt: 1.0, deck: 0.98, roof: 1.46, cabF: 0.65, cabR: -1.4, runF: 0.85, runR: 0.6, wr: 0.34, vmax: 34, acc: 15, cols: [0xb8231b, 0x1f4f9a, 0x1f7a4a, 0xc8ccd0, 0x1a1a1c, 0x6e2c8e, 0xd97a12, 0x8a8f96] },
    hatch: { L: 3.95, W: 1.78, y0: 0.3, hood: 0.84, belt: 1.0, deck: 1.22, roof: 1.5, cabF: 0.55, cabR: -1.55, runF: 0.8, runR: 0.15, wr: 0.32, vmax: 32, acc: 16, cols: [0xe8e8e8, 0x2f6fb0, 0xc0392b, 0x1a1a1c, 0x4a9a5a, 0xf0a020, 0x7a4fa0] },
    sport: { L: 4.4, W: 1.95, y0: 0.25, hood: 0.68, belt: 0.82, deck: 0.8, roof: 1.2, cabF: 0.35, cabR: -1.15, runF: 0.7, runR: 0.6, wr: 0.33, vmax: 47, acc: 24, cols: [0xe0261b, 0xf2c200, 0x0a6fe0, 0x111113, 0xff7a00, 0xe8e8e8] },
    suv: { L: 4.8, W: 2.0, y0: 0.4, hood: 1.08, belt: 1.22, deck: 1.22, roof: 1.86, cabF: 0.9, cabR: -1.6, runF: 0.75, runR: 0.25, wr: 0.42, vmax: 30, acc: 13, cols: [0x30353d, 0x5b3d26, 0xd0d0d0, 0x1a3a28, 0x7a1f1f] },
    van: { L: 5.3, W: 2.05, y0: 0.4, hood: 0.98, belt: 1.38, deck: 1.38, roof: 2.25, cabF: 1.55, cabR: 0.25, runF: 0.5, runR: 0.15, wr: 0.4, vmax: 26, acc: 10, cargo: true, cols: [0xf0f0f0, 0x3b6ea8, 0xa83232] },
    taxi: { L: 4.6, W: 1.85, y0: 0.3, hood: 0.86, belt: 1.0, deck: 0.98, roof: 1.46, cabF: 0.65, cabR: -1.4, runF: 0.85, runR: 0.6, wr: 0.34, vmax: 31, acc: 15, cols: [0xf2b800] },
    police: { L: 4.6, W: 1.95, y0: 0.3, hood: 0.86, belt: 1.0, deck: 0.98, roof: 1.46, cabF: 0.65, cabR: -1.4, runF: 0.85, runR: 0.6, wr: 0.35, vmax: 36, acc: 19, cols: [0xf2f2f2] }
  };
  const TRAFFIC_KINDS = ['sedan', 'sedan', 'sedan', 'hatch', 'hatch', 'suv', 'van', 'taxi', 'sport'];
  function carStations(st) {
    const L = st.L, y0 = st.y0, cf = st.cabF, cr = Math.max(st.cabR, -L / 2 + 0.8);
    const hoodEnd = Math.min(cf + 0.6, L / 2 - 0.5);
    return [
      { z: L / 2, top: st.hood - 0.22, wf: 0.74, yb: y0 + 0.16 }, { z: L / 2 - 0.07, top: st.hood - 0.1, wf: 0.93, yb: y0 + 0.06 },
      { z: L / 2 - 0.4, top: st.hood - 0.02, wf: 1, yb: y0 }, { z: hoodEnd, top: st.hood, wf: 1, yb: y0 },
      { z: cf, top: st.belt, wf: 1, yb: y0 }, { z: cr, top: st.belt, wf: 1, yb: y0 },
      { z: cr - 0.35, top: st.deck, wf: 1, yb: y0 }, { z: -L / 2 + 0.4, top: st.deck - 0.02, wf: 1, yb: y0 },
      { z: -L / 2 + 0.07, top: st.deck - 0.1, wf: 0.93, yb: y0 + 0.06 }, { z: -L / 2, top: st.deck - 0.24, wf: 0.76, yb: y0 + 0.16 }
    ];
  }
  function carRing(hw, s) {
    const w = hw * s.wf, yb = s.yb, yt = s.top, h = yt - yb;
    const half = [[0, yb], [w * 0.82, yb], [w, yb + h * 0.2], [w, yb + h * 0.62], [w * 0.96, yb + h * 0.88], [w * 0.72, yt], [0, yt]];
    const pts = half.slice();
    for (let i = half.length - 2; i >= 1; i--) pts.push([-half[i][0], half[i][1]]);
    return pts;
  }
  function combine(batches) {
    const g = new THREE.BufferGeometry(), p = [], n = [], c = [], u = [], idx = [], groups = [];
    let vo = 0;
    batches.forEach((b, mi) => {
      const start = idx.length;
      for (let i = 0; i < b.i.length; i++) idx.push(b.i[i] + vo);
      for (let i = 0; i < b.p.length; i++) { p.push(b.p[i]); n.push(b.n[i]); c.push(b.c[i]); }
      for (let i = 0; i < b.u.length; i++) u.push(b.u[i]);
      if (b.i.length) groups.push([start, b.i.length, mi]);
      vo += b.p.length / 3;
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(idx);
    for (const gr of groups) g.addGroup(gr[0], gr[1], gr[2]);
    disposables.push(g);
    return g;
  }
  function shade(c, k) { return [clamp(c[0] * k, 0, 1), clamp(c[1] * k, 0, 1), clamp(c[2] * k, 0, 1)]; }
  function buildCar(st, color, kind) {
    const PB = new Batch(), GB = new Batch(), TB = new Batch(), LB = new Batch();
    const L = st.L, hw = st.W / 2, y0 = st.y0, paint = hex2rgb(color), dark = hex2rgb(0x0d0d0f), glass = hex2rgb(0x1a2d40), intr = hex2rgb(0x1f2023);
    const cf = st.cabF, cr = Math.max(st.cabR, -L / 2 + 0.8);
    // carrosserie basse
    const S = carStations(st), V = [], T = [];
    for (const s of S) for (const p of carRing(hw, s)) V.push([p[0], p[1], s.z]);
    const NR = 12, ymid = y0 + 0.35;
    for (let k = 0; k < S.length - 1; k++) for (let i = 0; i < NR; i++) {
      const a = k * NR + i, b = k * NR + (i + 1) % NR, c = (k + 1) * NR + i, d = (k + 1) * NR + (i + 1) % NR;
      T.push([a, b, d], [a, d, c]);
    }
    const stMid = z => { let best = S[0], bd = 1e9; for (const q of S) { const d = Math.abs(q.z - z); if (d < bd) { bd = d; best = q; } } return (best.yb + best.top) / 2; };
    PB.emit(V, T, paint, c => [c[0], c[1] - stMid(c[2]), 0], v => (v[1] < y0 + 0.03 ? dark : (v[1] > st.belt - 0.02 && v[2] <= cf + 0.001 && v[2] >= cr - 0.001 ? intr : paint)));
    for (const end of [0, S.length - 1]) {
      const ring = carRing(hw, S[end]), z = S[end].z, W = [[0, (S[end].yb + S[end].top) / 2, z]], U = [];
      for (const p of ring) W.push([p[0], p[1], z]);
      for (let i = 0; i < NR; i++) U.push([0, 1 + i, 1 + (i + 1) % NR]);
      PB.emit(W, U, paint, () => [0, 0, end === 0 ? 1 : -1], v => (v[1] < y0 + 0.2 ? dark : paint));
    }
    // habitacle (verre) + toit (peinture)
    let c1 = cf - st.runF, c2 = cr + st.runR;
    if (c1 - c2 < 0.3) { const m = (c1 + c2) / 2; c1 = m + 0.15; c2 = m - 0.15; }
    const CS = [{ z: cf - 0.05, top: st.belt + 0.01, wt: hw * 0.86 }, { z: c1, top: st.roof, wt: hw * 0.7 }, { z: c2, top: st.roof, wt: hw * 0.7 }, { z: cr + 0.05, top: st.belt + 0.01, wt: hw * 0.84 }];
    const wb = hw * 0.92, CV = [];
    for (const s of CS) CV.push([-wb, st.belt, s.z], [-s.wt, s.top, s.z], [s.wt, s.top, s.z], [wb, st.belt, s.z]);
    const CD = [[-1, 0, 0], [0, 1, 0], [1, 0, 0]];
    for (let i = 0; i < 3; i++) {
      const Tg = [], Tp = [];
      for (let k = 0; k < 3; k++) {
        const a = k * 4 + i, b = k * 4 + i + 1, c = (k + 1) * 4 + i, d = (k + 1) * 4 + i + 1;
        ((k === 1 && i === 1) ? Tp : Tg).push([a, b, d], [a, d, c]);
      }
      if (Tg.length) GB.emit(CV, Tg, glass, () => CD[i]);
      if (Tp.length) PB.emit(CV, Tp, paint, () => CD[i]);
    }
    for (const sx of [-1, 1]) TB.box(sx * hw * 0.8, (st.belt + st.roof) / 2, (c1 + c2) / 2 - 0.1, 0.05, st.roof - st.belt, 0.08, dark);
    if (st.cargo) PB.box(0, (st.belt + st.roof) / 2, (cr - L / 2 + 0.1) / 2 + 0.02, st.W * 0.97, st.roof - st.belt, cr + L / 2 - 0.1, paint);
    // roues
    const wrr = st.wr;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) TB.wheel(sx * (hw - 0.12), wrr, sz * L * 0.31, wrr, 0.13, 14, hex2rgb(0x131315), hex2rgb(0xaab0b8));
    // feux, calandre, pare-chocs, plaques, rétros, joints de portes
    for (const sx of [-1, 1]) {
      LB.box(sx * hw * 0.66, st.hood - 0.3, L / 2 - 0.01, 0.4, 0.14, 0.08, 0xfff6e0);
      LB.box(sx * hw * 0.7, st.deck - 0.3, -L / 2 + 0.01, 0.42, 0.12, 0.08, 0xff2a2a);
      TB.box(sx * (hw + 0.1), st.belt + 0.1, cf - 0.1, 0.14, 0.1, 0.2, dark);
    }
    TB.box(0, y0 + 0.22, L / 2 - 0.02, st.W * 0.94, 0.18, 0.12, dark);
    TB.box(0, y0 + 0.22, -L / 2 + 0.02, st.W * 0.94, 0.18, 0.12, dark);
    TB.box(0, st.hood - 0.34, L / 2 + 0.005, hw * 0.7, 0.12, 0.06, 0x16171a);
    TB.box(0, y0 + 0.42, L / 2 + 0.03, 0.5, 0.12, 0.03, 0xe8e8e0);
    TB.box(0, y0 + 0.42, -L / 2 - 0.03, 0.5, 0.12, 0.03, 0xe8e8e0);
    const wallLo = y0 + (st.belt - y0) * 0.2, wallH = (st.belt - y0) * 0.42;
    for (const sx of [-1, 1]) for (const zz of [cf - 0.2, (cf + cr) / 2, cr + 0.2]) TB.box(sx * (hw + 0.002), wallLo + wallH / 2, zz, 0.012, wallH, 0.014, dark);
    // intérieur visible à travers les vitres
    const seatC = hex2rgb(0x2a2a2e), seatX = st.W * 0.21, seatZ = cf - 0.95, hrH = Math.min(0.44, st.roof - st.belt - 0.03);
    for (const sx of [-1, 1]) { TB.box(sx * seatX, st.belt + 0.1, seatZ - 0.28, 0.5, 0.26, 0.12, seatC); TB.box(sx * seatX, st.belt + hrH - 0.1, seatZ - 0.28, 0.24, 0.2, 0.1, seatC); }
    if (!st.cargo && cr < seatZ - 0.9) TB.box(0, st.belt + 0.1, cr + 0.4, st.W * 0.8, 0.22, 0.12, seatC);
    TB.box(0, st.belt + 0.07, cf - 0.3, st.W * 0.8, 0.14, 0.5, 0x232326);
    const wz = cf - 0.62, wy = st.belt + 0.27, WV = [[seatX, wy, wz]], WU = [];
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; WV.push([seatX + Math.cos(a) * 0.17, wy + Math.sin(a) * 0.17, wz]); }
    for (let i = 0; i < 12; i++) WU.push([0, 1 + i, 1 + (i + 1) % 12]);
    TB.emit(WV, WU, 0x151518, () => [0, 0, -1]);
    if (kind === 'police') {
      for (const sx of [-1, 1]) TB.box(sx * (hw + 0.004), y0 + (st.belt - y0) * 0.4, (cf + cr) / 2, 0.01, 0.24, L * 0.45, 0x14171c);
      TB.box(0, st.roof + 0.06, (c1 + c2) / 2, 1.0, 0.06, 0.34, dark);
    }
    if (kind === 'taxi') LB.box(0, st.roof + 0.15, (c1 + c2) / 2, 0.6, 0.18, 0.28, 0xfff0a0);
    // ---- détails réalistes ----
    {
      const chrome = hex2rgb(0xcfd4da), blk = hex2rgb(0x050506), hz = L / 2, gy = st.hood - 0.3;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) TB.arch(sx * (hw + 0.006), wrr, sz * L * 0.31, 0, wrr * 1.2, sx, blk);
      // calandre / prise d'air
      if (kind === 'sport') {
        TB.box(0, y0 + 0.2, hz + 0.02, st.W * 0.62, 0.16, 0.07, blk);
        for (let k = -2; k <= 2; k++) TB.box(k * 0.24, y0 + 0.2, hz + 0.058, 0.02, 0.14, 0.012, chrome);
      } else {
        TB.box(0, gy, hz + 0.02, hw * 0.74, 0.19, 0.07, blk);
        for (let k = 0; k < 4; k++) TB.box(0, gy - 0.07 + k * 0.045, hz + 0.06, hw * 0.7, 0.012, 0.012, chrome);
        TB.box(0, gy + 0.115, hz + 0.05, hw * 0.78, 0.02, 0.03, chrome);
      }
      TB.box(0, y0 + 0.11, hz + 0.03, st.W * 0.58, 0.07, 0.05, blk);
      for (const sx of [-1, 1]) {
        TB.box(sx * hw * 0.66, st.hood - 0.3, hz - 0.002, 0.46, 0.17, 0.05, blk);                 // boîtier de phare
        TB.box(sx * hw * 0.74, y0 + 0.22, hz + 0.03, 0.13, 0.07, 0.05, blk);                       // antibrouillard
        LB.box(sx * hw * 0.74, y0 + 0.22, hz + 0.05, 0.09, 0.04, 0.012, 0xfff2cc);
        for (const zz of [cf - 1.0, cf - 1.95]) if (zz > cr + 0.1 && !(st.cargo && zz < cr + 1.2)) TB.box(sx * (hw + 0.014), st.belt - 0.1, zz, 0.025, 0.03, 0.15, chrome); // poignées
        PB.box(sx * (hw + 0.16), st.belt + 0.1, cf - 0.08, 0.08, 0.12, 0.2, paint);                 // coque de rétroviseur
        TB.box(sx * hw * (kind === 'sport' ? 0.45 : 0.55), y0 + 0.1, -hz - 0.06, 0.1, 0.1, 0.16, chrome); // échappement
        TB.box(sx * hw * (kind === 'sport' ? 0.45 : 0.55), y0 + 0.1, -hz - 0.14, 0.07, 0.07, 0.01, blk);
        if (kind === 'sport') { TB.box(sx * hw * 0.68, y0 + 0.1, -hz - 0.06, 0.1, 0.1, 0.16, chrome); TB.box(sx * hw * 0.68, y0 + 0.1, -hz - 0.14, 0.07, 0.07, 0.01, blk); }
      }
      LB.box(0, st.deck - 0.3, -hz + 0.012, hw * 0.74, 0.04, 0.02, 0x7a0d0d);                      // bandeau de feux arrière
      TB.box(0, y0 + 0.1, -hz - 0.02, st.W * 0.55, 0.1, 0.05, blk);                                // diffuseur
      // plaques d'immatriculation (bande bleue + caractères)
      for (const e of [1, -1]) {
        const pz = e * (hz + 0.052);
        TB.box(-0.205, y0 + 0.42, pz, 0.07, 0.12, 0.004, 0x1a3a9a);
        for (let k = 0; k < 5; k++) TB.box(-0.1 + k * 0.07, y0 + 0.42, pz, 0.04, 0.07, 0.004, 0x1a1a1c);
      }
      if (kind === 'sedan' || kind === 'suv' || kind === 'hatch' || kind === 'taxi') TB.box(-hw * 0.55, st.roof + 0.14, c2 + 0.1, 0.014, 0.28, 0.014, blk); // antenne
      if (kind === 'sport') {
        TB.box(0, st.deck + 0.2, -hz + 0.32, st.W * 0.88, 0.035, 0.3, blk);                         // aileron
        for (const sx of [-1, 1]) {
          TB.box(sx * hw * 0.5, st.deck + 0.1, -hz + 0.34, 0.04, 0.2, 0.06, blk);
          TB.box(sx * (hw + 0.004), y0 + 0.1, (cf + cr) / 2, 0.02, 0.07, (cf - cr) + 0.6, blk);     // bas de caisse
        }
        TB.box(0, y0 + 0.04, hz + 0.02, st.W * 0.92, 0.035, 0.2, blk);                              // lame avant
      }
      if (kind === 'suv') {
        for (const sx of [-1, 1]) {
          TB.box(sx * hw * 0.6, st.roof + 0.045, (c1 + c2) / 2, 0.035, 0.035, (c1 - c2) * 0.95, chrome); // barres de toit
          TB.box(sx * (hw + 0.04), y0 + 0.05, (cf + cr) / 2, 0.1, 0.05, (cf - cr) * 0.6, blk);          // marchepieds
        }
        TB.box(0, y0 + 0.05, hz + 0.02, st.W * 0.7, 0.05, 0.1, hex2rgb(0x555a60));                      // sabot
      }
    }
    const g = new THREE.Group();
    const m = new THREE.Mesh(combine([PB, GB, TB, LB]), CAR_MATS);
    if (useRealShadows) { m.castShadow = true; m.receiveShadow = true; }
    else { m.castShadow = false; m.receiveShadow = false; }
    g.add(makeShadow(st.W * 1.15, L * 1.05));
    g.add(m);
    let bars = null;
    if (kind === 'police') {
      const mr = new THREE.MeshBasicMaterial({ color: lin(0xff2222) }), mb = new THREE.MeshBasicMaterial({ color: lin(0x2266ff) });
      disposables.push(mr, mb);
      const yb = st.roof + 0.17, zc = (c1 + c2) / 2;
      const a = new THREE.Mesh(barGeo, mr), b = new THREE.Mesh(barGeo, mb);
      a.scale.set(0.9, 1, 1); b.scale.set(0.9, 1, 1);
      a.position.set(-0.24, yb, zc); b.position.set(0.24, yb, zc);
      g.add(a); g.add(b);
      bars = { a, b, mr, mb };
    }
    return { g, m, bars, paint };
  }

  const cars = [];
  let carId = 0;

  // Bibliothèque de modèles 3D réels (GLB). Les fichiers sont chargés à la demande
  // depuis leurs auteurs ; un fallback procédural est conservé dans chaque cas.
  const GTA_MODEL_URLS = {
    // Kenney CC0 1.0 – fichiers GLB auto-contenus publiés par le catalogue TGE.
    familyHouse: 'https://hidencod.github.io/tge-assets/packs/city-kit-suburban/building-type-e.glb',
    modernHouse: 'https://hidencod.github.io/tge-assets/packs/city-kit-suburban/building-type-o.glb',
    beachHouse: 'https://hidencod.github.io/tge-assets/packs/city-kit-suburban/building-type-u.glb',
    sedan: 'https://hidencod.github.io/tge-assets/packs/car-kit/sedan-sports.glb',
    suv: 'https://hidencod.github.io/tge-assets/packs/car-kit/suv-luxury.glb',
    treeOak: 'https://hidencod.github.io/tge-assets/packs/nature-kit/tree-oak.glb',
    treePalm: 'https://hidencod.github.io/tge-assets/packs/nature-kit/tree-palmdetailedtall.glb',
    cityA: 'https://hidencod.github.io/tge-assets/packs/city-kit-commercial/building-skyscraper-a.glb',
    cityB: 'https://hidencod.github.io/tge-assets/packs/city-kit-commercial/building-skyscraper-c.glb',
    cityC: 'https://hidencod.github.io/tge-assets/packs/city-kit-commercial/building-skyscraper-e.glb',
    shopA: 'https://hidencod.github.io/tge-assets/packs/city-kit-commercial/building-a.glb',
    shopB: 'https://hidencod.github.io/tge-assets/packs/city-kit-commercial/building-f.glb',
    // Spectral GT RS, modèle détaillé CC0 avec cockpit et animations de portes/capot/volant.
    sport: 'https://jaronkbragg7337.github.io/spectral-gt-rs/spectral_gt_rs_game_ready.glb'
  };
  let gltfLoader = null, gltfLoaderPromise = null;
  const gltfCache = Object.create(null);
  function ensureGltfLoader() {
    if (THREE.GLTFLoader) { gltfLoader = gltfLoader || new THREE.GLTFLoader(); return Promise.resolve(gltfLoader); }
    if (gltfLoaderPromise) return gltfLoaderPromise;
    gltfLoaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js';
      script.async = true;
      script.onload = () => {
        if (!THREE.GLTFLoader) { reject(new Error('GLTFLoader non disponible')); return; }
        gltfLoader = new THREE.GLTFLoader();
        try { gltfLoader.setCrossOrigin('anonymous'); } catch (e) {}
        resolve(gltfLoader);
      };
      script.onerror = () => reject(new Error('Impossible de charger GLTFLoader'));
      document.head.appendChild(script);
    });
    return gltfLoaderPromise;
  }
  function loadGltfAsset(key) {
    if (gltfCache[key]) return gltfCache[key];
    gltfCache[key] = ensureGltfLoader().then(loader => new Promise((resolve, reject) => {
      loader.load(GTA_MODEL_URLS[key], gltf => {
        const model = gltf.scene;
        model.userData = model.userData || {};
        model.userData.gtaAnimations = Array.isArray(gltf.animations) ? gltf.animations : [];
        if (!running) { resolve(null); return; }
        model.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = !!useRealShadows; o.receiveShadow = !!useRealShadows;
          if (o.geometry && !disposables.includes(o.geometry)) disposables.push(o.geometry);
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) if (m && !disposables.includes(m)) disposables.push(m);
        });
        resolve(model);
      }, undefined, reject);
    })).catch(err => { delete gltfCache[key]; console.warn('[GTA] modèle distant non chargé :', key, err); return null; });
    return gltfCache[key];
  }
  function fitImportedModel(source, width, depth, targetY, targetHeight, yaw) {
    const model = source.clone(true); if (yaw) model.rotation.y = yaw; model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), size = new THREE.Vector3(), center = new THREE.Vector3();
    box.getSize(size); box.getCenter(center);
    const factors = [width / Math.max(size.x, 0.001), depth / Math.max(size.z, 0.001)];
    if (targetHeight > 0) factors.push(targetHeight / Math.max(size.y, 0.001));
    // Le plafond à 1.0 empêchait les petits GLB Kenney de prendre la taille de la rue.
    const fit = Math.min(...factors);
    model.scale.setScalar(fit); model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model), scaledCenter = new THREE.Vector3(); scaledBox.getCenter(scaledCenter);
    model.position.set(-scaledCenter.x, targetY - scaledBox.min.y, -scaledCenter.z);
    model.traverse(o => { if (o.isMesh) { o.castShadow = !!useRealShadows; o.receiveShadow = !!useRealShadows; } });
    return model;
  }
  function fitImportedBuilding(source, width, depth, height) {
    const model = source.clone(true); model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), size = new THREE.Vector3(); box.getSize(size);
    // Mise à l'échelle uniforme : conserver les proportions architecturales du modèle.
    const fit = Math.min(width / Math.max(size.x, 0.001), height / Math.max(size.y, 0.001), depth / Math.max(size.z, 0.001));
    model.scale.setScalar(fit);
    model.updateMatrixWorld(true);
    const fitted = new THREE.Box3().setFromObject(model), center = new THREE.Vector3(); fitted.getCenter(center);
    model.position.set(-center.x, -fitted.min.y, -center.z);
    model.traverse(o => { if (o.isMesh) { o.castShadow = !!useRealShadows; o.receiveShadow = !!useRealShadows; } });
    return model;
  }
  // Les GLB de véhicules sont détaillés : on limite le nombre d'instances
  // simultanées et on choisit d'abord celles qui sont près du joueur.
  const MAX_IMPORTED_CARS = 8;
  let importedCarCount = 0;
  function attachImportedCar(c, source) {
    if (!source || !c || c.importedModel || !c.g || !c.mesh || c.kind === 'cop' || importedCarCount >= MAX_IMPORTED_CARS) return false;
    const isDetailedSport = c.sk === 'sport';
    const model = fitImportedModel(source, isDetailedSport ? c.st.W * 1.08 : c.st.W * 1.06,
      isDetailedSport ? c.st.L * 1.08 : c.st.L * 1.04, c.st.y0, isDetailedSport ? c.st.roof + 0.15 : c.st.roof, isDetailedSport ? -Math.PI / 2 : 0);
    c.g.add(model); c.mesh.visible = false; c.importedModel = model;
    if (isDetailedSport && source.userData && source.userData.gtaAnimations && source.userData.gtaAnimations.length) {
      c.importedMixer = new THREE.AnimationMixer(model);
      const clips = source.userData.gtaAnimations;
      const doorClip = clips.find(clip => /Doors_PingPong/i.test(clip.name));
      const steeringClip = clips.find(clip => /Steering_Input_PingPong/i.test(clip.name));
      if (doorClip) c.importedDoorAction = c.importedMixer.clipAction(doorClip);
      if (steeringClip) c.importedSteeringAction = c.importedMixer.clipAction(steeringClip);
      c.importedMixerActions = [];
    }
    c.importedWheels = [];
    const wheelNames = [
      { name: 'Wheel_FL', right: false, front: true },
      { name: 'Wheel_FR', right: true, front: true },
      { name: 'Wheel_RL', right: false, front: false },
      { name: 'Wheel_RR', right: true, front: false }
    ];
    for (const def of wheelNames) {
      const node = model.getObjectByName(def.name);
      if (!node) continue;
      node.rotation.order = 'YXZ';
      c.importedWheels.push({ node, right: def.right, front: def.front, base: node.rotation.clone() });
    }
    importedCarCount++;
    return true;
  }
  async function loadExternalWorldModels() {
    const loadMany = keys => Promise.all(keys.map(loadGltfAsset));
    try {
      const keys = ['familyHouse','modernHouse','beachHouse','treeOak','treePalm','cityA','cityB','cityC','shopA','shopB'];
      const [family, modern, beach, oak, palm, cityA, cityB, cityC, shopA, shopB] = await loadMany(keys);
      if (!running) return;
      const houseModels = [family, modern, beach].filter(Boolean);
      if (houseModels.length) {
        for (let i = 0; i < importedHouseSlots.length; i++) {
          const slot = importedHouseSlots[i], nearCoast = slot.z > 580;
          const source = nearCoast && beach ? beach : houseModels[i % houseModels.length];
          if (!source || !slot.root || !slot.root.parent) continue;
          const model = fitImportedModel(source, slot.w, slot.d, 0, 7.5);
          slot.root.add(model); slot.fallback.visible = false; slot.root.userData.externalModel = model;
        }
      }
      const trees = importedTreeSlots;
      for (let i = 0; i < trees.length; i++) {
        const slot = trees[i], source = slot.type === 'palm' && palm ? palm : (oak || palm);
        if (!source || !slot.root || !slot.root.parent) continue;
        const model = fitImportedModel(source, 7.5 * slot.sc, 7.5 * slot.sc, 0, 8.4 * slot.sc);
        slot.root.add(model);
        // Le groupe de secours est masqué sans toucher aux collisions au sol.
        for (let k = 0; k < slot.root.children.length - 1; k++) slot.root.children[k].visible = false;
        slot.root.userData.externalModel = model;
      }
      const cityModels = [cityA, cityB, cityC, shopA, shopB].filter(Boolean);
      for (let i = 0; i < importedCitySlots.length; i++) {
        const slot = importedCitySlots[i];
        if (!cityModels.length || !slot.root || !slot.root.parent) continue;
        let source;
        if (slot.h > 30) source = [cityA, cityB, cityC].filter(Boolean)[i % Math.max(1,[cityA,cityB,cityC].filter(Boolean).length)];
        else source = [shopA, shopB, cityA, cityB].filter(Boolean)[i % Math.max(1,[shopA,shopB,cityA,cityB].filter(Boolean).length)];
        source = source || cityModels[i % cityModels.length];
        const model = fitImportedBuilding(source, slot.w, slot.d, slot.h);
        slot.root.add(model); slot.fallback.visible = false; slot.root.userData.externalModel = model;
      }
      console.info('[GTA V20] GLB environnement chargés:', { maisons: importedHouseSlots.length, arbres: trees.length, façades: importedCitySlots.length, succès: cityModels.length });
    } catch (e) { console.warn('[GTA V20] Certains modèles environnementaux ne sont pas disponibles ; fallbacks conservés.', e); }

    // Véhicules : le modèle sportif détaillé conserve ses clips glTF pour portes et volant.
    const [sedan, sport, suv] = await loadMany(['sedan','sport','suv']);
    if (!running) return;
    const nearbyCars = cars.filter(c => c.kind !== 'cop' && ['sport','suv','sedan'].includes(c.sk))
      .sort((a, b) => ((a.x - P.x) ** 2 + (a.z - P.z) ** 2) - ((b.x - P.x) ** 2 + (b.z - P.z) ** 2));
    for (const c of nearbyCars.slice(0, MAX_IMPORTED_CARS)) {
      const source = c.sk === 'sport' ? sport : c.sk === 'suv' ? suv : sedan;
      attachImportedCar(c, source);
    }
  }
  function makeCar(styleKey, x, z, ang, kind) {
    const st = STYLES[styleKey];
    const b = buildCar(st, pick(st.cols), styleKey);
    b.g.rotation.order = 'YXZ'; b.g.position.set(x, 0, z); b.g.rotation.y = ang;
    scene.add(b.g);
    const c = { paint: b.paint, driver: null, door: null, steerVis: 0, id: ++carId, sk: styleKey, st, g: b.g, mesh: b.m, bars: b.bars, x, z, ang, speed: 0, hp: styleKey === 'van' ? 130 : 100, kind, ai: null, stuck: 0, cruise: R(9, 14), copSpeed: 26, direct: false, noDirect: 0, revT: 0, wreckT: 0, hitCd: 0, lastBlink: 0, deploy: 0, smokeT: 0, pitch: 0, roll: 0, lastSpeed: 0, lastAng: ang };
    cars.push(c);
    if (kind === 'traffic' || kind === 'cop') attachDriver(c);
    const cachedCar = gltfCache[c.sk];
    if (cachedCar && cachedCar.then && kind !== 'cop') cachedCar.then(source => attachImportedCar(c, source));
    return c;
  }
  const seatOf = c => ({ x: c.st.W * 0.21, z: c.st.cabF - 0.95, y: Math.max(c.st.y0 + 0.12, c.st.roof - 0.9) });
  function attachDriver(c) {
    const cop = c.kind === 'cop' || c.sk === 'police', h = buildHuman(cop ? COP_OUTFIT : randomOutfit(), false), seat = seatOf(c);
    h.g.position.set(seat.x, 0, seat.z); h.g.scale.set(0.95, 0.95, 0.95);
    animateHuman(h, { mode: 'drive', hipY: seat.y }, 1);
    h.mesh.castShadow = false; c.g.add(h.g); c.driver = h;
  }
  function ensureDoor(c) {
    if (c.door) return c.door;
    const st = c.st, hw = st.W / 2, seat = seatOf(c), hz = seat.z + 0.75, len = 1.15;
    const PBd = new Batch(), GBd = new Batch(), yb = st.y0 + 0.2, yt = st.belt - 0.02;
    PBd.box(0.03, (yb + yt) / 2, -len / 2, 0.06, yt - yb, len, c.paint);
    facePoly(GBd, [[-hw * 0.07, st.belt, -0.05], [-hw * 0.07, st.belt, -len + 0.1], [-hw * 0.28, st.roof - 0.06, -len + 0.3], [-hw * 0.28, st.roof - 0.06, -0.15]], [1, 0.3, 0], hex2rgb(0x1a2d40));
    facePoly(GBd, [[-hw * 0.28, st.roof - 0.06, -0.15], [-hw * 0.28, st.roof - 0.06, -len + 0.3], [-hw * 0.07, st.belt, -len + 0.1], [-hw * 0.07, st.belt, -0.05]], [-1, -0.3, 0], hex2rgb(0x1a2d40));
    const g = new THREE.Group(); g.position.set(hw, 0, hz);
    g.add(new THREE.Mesh(PBd.geo(), paintMat)); g.add(new THREE.Mesh(GBd.geo(), glassMat));
    g.visible = false; c.g.add(g); c.door = { g, open: 0 };
    return c.door;
  }
  function setDoor(c, open) {
    if (!c.door) return;
    const previous = c.door.open || 0; c.door.open = open;
    c.door.g.rotation.y = -open * 1.15; c.door.g.visible = open > 0.001;
    if (c.importedDoorAction && ((previous < 0.55 && open >= 0.55) || (previous >= 0.55 && open < 0.55))) {
      const action = c.importedDoorAction, opening = open >= 0.55, clip = action.getClip();
      action.reset(); action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true;
      action.timeScale = opening ? 1 : -1; action.time = opening ? 0 : clip.duration; action.play();
    }
  }
  function carCircles(c) {
    const off = c.st.L / 2 - c.st.W / 2 - 0.1, s = Math.sin(c.ang), co = Math.cos(c.ang), r = c.st.W / 2 + 0.12;
    return [{ x: c.x + s * off, z: c.z + co * off, r }, { x: c.x - s * off, z: c.z - co * off, r }];
  }
  function removeCar(c) {
    scene.remove(c.g);
    if (c.importedModel) importedCarCount = Math.max(0, importedCarCount - 1);
    const i = cars.indexOf(c); if (i >= 0) cars.splice(i, 1);
  }

  // ---------- Humains : modèle anatomique détaillé sur squelette ----------
  const peds = [];
  const SHIRTS = [0xd94a3c, 0x3f7fc4, 0x3aa86a, 0xe8c23a, 0x8e5bb0, 0xe8ecef, 0xe0802a, 0x1f9a88, 0xf08ab8, 0x2b2f38, 0x6b7a8f, 0xb8c4d0];
  const PANTS = [0x3a5a8a, 0x2b3f63, 0x1f2a3d, 0x1b1b1b, 0x6b5a3a, 0x4a4a4a, 0x56667a];
  const SKINS = [0xf1c6a0, 0xd9a577, 0xa87048, 0x6e4a31, 0xffdbb4, 0xc68b5e];
  const HAIRS = [0x16110d, 0x3a2a1e, 0x6a4a2a, 0xb08a4a, 0x8a8a8a, 0x2a1810, 0x7a3a1a];
  // GTA Ragdoll V16 — squelette articulé avec contraintes physiques : bassin, 4 segments de colonne,
  // cou/tête, épaules-coudes-poignets et hanches-genoux-chevilles.
  // Rig humanoïde partagé par le joueur, tous les PNJ et les policiers.
  // 33 repères articulés : colonne segmentée, cervicales, clavicules, poignets,
  // chevilles et orteils. Ce rig de jeu ne prétend pas reproduire chaque os anatomique.
  const BN = ['hips', 'lumbar', 'spine', 'spineMid', 'chest', 'neck', 'head',
    'uL', 'fL', 'hL', 'uR', 'fR', 'hR', 'tL', 'sL', 'ftL', 'tR', 'sR', 'ftR',
    'lumbarMid', 'thoracicLow', 'thoracicUp', 'cervical1', 'cervical2', 'cervical3',
    'clavL', 'clavR', 'wL', 'wR', 'ankL', 'ankR', 'toeL', 'toeR'];
  const BI = {}; BN.forEach((n, i) => { BI[n] = i; });
  const RJ = [
    [0, 0.95, 0, -1], [0, 1.02, 0, 0], [0, 1.12, 0, 19], [0, 1.31, 0, 21], [0, 1.40, 0, 3], [0, 1.50, 0, 4], [0, 1.67, 0, 24],
    [0.2, 1.45, 0, 25], [0.2, 1.15, 0, 7], [0.2, 0.90, 0, 27], [-0.2, 1.45, 0, 26], [-0.2, 1.15, 0, 10], [-0.2, 0.90, 0, 28],
    [0.105, 0.93, 0, 0], [0.105, 0.50, 0, 13], [0.105, 0.08, 0, 29], [-0.105, 0.93, 0, 0], [-0.105, 0.50, 0, 16], [-0.105, 0.08, 0, 30],
    [0, 1.07, 0, 1], [0, 1.18, 0, 2], [0, 1.25, 0, 20], [0, 1.535, 0, 5], [0, 1.575, 0, 22], [0, 1.615, 0, 23],
    [0.10, 1.43, 0, 4], [-0.10, 1.43, 0, 4], [0.2, 0.93, 0, 8], [-0.2, 0.93, 0, 11],
    [0.105, 0.13, 0, 14], [-0.105, 0.13, 0, 17], [0.105, 0.06, 0.17, 15], [-0.105, 0.06, 0.17, 18]
  ];
  const humanCache = {};
  const MUSCLE_GROUPS = [
    { id: 'cervical-flexors', bones: ['neck', 'cervical1', 'cervical2'], spring: 1.10, damping: 1.08 },
    { id: 'cervical-extensors', bones: ['cervical2', 'cervical3', 'head'], spring: 1.12, damping: 1.12 },
    { id: 'trapezius', bones: ['chest', 'neck', 'clavL', 'clavR'], spring: 1.08, damping: 1.08 },
    { id: 'pectorals', bones: ['chest', 'spineMid', 'clavL', 'clavR'], spring: 1.05, damping: 1.05 },
    { id: 'rectus-abdominis-upper', bones: ['chest', 'spineMid'], spring: 1.12, damping: 1.12 },
    { id: 'rectus-abdominis-middle', bones: ['spineMid', 'thoracicUp', 'thoracicLow'], spring: 1.10, damping: 1.10 },
    { id: 'rectus-abdominis-lower', bones: ['thoracicLow', 'spine', 'lumbarMid', 'lumbar'], spring: 1.08, damping: 1.10 },
    { id: 'external-obliques-left', bones: ['spineMid', 'spine', 'lumbarMid', 'hips'], spring: 1.04, damping: 1.08 },
    { id: 'external-obliques-right', bones: ['spineMid', 'spine', 'lumbarMid', 'hips'], spring: 1.04, damping: 1.08 },
    { id: 'transverse-abdominis', bones: ['lumbar', 'lumbarMid', 'spine'], spring: 1.10, damping: 1.12 },
    { id: 'erector-spinae', bones: ['hips', 'lumbar', 'lumbarMid', 'spine', 'thoracicLow', 'thoracicUp', 'spineMid', 'chest'], spring: 1.16, damping: 1.16 },
    { id: 'deltoids-left', bones: ['clavL', 'uL'], spring: 1.06, damping: 1.06 },
    { id: 'deltoids-right', bones: ['clavR', 'uR'], spring: 1.06, damping: 1.06 },
    { id: 'biceps-left', bones: ['uL', 'fL'], spring: 1.08, damping: 1.06 },
    { id: 'biceps-right', bones: ['uR', 'fR'], spring: 1.08, damping: 1.06 },
    { id: 'triceps-left', bones: ['uL', 'fL'], spring: 1.08, damping: 1.08 },
    { id: 'triceps-right', bones: ['uR', 'fR'], spring: 1.08, damping: 1.08 },
    { id: 'forearm-flexors-extensors', bones: ['fL', 'fR', 'wL', 'wR', 'hL', 'hR'], spring: 1.04, damping: 1.06 },
    { id: 'gluteals', bones: ['hips', 'tL', 'tR'], spring: 1.12, damping: 1.12 },
    { id: 'quadriceps-left', bones: ['tL', 'sL'], spring: 1.12, damping: 1.10 },
    { id: 'quadriceps-right', bones: ['tR', 'sR'], spring: 1.12, damping: 1.10 },
    { id: 'hamstrings', bones: ['tL', 'tR', 'sL', 'sR'], spring: 1.10, damping: 1.12 },
    { id: 'gastrocnemius-soleus-left', bones: ['sL', 'ankL', 'ftL'], spring: 1.10, damping: 1.10 },
    { id: 'gastrocnemius-soleus-right', bones: ['sR', 'ankR', 'ftR'], spring: 1.10, damping: 1.10 },
    { id: 'tibialis-anterior', bones: ['ankL', 'ankR', 'ftL', 'ftR', 'toeL', 'toeR'], spring: 1.04, damping: 1.08 }
  ];
  const MUSCLE_PROFILE_BY_BONE = Object.create(null);
  for (const group of MUSCLE_GROUPS) for (const key of group.bones) {
    const old = MUSCLE_PROFILE_BY_BONE[key] || { spring: 0, damping: 0, count: 0 };
    old.spring += group.spring; old.damping += group.damping; old.count++;
    MUSCLE_PROFILE_BY_BONE[key] = old;
  }
  for (const key in MUSCLE_PROFILE_BY_BONE) {
    const m = MUSCLE_PROFILE_BY_BONE[key]; m.spring /= m.count; m.damping /= m.count;
  }

  const Wt = (a, b, w) => [BI[a], BI[b], w];
  const rgbs = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const mulc = (a, k) => [clamp(a[0] * k, 0, 255) | 0, clamp(a[1] * k, 0, 255) | 0, clamp(a[2] * k, 0, 255) | 0];
  const mixc = (a, b, t) => [lerp(a[0], b[0], t) | 0, lerp(a[1], b[1], t) | 0, lerp(a[2], b[2], t) | 0];
  const css = (a, al) => 'rgba(' + a[0] + ',' + a[1] + ',' + a[2] + ',' + (al === undefined ? 1 : al) + ')';

  // --- paramètres de la tête (ellipsoïde + traits du visage) ---
  const HCY = 1.685, HCZ = 0.005, HRX = 0.086, HRY = 0.118, HRZ = 0.101, HN = 52, HM = 38;
  const FEAT = [[0, 0.005, 0.011, 0.034, 0.011], [0, -0.03, 0.014, 0.013, 0.017], [0.017, -0.034, 0.008, 0.008, 0.007], [-0.017, -0.034, 0.008, 0.008, 0.007],
    [0.03, 0.042, 0.026, 0.01, 0.007], [-0.03, 0.042, 0.026, 0.01, 0.007], [0, 0.042, 0.02, 0.01, 0.006],
    [0.034, 0.012, 0.017, 0.012, -0.007], [-0.034, 0.012, 0.017, 0.012, -0.007], [0.054, -0.02, 0.022, 0.02, 0.005], [-0.054, -0.02, 0.022, 0.02, 0.005],
    [0, -0.05, 0.022, 0.006, 0.009], [0, -0.062, 0.02, 0.007, 0.007], [0, -0.1, 0.022, 0.016, 0.012]];
  function headPoint(a, vv) {
    const y = Math.cos(vv) * HRY, r = Math.sin(vv);
    let x = HRX * r * Math.cos(a), z = HRZ * r * Math.sin(a);
    const t = clamp((-y - 0.04) / 0.08, 0, 1); x *= 1 - 0.26 * t * t; z *= 1 - 0.1 * t * t;
    let yy = y; if (y > 0.06) z -= (y - 0.06) * 0.32;
    return [x, yy, z];
  }
  function headVertex(a, vv) {
    let p = headPoint(a, vv);
    if (p[2] > 0) {
      const nx = p[0] / (HRX * HRX), ny = p[1] / (HRY * HRY), nz = p[2] / (HRZ * HRZ), nl = Math.hypot(nx, ny, nz) || 1;
      let d = 0;
      for (const f of FEAT) { const dx = (p[0] - f[0]) / f[2], dy = (p[1] - f[1]) / f[3]; d += f[4] * Math.exp(-(dx * dx + dy * dy)); }
      p = [p[0] + nx / nl * d, p[1] + ny / nl * d, p[2] + nz / nl * d];
    }
    return [p[0], p[1] + HCY, p[2] + HCZ];
  }

  // --- textures ---
  function fabricTex() {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    g.fillStyle = 'rgb(190,190,190)'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) for (let x = 0; x < 256; x += 2) { const v = 184 + (((x + y) / 2) % 2 ? 9 : -5) + Math.random() * 7 | 0; g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; g.fillRect(x, y, 2, 2); }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.02 + Math.random() * 0.03) + ')'; g.fillRect(Math.random() * 256, 0, 1, 256); }
    return tex(c, true);
  }
  function denimTex() {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    g.fillStyle = 'rgb(176,180,190)'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x += 2) { const v = 172 + Math.sin((x + y) * 0.75) * 12 + Math.random() * 12 | 0; g.fillStyle = 'rgb(' + v + ',' + (v + 3) + ',' + (v + 9) + ')'; g.fillRect(x, y, 2, 1); }
    for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(235,240,250,' + (0.06 + Math.random() * 0.08) + ')'; g.fillRect(Math.random() * 256, Math.random() * 256, 1, 3 + Math.random() * 5); }
    return tex(c, true);
  }
  function hairTex() {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    g.fillStyle = 'rgb(150,150,150)'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { const v = 95 + Math.random() * 150 | 0, x = Math.random() * 256; g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',.55)'; g.fillRect(x, Math.random() * 256, 1 + (Math.random() < 0.3 ? 1 : 0), 20 + Math.random() * 90); }
    return tex(c, true);
  }
  function faceTex(skinHex, hairHex, female, beard) {
    const S = 512, K = S / 256, FH = S * 240 / 256, c = mkCanvas(S, S), g = c.getContext('2d'), sk = rgbs(skinHex), hc = rgbs(hairHex);
    g.fillStyle = css(sk); g.fillRect(0, 0, S, S);
    const gr = g.createLinearGradient(0, 0, 0, FH); gr.addColorStop(0, css(mulc(sk, 1.05))); gr.addColorStop(0.5, css(sk)); gr.addColorStop(1, css(mulc(sk, 0.84)));
    g.fillStyle = gr; g.fillRect(0, 0, S, FH); g.fillStyle = css(sk); g.fillRect(0, FH, S, S - FH);
    for (let i = 0; i < 2600; i++) { g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,235,220' : '120,70,50') + ',' + (0.025 + Math.random() * 0.04) + ')'; g.fillRect(Math.random() * S, Math.random() * FH, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5); }
    const P = (x, y) => { const rr = HRX * Math.sqrt(Math.max(0.0001, 1 - (y / HRY) * (y / HRY))), a = Math.acos(clamp(x / rr, -1, 1)); return [(1 - a / TAU) * S, Math.acos(clamp(y / HRY, -1, 1)) / Math.PI * FH]; };
    const iris = pick([[95, 62, 30], [62, 98, 128], [72, 118, 78], [42, 30, 20], [112, 88, 52]]);
    for (const sx of [1, -1]) {
      const [bx, by] = P(sx * 0.052, -0.02); const bl = g.createRadialGradient(bx, by, 0, bx, by, 28); bl.addColorStop(0, 'rgba(215,100,95,.16)'); bl.addColorStop(1, 'rgba(215,100,95,0)'); g.fillStyle = bl; g.fillRect(bx - 30, by - 30, 60, 60);
      const [ex, ey] = P(sx * 0.034, 0.012);
      g.fillStyle = css(mulc(sk, 0.8), 0.42); g.beginPath(); g.ellipse(ex, ey - K, 11.5 * K, 7 * K, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgb(241,237,231)'; g.beginPath(); g.ellipse(ex, ey, 8.6 * K, 4.6 * K, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(215,150,150,.8)'; g.beginPath(); g.arc(ex - sx * 7.4 * K, ey + 0.4 * K, 1.5 * K, 0, TAU); g.fill();
      const ir = g.createRadialGradient(ex, ey, 0, ex, ey, 4 * K); ir.addColorStop(0, css(mulc(iris, 1.15))); ir.addColorStop(0.75, css(iris)); ir.addColorStop(1, css(mulc(iris, 0.45)));
      g.fillStyle = ir; g.beginPath(); g.arc(ex, ey, 4 * K, 0, TAU); g.fill();
      g.fillStyle = 'rgb(8,6,6)'; g.beginPath(); g.arc(ex, ey, 1.9 * K, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(ex - 1.8 * K, ey - 2 * K, 1.3 * K, 1.3 * K);
      g.save(); g.beginPath(); g.ellipse(ex, ey, 8.6 * K, 4.6 * K, 0, 0, TAU); g.clip();
      g.fillStyle = css(mulc(sk, 0.75), 0.5); g.fillRect(ex - 10 * K, ey - 6 * K, 20 * K, 3 * K); g.restore();
      g.strokeStyle = 'rgba(25,15,12,.88)'; g.lineWidth = (female ? 2.4 : 1.7) * K; g.lineCap = 'round'; g.beginPath(); g.ellipse(ex, ey, 8.7 * K, 4.7 * K, 0, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
      g.strokeStyle = css(mulc(sk, 0.6), 0.35); g.lineWidth = 1.2 * K; g.beginPath(); g.ellipse(ex, ey - 2.2 * K, 8.4 * K, 4.3 * K, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
      g.strokeStyle = 'rgba(25,15,12,.28)'; g.lineWidth = 1 * K; g.beginPath(); g.ellipse(ex, ey, 8.4 * K, 4.3 * K, 0, 0.1, Math.PI - 0.1); g.stroke();
      if (female) { g.strokeStyle = 'rgba(15,8,6,.8)'; g.lineWidth = 0.9 * K; for (let i = 0; i < 9; i++) { const a = Math.PI * (1.1 + i * 0.1), px = ex + Math.cos(a) * 8.7 * K, py = ey + Math.sin(a) * 4.7 * K; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * 2.6 * K, py + Math.sin(a) * 3.4 * K - 1.2 * K); g.stroke(); } }
      const [b0x, b0y] = P(sx * 0.012, 0.042), [b1x, b1y] = P(sx * 0.054, 0.05);
      g.lineCap = 'round'; for (let i = 0; i < 60; i++) { const t = Math.random(), x = lerp(b0x, b1x, t), y = lerp(b0y, b1y, t) - Math.sin(Math.PI * t) * 3.2 * K + (Math.random() - 0.5) * (female ? 2.2 : 3.6) * K; g.strokeStyle = css(mulc(hc, 0.7 + Math.random() * 0.4), 0.8); g.lineWidth = 1 * K; g.beginPath(); g.moveTo(x, y); g.lineTo(x + sx * 3.4 * K, y - 1.3 * K * (t < 0.5 ? 1 : -0.3)); g.stroke(); }
      const [nx0, ny0] = P(sx * 0.016, -0.034); g.fillStyle = 'rgba(40,20,18,.6)'; g.beginPath(); g.ellipse(nx0, ny0, 2.6 * K, 1.6 * K, 0, 0, TAU); g.fill();
      const [s0x, s0y] = P(sx * 0.014, 0.0), [s1x, s1y] = P(sx * 0.024, -0.032); g.strokeStyle = 'rgba(60,30,25,.14)'; g.lineWidth = 2.2 * K; g.beginPath(); g.moveTo(s0x, s0y); g.lineTo(s1x, s1y); g.stroke();
      const [m0x, m0y] = P(sx * 0.026, -0.04), [m1x, m1y] = P(sx * 0.031, -0.068); g.strokeStyle = 'rgba(60,30,25,.09)'; g.lineWidth = 2.2 * K; g.beginPath(); g.moveTo(m0x, m0y); g.lineTo(m1x, m1y); g.stroke();
    }
    const [tx, ty] = P(0, -0.03); g.fillStyle = 'rgba(255,230,210,.16)'; g.beginPath(); g.ellipse(tx, ty, 4 * K, 3 * K, 0, 0, TAU); g.fill();
    const lip = mixc(sk, female ? [188, 58, 70] : [165, 85, 85], female ? 0.66 : 0.5);
    const [ux, uy] = P(0, -0.052), [lx, ly] = P(0, -0.064), [mx0, my0] = P(-0.024, -0.057), [mx1, my1] = P(0.024, -0.057);
    g.fillStyle = css(mulc(lip, 0.88), 0.92); g.beginPath(); g.ellipse(ux, uy, 10 * K, 3 * K, 0, 0, TAU); g.fill();
    g.fillStyle = css(lip, 0.88); g.beginPath(); g.ellipse(lx, ly, 9 * K, 3.5 * K, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.ellipse(lx, ly - 0.5 * K, 4 * K, 1 * K, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(60,20,22,.85)'; g.lineWidth = 1.5 * K; g.beginPath(); g.moveTo(mx0, my0); g.quadraticCurveTo((mx0 + mx1) / 2, my0 + 0.8 * K, mx1, my1); g.stroke();
    if (beard || (!female && Math.random() < 0.3)) for (let i = 0; i < 1400; i++) { const [px, py] = P((Math.random() - 0.5) * 0.12, -0.11 + Math.random() * 0.058); g.fillStyle = 'rgba(30,22,18,' + (0.08 + Math.random() * 0.1) + ')'; g.fillRect(px, py, 1.1, 1.1); }
    if (Math.random() < 0.25) for (let i = 0; i < 70; i++) { const [px, py] = P((Math.random() - 0.5) * 0.09, -0.03 + Math.random() * 0.035); g.fillStyle = 'rgba(150,90,60,.25)'; g.fillRect(px, py, 1.6, 1.6); }
    return tex(c, true);
  }

  // --- matériaux (5 groupes : peau, tissu, jean, cheveux, accessoires) ---
  const fabMap = fabricTex(), denMap = denimTex(), hairMap = hairTex();
  const clothMat = new THREE.MeshStandardMaterial({ map: fabMap, bumpMap: fabMap, bumpScale: 0.09, vertexColors: true, roughness: 0.94, metalness: 0, skinning: true });
  const denimMat = new THREE.MeshStandardMaterial({ map: denMap, bumpMap: denMap, bumpScale: 0.13, vertexColors: true, roughness: 0.91, metalness: 0, skinning: true });
  const hairMat = new THREE.MeshStandardMaterial({ map: hairMap, bumpMap: hairMap, bumpScale: 0.08, vertexColors: true, roughness: 0.86, metalness: 0, skinning: true });
  const trimH = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, skinning: true });
  disposables.push(fabMap, denMap, hairMap, clothMat, denimMat, hairMat, trimH); envMats.push(clothMat, denimMat, hairMat, trimH);
  const skinMats = {};
  function skinMatFor(sp) {
    const hh = (sp.hair === null || sp.hair === undefined) ? 0x2a1810 : sp.hair;
    const key = sp.skin + '_' + hh + '_' + (sp.female ? 1 : 0) + (sp.beard ? 'b' : '');
    if (!skinMats[key]) { const m = new THREE.MeshStandardMaterial({ map: faceTex(sp.skin, hh, !!sp.female, !!sp.beard), vertexColors: true, roughness: 0.6, metalness: 0, skinning: true }); disposables.push(m); envMats.push(m); skinMats[key] = m; }
    return skinMats[key];
  }

  // --- constructeurs de formes ---
  function tubeA(B, rings, seg, o) {
    o = o || {};
    if (seg >= 12) seg = Math.round(seg * 1.4);
    const V = [], T = [], tile = o.tile || 0.25, n = seg + 1, o0 = B.p.length / 3;
    let vAcc = 0;
    rings.forEach((r, k) => {
      if (k > 0) vAcc += Math.abs(r.y - rings[k - 1].y) / tile;
      const per = TAU * (r.rx + (r.rzf + r.rzb) / 2) / 2 / tile;
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), bl = 0.5 + 0.5 * clamp(sa * 3, -1, 1), rz = lerp(r.rzb, r.rzf, bl);
        const w = r.wob ? 1 + r.wob * Math.sin(a * 5 + r.y * 37) : 1;
        V.push([r.x + ca * r.rx * w, r.y, r.z + sa * rz * w, r.col, r.sk, o.skin ? [0.5, 0.023] : [i / seg * per, vAcc]]);
      }
    });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) { const a = k * n + i, b = a + 1, c = (k + 1) * n + i, d = c + 1; T.push([a, b, d], [a, d, c]); }
    const dir = c => { let best = rings[0], bd = 1e9; for (const r of rings) { const d = Math.abs(r.y - c[1]); if (d < bd) { bd = d; best = r; } } return [c[0] - best.x, 0, c[2] - best.z]; };
    B.emit(V, T, [1, 1, 1], dir, v => v[3], v => v[4], v => v[5]);
    for (let k = 0; k < rings.length; k++) {
      const i0 = (o0 + k * n) * 3, i1 = (o0 + k * n + seg) * 3;
      const ax = B.n[i0] + B.n[i1], ay = B.n[i0 + 1] + B.n[i1 + 1], az = B.n[i0 + 2] + B.n[i1 + 2], l = Math.hypot(ax, ay, az) || 1;
      B.n[i0] = B.n[i1] = ax / l; B.n[i0 + 1] = B.n[i1 + 1] = ay / l; B.n[i0 + 2] = B.n[i1 + 2] = az / l;
    }
    if (o.capBottom) {
      const r = rings[0], W = [[r.x, r.y, r.z, r.col, r.sk, [0, 0]]], U = [];
      for (let i = 0; i < seg; i++) { const a = i / seg * TAU; W.push([r.x + Math.cos(a) * r.rx, r.y, r.z + Math.sin(a) * r.rzf, r.col, r.sk, [0, 0]]); }
      for (let i = 0; i < seg; i++) U.push([0, 1 + i, 1 + (i + 1) % seg]);
      B.emit(W, U, [1, 1, 1], () => [0, -1, 0], v => v[3], v => v[4], v => v[5]);
    }
  }
  function loftShoe(B, x0, col, sole) {
    // Coupe transversale elliptique le long du pied : talon, voûte, avant-pied et bout arrondi.
    const st = [
      { z: -0.105, w: 0.030, h: 0.020, y: 0.043 },
      { z: -0.085, w: 0.045, h: 0.029, y: 0.047 },
      { z: -0.045, w: 0.052, h: 0.033, y: 0.051 },
      { z:  0.015, w: 0.057, h: 0.035, y: 0.052 },
      { z:  0.075, w: 0.059, h: 0.032, y: 0.049 },
      { z:  0.130, w: 0.055, h: 0.028, y: 0.045 },
      { z:  0.180, w: 0.045, h: 0.022, y: 0.039 },
      { z:  0.212, w: 0.026, h: 0.014, y: 0.034 }
    ];
    const seg = 18, n = seg, V = [], T = [], foot = x0 > 0 ? 'ftL' : 'ftR', toe = x0 > 0 ? 'toeL' : 'toeR';
    const shoeSkin = z => { const toeWeight = clamp((z - 0.035) / 0.15, 0, 1); return [BI[foot], BI[toe], 1 - toeWeight]; };
    for (const q of st) for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU;
      V.push([x0 + Math.cos(a) * q.w, Math.max(0.012, q.y + Math.sin(a) * q.h), q.z, col, shoeSkin(q.z), [0, 0]]);
    }
    for (let k = 0; k < st.length - 1; k++) for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg, a = k * n + i, b = k * n + j, c = (k + 1) * n + i, d = (k + 1) * n + j;
      T.push([a, b, d], [a, d, c]);
    }
    B.emit(V, T, [1, 1, 1], c => [c[0] - x0, c[1] - 0.045, 0], v => v[3], v => v[4], v => v[5]);
    for (const end of [0, st.length - 1]) {
      const q = st[end], W = [[x0, q.y, q.z, col, shoeSkin(q.z), [0, 0]]], U = [];
      for (let i = 0; i < seg; i++) { const a = i / seg * TAU; W.push([x0 + Math.cos(a) * q.w, Math.max(0.012, q.y + Math.sin(a) * q.h), q.z, col, shoeSkin(q.z), [0, 0]]); }
      for (let i = 0; i < seg; i++) U.push([0, 1 + i, 1 + (i + 1) % seg]);
      B.emit(W, U, [1, 1, 1], () => [0, 0, end === 0 ? -1 : 1], v => v[3], v => v[4], v => v[5]);
    }
  }
  function ringR(y, rx, rzf, rzb, zc, col, sk, x, wob) { return { x: x || 0, y, z: zc || 0, rx, rzf, rzb, col, sk, wob: (wob || 0) * 0.3 }; }

  function humanGeom(sp) {
    const key = JSON.stringify(sp);
    if (humanCache[key]) return humanCache[key];
    const SB = new Batch(), CB = new Batch(), DB = new Batch(), HB = new Batch(), TB2 = new Batch();
    const setSk = i => { SB.sk = CB.sk = DB.sk = HB.sk = TB2.sk = i; };
    const f = sp.fat || 1, fem = !!sp.female, sh = fem ? 0.9 : 1, hp = fem ? 1.08 : 1, bust = fem ? 0.022 : 0;
    const WHITE3 = [1, 1, 1], shirt = hex2rgb(sp.shirt), pants = hex2rgb(sp.pants), shoeC = hex2rgb(sp.shoes), beltC = hex2rgb(0x20160f), collar = shade(shirt, 1.12);
    const hairC = (sp.hair === null || sp.hair === undefined) ? hex2rgb(0x2a1810) : hex2rgb(sp.hair);
    const Wh = Wt('hips', 'hips', 1);
    const bl2 = (p, q, t) => Wt(p, q, 1 - clamp(t, 0, 1));
    const wT = y => (y <= 0.95 ? Wh
      : y < 1.02 ? bl2('hips', 'lumbar', (y - 0.95) / 0.07)
      : y < 1.07 ? bl2('lumbar', 'lumbarMid', (y - 1.02) / 0.05)
      : y < 1.12 ? bl2('lumbarMid', 'spine', (y - 1.07) / 0.05)
      : y < 1.18 ? bl2('spine', 'thoracicLow', (y - 1.12) / 0.06)
      : y < 1.25 ? bl2('thoracicLow', 'thoracicUp', (y - 1.18) / 0.07)
      : y < 1.31 ? bl2('thoracicUp', 'spineMid', (y - 1.25) / 0.06)
      : y < 1.40 ? bl2('spineMid', 'chest', (y - 1.31) / 0.09)
      : y < 1.50 ? bl2('chest', 'neck', (y - 1.40) / 0.10)
      : y < 1.535 ? bl2('neck', 'cervical1', (y - 1.50) / 0.035)
      : y < 1.575 ? bl2('cervical1', 'cervical2', (y - 1.535) / 0.04)
      : y < 1.615 ? bl2('cervical2', 'cervical3', (y - 1.575) / 0.04)
      : bl2('cervical3', 'head', (y - 1.615) / 0.055));
    // silhouette du buste : [y, demi-largeur, avant, arrière, décalage z] (bassin, taille, côtes, pectoraux, épaules, trapèzes)
    const TOR = [[0.8, 0.12, 0.084, 0.094, 0], [0.84, 0.17, 0.098, 0.108, 0], [0.9, 0.186, 0.104, 0.122, 0], [0.96, 0.184, 0.104, 0.118, 0], [1.02, 0.166, 0.098, 0.106, 0], [1.1, 0.142, 0.092, 0.094, 0],
      [1.18, 0.146, 0.098, 0.097, 0.002], [1.26, 0.158, 0.108, 0.1, 0.004], [1.33, 0.172, 0.121, 0.104, 0.008], [1.4, 0.182, 0.118, 0.106, 0.004], [1.45, 0.168, 0.098, 0.1, -0.002],
      [1.48, 0.122, 0.08, 0.084, -0.004], [1.505, 0.09, 0.066, 0.068, -0.004], [1.525, 0.07, 0.058, 0.058, 0]];
    const torAt = y => {
      for (let i = 0; i < TOR.length - 1; i++) { const p = TOR[i], q = TOR[i + 1]; if (y <= q[0]) { const t = clamp((y - p[0]) / (q[0] - p[0]), 0, 1); return [lerp(p[1], q[1], t), lerp(p[2], q[2], t), lerp(p[3], q[3], t), lerp(p[4], q[4], t)]; } }
      const l = TOR[TOR.length - 1]; return [l[1], l[2], l[3], l[4]];
    };
    const fxw = y => lerp(hp, sh, clamp((y - 1.1) / 0.3, 0, 1)) * f;
    const trRing = (y, d, col, wob) => { const t = torAt(y); return ringR(y, t[0] * fxw(y) + d, t[1] + d + (y > 1.3 && y < 1.44 ? bust : 0), t[2] + d, t[3], col, wT(y), 0, wob || 0); };
    const bulky = sp.top === 'jacket' || sp.top === 'blazer' || sp.top === 'hoodie', dS = bulky ? 0.011 : 0.007;
    const jk = sp.top === 'jacket' || sp.top === 'blazer';
    // pantalon : bassin
    tubeA(DB, [0.8, 0.84, 0.9, 0.96, 1.02, 1.07].map(y => trRing(y, 0.004, pants, 0.008)), 18, { capBottom: true });
    // haut : buste avec taille, côtes, pectoraux, épaules
    const hemY = jk ? 0.88 : 0.86;
    tubeA(CB, [hemY, 0.92, 0.96, 1.02, 1.1, 1.18, 1.26, 1.33, 1.4, 1.45, 1.48, 1.505].map(y => trRing(y, dS + (y === hemY ? 0.004 : 0), shirt, y < 1.3 ? 0.014 : 0.006)).concat([ringR(1.528, 0.07, 0.058, 0.058, 0, collar, Wt('chest', 'neck', 0.6))]), 20);
    if (jk) tubeA(TB2, [0.862, 0.905].map(y => trRing(y, dS + 0.008, shade(shirt, 0.55), 0)), 20);
    // cou
    tubeA(SB, [ringR(1.49, 0.058, 0.056, 0.058, 0, WHITE3, Wt('chest', 'neck', 0.5)), ringR(1.54, 0.05, 0.05, 0.05, 0, WHITE3, Wt('neck', 'neck', 1)), ringR(1.6, 0.049, 0.049, 0.049, 0, WHITE3, bl2('neck', 'head', 0.5))], 14, { skin: true });
    const wArm = (clav, u, fo, wr, hd) => y => (y >= 1.40 ? Wt(clav, u, clamp((y - 1.40) / 0.08, 0, 1))
      : y >= 1.22 ? Wt(u, u, 1)
      : y >= 1.12 ? Wt(u, fo, (y - 1.12) / 0.10)
      : y >= 0.97 ? Wt(fo, fo, 1)
      : y >= 0.93 ? Wt(fo, wr, (y - 0.93) / 0.04)
      : y >= 0.90 ? Wt(wr, hd, (y - 0.90) / 0.03)
      : Wt(hd, hd, 1));
    const wLeg = (th, sh2, ank, ft) => y => (y >= 0.56 ? Wt(th, th, 1)
      : y >= 0.44 ? Wt(th, sh2, (y - 0.44) / 0.12)
      : y >= 0.16 ? Wt(sh2, sh2, 1)
      : y >= 0.12 ? Wt(sh2, ank, (y - 0.12) / 0.04)
      : y >= 0.08 ? Wt(ank, ft, (y - 0.08) / 0.04)
      : Wt(ft, ft, 1));
    // [y, rayon latéral, rayon avant, rayon arrière, décalage x] : deltoïde, biceps, coude, avant-bras, poignet
    const ARM = [[1.486, 0.038, 0.039, 0.039, -0.042], [1.463, 0.059, 0.061, 0.060, -0.026], [1.425, 0.068, 0.071, 0.068, -0.008], [1.385, 0.067, 0.070, 0.066, 0], [1.345, 0.066, 0.071, 0.064, 0], [1.30, 0.064, 0.067, 0.062, 0], [1.255, 0.060, 0.062, 0.058, 0], [1.22, 0.056, 0.057, 0.055, 0], [1.17, 0.052, 0.054, 0.052, 0],
      [1.12, 0.053, 0.055, 0.052, 0], [1.075, 0.054, 0.055, 0.051, 0], [1.03, 0.050, 0.049, 0.047, 0], [0.99, 0.045, 0.044, 0.042, 0], [0.965, 0.040, 0.039, 0.037, 0], [0.945, 0.037, 0.035, 0.034, 0], [0.925, 0.034, 0.032, 0.031, 0], [0.905, 0.030, 0.028, 0.028, 0]];
    for (const sg of [1, -1]) {
      const u = sg > 0 ? 'uL' : 'uR', fo = sg > 0 ? 'fL' : 'fR', hd = sg > 0 ? 'hL' : 'hR', clav = sg > 0 ? 'clavL' : 'clavR', wr = sg > 0 ? 'wL' : 'wR', ax = sg * 0.2, wa = wArm(clav, u, fo, wr, hd);
      const mk = (r, k, col, d, sk) => ringR(r[0], r[1] * k + d, r[2] * k + d, r[3] * k + d, 0, col, wa(r[0]), ax + sg * r[4], 0.018);
      const sleeveTo = sp.long ? 0.945 : 1.3;
      tubeA(CB, ARM.filter(r => r[0] >= sleeveTo - 1e-6).map(r => mk(r, f > 1 ? 1.03 : 1, shirt, bulky ? 0.009 : 0.006)), 14);
      tubeA(SB, ARM.filter(r => r[0] <= (sp.long ? 1.0 : 1.32)).map(r => mk(r, 1, WHITE3, 0)), 12, { skin: true });
      if (sp.top === 'jacket' || sp.top === 'blazer') { const cc = shade(shirt, 0.55); tubeA(TB2, [ARM[10], ARM[9]].map(r => mk(r, 1, cc, 0.016)), 12); }
      setSk(BI[u]); CB.sphere(ax - sg * 0.016, 1.43, 0, 0.062, 0.044, 0.06, shirt, 12, 9);
      // main : poignet, paume, doigts, pouce (reliés à l'avant-bras)
      const PM = [[0.8, 0.043, 0.017, 0.017], [0.825, 0.046, 0.019, 0.019], [0.855, 0.045, 0.021, 0.022], [0.885, 0.04, 0.023, 0.024], [0.912, 0.034, 0.028, 0.028]];
      tubeA(SB, PM.map(r => ringR(r[0], r[1], r[2], r[3], 0.004, WHITE3, wa(r[0]), ax)), 12, { skin: true, capBottom: true });
      setSk(BI[hd]);
      for (let k = 0; k < 4; k++) {
        const fx = ax + sg * (-0.0315 + k * 0.021), L = [1.0, 1.1, 1.0, 0.8][k], rr = [0.0098, 0.0095, 0.0088, 0.0078];
        tubeA(SB, [0, 1, 2, 3].map(j => ringR(0.8 - j * 0.035 * L, rr[j], rr[j], rr[j], 0.004 + 0.003 * j * j * 0.6 * L, WHITE3, Wt(hd, hd, 1), fx)), 8, { skin: true });
        setSk(BI[hd]); SB.sphere(fx, 0.8 - 3.45 * 0.035 * L, 0.004 + 0.003 * 9 * 0.6 * L, 0.0068, 0.0068, 0.0068, WHITE3, 6, 5);
      }
      tubeA(SB, [0, 1, 2, 3].map(j => ringR(0.875 - j * 0.026, 0.0125 - j * 0.0014, 0.0125 - j * 0.0014, 0.0125 - j * 0.0014, 0.014 + j * 0.011, WHITE3, Wt(hd, hd, 1), ax - sg * (0.044 - j * 0.004))), 8, { skin: true });
      if (sg > 0 && sp.watch) { setSk(BI[fo]); TB2.box(ax, 0.935, 0, 0.07, 0.026, 0.066, 0x26262b); TB2.box(ax, 0.935, 0.0, 0.074, 0.01, 0.07, 0xb8bcc2); setSk(BI[hd]); }
      // jambes : quadriceps, genou, mollet, cheville (jean plus ample que la jambe)
      const th = sg > 0 ? 'tL' : 'tR', sh2 = sg > 0 ? 'sL' : 'sR', ank = sg > 0 ? 'ankL' : 'ankR', ft = sg > 0 ? 'ftL' : 'ftR', toe = sg > 0 ? 'toeL' : 'toeR', lx = sg * 0.105, wl = wLeg(th, sh2, ank, ft);
      const lg = [[0.87, 0.086, 0.094, 0.102], [0.83, 0.097, 0.105, 0.114], [0.79, 0.104, 0.112, 0.120], [0.75, 0.105, 0.114, 0.121], [0.71, 0.101, 0.110, 0.116], [0.67, 0.092, 0.100, 0.105], [0.62, 0.083, 0.089, 0.094], [0.57, 0.075, 0.080, 0.085], [0.53, 0.070, 0.074, 0.079], [0.49, 0.069, 0.073, 0.078], [0.45, 0.073, 0.078, 0.085], [0.41, 0.080, 0.086, 0.093], [0.37, 0.081, 0.087, 0.094], [0.33, 0.077, 0.082, 0.090], [0.29, 0.070, 0.076, 0.083], [0.25, 0.064, 0.069, 0.076], [0.21, 0.059, 0.064, 0.070], [0.17, 0.054, 0.058, 0.064], [0.13, 0.052, 0.056, 0.062], [0.09, 0.053, 0.058, 0.063]];
      const lgP = sp.shorts ? lg.filter(r => r[0] >= 0.56).concat([[0.5, 0.066, 0.07, 0.07]]) : lg;
      tubeA(DB, lgP.map(r => ringR(r[0], r[1] * (r[0] > 0.6 ? f : 1) + 0.005, r[2] + 0.005, r[3] + 0.005, 0, pants, wl(r[0]), lx, 0.010)), 20);
      if (sp.shorts) tubeA(SB, lg.filter(r => r[0] <= 0.5 && r[0] >= 0.1).map(r => ringR(r[0], r[1] * 0.92, r[2] * 0.92, r[3] * 0.94, 0, WHITE3, wl(r[0]), lx)), 14, { skin: true });
      loftShoe(TB2, lx, shoeC);
      setSk(BI[ft]);
      // Semelle elliptique et arrondie, liée au pied au lieu de trois pavés rectangulaires.
      TB2.sphere(lx, 0.027, 0.055, 0.054, 0.012, 0.145, sp.shoes > 0xaaaaaa ? 0x303238 : 0x17191d, 18, 10);
      // Lacets fins et discrets sur le dessus de la chaussure.
      for (let k = 0; k < 3; k++) TB2.box(lx, 0.083, 0.018 + k * 0.032, 0.038, 0.0045, 0.008, 0xe8e4dc);
    }
    // détails du torse
    setSk(BI.hips);
    for (const sx of [-1, 1]) { DB.box(sx * 0.078, 0.8, -0.118, 0.075, 0.08, 0.01, shade(pants, 0.82)); DB.box(sx * 0.078, 0.835, -0.121, 0.07, 0.008, 0.008, shade(pants, 1.3)); }
    setSk(BI.chest);
    if (sp.top === 'jacket') for (const sx of [-1, 1]) CB.box(sx * 0.1, 1.06, 0.118, 0.075, 0.026, 0.016, shade(shirt, 0.8));
    if (sp.top === 'hoodie') {
      tubeA(CB, [ringR(1.47, 0.1, 0.05, 0.09, -0.03, shirt, Wt('chest', 'neck', 0.5)), ringR(1.54, 0.105, 0.045, 0.12, -0.06, shirt, Wt('neck', 'neck', 1)), ringR(1.62, 0.095, 0.04, 0.115, -0.075, shirt, Wt('neck', 'head', 0.5)), ringR(1.68, 0.075, 0.03, 0.1, -0.08, shirt, Wt('head', 'head', 1))], 14);
      CB.box(0, 1.02, 0.118, 0.24, 0.1, 0.03, shade(shirt, 0.92));
      for (const sx of [-1, 1]) CB.box(sx * 0.035, 1.38, 0.125, 0.008, 0.14, 0.008, 0xe8e4dc);
    }
    if (sp.jacket) { CB.box(0, 1.28, 0.131, 0.012, 0.34, 0.012, 0x15151a); for (const sx of [-1, 1]) CB.box(sx * 0.036, 1.49, 0.07, 0.07, 0.04, 0.03, shade(shirt, 0.85)); }
    // Petites coutures et poches pour casser l'aspect de bloc des vêtements.
    if (sp.jacket || sp.top === 'hoodie' || sp.top === 'blazer') {
      setSk(BI.chest);
      for (const sx of [-1, 1]) {
        CB.box(sx * 0.105, 1.075, 0.137, 0.075, 0.065, 0.012, shade(shirt, 0.78));
        TB2.box(sx * 0.105, 1.075, 0.145, 0.058, 0.003, 0.003, shade(shirt, 1.22));
      }
      CB.box(0, 1.255, 0.137, 0.004, 0.28, 0.004, shade(shirt, 0.72));
    }
    if (sp.pack) { CB.box(0, 1.3, -0.16, 0.3, 0.4, 0.12, 0x3a4a5c); for (const sx of [-1, 1]) CB.box(sx * 0.1, 1.33, 0, 0.04, 0.26, 0.19, 0x2f3b4a); }
    if (sp.bag) { setSk(BI.hips); TB2.box(0.21, 0.93, 0.02, 0.07, 0.19, 0.17, 0x6b4a2f); TB2.box(0.21, 0.99, 0.02, 0.075, 0.02, 0.175, 0x3a2a1c); setSk(BI.chest); }
    if (sp.badge) { TB2.sphere(0.11, 1.36, 0.128, 0.015, 0.015, 0.008, 0xd4af37, 6, 4); for (const sx of [-1, 1]) TB2.box(sx * 0.2, 1.485, 0, 0.09, 0.02, 0.11, 0x0b1324); }
    // tête
    setSk(BI.head);
    {
      const V = [], T = [], n = HN + 1;
      for (let j = 0; j <= HM; j++) for (let i = 0; i <= HN; i++) { const a = i / HN * TAU, vv = j / HM * Math.PI; V.push([...headVertex(a, vv), WHITE3, Wt('head', 'head', 1), [1 - i / HN, 1 - (j / HM) * (240 / 256)]]); }
      for (let j = 0; j < HM; j++) for (let i = 0; i < HN; i++) { const a = j * n + i, b = a + 1, c = (j + 1) * n + i, d = c + 1; T.push([a, b, d], [a, d, c]); }
      const o0 = SB.p.length / 3;
      SB.emit(V, T, WHITE3, c => [c[0], c[1] - HCY, c[2] - HCZ], v => v[3], v => v[4], v => v[5]);
      for (let j = 0; j <= HM; j++) { const i0 = (o0 + j * n) * 3, i1 = (o0 + j * n + HN) * 3, ax = SB.n[i0] + SB.n[i1], ay = SB.n[i0 + 1] + SB.n[i1 + 1], az = SB.n[i0 + 2] + SB.n[i1 + 2], l = Math.hypot(ax, ay, az) || 1; SB.n[i0] = SB.n[i1] = ax / l; SB.n[i0 + 1] = SB.n[i1 + 1] = ay / l; SB.n[i0 + 2] = SB.n[i1 + 2] = az / l; }
    }
    for (const sx of [-1, 1]) { SB.sphere(sx * 0.081, HCY + 0.002, HCZ - 0.004, 0.012, 0.03, 0.021, WHITE3, 8, 6); }
    // cheveux / barbe
    const shell = (mask, k, uvk, col) => {
      const V = [], T = [], n = HN + 1;
      for (let j = 0; j <= HM; j++) for (let i = 0; i <= HN; i++) {
        const a = i / HN * TAU, vv = j / HM * Math.PI, p = headPoint(a, vv), q = 1 + (Math.sin(i * 2.3 + j * 1.7) * 0.012);
        V.push([p[0] * k * q, (p[1]) * k * q + HCY, p[2] * k * q + HCZ, col, Wt('head', 'head', 1), [i / HN * uvk, p[1] * 7], mask(p)]);
      }
      for (let j = 0; j < HM; j++) for (let i = 0; i < HN; i++) {
        const a = j * n + i, b = a + 1, c = (j + 1) * n + i, d = c + 1;
        if (V[a][6] && V[b][6] && V[c][6] && V[d][6]) T.push([a, b, d], [a, d, c]);
      }
      return { V, T };
    };
    const hs = sp.hs || 'short';
    if (hs !== 'bald' && sp.hair !== null && sp.hair !== undefined) {
      const thick = hs === 'buzz' ? 1.02 : hs === 'long' ? 1.07 : 1.055;
      const hl = p => lerp(hs === 'long' ? -0.085 : -0.05, hs === 'buzz' ? 0.085 : 0.074, clamp((p[2] + 0.03) / 0.08, 0, 1));
      const hr = shell(p => p[1] > hl(p) && !(p[2] > 0.02 && p[1] < 0.07), thick, 3, hairC);
      HB.emit(hr.V, hr.T, [1, 1, 1], c => [c[0], c[1] - HCY, c[2] - HCZ], v => v[3], v => v[4], v => v[5]);
      if (hs === 'long') tubeA(HB, [ringR(1.62, 0.088, 0.02, 0.044, -0.05, hairC, Wt('head', 'head', 1)), ringR(1.54, 0.09, 0.022, 0.046, -0.06, hairC, Wt('neck', 'chest', 0.5)), ringR(1.46, 0.086, 0.022, 0.04, -0.07, hairC, Wt('chest', 'chest', 1)), ringR(1.38, 0.072, 0.018, 0.03, -0.07, hairC, Wt('chest', 'chest', 1))], 12, { tile: 0.2 });
      if (hs === 'bun') { setSk(BI.head); HB.sphere(0, HCY + 0.1, HCZ - 0.075, 0.045, 0.04, 0.045, hairC, 10, 8); }
      if (hs === 'pony') tubeA(HB, [ringR(1.76, 0.026, 0.026, 0.026, -0.1, hairC, Wt('head', 'head', 1)), ringR(1.66, 0.026, 0.026, 0.026, -0.14, hairC, Wt('head', 'head', 1)), ringR(1.54, 0.02, 0.02, 0.02, -0.15, hairC, Wt('neck', 'chest', 0.5)), ringR(1.46, 0.012, 0.012, 0.012, -0.14, hairC, Wt('chest', 'chest', 1))], 8, { tile: 0.2 });
    }
    if (sp.beard) {
      const br = shell(p => p[1] < -0.036 && p[1] > -0.11 && p[2] > -0.005 && Math.abs(p[0]) < 0.066, 1.035, 3, hairC);
      HB.emit(br.V, br.T, [1, 1, 1], c => [c[0], c[1] - HCY, c[2] - HCZ], v => v[3], v => v[4], v => v[5]);
    }
    setSk(BI.head);
    if (sp.glasses) { for (const sx of [-1, 1]) TB2.box(sx * 0.036, HCY + 0.02, HCZ + 0.1, 0.04, 0.026, 0.006, 0x101014); TB2.box(0, HCY + 0.025, HCZ + 0.102, 0.02, 0.005, 0.005, 0x101014); }
    if (sp.hat) {
      const hc = hex2rgb(sp.hat);
      TB2.cyl(0, HCY + 0.07, 0, 0.105, 0.105, 0.1, 0.1, 0.065, 14, hc); TB2.cyl(0, HCY + 0.06, 0, 0.12, 0.13, 0.12, 0.13, 0.02, 14, hc); TB2.box(0, HCY + 0.067, 0.125, 0.21, 0.012, 0.095, hc);
    }
    setSk(-1);
    const geo = combineSkinned([SB, CB, DB, HB, TB2]);
    humanCache[key] = geo; return geo;
  }
  function combineSkinned(batches) {
    const g = new THREE.BufferGeometry(), p = [], n = [], c = [], u = [], si = [], sw = [], idx = [], groups = [];
    let vo = 0;
    batches.forEach((b, mi) => {
      const start = idx.length;
      for (let i = 0; i < b.i.length; i++) idx.push(b.i[i] + vo);
      for (let i = 0; i < b.p.length; i++) { p.push(b.p[i]); n.push(b.n[i]); c.push(b.c[i]); }
      for (let i = 0; i < b.u.length; i++) u.push(b.u[i]);
      for (let i = 0; i < b.si.length; i++) { si.push(b.si[i]); sw.push(b.sw[i]); }
      if (b.i.length) groups.push([start, b.i.length, mi]);
      vo += b.p.length / 3;
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    for (const gr of groups) g.addGroup(gr[0], gr[1], gr[2]);
    g.computeBoundingSphere(); if (g.boundingSphere) g.boundingSphere.radius += 0.6;
    disposables.push(g);
    return g;
  }
  function makeOutfit() {
    const female = Math.random() < 0.4, hs = female ? pick(['long', 'long', 'pony', 'bun', 'short']) : pick(['short', 'short', 'buzz', 'bald', 'short']);
    const top = pick(['tee', 'tee', 'long', 'hoodie', 'jacket', 'blazer']);
    return { shirt: pick(SHIRTS), pants: pick(PANTS), skin: pick(SKINS), hair: pick(HAIRS), hs, female, top, long: top !== 'tee', shorts: Math.random() < (female ? 0.22 : 0.12), shoes: pick([0x1a1a1a, 0xf0f0f0, 0x4a3020, 0x2a3a5a]), fat: Math.round(R(0.92, 1.18) * 100) / 100, beard: !female && Math.random() < 0.18, glasses: Math.random() < 0.15, jacket: top === 'jacket' || top === 'blazer', pack: Math.random() < 0.15, hat: Math.random() < 0.1 ? pick([0xc0392b, 0x2c3e50, 0x1e1e1e, 0xe8e8e8, 0x2f7a4a]) : undefined, watch: Math.random() < 0.35, bag: Math.random() < 0.12 };
  }
  const OUTFITS = []; for (let i = 0; i < 30; i++) OUTFITS.push(makeOutfit());
  const randomOutfit = () => pick(OUTFITS);
  const COP_OUTFIT = { shirt: 0x2a4a8c, pants: 0x14213d, skin: 0xe8bb98, hair: 0x2a1810, hs: 'buzz', top: 'long', long: true, shoes: 0x0a0a0a, hat: 0x101820, badge: true, fat: 1.05 };
  const PLAYER_OUTFIT = { watch: true, shirt: 0xff7a1a, pants: 0x2b3f63, skin: 0xf1c6a0, hair: 0x3a2a1e, hs: 'short', top: 'jacket', long: true, shoes: 0xe8e8e8, jacket: true, fat: 1.04, beard: true };
  function makeBones() {
    const bones = RJ.map(() => new THREE.Bone());
    RJ.forEach((j, i) => {
      const p = j[3], pp = p >= 0 ? RJ[p] : [0, 0, 0];
      bones[i].position.set(j[0] - pp[0], j[1] - pp[1], j[2] - pp[2]);
      if (p >= 0) bones[p].add(bones[i]);
    });
    return bones;
  }
  function buildHuman(sp, gun) {
    const g = new THREE.Group(), pivot = new THREE.Group(), geo = humanGeom(sp), bones = makeBones();
    // Le pivot est placé au bassin : les chutes tournent autour des hanches,
    // au lieu de faire pivoter le personnage autour de ses pieds.
    pivot.position.y = 0.95; pivot.rotation.order = 'YXZ'; g.add(pivot);
    const mesh = new THREE.SkinnedMesh(geo, [skinMatFor(sp), clothMat, denimMat, hairMat, trimH]);
    mesh.position.y = -0.95; mesh.add(bones[0]); pivot.add(mesh);
    g.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
    if (useRealShadows) { mesh.castShadow = true; mesh.receiveShadow = true; }
    else { mesh.castShadow = false; mesh.receiveShadow = false; }
    const b = {}; BN.forEach((n, i) => { b[n] = bones[i]; });
    const gm = new THREE.Group(); gm.rotation.x = Math.PI / 2; gm.position.set(0, -0.06, 0.045); gm.visible = !!gun;
    let wm = null; if (gun) { wm = {}; for (const wk of ['pistol', 'smg', 'rifle', 'shotgun']) { wm[wk] = weaponModel(wk); gm.add(wm[wk]); } wm.pistol.visible = true; }
    b.hR.add(gm);
    const shadow = makeShadow(0.7, 0.7); g.add(shadow);
    const ph = new THREE.Mesh(phoneGeo, mat(0x15151a)); ph.position.set(0, -0.07, 0.03); ph.rotation.x = -0.6; ph.visible = false; b.hR.add(ph);
    const muscles = MUSCLE_GROUPS.map(group => ({ id: group.id, tone: 1, spring: group.spring, damping: group.damping }));
    return { g, mesh, pivot, b, gm, wm, wcur: 'pistol', ph, shadow, muscles, phase: Math.random() * 6, t: 0 };
  }

  // ---------- Squelette articulé + ressorts musculaires secondaires ----------
  // Les os restent pilotés par l'animation, tandis que ces ressorts ajoutent
  // inertie, contre-mouvement et retour progressif après un impact.
  function impulse(h, key, ax, ay, az) {
    if (!h.imp) h.imp = {};
    const q = h.imp[key] || (h.imp[key] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
    q.vx = clamp(q.vx + ax, -10, 10);
    q.vy = clamp(q.vy + ay, -10, 10);
    q.vz = clamp(q.vz + az, -10, 10);
  }
  function stepImpulses(h, dt) {
    if (!h.imp) return;
    // Sous-pas fixes : la réaction reste stable même si une frame est plus longue.
    let left = clamp(dt, 0, 0.05);
    while (left > 0.00001) {
      const d = Math.min(left, 1 / 120); left -= d;
      for (const key in h.imp) {
        const q = h.imp[key];
        const head = key === 'head' || key === 'neck';
        const torso = key === 'hips' || key === 'lumbar' || key === 'spine' || key === 'spineMid' || key === 'chest';
        const muscle = MUSCLE_PROFILE_BY_BONE[key] || { spring: 1, damping: 1 };
        const omega = (head ? 8.8 : torso ? 7.0 : 7.8) * muscle.spring;
        const damping = (head ? 0.68 : 0.72) * muscle.damping;
        const limit = key === 'head' ? 0.72 : key === 'neck' ? 0.58 : torso ? 0.52 : 0.9;
        for (const axis of ['x', 'y', 'z']) {
          const vel = 'v' + axis;
          const accel = -(omega * omega) * q[axis] - (2 * damping * omega) * q[vel];
          q[vel] = clamp(q[vel] + accel * d, -9, 9);
          q[axis] = clamp(q[axis] + q[vel] * d, -limit, limit);
          if (Math.abs(q[axis]) < 0.0005 && Math.abs(q[vel]) < 0.005) { q[axis] = 0; q[vel] = 0; }
        }
      }
    }
  }
  // Ragdoll PBD articulé : les points de joint ont une position/vitesse propre.
  // Les longueurs osseuses restent contraintes ; le tonus musculaire diminue à la mort,
  // tandis que les limites articulaires et les volumes de collision restent actifs.
  const RAGDOLL_NODE_RADII = {
    hips: 0.125, lumbar: 0.105, lumbarMid: 0.105, spine: 0.105, thoracicLow: 0.105, thoracicUp: 0.11,
    spineMid: 0.115, chest: 0.12, neck: 0.055, cervical1: 0.05, cervical2: 0.05, cervical3: 0.055, head: 0.105,
    clavL: 0.052, clavR: 0.052, uL: 0.052, fL: 0.043, wL: 0.032, hL: 0.035,
    uR: 0.052, fR: 0.043, wR: 0.032, hR: 0.035,
    tL: 0.075, sL: 0.058, ankL: 0.045, ftL: 0.052, toeL: 0.035,
    tR: 0.075, sR: 0.058, ankR: 0.045, ftR: 0.052, toeR: 0.035
  };
  const RAGDOLL_PRIMARY_CHILD = {
    hips: 'lumbar', lumbar: 'lumbarMid', lumbarMid: 'spine', spine: 'thoracicLow',
    thoracicLow: 'thoracicUp', thoracicUp: 'spineMid', spineMid: 'chest', chest: 'neck',
    neck: 'cervical1', cervical1: 'cervical2', cervical2: 'cervical3', cervical3: 'head',
    clavL: 'uL', uL: 'fL', fL: 'wL', wL: 'hL', clavR: 'uR', uR: 'fR', fR: 'wR', wR: 'hR',
    tL: 'sL', sL: 'ankL', ankL: 'ftL', ftL: 'toeL', tR: 'sR', sR: 'ankR', ankR: 'ftR', ftR: 'toeR'
  };
  const RAGDOLL_LINKS = [];
  const RJ_CHILDREN = BN.map(() => []);
  // Parcours topologique : la table de noms garde ses indices historiques,
  // mais certains parents (cervicales, clavicules, poignets) sont déclarés après leurs enfants.
  // Le rendu du squelette doit donc toujours traiter un parent avant son enfant.
  const RAGDOLL_TOPOLOGY = [];
  {
    const pending = new Set(BN.map((_, i) => i));
    while (pending.size) {
      let progressed = false;
      for (const i of Array.from(pending)) {
        const parent = RJ[i][3];
        if (parent < 0 || !pending.has(parent)) {
          RAGDOLL_TOPOLOGY.push(i);
          pending.delete(i);
          progressed = true;
        }
      }
      if (!progressed) throw new Error('Ragdoll rig contains a parent cycle');
    }
  }
  const RAGDOLL_CONTACT_RADII = BN.map((key, i) => RAGDOLL_NODE_RADII[key] || 0.04);
  for (let i = 0; i < BN.length; i++) {
    const parent = RJ[i][3];
    if (parent < 0) continue;
    const dx = RJ[i][0] - RJ[parent][0], dy = RJ[i][1] - RJ[parent][1], dz = RJ[i][2] - RJ[parent][2];
    RAGDOLL_LINKS.push({ a: parent, b: i, len: Math.hypot(dx, dy, dz), restX: dx, restY: dy, restZ: dz });
    RJ_CHILDREN[parent].push(i);
  }
  function ragSegmentMeta(link) {
    const a = BN[link.a], b = BN[link.b];
    const armNames = ['clavL','uL','fL','wL','hL','clavR','uR','fR','wR','hR'];
    const legNames = ['tL','sL','ankL','ftL','toeL','tR','sR','ankR','ftR','toeR'];
    const arm = armNames.includes(a) || armNames.includes(b), leg = legNames.includes(a) || legNames.includes(b);
    const limb = arm ? (a.endsWith('R') || b.endsWith('R') ? 'armR' : 'armL') : leg ? (a.endsWith('R') || b.endsWith('R') ? 'legR' : 'legL') : null;
    const r = Math.max(RAGDOLL_NODE_RADII[a] || 0.04, RAGDOLL_NODE_RADII[b] || 0.04) * 0.86;
    return { a, b, ai: link.a, bi: link.b, r, boundR: link.len * 0.5 + r, kind: arm ? 'arm' : leg ? 'leg' : 'torso', limb };
  }
  // Faisceaux musculo-tendineux virtuels : des liaisons croisées très souples
  // relient les grandes chaînes (tronc, ceinture scapulaire, bras et jambes).
  // Elles sont actives dans les réactions et se relâchent progressivement en ragdoll.
  const RAGDOLL_TENDON_DEFS = [
    ['hips', 'chest', 'erector-spinae', 0.026],
    ['clavL', 'clavR', 'trapezius', 0.040],
    ['uL', 'wL', 'biceps-left', 0.014], ['uR', 'wR', 'biceps-right', 0.014],
    ['tL', 'ankL', 'quadriceps-left', 0.018], ['tR', 'ankR', 'quadriceps-right', 0.018],
    ['tL', 'tR', 'gluteals', 0.026],
    ['clavL', 'hips', 'pectorals', 0.012], ['clavR', 'hips', 'pectorals', 0.012]
  ];
  const RAGDOLL_TENDON_LINKS = RAGDOLL_TENDON_DEFS.map(([a, b, group, stiffness]) => {
    const ai = BI[a], bi = BI[b];
    const A = RJ[ai], B = RJ[bi];
    return { a: ai, b: bi, rest: Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), group, stiffness };
  });
  const RAGDOLL_SEGMENTS = RAGDOLL_LINKS.map(ragSegmentMeta);
  for (const seg of RAGDOLL_SEGMENTS) {
    RAGDOLL_CONTACT_RADII[seg.ai] = Math.max(RAGDOLL_CONTACT_RADII[seg.ai], seg.r);
    RAGDOLL_CONTACT_RADII[seg.bi] = Math.max(RAGDOLL_CONTACT_RADII[seg.bi], seg.r);
  }
  const RAGDOLL_SELF_PAIRS = [];
  {
    // Les collisions ne concernent que les vrais groupes qui peuvent se croiser :
    // bras contre torse, jambes contre bassin/torse, bras entre eux et jambes entre elles.
    // Les paires proches dans l'arbre osseux sont exclues pour ne pas repousser les articulations.
    const bodySegments = new Set([
      'hips|lumbar', 'lumbar|lumbarMid', 'spineMid|chest', 'chest|neck'
    ]);
    const selected = RAGDOLL_SEGMENTS.filter(seg => seg.kind !== 'torso' || bodySegments.has(seg.a + '|' + seg.b));
    const graphDistance = (from, to) => {
      if (from === to) return 0;
      const queue = [from], distance = new Map([[from, 0]]);
      for (let q = 0; q < queue.length; q++) {
        const node = queue[q], next = distance.get(node) + 1;
        for (const child of RJ_CHILDREN[node]) {
          if (child === to) return next;
          if (!distance.has(child)) { distance.set(child, next); queue.push(child); }
        }
        const parent = RJ[node][3];
        if (parent >= 0) {
          if (parent === to) return next;
          if (!distance.has(parent)) { distance.set(parent, next); queue.push(parent); }
        }
      }
      return 99;
    };
    const nodeV = i => new THREE.Vector3(RJ[i][0], RJ[i][1], RJ[i][2]);
    const ca = new THREE.Vector3(), cb = new THREE.Vector3(), d1 = new THREE.Vector3(), d2 = new THREE.Vector3(), rr = new THREE.Vector3();
    const close = { t: 0, u: 0, distance: 0 };
    for (let i = 0; i < selected.length; i++) for (let j = i + 1; j < selected.length; j++) {
      const A = selected[i], B = selected[j];
      if (A.kind === 'torso' && B.kind === 'torso') continue;
      if (A.limb && A.limb === B.limb) continue;
      // Les interactions bras-jambe ont peu d'intérêt et surchargeaient le solveur ;
      // le torse protège le volume central et les membres opposés se repoussent entre eux.
      const torsoPair = A.kind === 'torso' || B.kind === 'torso';
      const sameFamilyPair = A.kind === B.kind && (A.kind === 'arm' || A.kind === 'leg');
      if (!torsoPair && !sameFamilyPair) continue;
      const nearInRig = [A.ai, A.bi].some(a => [B.ai, B.bi].some(b => graphDistance(a, b) <= 2));
      if (nearInRig) continue;
      const a0 = nodeV(A.ai), a1 = nodeV(A.bi), b0 = nodeV(B.ai), b1 = nodeV(B.bi);
      closestSegmentPair(a0, a1, b0, b1, ca, cb, d1, d2, rr, close);
      const radiusSum = A.r + B.r;
      // Conserver la pose de repos sans répulsion, tout en empêchant un vrai croisement.
      const contactDistance = Math.min(radiusSum * 0.82, Math.max(0.035, close.distance * 0.94));
      const restNormal = new THREE.Vector3().subVectors(ca, cb);
      if (restNormal.lengthSq() < 1e-8) {
        restNormal.subVectors(a0.clone().add(a1).multiplyScalar(0.5), b0.clone().add(b1).multiplyScalar(0.5));
        if (restNormal.lengthSq() < 1e-8) restNormal.set(A.limb === 'armL' ? 1 : A.limb === 'armR' ? -1 : 0, 0, 1);
      }
      restNormal.normalize();
      RAGDOLL_SELF_PAIRS.push({ a: A, b: B, contactDistance, restNormal });
    }
  }
  // Butées articulaires : elles maintiennent une amplitude de jeu humain sans
  // verrouiller les articulations dans une pose fixe. Les coudes/genoux sont
  // traités comme des charnières ; épaules/hanches gardent plus de liberté.
  const RAGDOLL_JOINT_LIMITS = {
    lumbar: { min: 142, max: 178 }, lumbarMid: { min: 142, max: 178 },
    spine: { min: 142, max: 178 }, thoracicLow: { min: 142, max: 178 },
    thoracicUp: { min: 142, max: 178 }, spineMid: { min: 142, max: 178 },
    neck: { min: 128, max: 178 }, cervical1: { min: 132, max: 178 },
    cervical2: { min: 132, max: 178 }, cervical3: { min: 132, max: 178 },
    clavL: { min: 125, max: 180 }, clavR: { min: 125, max: 180 },
    uL: { min: 24, max: 158 }, uR: { min: 24, max: 158 },
    fL: { min: 48, max: 178, hinge: true }, fR: { min: 48, max: 178, hinge: true },
    wL: { min: 90, max: 178 }, wR: { min: 90, max: 178 },
    tL: { min: 30, max: 162 }, tR: { min: 30, max: 162 },
    sL: { min: 52, max: 178, hinge: true }, sR: { min: 52, max: 178, hinge: true },
    ankL: { min: 48, max: 178 }, ankR: { min: 48, max: 178 },
    ftL: { min: 58, max: 178 }, ftR: { min: 58, max: 178 }
  };
  function limitBend(rag, key, cfg) {
    const i = BI[key], parentIndex = RJ[i][3], childName = RAGDOLL_PRIMARY_CHILD[key];
    if (parentIndex < 0 || !childName) return;
    const p = rag.nodes[parentIndex], j = rag.nodes[i], c = rag.nodes[BI[childName]];
    if (!p || !j || !c) return;
    const sc = rag.bendScratch || (rag.bendScratch = {
      u: new THREE.Vector3(), v: new THREE.Vector3(), normal: new THREE.Vector3(),
      q1: new THREE.Quaternion(), q2: new THREE.Quaternion()
    });
    const u = sc.u.subVectors(p.p, j.p), v = sc.v.subVectors(c.p, j.p);
    const lu = u.length(), lv = v.length(); if (lu < 1e-5 || lv < 1e-5) return;
    const angle = Math.acos(clamp(u.dot(v) / (lu * lv), -1, 1));
    const minimum = (cfg.min || 0) * Math.PI / 180;
    const maximum = (cfg.max || 180) * Math.PI / 180;
    const target = clamp(angle, minimum, maximum);
    const error = target - angle;
    if (Math.abs(error) < 0.0025) return;
    const normal = sc.normal.crossVectors(u, v);
    if (normal.lengthSq() < 1e-8) {
      // Axe latéral stable pour les charnières complètement tendues.
      if (cfg.hinge) normal.set(1, 0, 0);
      else normal.set(0, 0, 1);
    }
    normal.normalize();
    const tone = rag.muscleTone || 0;
    const blend = cfg.hinge ? 0.92 : 0.78 + tone * 0.08;
    const half = error * 0.5 * blend;
    const q1 = sc.q1.setFromAxisAngle(normal, -half);
    const q2 = sc.q2.setFromAxisAngle(normal, half);
    u.applyQuaternion(q1).setLength(lu);
    v.applyQuaternion(q2).setLength(lv);
    p.p.copy(j.p).add(u);
    c.p.copy(j.p).add(v);
  }
  function solveHingePlanes(rag) {
    // Les coudes et genoux se plient dans un plan privilégié : le point d'articulation
    // reste proche du plan défini par les deux extrémités, ce qui réduit les torsions.
    for (const key of ['fL', 'fR', 'sL', 'sR']) {
      const i = BI[key], parentIndex = RJ[i][3], childName = RAGDOLL_PRIMARY_CHILD[key];
      if (parentIndex < 0 || !childName) continue;
      const p = rag.nodes[parentIndex].p, j = rag.nodes[i].p, c = rag.nodes[BI[childName]].p;
      const targetX = (p.x + c.x) * 0.5;
      const dx = clamp(targetX - j.x, -0.07, 0.07);
      j.x += dx * 0.28;
    }
  }
  function solveRagdollLinks(rag, strength) {
    const delta = rag.linkScratch || (rag.linkScratch = new THREE.Vector3());
    for (const link of RAGDOLL_LINKS) {
      const a = rag.nodes[link.a], b = rag.nodes[link.b];
      delta.subVectors(b.p, a.p);
      let dist = delta.length();
      if (dist < 1e-7) { delta.set(link.restX, link.restY, link.restZ); dist = delta.length() || 1; }
      const err = (dist - link.len) * strength;
      if (Math.abs(err) < 1e-5) continue;
      delta.multiplyScalar(1 / dist);
      const wa = a.invMass, wb = b.invMass, sum = wa + wb || 1;
      a.p.addScaledVector(delta, err * wa / sum);
      b.p.addScaledVector(delta, -err * wb / sum);
    }
  }
  function solveRagdollTendons(rag) {
    const tone = rag.muscleTone || 0;
    if (tone < 0.015) return;
    const delta = rag.tendonScratch || (rag.tendonScratch = new THREE.Vector3());
    for (const link of RAGDOLL_TENDON_LINKS) {
      const a = rag.nodes[link.a], b = rag.nodes[link.b];
      delta.subVectors(b.p, a.p);
      const dist = delta.length();
      if (dist < 1e-6) continue;
      // Ressort compliant : il soutient légèrement les grandes chaînes sans
      // verrouiller les articulations ni imposer une pose de mort prédéfinie.
      const correction = (dist - link.rest) * link.stiffness * tone;
      if (Math.abs(correction) < 1e-5) continue;
      delta.multiplyScalar(1 / dist);
      const wa = a.invMass, wb = b.invMass, sum = wa + wb || 1;
      a.p.addScaledVector(delta, correction * wa / sum);
      b.p.addScaledVector(delta, -correction * wb / sum);
    }
  }
  function solveRagdollSelfCollision(h, rag) {
    if (!rag || !rag.nodes || rag.time > 14) return;
    // Les capsules se repoussent par correction de position, jamais en tordant arbitrairement un os.
    const sc = rag.collisionScratch || (rag.collisionScratch = {
      a0: new THREE.Vector3(), a1: new THREE.Vector3(), b0: new THREE.Vector3(), b1: new THREE.Vector3(),
      ca: new THREE.Vector3(), cb: new THREE.Vector3(), d1: new THREE.Vector3(), d2: new THREE.Vector3(),
      rr: new THREE.Vector3(), normal: new THREE.Vector3(), close: { t: 0, u: 0, distance: 0 }
    });
    const { a0, a1, b0, b1, ca, cb, d1, d2, rr, normal, close } = sc;
    for (const pair of RAGDOLL_SELF_PAIRS) {
      const A = pair.a, B = pair.b, A0 = rag.nodes[A.ai], A1 = rag.nodes[A.bi], B0 = rag.nodes[B.ai], B1 = rag.nodes[B.bi];
      // Sphère englobante rapide : évite le calcul capsule-capsule si les segments sont éloignés.
      const mx = (A0.p.x + A1.p.x - B0.p.x - B1.p.x) * 0.5;
      const my = (A0.p.y + A1.p.y - B0.p.y - B1.p.y) * 0.5;
      const mz = (A0.p.z + A1.p.z - B0.p.z - B1.p.z) * 0.5;
      const reach = A.boundR + B.boundR;
      if (mx * mx + my * my + mz * mz > reach * reach) continue;
      a0.copy(A0.p); a1.copy(A1.p); b0.copy(B0.p); b1.copy(B1.p);
      closestSegmentPair(a0, a1, b0, b1, ca, cb, d1, d2, rr, close);
      const penetration = pair.contactDistance - close.distance;
      if (penetration < 0.006) continue;
      normal.subVectors(ca, cb);
      if (normal.lengthSq() < 1e-8) {
        normal.copy(pair.restNormal);
        if (normal.lengthSq() < 1e-8) normal.set(0, 0, 1);
      }
      normal.normalize();
      // Projection positionnelle un peu plus ferme. La correction est répartie
      // entre les quatre extrémités selon leur masse, puis les longueurs d'os
      // sont résolues à nouveau au passage suivant.
      // Dénominateur PBD correct : somme(invMass * poids²), pas somme((invMass * poids)²).
      const sA0 = 1 - close.t, sA1 = close.t, sB0 = 1 - close.u, sB1 = close.u;
      const wa0 = sA0 * A0.invMass, wa1 = sA1 * A1.invMass;
      const wb0 = sB0 * B0.invMass, wb1 = sB1 * B1.invMass;
      const total = sA0 * wa0 + sA1 * wa1 + sB0 * wb0 + sB1 * wb1;
      if (total < 1e-8) continue;
      const lambda = Math.min(0.018, penetration * 0.22) / total;
      A0.p.addScaledVector(normal, lambda * wa0);
      A1.p.addScaledVector(normal, lambda * wa1);
      B0.p.addScaledVector(normal, -lambda * wb0);
      B1.p.addScaledVector(normal, -lambda * wb1);
    }
  }
  function writeRagdollBones(h, rag) {
    const worldQ = new Array(BN.length), parentQ = new THREE.Quaternion(), inverseQ = new THREE.Quaternion();
    const restDir = new THREE.Vector3(), currentDir = new THREE.Vector3(), alignQ = new THREE.Quaternion(), delta = new THREE.Vector3();
    for (const i of RAGDOLL_TOPOLOGY) {
      const key = BN[i], bone = h.b[key], p = RJ[i][3], childName = RAGDOLL_PRIMARY_CHILD[key];
      if (p < 0) {
        bone.position.copy(rag.nodes[i].p);
        if (childName) {
          const ci = BI[childName];
          restDir.set(RJ[ci][0] - RJ[i][0], RJ[ci][1] - RJ[i][1], RJ[ci][2] - RJ[i][2]).normalize();
          currentDir.subVectors(rag.nodes[ci].p, rag.nodes[i].p).normalize();
          alignQ.setFromUnitVectors(restDir, currentDir);
        } else alignQ.identity();
        bone.quaternion.copy(alignQ); worldQ[i] = alignQ.clone();
      } else {
        parentQ.copy(worldQ[p]); inverseQ.copy(parentQ).invert();
        delta.subVectors(rag.nodes[i].p, rag.nodes[p].p);
        bone.position.copy(delta.applyQuaternion(inverseQ));
        if (childName) {
          const ci = BI[childName];
          restDir.set(RJ[ci][0] - RJ[i][0], RJ[ci][1] - RJ[i][1], RJ[ci][2] - RJ[i][2]).normalize();
          currentDir.subVectors(rag.nodes[ci].p, rag.nodes[i].p).normalize();
          alignQ.setFromUnitVectors(restDir, currentDir);
        } else alignQ.copy(parentQ);
        bone.quaternion.copy(inverseQ).multiply(alignQ);
        worldQ[i] = alignQ.clone();
      }
    }
    h.g.updateMatrixWorld(true);
  }
  function collapseHuman(h, yaw, side, impact) {
    if (!h || !h.b) return;
    h.g.updateMatrixWorld(true);
    if (h.pivot) h.pivot.rotation.set(0, 0, 0);
    h.g.updateMatrixWorld(true);
    const nodes = BN.map(key => {
      const world = h.b[key].getWorldPosition(new THREE.Vector3());
      const local = h.g.worldToLocal(world);
      const radius = RAGDOLL_NODE_RADII[key] || 0.04;
      const mass = ['hips', 'chest', 'spineMid', 'head'].includes(key) ? 1.25 : ['lumbar', 'lumbarMid', 'spine', 'thoracicLow', 'thoracicUp'].includes(key) ? 1.05 : 0.82;
      return { p: local.clone(), v: new THREE.Vector3(), invMass: 1 / mass, radius };
    });
    const sign = side || (Math.random() < 0.5 ? -1 : 1);
    const rag = h.ragdoll = { time: 0, nodes, muscleTone: 1, yaw: yaw || 0, oldPositions: nodes.map(() => new THREE.Vector3()) };
    if (h.muscles) for (const group of h.muscles) group.tone = 1;
    h.imp = null; h.pose = null; h.hitOverlay = null; h.bodyReact = null;
    h.ph.visible = false; h.gm.visible = false;
    if (h.shadow) h.shadow.visible = !useRealShadows;

    // Mise en mouvement initiale cohérente : une petite rotation globale autour du
    // bassin, puis la gravité et les contacts terminent la chute. Pas de pose figée.
    let ix = sign * 0.35, iz = 0.25;
    if (impact) {
      const len = Math.hypot(impact.dx || 0, impact.dz || 0) || 1;
      const nx = (impact.dx || 0) / len, nz = (impact.dz || 0) / len;
      const sy = Math.sin(yaw || 0), cy = Math.cos(yaw || 0);
      ix = nx * cy - nz * sy; iz = nx * sy + nz * cy;
    }
    const strength = clamp(impact && impact.strength ? impact.strength : 0.48, 0.25, 0.78);
    const hub = nodes[BI.hips].p;
    const omega = new THREE.Vector3(iz * 1.18 * sign, 0.14 * sign, -ix * 1.18);
    const rel = new THREE.Vector3(), rotational = new THREE.Vector3();
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], key = BN[i];
      rel.subVectors(n.p, hub);
      rotational.crossVectors(omega, rel);
      n.v.addScaledVector(rotational, 0.92);
      // Un déplacement doux du haut du corps ; les membres gardent leur inertie propre.
      const upper = clamp((n.p.y - 0.82) / 0.82, 0, 1);
      n.v.x += ix * strength * 0.20 * upper;
      n.v.z += iz * strength * 0.20 * upper;
      n.v.y -= (0.18 + 0.16 * upper) * strength;
      if (['uL', 'fL', 'wL', 'hL'].includes(key)) n.v.z += sign * 0.045;
      if (['uR', 'fR', 'wR', 'hR'].includes(key)) n.v.z -= sign * 0.045;
      n.v.x = clamp(n.v.x, -2.0, 2.0);
      n.v.y = clamp(n.v.y, -1.4, 1.4);
      n.v.z = clamp(n.v.z, -2.0, 2.0);
    }

  }
  function updateRagdollHuman(h, dt) {
    const rag = h && h.ragdoll;
    if (!rag || !rag.nodes) return null;
    let left = clamp(dt, 0, 0.05);
    rag.time += left;
    // Le tonus s'efface progressivement, mais les longueurs et les butées restent actives.
    rag.muscleTone = Math.exp(-rag.time / 0.34);
    if (h.muscles) for (const group of h.muscles) group.tone = rag.muscleTone;
    const steps = Math.max(1, Math.ceil(left / (1 / 120)));
    const d = left / steps;
    for (let step = 0; step < steps; step++) {
      const old = rag.oldPositions || (rag.oldPositions = rag.nodes.map(() => new THREE.Vector3()));
      for (let i = 0; i < rag.nodes.length; i++) old[i].copy(rag.nodes[i].p);
      for (const n of rag.nodes) {
        n.v.y -= 22.0 * d;
        // Faible amortissement aérien : la gravité donne une chute franche,
        // sans le ralentissement artificiel perceptible dans les versions précédentes.
        n.v.multiplyScalar(Math.exp(-0.14 * d));
        n.p.addScaledVector(n.v, d);
      }
      // Boucle compacte : les longueurs osseuses dominent, les limites et auto-contacts
      // corrigent ensuite les poses extrêmes sans produire de coups de ressort.
      for (let pass = 0; pass < 6; pass++) {
        solveRagdollLinks(rag, 0.88);
        for (const key in RAGDOLL_JOINT_LIMITS) limitBend(rag, key, RAGDOLL_JOINT_LIMITS[key]);
        solveRagdollTendons(rag);
        solveRagdollSelfCollision(h, rag);
        solveRagdollLinks(rag, 0.86);
        for (let i = 0; i < rag.nodes.length; i++) {
          const n = rag.nodes[i], floor = n.radius || 0.035;
          if (n.p.y < floor) n.p.y = floor;
        }
      }
      for (let i = 0; i < rag.nodes.length; i++) {
        const n = rag.nodes[i], floor = n.radius || 0.035;
        // Les corrections PBD ne doivent pas devenir une nouvelle impulsion physique.
        n.v.subVectors(n.p, old[i]).multiplyScalar(0.92 / Math.max(d, 1e-5));
        n.v.x = clamp(n.v.x, -4.2, 4.2);
        n.v.y = clamp(n.v.y, -10.0, 4.0);
        n.v.z = clamp(n.v.z, -4.2, 4.2);
        if (n.p.y <= floor + 0.002) {
          if (n.v.y < 0) n.v.y = 0;
          const friction = Math.exp(-8.0 * d);
          n.v.x *= friction; n.v.z *= friction;
        }
      }
    }
    writeRagdollBones(h, rag);
    return rag;
  }

  function closestSegmentPair(p1, q1, p2, q2, outA, outB, d1, d2, r, result) {
    d1.subVectors(q1, p1); d2.subVectors(q2, p2); r.subVectors(p1, p2);
    const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
    let t = 0, u = 0;
    if (a <= 1e-8 && e <= 1e-8) {
      outA.copy(p1); outB.copy(p2);
      result.t = 0; result.u = 0; result.distance = outA.distanceTo(outB); return result;
    }
    if (a <= 1e-8) {
      t = 0; u = clamp(f / e, 0, 1);
    } else {
      const c = d1.dot(r);
      if (e <= 1e-8) { u = 0; t = clamp(-c / a, 0, 1); }
      else {
        const b = d1.dot(d2), den = a * e - b * b;
        t = den > 1e-8 ? clamp((b * f - c * e) / den, 0, 1) : 0;
        u = (b * t + f) / e;
        if (u < 0) { u = 0; t = clamp(-c / a, 0, 1); }
        else if (u > 1) { u = 1; t = clamp((b - c) / a, 0, 1); }
      }
    }
    outA.copy(p1).addScaledVector(d1, t);
    outB.copy(p2).addScaledVector(d2, u);
    result.t = t; result.u = u; result.distance = outA.distanceTo(outB); return result;
  }
  // Le solveur PBD gère les collisions entre capsules et le sol directement.
  // Ces fonctions conservées évitent de casser d'éventuels appels historiques.
  function fitRagdollToGround() { return 0; }
  function settleRagdollContact() {}
  function resetHumanRagdoll(h) {
    if (!h || !h.b) return;
    h.ragdoll = null; h.imp = null; h.pose = null; h.bodyReact = null; h.hitOverlay = null;
    for (const i of RAGDOLL_TOPOLOGY) {
      const parent = RJ[i][3], pp = parent >= 0 ? RJ[parent] : [0, 0, 0], bone = h.b[BN[i]];
      if (!bone) continue;
      bone.position.set(RJ[i][0] - pp[0], RJ[i][1] - pp[1], RJ[i][2] - pp[2]);
      bone.quaternion.identity();
    }
    if (h.muscles) for (const group of h.muscles) group.tone = 1;
    if (h.pivot) h.pivot.rotation.set(0, 0, 0);
    if (h.shadow) h.shadow.visible = !useRealShadows;
    h.g.position.set(0, 0, 0); h.g.rotation.set(0, 0, 0);
  }
  // Direction d'impact dans le repère local du personnage (avant = +Z).
  // Les réactions restent volontairement non graphiques et de type jeu vidéo.
  function hitReact(h, region, side, dxl, dzl, str) {
    const power = clamp(str * 0.36, 0.20, 0.48);
    const ix = clamp(dxl, -1, 1), iz = clamp(dzl, -1, 1), sd = side || 1;
    const u = sd > 0 ? 'uL' : 'uR', fo = sd > 0 ? 'fL' : 'fR';
    const th = sd > 0 ? 'tL' : 'tR', sh = sd > 0 ? 'sL' : 'sR';
    const I = (bone, x, y, z) => impulse(h, bone, x * power * 0.78, y * power * 0.78, z * power * 0.78);
    const rx = -ix, rz = -iz;
    // Toute l'ossature participe : le tronc transmet l'élan aux épaules,
    // aux bras, au bassin et aux jambes opposées pour une réaction lisible.
    switch (region) {
      case 'head':
        I('head', rz * 7.2, rx * 2.5, -rx * 5.5);
        I('neck', rz * 4.2, rx * 1.4, -rx * 3.0);
        I('cervical1', rz * 2.4, rx * 0.8, -rx * 1.4); I('cervical2', rz * 2.0, rx * 0.6, -rx * 1.1); I('cervical3', rz * 1.5, rx * 0.4, -rx * 0.8);
        I('chest', rz * 2.1, 0, -rx * 1.5);
        I('spineMid', rz * 1.9, 0, -rx * 1.2);
        I('spine', rz * 1.3, 0, -rx * 0.9);
        I('lumbar', rz * 0.8, 0, -rx * 0.5);
        I('uL', -1.15, 0, 2.3); I('fL', -0.65, 0, 1.1);
        I('uR', -1.05, 0, -2.2); I('fR', -0.6, 0, -1.0);
        I('tL', 0.55, 0, 0.35); I('tR', 0.45, 0, -0.35);
        break;
      case 'shoulder':
      case 'arm':
        I(u, rz * 5.0, 0, sd * 4.2);
        I(fo, rz * 4.0, 0, sd * 2.8);
        I('chest', rz * 3.0, sd * rz * 1.8, -rx * 1.6);
        I('spineMid', rz * 2.5, sd * rz * 1.1, -rx * 1.2);
        I('spine', rz * 1.7, 0, -rx * 0.9);
        I('neck', rz * 1.1, 0, -rx * 0.6);
        I('head', rz * 1.0, 0, -rx * 0.6);
        I(sd > 0 ? 'uR' : 'uL', -0.9, 0, -sd * 1.4);
        I(th, -1.0, 0, sd * 0.7); I(sh, 0.8, 0, 0);
        break;
      case 'leg':
        I(th, -4.2, 0, sd * 1.5);
        I(sh, 3.0, 0, sd * 0.6);
        I('hips', -1.8, 0, -sd * 1.7);
        I('lumbar', -1.0, 0, -sd * 0.8);
        I('spine', -1.1, 0, -sd * 0.6);
        I('chest', -0.7, 0, -sd * 0.35);
        I('head', 0.7, 0, 0);
        I(sd > 0 ? 'tR' : 'tL', 1.25, 0, -sd * 0.5);
        I(sd > 0 ? 'sR' : 'sL', -0.6, 0, 0);
        I('uL', -0.65, 0, 0.9); I('uR', -0.65, 0, -0.9);
        break;
      case 'stomach':
        I('hips', rz * 2.8, 0, -rx * 1.2);
        I('lumbar', rz * 4.0 + 0.7, 0, -rx * 1.4);
        I('spine', rz * 4.2 + 0.8, 0, -rx * 1.5);
        I('spineMid', rz * 3.8 + 0.65, 0, -rx * 1.3);
        I('chest', rz * 3.1 + 0.55, 0, -rx * 1.0);
        I('neck', rz * 1.5, 0, -rx * 0.7); I('head', rz * 1.1, 0, -rx * 0.5);
        I('uL', -1.7, 0, 1.7); I('fL', -0.8, 0, 0.8);
        I('uR', -1.6, 0, -1.7); I('fR', -0.8, 0, -0.8);
        I('tL', 1.25, 0, 0.5); I('sL', -0.8, 0, 0);
        I('tR', 1.1, 0, -0.5); I('sR', -0.7, 0, 0);
        break;
      default: // poitrine
        I('hips', rz * 1.8, 0, -rx * 0.9);
        I('lumbar', rz * 3.2, 0, -rx * 1.2);
        I('spine', rz * 4.0, 0, -rx * 1.7);
        I('spineMid', rz * 4.4, 0, -rx * 1.8);
        I('chest', rz * 4.5, 0, -rx * 1.7);
        I('neck', rz * 1.8, 0, -rx * 0.9); I('head', rz * 1.6, 0, -rx * 0.8);
        I('uL', rz * 2.0, 0, 1.8); I('fL', rz * 1.3, 0, 0.9);
        I('uR', rz * 1.9, 0, -1.8); I('fR', rz * 1.25, 0, -0.9);
        I('tL', -1.65, 0, 0.65); I('sL', 1.0, 0, 0);
        I('tR', -1.5, 0, -0.65); I('sR', 0.9, 0, 0);
    }
    // Une seule voie de réaction : ressorts des articulations. On évite de cumuler
    // impulsion osseuse + overlay visuel + rotation globale du pivot, qui sur-réagissait.
    h.hitOverlay = null;
    h.bodyReact = null;
  }
  const BODY_SPH = [['head', 0, 1.68, 0, 0.23, 0], ['chest', 0, 1.3, 0, 0.3, 0], ['shoulder', 0.23, 1.43, 0, 0.16, 1], ['shoulder', -0.23, 1.43, 0, 0.16, -1], ['stomach', 0, 1.0, 0, 0.27, 0],
    ['arm', 0.29, 1.16, 0, 0.13, 1], ['arm', -0.29, 1.16, 0, 0.13, -1], ['leg', 0.1, 0.62, 0, 0.18, 1], ['leg', -0.1, 0.62, 0, 0.18, -1], ['leg', 0.1, 0.22, 0, 0.14, 1], ['leg', -0.1, 0.22, 0, 0.14, -1]];
  function pedRay(p, ox, oy, oz, dx, dy, dz) {
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    let best = null;
    for (const b of BODY_SPH) {
      const wx = p.x + b[1] * cy + b[3] * sy, wz = p.z - b[1] * sy + b[3] * cy, t = raySphere(ox, oy, oz, dx, dy, dz, wx, p.y + b[2], wz, b[4]);
      if (t < 1e8 && (!best || t < best.t)) best = { t, region: b[0], side: b[5] };
    }
    return best;
  }
  function pedImpact(p, region, side, dx, dz, dmg) {
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), l = Math.hypot(dx, dz) || 1, nx = dx / l, nz = dz / l;
    const str = clamp(dmg / 18, 0.5, 1.3);
    hitReact(p.h, region, side, nx * cy - nz * sy, nx * sy + nz * cy, str);
    p.hitStagger = Math.max(p.hitStagger || 0, 0.34 + 0.10 * str);
    // Le vecteur dx/dz pointe du tireur vers le PNJ : le petit recul va donc dans ce sens.
    p.hitVX = clamp((p.hitVX || 0) + nx * 1.05 * str, -1.8, 1.8);
    p.hitVZ = clamp((p.hitVZ || 0) + nz * 1.05 * str, -1.8, 1.8);
  }
  function playerHit(sx, sz, dmg) {
    if (P.mode !== 'foot' || !pm) return;
    let nx, nz;
    if (sx !== undefined) { nx = P.x - sx; nz = P.z - sz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; } else { const a = Math.random() * TAU; nx = Math.cos(a); nz = Math.sin(a); }
    const r = Math.random(), sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), side = Math.random() < 0.5 ? 1 : -1;
    const region = r < 0.1 ? 'head' : r < 0.36 ? 'chest' : r < 0.56 ? 'shoulder' : r < 0.7 ? 'arm' : r < 0.82 ? 'stomach' : 'leg';
    const str = clamp(dmg / 9, 0.55, 1.3);
    hitReact(pm, region, side, nx * cy - nz * sy, nx * sy + nz * cy, str);
    P.hitStagger = Math.max(P.hitStagger || 0, 0.2 + 0.1 * str);
    P.vx += nx * 0.82 * str; P.vz += nz * 0.82 * str; shake = Math.max(shake, 0.12 * str);
  }

  // ---------- Animation procédurale du squelette ----------
  function holdWeapon(h, key) {
    if (!h.wm) return;
    const t = h.wm[key] ? key : 'pistol';
    if (h.wcur === t) return;
    for (const k in h.wm) h.wm[k].visible = k === t;
    h.wcur = t;
  }
  function applyHitOverlay(h, dt) {
    const q = h && h.hitOverlay;
    if (!q || !h.b) return;
    q.time += Math.max(0, dt || 0);
    const attack = Math.sin(Math.min(1, q.time / 0.075) * Math.PI * 0.5);
    const fade = Math.exp(-5.8 * Math.max(0, q.time - 0.075));
    const k = attack * fade * q.strength;
    const b = h.b, rx = q.rx, rz = q.rz, sd = q.side || 1;
    const add = (name, x, y, z) => {
      const bone = b[name];
      if (bone) bone.rotation.set(bone.rotation.x + x * k, bone.rotation.y + y * k, bone.rotation.z + z * k);
    };
    if (q.region === 'head') {
      add('head', rz * 0.72, rx * 0.22, -rx * 0.5);
      add('neck', rz * 0.38, rx * 0.12, -rx * 0.24);
      add('chest', rz * 0.16, 0, -rx * 0.12);
      add('spineMid', rz * 0.18, 0, -rx * 0.12);
      add('spine', rz * 0.11, 0, -rx * 0.08);
      add('uL', -0.38, 0, 0.48); add('fL', -0.18, 0, 0.22); add('uR', -0.36, 0, -0.46); add('fR', -0.17, 0, -0.20);
      add('tL', 0.18, 0, 0.12); add('tR', 0.16, 0, -0.12);
    } else if (q.region === 'shoulder' || q.region === 'arm') {
      const upper = sd > 0 ? 'uL' : 'uR', fore = sd > 0 ? 'fL' : 'fR';
      add(upper, rz * 0.55, 0, sd * 0.55);
      add(fore, rz * 0.34, 0, sd * 0.28);
      add('chest', rz * 0.3, 0, -rx * 0.22);
      add('spineMid', rz * 0.22, 0, -rx * 0.14);
      add('head', rz * 0.22, 0, -rx * 0.14);
      add(sd > 0 ? 'tR' : 'tL', 0.22, 0, -sd * 0.12);
      add(sd > 0 ? 'uR' : 'uL', -0.18, 0, -sd * 0.16);
    } else if (q.region === 'leg') {
      const thigh = sd > 0 ? 'tL' : 'tR', shin = sd > 0 ? 'sL' : 'sR';
      add(thigh, -0.52, 0, sd * 0.16);
      add(shin, 0.42, 0, 0);
      add('hips', -0.26, 0, -sd * 0.16);
      add('lumbar', -0.18, 0, 0); add('spine', -0.22, 0, 0);
      add(sd > 0 ? 'uR' : 'uL', -0.16, 0, -sd * 0.12);
    } else {
      add('hips', rz * 0.22, 0, -rx * 0.10);
      add('lumbar', rz * 0.34 + 0.1, 0, -rx * 0.16);
      add('spine', rz * 0.48 + 0.14, 0, -rx * 0.22);
      add('spineMid', rz * 0.56 + 0.16, 0, -rx * 0.28);
      add('chest', rz * 0.62 + 0.12, 0, -rx * 0.28);
      add('neck', rz * 0.28, 0, -rx * 0.14);
      add('head', rz * 0.25, 0, -rx * 0.14);
      add('uL', -0.38, 0, 0.40); add('uR', -0.36, 0, -0.38);
      add('fL', -0.20, 0, 0.16); add('fR', -0.18, 0, -0.16);
      add('tL', -0.30, 0, 0.18); add('tR', -0.28, 0, -0.18);
      add('sL', 0.18, 0, 0); add('sR', 0.16, 0, 0);
    }
    if (q.time > 0.88 || k < 0.012) h.hitOverlay = null;
  }
  // ---------- PNJ civils photoréalistes (Ara 3D Gen / MakeHuman CC0) ----------
  // Les modèles sont générés en GLB à la première partie puis clonés avec un squelette indépendant.
  // Seuls les civils proches sont remplacés : le joueur, les policiers et leurs accessoires de jeu
  // conservent leur rig actuel afin de ne pas casser les contrôles ni les interactions.
  const PHOTO_HUMAN_LIMIT = isTouch ? 4 : 8;
  const PHOTO_HUMAN_HEIGHT = 1.72;
  let photoHumanTemplates = [];
  let photoHumanLoadPromise = null;
  let photoHumanRefresh = 0;
  let photoHumanStatus = null;
  let photoHumanStatusTimer = 0;
  function setPhotoHumanStatus(message, failed, persistent) {
    try {
      if (!photoHumanStatus) {
        photoHumanStatus = document.createElement('div');
        photoHumanStatus.id = 'gta-human-model-status';
        photoHumanStatus.setAttribute('role', 'status');
        photoHumanStatus.setAttribute('aria-live', 'polite');
        Object.assign(photoHumanStatus.style, {
          position: 'absolute', top: '12px', left: '50%', transform: 'translateX(-50%)',
          zIndex: '45', padding: '8px 13px', borderRadius: '9px', maxWidth: 'min(88%, 680px)',
          whiteSpace: 'normal', textAlign: 'center', overflowWrap: 'anywhere',
          background: 'rgba(10,16,24,.82)', color: '#eaf5ff',
          border: '1px solid rgba(160,205,235,.35)', font: '600 12px/1.3 system-ui,sans-serif',
          letterSpacing: '.02em', pointerEvents: 'none', whiteSpace: 'normal', wordBreak: 'break-word',
          boxShadow: '0 4px 18px rgba(0,0,0,.24)'
        });
        container.appendChild(photoHumanStatus);
      }
      photoHumanStatus.textContent = message;
      photoHumanStatus.style.borderColor = failed ? 'rgba(255,180,120,.65)' : 'rgba(160,205,235,.35)';
      photoHumanStatus.style.display = 'block';
      if (photoHumanStatusTimer) clearTimeout(photoHumanStatusTimer);
      if (!persistent) photoHumanStatusTimer = setTimeout(() => { if (photoHumanStatus) photoHumanStatus.style.display = 'none'; }, failed ? 12000 : 4500);
    } catch (e) {}
  }
  function cloneSkinnedModel(source) {
    const clone = source.clone(true), sourceBones = [], cloneBones = [], sourceSkins = [], cloneSkins = [];
    source.traverse(o => { if (o.isBone) sourceBones.push(o); if (o.isSkinnedMesh) sourceSkins.push(o); });
    clone.traverse(o => { if (o.isBone) cloneBones.push(o); if (o.isSkinnedMesh) cloneSkins.push(o); });
    const boneIndex = new Map();
    for (let i = 0; i < Math.min(sourceBones.length, cloneBones.length); i++) boneIndex.set(sourceBones[i], cloneBones[i]);
    for (let i = 0; i < Math.min(sourceSkins.length, cloneSkins.length); i++) {
      const src = sourceSkins[i], dst = cloneSkins[i];
      const bones = src.skeleton.bones.map(b => boneIndex.get(b)).filter(Boolean);
      if (bones.length !== src.skeleton.bones.length) continue;
      const skeleton = new THREE.Skeleton(bones, src.skeleton.boneInverses.map(m => m.clone()));
      dst.bind(skeleton, dst.bindMatrix.clone());
      dst.bindMode = src.bindMode;
    }
    clone.updateMatrixWorld(true);
    return clone;
  }
  function makePhotoRig(model, animations) {
    const bones = [];
    model.traverse(o => { if (o.isBone) bones.push(o); });
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^mixamorig/, '');
    const find = suffix => {
      const wanted = norm(suffix);
      return bones.find(b => norm(b.name).endsWith(wanted)) || null;
    };
    const map = {
      hips: find('Hips'), spine: find('Spine'), spine1: find('Spine1'), spine2: find('Spine2'),
      neck: find('Neck'), head: find('Head'),
      leftUpLeg: find('LeftUpLeg'), leftLeg: find('LeftLeg'), leftFoot: find('LeftFoot'),
      rightUpLeg: find('RightUpLeg'), rightLeg: find('RightLeg'), rightFoot: find('RightFoot'),
      leftArm: find('LeftArm'), leftForeArm: find('LeftForeArm'), leftHand: find('LeftHand'),
      rightArm: find('RightArm'), rightForeArm: find('RightForeArm'), rightHand: find('RightHand')
    };

    // Ara exports the same named clips it previews. Use their baked mocap tracks
    // instead of approximating a walk by rotating a few bones (which caused the
    // previous A-pose and stiff, disconnected arm motion).
    const clips = Array.isArray(animations) ? animations : [];
    const byName = name => {
      const key = norm(name);
      return clips.find(clip => norm(clip.name) === key) ||
        clips.find(clip => norm(clip.name).includes(key)) || null;
    };
    const selected = {
      idle: byName('idle'),
      walk: byName('walk'),
      run: byName('run'),
      jump: byName('jump'),
      sit: byName('sitidle') || byName('sit')
    };
    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const key of Object.keys(selected)) {
      const clip = selected[key];
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      if (key === 'jump') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.clampWhenFinished = false;
      }
      action.enabled = true;
      action.setEffectiveWeight(0);
      actions[key] = action;
    }
    const initial = actions.idle || actions.walk || actions.run || Object.values(actions)[0] || null;
    if (initial) {
      initial.reset();
      initial.setEffectiveWeight(1);
      initial.play();
    }
    return {
      bones: map,
      mixer,
      actions,
      currentAction: initial,
      phase: Math.random() * Math.PI * 2,
      time: 0,
      clipNames: clips.map(clip => clip.name)
    };
  }
  function animatePhotoHuman(h, a, dt) {
    const rig = h && h.photoRig;
    if (!rig || !rig.mixer) return;
    const mode = a.mode || 'idle';
    let desired = 'idle';
    if (mode === 'walk') desired = 'walk';
    else if (mode === 'run' || mode === 'scared' || mode === 'flee') desired = 'run';
    else if (mode === 'jump') desired = 'jump';
    else if (mode === 'drive') desired = 'sit';
    const next = rig.actions[desired] || rig.actions.idle || rig.actions.walk || rig.actions.run || rig.currentAction;
    if (next && next !== rig.currentAction) {
      const previous = rig.currentAction;
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      next.play();
      if (previous) previous.crossFadeTo(next, 0.24, false);
      rig.currentAction = next;
    }
    if (next) {
      const speed = Math.max(0, Number(a.speed) || 0);
      const rate = mode === 'walk' ? clamp(speed / 2.1, 0.82, 1.24)
        : (mode === 'run' || mode === 'scared' || mode === 'flee') ? clamp(speed / 4.8, 0.84, 1.22) : 1;
      next.setEffectiveTimeScale(rate);
    }
    // The game controller owns world translation. Ara clips are exported in-place
    // (rootMotion:false), so this mixer only animates the body and cannot double-move it.
    rig.mixer.update(Math.min(Math.max(dt, 0), 0.05));
  }
  // L'avatar détaillé est placé sous un pivot au niveau du bassin.
  // En état normal, model.position compense exactement le pivot : aucun saut visuel.
  function makePhotorealRoot(parent, model, name) {
    const pivot = new THREE.Group();
    pivot.name = name || 'PhotorealHipPivot';
    const hipHeight = PHOTO_HUMAN_HEIGHT * 0.51;
    parent.add(pivot);
    pivot.position.set(0, hipHeight, 0);
    pivot.add(model);
    model.position.y -= hipHeight;
    pivot.updateMatrixWorld(true);
    return pivot;
  }
  function capturePhotoRestPose(rig) {
    rig.rest = new Map();
    for (const [key, bone] of Object.entries(rig.bones || {})) {
      if (bone) rig.rest.set(key, { x: bone.rotation.x, y: bone.rotation.y, z: bone.rotation.z, order: bone.rotation.order });
    }
  }
  function startPhotoHumanDeath(p, impact) {
    const h = p && p.h, rig = h && h.photoRig, root = h && h.photoRoot;
    if (!rig || !root) return false;
    if (rig.mixer) rig.mixer.stopAllAction();
    rig.currentAction = null;
    // Revenir à la pose de repos avant de lancer la chute, afin de ne pas figer
    // un pied levé ou un bras au milieu d'un cycle de marche.
    if (rig.rest) for (const [key, base] of rig.rest) {
      const bone = rig.bones[key];
      if (bone) bone.rotation.set(base.x, base.y, base.z, base.order);
    }
    const side = impact && impact.side ? Math.sign(impact.side) : (p.sprawl >= 0 ? 1 : -1);
    h.photoDeath = {
      time: 0,
      startY: root.position.y,
      targetY: 0.22,
      pitch: 1.40,
      roll: side * 0.16,
      side
    };
    root.rotation.set(0, 0, 0);
    root.visible = true;
    h.photoModel.visible = true;
    h.mesh.visible = false;
    return true;
  }
  function updatePhotoHumanDeath(p, dt) {
    const h = p && p.h, rig = h && h.photoRig, root = h && h.photoRoot, death = h && h.photoDeath;
    if (!rig || !root || !death) return false;
    death.time += Math.max(0, Math.min(dt || 0, 0.05));
    const t = clamp(death.time / 0.62, 0, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    root.position.y = death.startY + (death.targetY - death.startY) * ease;
    root.rotation.x = death.pitch * ease;
    root.rotation.z = death.roll * ease;

    const set = (key, x, y, z) => {
      const bone = rig.bones[key], base = rig.rest && rig.rest.get(key);
      if (!bone || !base) return;
      bone.rotation.set(base.x + x * ease, base.y + y * ease, base.z + z * ease, base.order);
    };
    // Pose d'affaissement non violente : genoux et coudes se relâchent, le
    // buste accompagne la bascule. Le modèle détaillé reste visible au sol.
    set('hips', 0.24, 0, -death.side * 0.08);
    set('spine', 0.16, 0, death.side * 0.035);
    set('spine1', 0.12, 0, 0);
    set('spine2', 0.06, 0, 0);
    set('neck', -0.10, 0, 0);
    set('head', -0.12, 0, 0);
    set('leftUpLeg', -0.32, 0, 0.09);
    set('rightUpLeg', -0.28, 0, -0.09);
    set('leftLeg', 0.72, 0, 0);
    set('rightLeg', 0.64, 0, 0);
    set('leftArm', -0.20, 0, 0.28);
    set('rightArm', -0.18, 0, -0.28);
    set('leftForeArm', -0.48, 0, 0.08);
    set('rightForeArm', -0.42, 0, -0.08);
    root.updateMatrixWorld(true);
    return true;
  }

  function attachPhotorealPed(p, index) {
    if (!p || p.kind !== 'ped' || p.dead || p.photoModelFailed || !photoHumanTemplates.length || p.h.photoModel) return false;
    let model = null;
    try {
      const source = photoHumanTemplates[index % photoHumanTemplates.length];
      if (!source || !source.scene) return false;
      model = cloneSkinnedModel(source.scene);
      model.name = 'PhotorealCivilian_' + (index % photoHumanTemplates.length);
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model), size = new THREE.Vector3(), center = new THREE.Vector3();
      bounds.getSize(size); bounds.getCenter(center);
      if (!(size.y > 0.2)) throw new Error('Dimensions du modèle humain invalides');
      const factor = PHOTO_HUMAN_HEIGHT / size.y;
      model.scale.setScalar(factor);
      model.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
      model.updateMatrixWorld(true);
      model.traverse(o => {
        if (o.isMesh) { o.castShadow = !!useRealShadows; o.receiveShadow = !!useRealShadows; }
      });
      const rig = makePhotoRig(model, source.animations);
      if (!rig.bones.hips || !rig.bones.head) throw new Error('Squelette humanoïde incomplet');
      capturePhotoRestPose(rig);
      const photoRoot = makePhotorealRoot(p.g, model, 'PhotorealCivilianRoot');
      p.h.photoModel = model;
      p.h.photoRoot = photoRoot;
      p.h.photoRig = rig;
      p.h.photoDeath = null;
      p.h.photoModel.visible = true;
      p.h.mesh.visible = false;
      if (p.h.shadow) p.h.shadow.visible = false;
      return true;
    } catch (error) {
      if (model) { try { if (model.parent) model.parent.remove(model); } catch (e) {} }
      p.photoModelFailed = true;
      console.warn('[GTA V29] Avatar civil ignoré, modèle de secours conservé.', error);
      return false;
    }
  }
  function attachPhotorealPlayer(h) {
    if (!h || !photoHumanTemplates.length || h.photoModel) return false;
    let model = null;
    try {
      // Reuse the first generated profile for the player, with an independent cloned skeleton.
      model = cloneSkinnedModel(photoHumanTemplates[0].scene);
      model.name = 'PhototexturedPlayer';
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      bounds.getSize(size); bounds.getCenter(center);
      if (!(size.y > 0.2)) throw new Error('Dimensions du modèle joueur invalides');
      const factor = PHOTO_HUMAN_HEIGHT / size.y;
      model.scale.setScalar(factor);
      model.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
      model.updateMatrixWorld(true);
      model.traverse(object => {
        if (object.isMesh) {
          object.castShadow = !!useRealShadows;
          object.receiveShadow = !!useRealShadows;
        }
      });
      const rig = makePhotoRig(model, photoHumanTemplates[0].animations);
      if (!rig.bones.hips || !rig.bones.head || !rig.bones.rightHand) {
        throw new Error('Squelette joueur incomplet (hips/head/rightHand)');
      }

      capturePhotoRestPose(rig);
      const photoRoot = makePhotorealRoot(h.g, model, 'PhotorealPlayerRoot');
      h.g.updateMatrixWorld(true);
      rig.bones.rightHand.updateMatrixWorld(true);

      // The old .attach() preserved the weapon's world position from the
      // procedural rig; the new avatar has different proportions, leaving it
      // visibly floating. Re-parent and set a hand-local grip transform instead.
      if (h.gm) {
        if (h.gm.parent) h.gm.parent.remove(h.gm);
        rig.bones.rightHand.add(h.gm);
        h.gm.position.set(0, -0.055, 0.035);
        h.gm.rotation.set(Math.PI / 2, 0, 0);
        h.gm.scale.set(1, 1, 1);
        h.gm.visible = true;
      }
      if (h.ph) {
        if (h.ph.parent) h.ph.parent.remove(h.ph);
        rig.bones.rightHand.add(h.ph);
        h.ph.position.set(0, -0.07, 0.025);
        h.ph.rotation.set(-0.6, 0, 0);
      }

      h.photoModel = model;
      h.photoRoot = photoRoot;
      h.photoRig = rig;
      h.mesh.visible = false;
      if (h.shadow) h.shadow.visible = false;
      console.info('[GTA V29] Modèle humain du joueur activé.');
      return true;
    } catch (error) {
      if (model) { try { if (model.parent) model.parent.remove(model); } catch (_) {} }
      console.warn('[GTA V29] Modèle du joueur non attaché ; modèle existant conservé.', error);
      return false;
    }
  }

  function detachPhotorealPed(p) {
    if (!p || !p.h || !p.h.photoModel) return;
    if (p.h.photoRoot && p.h.photoRoot.parent) p.h.photoRoot.parent.remove(p.h.photoRoot);
    else if (p.h.photoModel.parent) p.h.photoModel.parent.remove(p.h.photoModel);
    p.h.photoModel = null; p.h.photoRoot = null; p.h.photoRig = null; p.h.photoDeath = null;
    p.h.mesh.visible = true;
    if (p.h.shadow) p.h.shadow.visible = !useRealShadows && !p.h.photoModel;
  }
  function refreshPhotorealPeds() {
    if (!photoHumanTemplates.length || !running) return;
    const candidates = peds.filter(p => p.kind === 'ped' && !p.dead && !p.recycle)
      .sort((a, b) => ((a.x - P.x) ** 2 + (a.z - P.z) ** 2) - ((b.x - P.x) ** 2 + (b.z - P.z) ** 2));
    const wanted = new Set(candidates.slice(0, PHOTO_HUMAN_LIMIT));
    for (const p of candidates) {
      if (wanted.has(p)) {
        if (!p.h.photoModel && !p.photoModelFailed) {
          attachPhotorealPed(p, (p.photoLookIndex === undefined ? (p.photoLookIndex = rint(0, 5)) : p.photoLookIndex));
        }
        if (p.h.photoModel) {
          p.h.photoModel.visible = true;
          p.h.mesh.visible = false;
          if (p.h.shadow) p.h.shadow.visible = false;
        } else {
          // Un modèle manquant ne doit jamais interrompre la mise à jour des autres PNJ.
          p.h.mesh.visible = true;
          if (p.h.shadow) p.h.shadow.visible = !useRealShadows;
        }
      } else if (p.h.photoModel) detachPhotorealPed(p);
    }
  }
  async function loadPhotorealPedestrians() {
    if (photoHumanLoadPromise) return photoHumanLoadPromise;
    setPhotoHumanStatus('Chargement progressif des personnages et animations…', false, true);
    photoHumanLoadPromise = import('./human-bridge.mjs?v=29')
      .then(async module => {
        const loader = await ensureGltfLoader();
        let parseIndex = 0;
        const buffers = await module.buildCivilianModels(
          (done, total, stage) => {
            if (running) setPhotoHumanStatus(
              'Préparation des personnages ' + done + '/' + total + (stage && stage !== 'cache' && stage !== 'terminé' ? ' — ' + stage : ''),
              false, true
            );
          },
          async (buffer, index, total) => {
            if (!running) return;
            const parsed = await new Promise((resolve, reject) => {
              const bytes = buffer instanceof ArrayBuffer ? buffer : buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
              loader.parse(bytes, '', gltf => resolve({ scene: gltf.scene, animations: gltf.animations || [] }), reject);
            });
            if (!parsed || !parsed.scene) throw new Error('Modèle ' + (index + 1) + ' : scène GLB absente');
            photoHumanTemplates[index] = parsed;
            parseIndex++;

            const names = parsed.animations.map(clip => clip.name);
            if (!names.some(name => /idle/i.test(name)) || !names.some(name => /walk/i.test(name))) {
              throw new Error('Le modèle ' + (index + 1) + ' ne contient pas Idle et Walk. Clips trouvés : ' + (names.join(', ') || 'aucun'));
            }

            // Show the first character as soon as it is ready; build the remaining
            // variants afterwards so the player is not waiting for the whole crowd.
            if (index > 0) {
              for (const p of peds) if (p.h && p.h.photoModel) detachPhotorealPed(p);
            }
            refreshPhotorealPeds();
            if (index === 0) attachPhotorealPlayer(pm);
            if (running) setPhotoHumanStatus(
              'Personnages 3D prêts : ' + parseIndex + '/' + total + ' — animations incluses',
              false, true
            );
          }
        );
        if (!running || !Array.isArray(buffers) || !buffers.length || !photoHumanTemplates.length) return;
        const attachedPeds = peds.filter(p => p.kind === 'ped' && !p.dead && p.h && p.h.photoModel).length;
        const clipNames = Array.from(new Set(photoHumanTemplates.flatMap(item => item ? item.animations.map(clip => clip.name) : [])));
        const clipCount = photoHumanTemplates.reduce((sum, item) => sum + (item ? item.animations.length : 0), 0);
        const playerPhotoAttached = !!pm.photoModel;
        window.__GTA_HUMAN_DIAGNOSTIC__ = {
          version: 29,
          status: 'ready',
          templates: photoHumanTemplates.filter(Boolean).length,
          animationClips: clipCount,
          clipNames,
          civiliansAttached: attachedPeds,
          playerAttached: playerPhotoAttached,
          cache: 'IndexedDB v29',
          time: new Date().toISOString()
        };
        setPhotoHumanStatus(
          'Personnages actifs : joueur + ' + attachedPeds + ' civils — ' + clipCount + ' clips chargés',
          false, false
        );
        console.info('[GTA V29] Avatars chargés progressivement :', photoHumanTemplates.filter(Boolean).length,
          'clips :', clipNames, 'civils :', attachedPeds, 'joueur :', playerPhotoAttached);
      })
      .catch(error => {
        const eventTarget = error && error.target;
        const resource = eventTarget && (eventTarget.currentSrc || eventTarget.src || eventTarget.href);
        const eventDetail = error && typeof error === 'object' && error.type
          ? ('Événement ' + error.type + (resource ? ' sur ' + resource : ''))
          : '';
        const detail = String((error && error.message) || eventDetail || error || 'Erreur inconnue')
          .replace(/\s+/g, ' ').slice(0, 360);
        console.error('[GTA V29] Échec du chargement des avatars Ara 3D Gen :', error, {
          resource: resource || (window.__GTA_HUMAN_LAST_RESOURCE_ERROR__ || null),
          stage: error && error.stage
        });
        window.__GTA_HUMAN_DIAGNOSTIC__ = {
          version: 29,
          status: 'failed',
          message: detail,
          resource: resource || (window.__GTA_HUMAN_LAST_RESOURCE_ERROR__ || null),
          stage: error && error.stage || null,
          time: new Date().toISOString()
        };
        if (running) setPhotoHumanStatus('Personnages détaillés indisponibles — ' + detail, true, true);
      });
    return photoHumanLoadPromise;
  }

  function animateHuman(h, a, dt) {
    const b = h.b, k = Math.min(1, dt * 14), mode = a.mode || 'idle', sp = a.speed || 0;
    h.t += dt;
    const fwd = a.fwd === undefined ? 1 : a.fwd, side = a.side || 0, back = fwd < -0.35 && Math.abs(side) < 0.9 ? -1 : 1;
    if (sp > 0.05) h.phase += dt * sp * (sp > 3.2 ? 1.75 : 4.1 - clamp(sp - 1.4, 0, 1.8) * 0.9) * back;
    const ph = h.phase, amp = clamp(sp / 6, 0.2, 1);
    const tg = new Map();
    const S = (bn, x, y, z) => { tg.set(bn, [x, y, z]); };
    let hipY = a.hipY !== undefined ? a.hipY : 0.95, lean = 0;
    const wt = a.wtype || 'pistol', long = wt !== 'pistol', rec = a.recoil || 0, pit = a.pit || 0;
    if (mode === 'walk' || mode === 'run' || mode === 'scared') {
      const s = Math.sin(ph), c = Math.cos(ph), run = mode === 'run' ? 1 : 0;
      const stW = clamp(Math.abs(side) * 1.35 - 0.22, 0, 1) * (1 - clamp(fwd, 0, 1) * 0.58);
      const stride = (mode === 'walk' ? 0.42 : 0.66) * (0.78 + 0.32 * amp) * (1 - 0.38 * stW) * (back < 0 ? 0.78 : 1);
      const knee = (mode === 'walk' ? 0.42 : 0.72) * (0.55 + 0.45 * amp);
      const swingL = -s, swingR = s;
      // Genoux plient pendant la phase de retour ; la cheville compense pour limiter le pied qui glisse.
      const kneeL = Math.max(0, c) * knee + Math.max(0, s) * 0.08;
      const kneeR = Math.max(0, -c) * knee + Math.max(0, -s) * 0.08;
      const strideL = swingL * stride, strideR = swingR * stride;
      S(b.tL, strideL - run * 0.045, 0, 0.035 + side * 0.22 * stW);
      S(b.tR, strideR - run * 0.045, 0, -0.035 + side * 0.22 * stW);
      S(b.sL, kneeL + Math.max(0, -s) * 0.055, 0, 0);
      S(b.sR, kneeR + Math.max(0, s) * 0.055, 0, 0);
      S(b.ftL, -strideL * 0.34 - kneeL * 0.22 + Math.max(0, s) * 0.12, 0, 0);
      S(b.ftR, -strideR * 0.34 - kneeR * 0.22 + Math.max(0, -s) * 0.12, 0, 0);
      // Le bassin contre-rotate légèrement le haut du corps, avec une oscillation verticale faible.
      hipY += run ? (0.012 - Math.abs(Math.sin(ph * 2)) * 0.028 * amp) : (-0.006 - Math.abs(s) * 0.014);
      lean = (mode === 'walk' ? 0.035 : 0.085 + 0.055 * amp) * (back < 0 ? -0.5 : 1);
      S(b.spine, lean, s * 0.075 * amp, -side * 0.035 * stW);
      S(b.chest, 0.012, -s * 0.055 * amp, 0);
      S(b.hips, 0, -s * 0.075 * amp, s * 0.028 * amp + side * 0.025 * stW);
      S(b.head, -lean * 0.58, -s * 0.025, -s * 0.012 * amp);
      if (mode === 'scared') {
        S(b.uL, -0.6 + Math.sin(ph * 1.6) * 0.12, 0, 0.18); S(b.uR, -0.55 + Math.sin(ph * 1.6 + 0.6) * 0.12, 0, -0.18);
        S(b.fL, -0.28, 0, 0); S(b.fR, -0.28, 0, 0);
      } else {
        const armSwing = (mode === 'walk' ? 0.28 : 0.42) * (0.55 + 0.45 * amp) * (1 - 0.35 * stW);
        S(b.uL, s * armSwing, 0, 0.055); S(b.uR, -s * armSwing, 0, -0.055);
        S(b.fL, -0.16 - Math.max(0, -s) * (mode === 'run' ? 0.18 : 0.08), 0, 0);
        S(b.fR, -0.16 - Math.max(0, s) * (mode === 'run' ? 0.18 : 0.08), 0, 0);
      }
    } else if (mode === 'drive') {
      const st = a.steer || 0;
      S(b.tL, -1.5, 0, 0.08); S(b.tR, -1.45, 0, -0.08); S(b.sL, 1.55, 0, 0); S(b.sR, 1.45 - (a.gas ? 0.2 : 0), 0, 0); S(b.ftL, 0, 0, 0); S(b.ftR, 0.15, 0, 0);
      S(b.uL, -0.85, st * 0.3, 0.12); S(b.uR, -0.85, st * 0.3, -0.12); S(b.fL, -0.85, 0, 0); S(b.fR, -0.85, 0, 0);
      S(b.spine, -0.05, st * 0.08, 0); S(b.chest, 0, 0, 0); S(b.hips, 0, 0, 0); S(b.head, 0.02, st * 0.35, 0);
    } else if (mode === 'jump') {
      S(b.tL, -0.9, 0, 0.05); S(b.tR, -0.5, 0, -0.05); S(b.sL, 1.1, 0, 0); S(b.sR, 0.7, 0, 0);
      S(b.uL, -2.6, 0, 0.3); S(b.uR, -2.6, 0, -0.3); S(b.fL, -0.3, 0, 0); S(b.fR, -0.3, 0, 0); S(b.spine, 0.05, 0, 0); S(b.head, -0.1, 0, 0);
    } else if (mode === 'stagger') {
      // Réflexe bref et contenu : le mouvement vient surtout des ressorts d'impact,
      // cette pose ne doit ni lever les deux bras ni tourner le regard vers l'attaquant.
      S(b.tL, -0.16, 0, 0.05); S(b.tR, -0.10, 0, -0.04);
      S(b.sL, 0.22, 0, 0); S(b.sR, 0.18, 0, 0);
      S(b.ftL, -0.035, 0, 0); S(b.ftR, -0.03, 0, 0);
      S(b.uL, -0.14, 0, 0.16); S(b.uR, -0.12, 0, -0.14);
      S(b.fL, -0.20, 0, 0.03); S(b.fR, -0.18, 0, -0.03);
      S(b.spine, -0.055, 0, 0); S(b.chest, 0.045, 0, 0);
      S(b.hips, 0.015, 0, 0); S(b.head, -0.025, 0, 0);
    } else if (mode === 'dead') {
      S(b.uL, -0.4, 0, 0.9); S(b.uR, 0.3, 0, -1.0); S(b.fL, -0.5, 0, 0); S(b.fR, -0.2, 0, 0); S(b.tL, -0.3, 0, 0.25); S(b.tR, 0.2, 0, -0.3);
      S(b.sL, 0.4, 0, 0); S(b.sR, 0.1, 0, 0); S(b.head, 0.2, 0.4, 0); S(b.spine, 0, 0.1, 0); S(b.chest, 0, 0, 0);
    } else if (mode === 'yank') {
      const fl = Math.sin(h.t * 22);
      S(b.tL, -0.9 + fl * 0.2, 0, 0.1); S(b.tR, -0.7 - fl * 0.2, 0, -0.1); S(b.sL, 0.9, 0, 0); S(b.sR, 0.6, 0, 0);
      S(b.uL, -1.9 + fl * 0.3, 0, 0.5); S(b.uR, -1.7 - fl * 0.3, 0, -0.5); S(b.fL, -0.4, 0, 0); S(b.fR, -0.4, 0, 0);
      S(b.spine, -0.3, 0, 0.1); S(b.head, 0.2, fl * 0.15, 0);
    } else if (mode === 'handsup') {
      const tr = Math.sin(h.t * 16) * 0.025;
      S(b.uL, -2.75 + tr, 0, 0.5); S(b.uR, -2.75 - tr, 0, -0.5); S(b.fL, -0.55, 0, 0); S(b.fR, -0.55, 0, 0);
      S(b.tL, 0.05, 0, 0.1); S(b.tR, -0.05, 0, -0.1); S(b.sL, 0.2, 0, 0); S(b.sR, 0.2, 0, 0); S(b.ftL, 0, 0, 0); S(b.ftR, 0, 0, 0);
      S(b.spine, -0.06, 0, tr); S(b.chest, -0.05, 0, 0); S(b.hips, 0, 0, 0); S(b.head, 0.1, Math.sin(h.t * 3) * 0.2, 0);
      hipY -= 0.05;
    } else if (mode === 'cower') {
      const tr = Math.sin(h.t * 18) * 0.03;
      S(b.tL, -1.45, 0, 0.25); S(b.tR, -1.45, 0, -0.25); S(b.sL, 1.9, 0, 0); S(b.sR, 1.9, 0, 0); S(b.ftL, 0.4, 0, 0); S(b.ftR, 0.4, 0, 0);
      S(b.uL, -2.3, 0, 0.25); S(b.uR, -2.3, 0, -0.25); S(b.fL, -1.9, 0, 0); S(b.fR, -1.9, 0, 0);
      S(b.spine, 0.7 + tr, 0, 0); S(b.chest, 0.3, 0, 0); S(b.hips, 0, 0, 0); S(b.head, 0.5, 0, 0);
      hipY = 0.52;
    } else if (mode === 'talk') {
      const g1 = Math.sin(h.t * 2.2), g2 = Math.sin(h.t * 1.5 + 1);
      S(b.tL, 0.03, 0, 0.04); S(b.tR, 0.0, 0, -0.04); S(b.sL, 0.06, 0, 0); S(b.sR, 0.08, 0, 0); S(b.ftL, 0, 0, 0); S(b.ftR, 0, 0, 0);
      S(b.uL, -0.7 + g1 * 0.25, 0, 0.18); S(b.uR, -0.9 + g2 * 0.3, 0, -0.2); S(b.fL, -1.2 + g2 * 0.3, 0, 0); S(b.fR, -1.1 + g1 * 0.3, 0, 0);
      S(b.spine, 0.02, g1 * 0.06, 0); S(b.chest, 0.02, 0, 0); S(b.hips, 0, 0, 0); S(b.head, -0.02 + g2 * 0.05, g1 * 0.15, 0);
    } else {
      const br = Math.sin(h.t * 1.8) * 0.02, st = a.upper === 'aim', ws = st ? 0 : Math.sin(h.t * 0.43 + h.phase);
      S(b.tL, st ? -0.3 : Math.max(0, ws) * 0.035, 0, st ? 0.12 : 0.025 + Math.max(0, ws) * 0.018);
      S(b.tR, st ? 0.18 : Math.max(0, -ws) * 0.035, 0, st ? -0.1 : -0.025 - Math.max(0, -ws) * 0.018);
      S(b.sL, st ? 0.22 : 0.035 + Math.max(0, ws) * 0.065, 0, 0); S(b.sR, st ? 0.28 : 0.035 + Math.max(0, -ws) * 0.065, 0, 0); S(b.ftL, 0, 0, 0); S(b.ftR, 0, 0, 0);
      S(b.uL, 0.04 + br, 0, 0.08); S(b.uR, 0.04 - br, 0, -0.08); S(b.fL, -0.25, 0, 0); S(b.fR, -0.25, 0, 0);
      S(b.spine, br, ws * 0.03, 0); S(b.chest, br * 1.5, 0, 0); S(b.hips, 0, 0, ws * 0.035); S(b.head, -0.02, 0, 0);
      if (a.idle === 'phone') { S(b.uL, -0.75, 0, -0.15); S(b.uR, -0.75, 0, 0.15); S(b.fL, -1.5, 0, 0); S(b.fR, -1.5, 0, 0); S(b.head, 0.4, 0, 0); S(b.spine, 0.06, 0, 0); }
      else if (a.idle === 'look') { S(b.head, -0.02, Math.sin(h.t * 0.7) * 0.7, 0); S(b.spine, br, Math.sin(h.t * 0.7) * 0.2, 0); }
      else if (a.look) S(b.head, -0.02, Math.sin(h.t * 0.5) * 0.25, 0);
    }
    // arme tenue le long du corps (position basse, prête à servir)
    if (a.gun && a.upper !== 'aim' && a.upper !== 'punch' && mode !== 'drive' && mode !== 'dead' && mode !== 'yank' && mode !== 'jump' && mode !== 'stagger') {
      const sw = (mode === 'walk' || mode === 'run') ? Math.sin(ph) * 0.07 : 0;
      S(b.uR, -0.5 + sw, 0, -0.1); S(b.fR, -1.0, 0, 0); S(b.hR, -0.07, 0, 0);
      if (long) { S(b.uL, -0.8, 0, -0.3); S(b.fL, -0.95, 0, 0); }
    }
    if (a.upper === 'aim') {
      // épaulé : le corps est de biais, les bras compensent pour rester dans l'axe du tir
      const sy = long ? -0.2 : -0.12, rz = -sy;
      if (long) {
        S(b.uR, -1.2 - rec * 0.1 + pit, 0, -0.1 + rz * 0.7); S(b.fR, -0.9 + rec * 0.05, 0, 0); S(b.hR, 0.53 + rec * 0.08, 0, 0);
        S(b.uL, -1.5 - rec * 0.08 + pit, 0, -0.06 + rz * 0.6); S(b.fL, -0.16, 0, 0);
      } else {
        S(b.uR, -1.5 - rec * 0.26 + pit, 0, -0.04 + rz * 0.7); S(b.fR, -0.08 + rec * 0.1, 0, 0); S(b.hR, 0.01 + rec * 0.16, 0, 0);
        S(b.uL, -1.32 - rec * 0.18 + pit, 0, -0.3 + rz * 0.6); S(b.fL, -0.72, 0, 0);
      }
      S(b.spine, lean - 0.04 - rec * 0.05, sy, 0); S(b.chest, -rec * 0.04, 0, 0); S(b.head, -0.05 - rec * 0.1 - pit * 0.5, -sy * 0.9, 0);
    } else if (a.upper === 'punch') {
      const p = clamp(a.punch || 0, 0, 1);
      const ux = p < 0.3 ? lerp(0, 0.6, p / 0.3) : p < 0.55 ? lerp(0.6, -1.55, (p - 0.3) / 0.25) : lerp(-1.55, 0, (p - 0.55) / 0.45);
      const fx = p < 0.3 ? -0.9 : p < 0.55 ? lerp(-0.9, -0.1, (p - 0.3) / 0.25) : lerp(-0.1, -0.5, (p - 0.55) / 0.45);
      S(b.uR, ux, 0, -0.1); S(b.fR, fx, 0, 0); S(b.uL, -0.9, 0, -0.3); S(b.fL, -1.0, 0, 0); S(b.spine, lean, p > 0.3 && p < 0.7 ? 0.3 : -0.2, 0);
    } else if (a.upper === 'reach') {
      S(b.uR, -1.3, 0, -0.1); S(b.fR, -0.3, 0, 0);
    } else if (a.upper === 'grab') {
      const pl = Math.sin(h.t * 14) * 0.15;
      S(b.uL, -1.35 + pl, 0, -0.1); S(b.uR, -1.35 - pl, 0, 0.1); S(b.fL, -0.7, 0, 0); S(b.fR, -0.7, 0, 0); S(b.spine, 0.28, 0, 0); S(b.head, -0.2, 0, 0);
    }
    if (!tg.has(b.hR)) S(b.hR, 0, 0, 0);
    if (!tg.has(b.hL)) S(b.hL, 0, 0, 0);
    if (!tg.has(b.neck)) S(b.neck, 0, 0, 0);
    // Répartit les flexions sur plusieurs vertèbres au lieu d'un seul bloc de torse.
    const lowerSpine = tg.get(b.spine) || [0, 0, 0];
    const upperSpine = tg.get(b.chest) || [0, 0, 0];
    const midSpine = tg.get(b.spineMid) || [0, 0, 0];
    const neckPose = tg.get(b.neck) || [0, 0, 0];
    const headPose = tg.get(b.head) || [0, 0, 0];
    const mixPose = (a, c, t) => [lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t)];
    S(b.lumbar, lowerSpine[0] * 0.48, lowerSpine[1] * 0.48, lowerSpine[2] * 0.48);
    S(b.lumbarMid, lowerSpine[0] * 0.62, lowerSpine[1] * 0.62, lowerSpine[2] * 0.62);
    S(b.thoracicLow, ...mixPose(lowerSpine, midSpine, 0.30));
    S(b.thoracicUp, ...mixPose(lowerSpine, midSpine, 0.68));
    S(b.spineMid, (lowerSpine[0] + upperSpine[0]) * 0.42, (lowerSpine[1] + upperSpine[1]) * 0.42, (lowerSpine[2] + upperSpine[2]) * 0.42);
    S(b.cervical1, ...mixPose(neckPose, headPose, 0.24));
    S(b.cervical2, ...mixPose(neckPose, headPose, 0.50));
    S(b.cervical3, ...mixPose(neckPose, headPose, 0.76));
    const clavPoseL = mixPose(tg.get(b.chest) || [0, 0, 0], tg.get(b.uL) || [0, 0, 0], 0.32);
    const clavPoseR = mixPose(tg.get(b.chest) || [0, 0, 0], tg.get(b.uR) || [0, 0, 0], 0.32);
    S(b.clavL, ...clavPoseL); S(b.clavR, ...clavPoseR);
    S(b.wL, ...mixPose(tg.get(b.fL) || [0, 0, 0], tg.get(b.hL) || [0, 0, 0], 0.45));
    S(b.wR, ...mixPose(tg.get(b.fR) || [0, 0, 0], tg.get(b.hR) || [0, 0, 0], 0.45));
    S(b.ankL, ...mixPose(tg.get(b.sL) || [0, 0, 0], tg.get(b.ftL) || [0, 0, 0], 0.55));
    S(b.ankR, ...mixPose(tg.get(b.sR) || [0, 0, 0], tg.get(b.ftR) || [0, 0, 0], 0.55));
    S(b.toeL, (tg.get(b.ftL) || [0, 0, 0])[0] * 0.45, 0, 0);
    S(b.toeR, (tg.get(b.ftR) || [0, 0, 0])[0] * 0.45, 0, 0);
    // pose lissée + réaction musculaire (ressorts) ajoutée par-dessus
    if (!h.pose) h.pose = new Map();
    tg.forEach((v, bn) => { let pz = h.pose.get(bn); if (!pz) { pz = [bn.rotation.x, bn.rotation.y, bn.rotation.z]; h.pose.set(bn, pz); } pz[0] += (v[0] - pz[0]) * k; pz[1] += (v[1] - pz[1]) * k; pz[2] += (v[2] - pz[2]) * k; });
    stepImpulses(h, Math.min(dt, 0.033));
    for (const key in b) {
      const bn = b[key], pz = h.pose.get(bn); if (!pz) continue;
      const o = h.imp && h.imp[key], fl = key === 'spine' && a.flinch > 0 ? 0.4 * a.flinch : 0;
      bn.rotation.set(pz[0] + (o ? o.x : 0) + fl, pz[1] + (o ? o.y : 0), pz[2] + (o ? o.z : 0));
    }
    const hdrop = h.imp && h.imp.hd ? clamp(h.imp.hd.x, -0.05, 0.4) : 0;
    hipY -= hdrop;
    h.ph.visible = mode === 'idle' && a.idle === 'phone';
    b.hips.position.y += (hipY - b.hips.position.y) * Math.min(1, dt * 14);
    h.gm.visible = !!a.gun;
    if (a.gun) { holdWeapon(h, wt); const cur = h.wm && h.wm[h.wcur]; if (cur && cur.userData.flash) cur.userData.flash.visible = !!a.flash; }
    applyHitOverlay(h, dt);
    // La rotation globale du pivot n'est plus additionnée aux rotations osseuses.
    if (h.pivot) h.pivot.rotation.set(0, 0, 0);
    if (h.photoRig) animatePhotoHuman(h, a, dt);
  }

  // ---------- Particules & traces de tirs ----------
  const partMats = {
    fire: new THREE.MeshBasicMaterial({ color: lin(0xff8a1f) }),
    smoke: new THREE.MeshBasicMaterial({ color: lin(0x555555) }),
    blood: new THREE.MeshBasicMaterial({ color: lin(0xb01212) }),
    spark: new THREE.MeshBasicMaterial({ color: lin(0xfff1a8) }),
    debris: new THREE.MeshBasicMaterial({ color: lin(0x3a3a3a) })
  };
  const partGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
  disposables.push(partGeo, partMats.fire, partMats.smoke, partMats.blood, partMats.spark, partMats.debris);
  const particles = [];
  for (let i = 0; i < 90; i++) {
    const m = new THREE.Mesh(partGeo, partMats.fire); m.visible = false; scene.add(m);
    particles.push({ m, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9, s: 1 });
  }
  let partI = 0;
  function burst(x, y, z, n, kind, spd) {
    spd = spd || 6;
    for (let k = 0; k < n; k++) {
      const p = particles[partI++ % particles.length];
      p.m.material = partMats[kind]; p.m.visible = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = R(-1, 1) * spd; p.vz = R(-1, 1) * spd;
      p.vy = kind === 'smoke' ? R(1.5, 4) : R(1, 1.2) * spd * 0.7;
      p.g = kind === 'smoke' ? -1 : 11;
      p.life = kind === 'smoke' ? R(0.8, 1.6) : R(0.35, 0.9);
      p.s = kind === 'fire' ? R(1.2, 2.4) : 1;
      p.m.position.set(x, y, z);
    }
  }
  function updateParticles(dt) {
    for (const p of particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y = Math.max(0.1, p.y + p.vy * dt); p.z += p.vz * dt;
      p.m.position.set(p.x, p.y, p.z);
      const s = Math.max(0.2, p.life) * p.s; p.m.scale.set(s, s, s);
    }
  }
  const tracers = []; let tracerI = 0;
  for (let i = 0; i < 10; i++) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const mt = new THREE.LineBasicMaterial({ color: lin(0xffee88) });
    const line = new THREE.Line(geo, mt); line.visible = false; line.frustumCulled = false; scene.add(line);
    disposables.push(geo, mt);
    tracers.push({ line, life: 0 });
  }
  function tracer(x1, y1, z1, x2, y2, z2, col) {
    const t = tracers[tracerI++ % tracers.length];
    const a = t.line.geometry.attributes.position;
    a.setXYZ(0, x1, y1, z1); a.setXYZ(1, x2, y2, z2); a.needsUpdate = true;
    t.line.material.color.copy(lin(col || 0xffee88));
    t.line.visible = true; t.life = 0.07;
  }

  // ---------- Armes & sauvegarde ----------
  const WEAPONS = {
    fist: { name: 'POINGS', melee: true, dmg: 12, rate: 0.42 },
    pistol: { name: 'PISTOLET', dmg: 26, rate: 0.3, range: 90, spread: 0.012, pack: 30, price: 60 },
    smg: { name: 'SMG', dmg: 13, rate: 0.085, range: 80, spread: 0.045, auto: true, pack: 90, price: 150, buy: 900 },
    shotgun: { name: 'FUSIL À POMPE', dmg: 10, pellets: 7, rate: 0.85, range: 40, spread: 0.1, pack: 16, price: 120, buy: 1400, kick: 0.045 },
    rifle: { name: "FUSIL D'ASSAUT", dmg: 19, rate: 0.095, range: 120, spread: 0.02, auto: true, pack: 60, price: 220, buy: 2400, kick: 0.009 }
  };
  WEAPONS.pistol.kick = 0.014; WEAPONS.smg.kick = 0.006;
  const WORDER = ['fist', 'pistol', 'smg', 'shotgun', 'rifle'];
  let sv = { money: 500, earned: 0, own: { fist: 1, pistol: 1 }, ammo: { pistol: 48 } };
  try { const s = JSON.parse(localStorage.getItem('gta_save') || 'null'); if (s && typeof s.money === 'number') sv = Object.assign(sv, s); } catch (e) {}
  let money = sv.money, earned = sv.earned || 0;
  const own = sv.own, ammo = sv.ammo;
  function saveGame() { try { localStorage.setItem('gta_save', JSON.stringify({ money, earned, own, ammo })); } catch (e) {} }

  // ---------- Joueur ----------
  const P = { x: spawnPt.x, z: spawnPt.z, y: 0.18, vx: 0, vz: 0, vy: 0, yaw: Math.PI, hp: 100, armor: 0, mode: 'foot', car: null, weapon: 'pistol', fireT: 0, anim: 0, hurtT: 0, hitStagger: 0, arrest: 0, carjackCd: 0 };
  const pm = buildHuman(PLAYER_OUTFIT, true);
  P.mesh = pm; scene.add(pm.g);

  // ---------- État global ----------
  let aimHold = false, camSO = 0;
  let state = 'play', stateT = 0, started = false, paused = false, menuOpen = false, running = true;
  let heat = 0, stars = 0, unseenT = 0, tod = 0.4, shake = 0, aimT = 0, hornT = 0, lastLook = 0, saveT = 0;
  let camYaw = Math.PI, camPitch = 0.28, camD = 6, camPos = [0, 5, 0], camDir = [0, 0, 1];
  const STAR_T = [0, 10, 30, 60, 100, 150];
  const starsOf = h => { let s = 0; for (let i = 1; i < 6; i++) if (h >= STAR_T[i]) s = i; return s; };
  function gainMoney(v) { money += v; if (v > 0) earned += v; }

  // ============================================================
  //  UI minimale nécessaire à la logique (toasts / prompts)
  // ============================================================
  let hud = null, toastsEl = null;
  function toast(msg, color) {
    if (!toastsEl) return;
    const d = document.createElement('div');
    d.textContent = msg; d.style.color = color || '#fff';
    toastsEl.appendChild(d);
    while (toastsEl.children.length > 4) toastsEl.removeChild(toastsEl.firstChild);
    setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 3200);
  }

  // ============================================================
  //  CRIMES / RECHERCHE
  // ============================================================
  function addHeat(v) {
    if (state !== 'play') return;
    const before = stars;
    heat = Math.min(200, heat + v);
    stars = starsOf(heat);
    unseenT = 0;
    if (stars > before) toast('★ Niveau de recherche : ' + stars, '#ffd23f');
  }
  function hurtPlayer(d, sx, sz) {
    if (state !== 'play') return;
    const d0 = d;
    if (P.armor > 0) { const a = Math.min(P.armor, d * 0.7); P.armor -= a; d -= a; }
    P.hp -= d; P.hurtT = 0.25;
    if (P.hp > 0) playerHit(sx, sz, d0);
    if (P.hp <= 0) die('wasted');
  }

  // ============================================================
  //  TRAFIC / IA DES VOITURES
  // ============================================================
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const LANE = 4.5;
  const inGrid = (i, j) => i >= 0 && i <= NX && j >= 0 && j <= NZ;
  const wAlong = (d, i, j) => (d[0] !== 0 ? RW[j] : RW[i]);
  const wCross = (d, i, j) => (d[0] !== 0 ? RW[i] : RW[j]);
  const segLen = (i, j, d) => (d[0] !== 0 ? Math.abs(XS[i + d[0]] - XS[i]) : Math.abs(ZS[j + d[1]] - ZS[j]));
  function canGo(i, j, d) {
    const ni = i + d[0], nj = j + d[1];
    if (!inGrid(ni, nj)) return false;
    if (d[0] !== 0) { if (j === 0 || j === NZ) return true; if (i === 0 || ni === 0 || i === NX || ni === NX) return RAMPS.includes(j); }
    else { if (i === 0 || i === NX) return true; if (j === 0 || nj === 0 || j === NZ || nj === NZ) return RAMPS.includes(i); }
    return true;
  }
  const validDirs = (i, j) => DIRS.filter(d => canGo(i, j, d));
  function placeOnRoad(c, i, j, d, along) {
    const lane = wAlong(d, i, j) / 4;
    c.x = XS[i] + d[0] * along - d[1] * lane;
    c.z = ZS[j] + d[1] * along + d[0] * lane;
    c.ang = Math.atan2(d[0], d[1]);
    c.ai = { i: i + d[0], j: j + d[1], d, wp: [] };
    c.cruise = RSPEED[rclass(wAlong(d, i, j))] * R(0.85, 1.1);
    c.stuck = 0; c.revT = 0;
  }
  function setupTraffic(c, minDist) {
    for (let t = 0; t < 25; t++) {
      const i = rint(0, NX), j = rint(0, NZ), ds = validDirs(i, j); if (!ds.length) continue;
      const d = pick(ds), along = R(0.2, 0.7) * segLen(i, j, d), x = XS[i] + d[0] * along, z = ZS[j] + d[1] * along;
      if (Math.hypot(x - P.x, z - P.z) < minDist) continue;
      if (Math.hypot(x - P.x, z - P.z) > 230 && t < 20) continue;
      placeOnRoad(c, i, j, d, along); c.speed = R(6, 11); return;
    }
    const i = rint(1, NX - 1), j = rint(1, NZ - 1), d = pick(validDirs(i, j));
    placeOnRoad(c, i, j, d, 0.5 * segLen(i, j, d)); c.speed = 5;
  }
  function aiPlan(c, cop) {
    const a = c.ai, cx = XS[a.i], cz = ZS[a.j], d = a.d;
    const E1 = wCross(d, a.i, a.j) / 2 + 3, L1 = wAlong(d, a.i, a.j) / 4;
    a.wp.push({ x: cx - d[0] * E1 - d[1] * L1, z: cz - d[1] * E1 + d[0] * L1 });
    const opts = [d, [d[1], -d[0]], [-d[1], d[0]]].filter(o => canGo(a.i, a.j, o));
    let nd;
    if (!opts.length) nd = [-d[0], -d[1]];
    else if (cop) {
      let best = 1e9;
      for (const o of opts) {
        const dd = Math.hypot(XS[a.i + o[0]] - P.x, ZS[a.j + o[1]] - P.z) + (Math.random() < 0.15 ? R(0, 90) : 0);
        if (dd < best) { best = dd; nd = o; }
      }
    } else {
      const hwNow = rclass(wAlong(d, a.i, a.j)) === 'hw';
      let tot = 0; const w = opts.map(o => { const v = o === d ? (hwNow ? 8 : 3) : (hwNow ? 0.35 : 1); tot += v; return v; });
      let r = Math.random() * tot; nd = opts[0];
      for (let k = 0; k < opts.length; k++) { r -= w[k]; if (r <= 0) { nd = opts[k]; break; } }
    }
    const E2 = wCross(nd, a.i, a.j) / 2 + 3, L2 = wAlong(nd, a.i, a.j) / 4;
    a.wp.push({ x: cx + nd[0] * E2 - nd[1] * L2, z: cz + nd[1] * E2 + nd[0] * L2 });
    if (!cop) c.cruise = RSPEED[rclass(wAlong(nd, a.i, a.j))] * R(0.85, 1.1);
    a.i += nd[0]; a.j += nd[1]; a.d = nd;
  }
  function obstacleSpeed(c, ignorePlayerCar) {
    let best = 99; const fx = Math.sin(c.ang), fz = Math.cos(c.ang);
    for (const o of cars) {
      if (o === c || (ignorePlayerCar && o.kind === 'player')) continue;
      const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz;
      if (f < 0 || f > 14) continue;
      if (Math.abs(dx * fz - dz * fx) > 2.4) continue;
      best = Math.min(best, f < 4.8 ? 0 : (f - 4.8) * 1.1 + Math.max(o.speed, 0) * 0.6);
    }
    for (const p of peds) {
      if (p.dead || p.state === 'walk' || p.state === 'stand') continue;
      const dx = p.x - c.x, dz = p.z - c.z, f = dx * fx + dz * fz;
      if (f < 0 || f > 10) continue;
      if (Math.abs(dx * fz - dz * fx) > 1.8) continue;
      best = Math.min(best, f < 4 ? 0 : (f - 4) * 1.2);
    }
    if (P.mode === 'foot' && P.hp > 0) {
      const dx = P.x - c.x, dz = P.z - c.z, f = dx * fx + dz * fz;
      if (f > 0 && f < 10 && Math.abs(dx * fz - dz * fx) < 1.8) best = Math.min(best, f < 4 ? 0 : (f - 4) * 1.2);
    }
    return best;
  }
  function aiDrive(c, dt, cop) {
    const a = c.ai;
    if (!a.wp.length) aiPlan(c, cop);
    const direct = cop && c.direct && c.noDirect <= 0;
    let tx, tz;
    if (direct) { tx = P.x; tz = P.z; } else { tx = a.wp[0].x; tz = a.wp[0].z; }
    const des = Math.atan2(tx - c.x, tz - c.z), diff = angDiff(c.ang, des), d = Math.hypot(tx - c.x, tz - c.z);
    if (!direct && d < 6) { a.wp.shift(); if (a.wp.length < 2) aiPlan(c, cop); }
    let tv = cop ? c.copSpeed : c.cruise;
    if (Math.abs(diff) > 0.5) tv = Math.min(tv, 7);
    tv = Math.min(tv, obstacleSpeed(c, cop));
    if (cop && P.mode === 'foot' && Math.hypot(P.x - c.x, P.z - c.z) < 11) tv = 0;
    let steer = clamp(diff * 3, -1, 1), sgn = 1;
    c.steerVis = lerp(c.steerVis || 0, steer * 0.72, Math.min(1, dt * 7));
    if (c.revT > 0) { c.revT -= dt; tv = -6; steer = -steer; sgn = -1; }
    const acc = c.st.acc * 0.8;
    c.speed += clamp(tv - c.speed, -30 * dt, acc * dt);
    const sf = clamp(Math.abs(c.speed) / 5, 0, 1) * (c.speed < 0 ? -1 : 1);
    c.ang += 2.3 * steer * sf * dt;
    c.x += Math.sin(c.ang) * c.speed * dt; c.z += Math.cos(c.ang) * c.speed * dt;
    // coincé ?
    if (Math.abs(c.speed) < 1 && tv > 2) c.stuck += dt; else c.stuck = Math.max(0, c.stuck - dt);
    if (cop && c.stuck > 1.2 && c.revT <= 0) { c.revT = 1.1; c.noDirect = 4; c.stuck = 0; c.ai.wp.length = 0; }
    if (c.noDirect > 0) c.noDirect -= dt;
  }
  function driveCar(c, dt, gas, brake, steerIn, hb) {
    const st = c.st, maxF = st.vmax, maxR = -9;
    if (gas > 0) {
      c.speed += st.acc * (1 - clamp(c.speed / maxF, 0, 1) * 0.9) * gas * dt;
      if (c.speed < 0) c.speed += 25 * dt;
    }
    if (brake > 0) { if (c.speed > 0.5) c.speed -= 34 * dt * brake; else c.speed = Math.max(c.speed - 14 * dt * brake, maxR); }
    if (gas <= 0 && brake <= 0) { c.speed -= c.speed * 0.5 * dt + Math.sign(c.speed) * 1.4 * dt; if (Math.abs(c.speed) < 0.35) c.speed = 0; }
    if (hb) c.speed *= Math.max(0, 1 - 2.6 * dt);
    c.speed = clamp(c.speed, maxR, maxF);
    const sf = clamp(Math.abs(c.speed) / 6, 0, 1) * (c.speed < 0 ? -1 : 1);
    c.ang += 2.2 * (1 - 0.55 * Math.abs(c.speed) / maxF) * steerIn * sf * dt;
    c.x += Math.sin(c.ang) * c.speed * dt; c.z += Math.cos(c.ang) * c.speed * dt;
  }
  function carVsWorld(c) {
    const cs = carCircles(c);
    for (const cc of cs) {
      const pc = pushCircle(cc.x, cc.z, cc.r);
      if (!pc) continue;
      c.x += pc[0]; c.z += pc[1]; cc.x += pc[0]; cc.z += pc[1];
      const l = Math.hypot(pc[0], pc[1]) || 1, nx = pc[0] / l, nz = pc[1] / l;
      const dotf = Math.sin(c.ang) * nx + Math.cos(c.ang) * nz;
      const vn = c.speed * dotf;
      if (Math.abs(vn) > 2.5) {
        const dmg = Math.abs(vn) * 1.3;
        if (c.kind !== 'wreck') { c.hp -= dmg; if (c.kind === 'player') { shake = Math.max(shake, Math.min(0.9, dmg * 0.03)); snd(90, 0.12, 'sawtooth'); } }
      }
      c.speed *= 1 - 0.55 * Math.abs(dotf);
    }
    const islandPos = clampToIsland(c.x, c.z, 28); if (islandPos[0] !== c.x || islandPos[1] !== c.z) { c.x = islandPos[0]; c.z = islandPos[1]; c.speed *= 0.6; }
  }
  const cweight = c => (c.kind === 'parked' ? 0.35 : c.kind === 'wreck' ? 0.2 : 1);
  function carVsCar(a, b) {
    const ca = carCircles(a), cb = carCircles(b);
    for (const p of ca) for (const q of cb) {
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), m = p.r + q.r;
      if (d >= m) continue;
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, pen = m - d;
      const wa = cweight(a), wb = cweight(b), sum = wa + wb;
      a.x -= nx * pen * wa / sum; a.z -= nz * pen * wa / sum;
      b.x += nx * pen * wb / sum; b.z += nz * pen * wb / sum;
      const va = a.speed * (Math.sin(a.ang) * nx + Math.cos(a.ang) * nz), vb = b.speed * (Math.sin(b.ang) * nx + Math.cos(b.ang) * nz);
      const rel = va - vb;
      if (rel > 1) {
        a.speed *= 0.75; b.speed *= 0.75;
        if (a.kind === 'parked' || b.kind === 'parked') { a.speed *= 0.8; }
        if (rel > 4.5) {
          if (a.hitCd <= 0 && b.hitCd <= 0) {
            a.hitCd = b.hitCd = 0.25;
            if (a.kind !== 'wreck') a.hp -= rel * 0.8;
            if (b.kind !== 'wreck') b.hp -= rel * 0.8;
            burst((p.x + q.x) / 2, 0.8, (p.z + q.z) / 2, 5, 'spark', 4);
            const pl = a.kind === 'player' ? a : b.kind === 'player' ? b : null;
            if (pl) { shake = Math.max(shake, Math.min(0.9, rel * 0.04)); snd(80, 0.15, 'sawtooth'); const o = pl === a ? b : a; if (o.kind === 'traffic' && rel > 7) addHeat(5); if (o.kind === 'cop' && rel > 7) addHeat(6); }
          }
        }
      }
    }
  }

  // ---------- Création des voitures du monde ----------
  function spawnParked() {
    for (let k = 0; k < 26; k++) {
      const i = rint(0, NX), j = rint(0, NZ), ds = validDirs(i, j); if (!ds.length) continue;
      const d = pick(ds), w = wAlong(d, i, j); if (rclass(w) === 'hw') continue;
      const along = R(0.25, 0.75) * segLen(i, j, d), off = w / 2 - 2.3;
      const c = makeCar(pick(['sedan', 'sedan', 'hatch', 'suv', 'sport', 'van']), 0, 0, 0, 'parked');
      c.x = XS[i] + d[0] * along - d[1] * off; c.z = ZS[j] + d[1] * along + d[0] * off;
      c.ang = Math.atan2(d[0], d[1]);
      if (Math.hypot(c.x - P.x, c.z - P.z) < 20) { c.x += 80; }
    }
  }
  const starter = makeCar('sport', STARTER.x, STARTER.z, STARTER.ang, 'parked');
  for (let k = 0; k < 40; k++) { const c = makeCar(pick(TRAFFIC_KINDS), 0, 0, 0, 'traffic'); setupTraffic(c, 30); }
  spawnParked();

  // ============================================================
  //  PIÉTONS
  // ============================================================
  function ringPos(bl, s) {
    const a = bl.hx - 2, b = bl.hz - 2, T = 4 * (a + b); s = ((s % T) + T) % T;
    if (s < 2 * a) return [bl.cx - a + s, bl.cz - b];
    if (s < 2 * a + 2 * b) return [bl.cx + a, bl.cz - b + (s - 2 * a)];
    if (s < 4 * a + 2 * b) return [bl.cx + a - (s - 2 * a - 2 * b), bl.cz + b];
    return [bl.cx - a, bl.cz + b - (s - 4 * a - 2 * b)];
  }
  const ringLen = bl => 4 * (bl.hx + bl.hz - 4);
  function ringParam(bl, dx, dz) {
    const a = bl.hx - 2, b = bl.hz - 2, m = Math.max(Math.abs(dx) / a, Math.abs(dz) / b) || 1, x = dx / m, z = dz / m;
    if (Math.abs(z) / b >= Math.abs(x) / a) return z < 0 ? x + a : 2 * a + 2 * b + (a - x);
    return x > 0 ? 2 * a + (z + b) : 4 * a + 2 * b + (b - z);
  }
  function makePed(kind, human) {
    const cop = kind === 'cop';
    const h = human || (cop ? buildHuman(COP_OUTFIT, true) : buildHuman(randomOutfit(), false));
    if (!cop) { const sc = R(0.94, 1.06); h.g.scale.set(sc, sc, sc); } else h.g.scale.set(1, 1, 1);
    scene.add(h.g);
    const p = { kind, h, g: h.g, x: 0, z: 0, y: 0.18, yaw: 0, state: 'walk', hp: cop ? 70 : 40, bi: 0, bj: 0, s: 0, dir: 1, speed: R(1.3, 2.1), t: 0, anim: Math.random() * 6, dead: false, deadT: 0, fx: 0, fz: 0, shootT: R(0.5, 1.2), retT: 0, fallT: 0, flinch: 0, hitStagger: 0, hitVX: 0, hitVZ: 0, cine: null, y2: 0.18, photoLookIndex: rint(0, 5) };
    peds.push(p);
    return p;
  }
  function placePed(p, minD, maxD) {
    for (let t = 0; t < 20; t++) {
      const bl = BL[rint(0, NX - 1)][rint(0, NZ - 1)], s = R(0, ringLen(bl)), pos = ringPos(bl, s);
      const d = Math.hypot(pos[0] - P.x, pos[1] - P.z);
      if (d < minD || d > maxD) continue;
      p.bi = bl.i; p.bj = bl.j; p.s = s; p.x = pos[0]; p.z = pos[1]; p.dir = Math.random() < 0.5 ? 1 : -1; p.state = 'walk'; return;
    }
    const bl = BL[rint(0, NX - 1)][rint(0, NZ - 1)]; p.bi = bl.i; p.bj = bl.j; p.s = R(0, ringLen(bl));
    const pos = ringPos(bl, p.s); p.x = pos[0]; p.z = pos[1];
  }
  for (let k = 0; k < 84; k++) { const p = makePed('ped'); placePed(p, 8, 260); }
  // Le pack humain se charge en parallèle ; le jeu reste jouable avec les modèles intégrés si le CDN échoue.
  loadPhotorealPedestrians();

  function scarePeds(x, z, r) {
    for (const p of peds) {
      if (p.dead || p.kind === 'cop') continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d < r) { p.state = 'flee'; p.t = R(4, 7); const l = d || 1; p.fx = dx / l; p.fz = dz / l; }
    }
  }
  const pickups = [];
  const cashGeo = new THREE.BoxGeometry(0.8, 0.14, 0.5), hpGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  disposables.push(cashGeo, hpGeo);
  function addPickup(type, x, z, val, temp) {
    const m = new THREE.Mesh(type === 'cash' ? cashGeo : hpGeo, bmat(type === 'cash' ? 0x3ddc57 : type === 'hp' ? 0xff4d6d : 0x4da3ff));
    m.position.set(x, terrainH(x, z) + 0.8, z); scene.add(m);
    pickups.push({ type, m, x, z, val, temp: !!temp, life: temp ? 45 : 0, respawn: 0, on: true, ph: Math.random() * 6 });
  }
  for (let k = 0; k < 26; k++) { const pos = ringPos(BL[rint(0, NX - 1)][rint(0, NZ - 1)], R(0, 1000)); addPickup('cash', pos[0], pos[1], rint(40, 180)); }
  for (let k = 0; k < 9; k++) { const pos = ringPos(BL[rint(0, NX - 1)][rint(0, NZ - 1)], R(0, 1000)); addPickup(k % 3 === 0 ? 'armor' : 'hp', pos[0], pos[1], k % 3 === 0 ? 50 : 50); }

  function killPed(p, byPlayer, impact) {
    if (p.dead) return;
    p.dead = true; p.deadT = 0; p.hp = 0;
    p.fallT = 0; p.sprawl = R(-0.5, 0.5);
    collapseHuman(p.h, p.yaw, impact && impact.side ? impact.side : (p.sprawl >= 0 ? 1 : -1), impact || null);
    if (p.h.photoModel) startPhotoHumanDeath(p, impact || null);
    burst(p.x, 1, p.z, 7, 'blood', 3);
    if (byPlayer) addHeat(p.kind === 'cop' ? 22 : 12);
    addPickup('cash', p.x + R(-0.5, 0.5), p.z + R(-0.5, 0.5), p.kind === 'cop' ? rint(100, 250) : rint(15, 110), true);
    scarePeds(p.x, p.z, 25);
  }
  function damagePed(p, dmg, byPlayer, impact) {
    if (p.dead) return;
    p.flinch = 1;
    const hit = impact || { region: 'chest', side: 1, dx: p.x - P.x, dz: p.z - P.z, strength: clamp(dmg / 18, 0.65, 1.4) };
    hit.strength = hit.strength || clamp(dmg / 18, 0.65, 1.4);
    p.hp -= dmg;
    if (p.hp <= 0) {
      // Le dernier impact est injecté dans le ragdoll avant la première frame de chute.
      killPed(p, byPlayer, hit);
    } else {
      pedImpact(p, hit.region || 'chest', hit.side || 1, hit.dx || 0, hit.dz || 1, dmg);
      if (p.kind === 'ped' && p.state === 'walk') {
        p.state = 'flee'; p.t = R(5, 8);
        const dx = p.x - P.x, dz = p.z - P.z, l = Math.hypot(dx, dz) || 1;
        p.fx = dx / l; p.fz = dz / l;
      }
      burst(p.x, 1.2, p.z, 3, 'blood', 2);
    }
  }
  function updatePeds(dt) {
    photoHumanRefresh -= dt;
    if (photoHumanRefresh <= 0) { photoHumanRefresh = 2.4; refreshPhotorealPeds(); }
    for (const p of peds) {
      if (p.dead) {
        p.deadT += dt; p.fallT += dt;
        if (p.deadT > 22) { p.g.visible = false; p.recycle = true; }
        const gy = groundY(p.x, p.z);
        p.g.position.set(p.x, gy, p.z);
        p.g.rotation.set(0, p.yaw, 0);
        if (p.h.photoModel && p.h.photoRoot) {
          // Ne jamais réafficher le mannequin procédural quand un avatar détaillé
          // meurt : il garde le même skin et reçoit une pose de chute dédiée.
          p.h.photoRoot.visible = true;
          p.h.photoModel.visible = true;
          p.h.mesh.visible = false;
          if (p.h.shadow) p.h.shadow.visible = false;
          updatePhotoHumanDeath(p, dt);
        } else {
          p.h.mesh.castShadow = !!useRealShadows && Math.hypot(p.x - P.x, p.z - P.z) < 85;
          p.h.mesh.receiveShadow = !!useRealShadows && Math.hypot(p.x - P.x, p.z - P.z) < 85;
          updateRagdollHuman(p.h, dt);
        }
        continue;
      }
      if (p.h.photoModel && p.kind === 'ped') {
        p.h.photoModel.visible = true;
        p.h.mesh.visible = false;
        if (p.h.photoRoot) { p.h.photoRoot.visible = true; p.h.photoRoot.position.y = PHOTO_HUMAN_HEIGHT * 0.51; p.h.photoRoot.rotation.set(0, 0, 0); }
        if (p.h.shadow) p.h.shadow.visible = false;
      }
      if (p.state === 'cine') {
        p.flinch = 0;
        animateHuman(p.h, p.cine || { mode: 'idle' }, dt);
        p.g.position.set(p.x, p.y2, p.z); p.g.rotation.set(0, p.yaw, 0);
        continue;
      }
      const ox = p.x, oz = p.z;
      const keepHeadingDuringHit = (p.hitStagger || 0) > 0;
      if (p.hitStagger > 0) {
        p.hitStagger = Math.max(0, p.hitStagger - dt);
        p.x += (p.hitVX || 0) * dt; p.z += (p.hitVZ || 0) * dt;
        const damp = Math.exp(-8.5 * dt);
        p.hitVX = (p.hitVX || 0) * damp; p.hitVZ = (p.hitVZ || 0) * damp;
      } else if (p.kind === 'ped') {
        // danger : voiture lancée vers lui
        if (P.mode === 'car' && P.car && Math.abs(P.car.speed) > 7 && (p.state === 'walk' || p.state === 'stand')) {
          const dx = p.x - P.car.x, dz = p.z - P.car.z;
          if (dx * dx + dz * dz < 150) { p.state = 'flee'; p.t = R(3, 5); const l = Math.hypot(dx, dz) || 1; p.fx = dx / l; p.fz = dz / l; }
        }
        if (p.state === 'walk' && Math.random() < dt * 0.03) { p.state = 'stand'; p.t = R(4, 11); p.idleKind = pick(['phone', 'look', 'look']); }
        if (p.state === 'stand') { p.t -= dt; if (p.t <= 0) p.state = 'walk'; }
        else if (p.state === 'walk') {
          p.s += p.dir * p.speed * dt;
          const pos = ringPos(BL[p.bi][p.bj], p.s); p.x = pos[0]; p.z = pos[1];
          p.anim += p.speed * dt * 3.2;
        } else if (p.state === 'flee') {
          p.t -= dt;
          const sp = 5.6; p.x += p.fx * sp * dt; p.z += p.fz * sp * dt;
          const pc = pushCircle(p.x, p.z, 0.4); if (pc) { p.x += pc[0]; p.z += pc[1]; }
          p.anim += sp * dt * 2.2;
          if (p.t <= 0) { p.state = 'return'; p.retT = 9; }
        } else if (p.state === 'return') {
          const nb = nearestBlock(p.x, p.z), ci = nb.i, cj = nb.j, s = ringParam(nb, p.x - nb.cx, p.z - nb.cz), tp = ringPos(nb, s);
          const dx = tp[0] - p.x, dz = tp[1] - p.z, d = Math.hypot(dx, dz);
          p.retT -= dt;
          if (d < 1.2 || p.retT <= 0) { p.bi = ci; p.bj = cj; p.s = s; p.state = 'walk'; }
          else { p.x += dx / d * 2.8 * dt; p.z += dz / d * 2.8 * dt; const pc = pushCircle(p.x, p.z, 0.4); if (pc) { p.x += pc[0]; p.z += pc[1]; } p.anim += dt * 7; }
        }
        // recyclage loin du joueur
        if (Math.hypot(p.x - P.x, p.z - P.z) > 190) { placePed(p, 30, 150); p.g.visible = true; }
      } else {
        updateOfficer(p, dt);
      }
      const mvx = p.x - ox, mvz = p.z - oz;
      if (!keepHeadingDuringHit && mvx * mvx + mvz * mvz > 1e-6) p.yaw += angDiff(p.yaw, Math.atan2(mvx, mvz)) * Math.min(1, dt * 10);
      const dd = Math.hypot(p.x - P.x, p.z - P.z);
      p.g.visible = dd < 150; p.h.mesh.castShadow = useRealShadows && dd < 85; p.h.mesh.receiveShadow = useRealShadows && dd < 85;
      const gy = groundY(p.x, p.z);
      p.y = gy;
      p.g.position.set(p.x, p.y, p.z); p.g.rotation.set(0, p.yaw, 0); if (p.h.pivot) p.h.pivot.rotation.set(0, 0, 0); if (p.h.shadow) p.h.shadow.visible = !useRealShadows && !p.h.photoModel;
      const spd = Math.hypot(mvx, mvz) / Math.max(dt, 1e-4);
      p.flinch = Math.max(0, p.flinch - dt * 4);
      const mode = p.hitStagger > 0 ? 'stagger' : p.state === 'flee' ? 'scared' : spd > 3.4 ? 'run' : spd > 0.25 ? 'walk' : 'idle';
      const idle = p.state === 'stand' ? p.idleKind : null;
      animateHuman(p.h, { mode, speed: mode === 'stagger' ? 0 : spd, gun: p.kind === 'cop', upper: p.kind === 'cop' && p.aim && mode !== 'stagger' ? 'aim' : null, flinch: p.flinch, look: 1, idle }, dt);
    }
    for (let i = peds.length - 1; i >= 0; i--) if (peds[i].recycle) { scene.remove(peds[i].g); peds.splice(i, 1); }
    // re-population
    let nPed = 0; for (const p of peds) if (p.kind === 'ped' && !p.dead) nPed++;
    if (nPed < 78) { const p = makePed('ped'); placePed(p, 40, 160); }
  }

  // ---------- Policiers à pied ----------
  function spawnOfficer(x, z) {
    const o = makePed('cop'); o.x = x; o.z = z; o.state = 'chase'; o.speed = 5.3;
    o.g.position.set(x, 0, z); return o;
  }
  function updateOfficer(p, dt) {
    p.aim = false;
    if (stars === 0) { p.leaveT = (p.leaveT || 0) + dt; if (p.leaveT > 4) { p.recycle = true; } }
    else p.leaveT = 0;
    if (state !== 'play') return;
    const tx = P.x, tz = P.z, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (P.mode === 'car' && d < 4 && Math.abs(P.car.speed) > 3) { /* évite la voiture */ }
    if (d > 2.2) {
      const sp = d > 26 ? 6.2 : 4.6; p.x += dx / d * sp * dt; p.z += dz / d * sp * dt; p.anim += dt * 9;
      const pc = pushCircle(p.x, p.z, 0.4); if (pc) { p.x += pc[0]; p.z += pc[1]; }
    }
    if (d < 28 && d > 3) {
      p.aim = true; p.shootT -= dt;
      if (p.shootT <= 0) {
        p.shootT = R(0.8, 1.5);
        const hit = Math.random() < (P.mode === 'car' ? 0.2 : 0.35);
        tracer(p.x, 1.4, p.z, P.x + (hit ? 0 : R(-2, 2)), 1.2, P.z + (hit ? 0 : R(-2, 2)), 0xffcc66);
        snd(300, 0.06, 'square');
        if (hit) { if (P.mode === 'car' && P.car) P.car.hp -= 3; else hurtPlayer(6, p.x, p.z); }
      }
    }
    if (Math.hypot(p.x - P.x, p.z - P.z) > 300) p.recycle = true;
  }

  // ============================================================
  //  EXPLOSIONS / DÉGÂTS
  // ============================================================
  const boomQ = [];
  function explode(x, z, power, byPlayer) {
    burst(x, 1, z, 22, 'fire', 7); burst(x, 1.5, z, 14, 'smoke', 3); burst(x, 1, z, 8, 'debris', 8);
    snd(60, 0.7, 'sawtooth'); snd(130, 0.4, 'square');
    const dp = Math.hypot(P.x - x, P.z - z);
    shake = Math.max(shake, Math.max(0, 1 - dp / 50));
    if (dp < 10 && P.hp > 0) hurtPlayer((1 - dp / 10) * power);
    for (const c of cars) {
      if (c.kind === 'wreck') continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < 9 && d > 0.1) { c.hp -= (1 - d / 9) * power * 1.3; c.byPlayer = byPlayer; }
    }
    for (const p of peds) {
      if (p.dead) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < 9) damagePed(p, (1 - d / 9) * power * 2, byPlayer, { region: 'chest', side: 1, dx: p.x - x, dz: p.z - z, strength: clamp((1 - d / 9) * power / 18, 0.65, 1.5) });
    }
    scarePeds(x, z, 40);
  }
  function killCar(c, byPlayer) {
    if (c.kind === 'wreck') return;
    const wasPlayer = c.kind === 'player';
    if (byPlayer) addHeat(c.kind === 'cop' ? 25 : 8);
    if (cine && cine.c === c) cancelCine();
    if (c.driver) c.driver.g.visible = false;
    if (wasPlayer) leaveCar(true);
    c.kind = 'wreck'; c.hp = 0; c.wreckT = 30; c.ai = null; c.speed *= 0.3;
    c.mesh.material = wreckMat;
    if (c.bars) { c.bars.a.visible = false; c.bars.b.visible = false; }
    boomQ.push({ x: c.x, z: c.z, t: 0.05, byPlayer });
  }
  function damageCar(c, dmg, byPlayer) {
    if (c.kind === 'wreck') return;
    c.hp -= dmg; c.byPlayer = byPlayer;
    if (byPlayer && c.kind === 'cop') addHeat(3);
    burst(c.x, 1, c.z, 2, 'spark', 3);
  }

  // ============================================================
  //  TIRS
  // ============================================================
  function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
    const lx = cx - ox, ly = cy - oy, lz = cz - oz, tca = lx * dx + ly * dy + lz * dz;
    if (tca < 0) return Infinity;
    const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
    if (d2 > r * r) return Infinity;
    return tca - Math.sqrt(r * r - d2);
  }
  function rayBox(ox, oy, oz, dx, dy, dz, x0, x1, y0, y1, z0, z1) {
    let tmin = 0, tmax = 1e9;
    const o = [ox, oy, oz], d = [dx, dy, dz], mn = [x0, y0, z0], mx = [x1, y1, z1];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-8) { if (o[k] < mn[k] || o[k] > mx[k]) return Infinity; }
      else {
        let t1 = (mn[k] - o[k]) / d[k], t2 = (mx[k] - o[k]) / d[k];
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) return Infinity;
      }
    }
    return tmin;
  }
  function castRay(ox, oy, oz, dx, dy, dz, maxT) {
    let best = { t: maxT, type: null, ent: null };
    if (dy < -1e-4) { const t = (terrainH(ox, oz) + 0.15 - oy) / dy; if (t > 0 && t < best.t) best = { t, type: 'ground', ent: null }; }
    const seen = new Set();
    for (let s = 0; s <= maxT; s += 15) {
      const arr = rectsAt(ox + dx * s, oz + dz * s);
      if (seen.has(arr)) continue; seen.add(arr);
      for (const q of arr) {
        let t;
        if (q.a) { const A = q.a, ex = ox - A.cx, ez = oz - A.cz, lox = A.cx + ex * A.c - ez * A.s, loz = A.cz + ex * A.s + ez * A.c, ldx = dx * A.c - dz * A.s, ldz = dx * A.s + dz * A.c; t = rayBox(lox, oy, loz, ldx, dy, ldz, q.x0, q.x1, A.dy, A.dy + q.h + 0.18, q.z0, q.z1); }
        else t = rayBox(ox, oy, oz, dx, dy, dz, q.x0, q.x1, 0, q.h + 0.18, q.z0, q.z1);
        if (t < best.t) best = { t, type: 'wall', ent: null };
      }
    }
    for (const p of peds) { if (p.dead) continue; const ph = pedRay(p, ox, oy, oz, dx, dy, dz); if (ph && ph.t < best.t) best = { t: ph.t, type: 'ped', ent: p, region: ph.region, side: ph.side }; }
    for (const c of cars) { if (c.kind === 'player') continue; const t = raySphere(ox, oy, oz, dx, dy, dz, c.x, 0.9, c.z, 1.9); if (t < best.t) best = { t, type: 'car', ent: c }; }
    return best;
  }

  let firing = false, fireBuf = 0, hitT = 0, locked = false, pauseT = 0, curX = null, curY = null;
  const keys = {}; const pressed = {};
  let jx = 0, jy = 0;
  // aide à la visée : si un piéton est presque dans la ligne de mire, la balle est légèrement attirée vers lui
  function aimAssist(ox, oy, oz, dx, dy, dz, range) {
    let best = null, bs = 1e9;
    for (const p of peds) {
      if (p.dead) continue;
      const tx = p.x, ty = p.y + 1.3, tz = p.z, vx = tx - ox, vy = ty - oy, vz = tz - oz, t = vx * dx + vy * dy + vz * dz;
      if (t < 1.5 || t > range) continue;
      const px = vx - dx * t, py = vy - dy * t, pz = vz - dz * t, d = Math.hypot(px, py, pz);
      if (d < 0.7 + t * 0.05 && d < bs) { bs = d; best = [vx, vy, vz]; }
    }
    if (!best) return [dx, dy, dz];
    const l = Math.hypot(best[0], best[1], best[2]) || 1, k = 0.75;
    let ex = dx + (best[0] / l - dx) * k, ey = dy + (best[1] / l - dy) * k, ez = dz + (best[2] / l - dz) * k;
    const m = Math.hypot(ex, ey, ez) || 1;
    return [ex / m, ey / m, ez / m];
  }
  function fireWeapon(dt) {
    P.fireT -= dt; fireBuf = Math.max(0, fireBuf - dt); hitT = Math.max(0, hitT - dt);
    if (!(firing || keys.fire || fireBuf > 0) || P.fireT > 0 || P.mode !== 'foot' || state !== 'play' || cine) return;
    fireBuf = 0;
    const w = WEAPONS[P.weapon];
    aimT = 2.5; P.fireT = w.rate;
    if (w.melee) {
      let best = null, bd = 2.4;
      for (const p of peds) {
        if (p.dead) continue;
        const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz);
        if (d < bd && dx * Math.sin(camYaw) + dz * Math.cos(camYaw) > 0) { bd = d; best = p; }
      }
      P.punch = 0.35; snd(160, 0.06, 'square');
      if (best) { damagePed(best, w.dmg, true, { region: 'chest', side: 1, dx: Math.sin(P.yaw), dz: Math.cos(P.yaw), strength: clamp(w.dmg / 18, 0.65, 1.4) }); addHeat(best.kind === 'cop' ? 8 : 1.5); burst(best.x, 1.4, best.z, 3, 'spark', 2); }
      return;
    }
    if ((ammo[P.weapon] | 0) <= 0) { toast('Plus de munitions !', '#ffd23f'); P.fireT = 0.5; return; }
    ammo[P.weapon]--;
    const mx = P.x + Math.sin(camYaw) * 0.5, my = P.y + 1.35, mz = P.z + Math.cos(camYaw) * 0.5;
    let dx = camPos[0] + camDir[0] * 60 - mx, dy = camPos[1] + camDir[1] * 60 - my, dz = camPos[2] + camDir[2] * 60 - mz;
    const l0 = Math.hypot(dx, dy, dz); dx /= l0; dy /= l0; dz /= l0;
    { const as = aimAssist(mx, my, mz, dx, dy, dz, w.range); dx = as[0]; dy = as[1]; dz = as[2]; }
    for (let k = 0; k < (w.pellets || 1); k++) {
      let ex = dx + R(-w.spread, w.spread), ey = dy + R(-w.spread, w.spread), ez = dz + R(-w.spread, w.spread);
      const l = Math.hypot(ex, ey, ez); ex /= l; ey /= l; ez /= l;
      const hit = castRay(mx, my, mz, ex, ey, ez, w.range);
      tracer(mx, my, mz, mx + ex * hit.t, my + ey * hit.t, mz + ez * hit.t);
      if (hit.type === 'ped') { damagePed(hit.ent, w.dmg, true, { region: hit.region || 'chest', side: hit.side || 1, dx, dz, strength: clamp(w.dmg / 18, 0.65, 1.4) }); hitT = 0.2; }
      else if (hit.type === 'car') { damageCar(hit.ent, w.dmg * 1.1, true); hitT = 0.12; }
      else if (hit.type) burst(mx + ex * hit.t, my + ey * hit.t, mz + ez * hit.t, 2, 'spark', 3);
    }
    snd(w.auto ? 260 : 190, 0.07, 'square'); P.recoil = 1;
    camPitch = clamp(camPitch - (w.kick || 0.01), -0.2, 1.15); camYaw += R(-0.5, 0.5) * (w.kick || 0.01) * 0.6;
    shake = Math.max(shake, w.pellets ? 0.25 : 0.06);
    scarePeds(P.x, P.z, 30);
    addHeat(w.pellets ? 0.8 : 0.35);
  }

  // ============================================================
  //  VÉHICULES : monter / descendre
  // ============================================================
  // ---------- Animations d'entrée / sortie / carjacking ----------
  let cine = null;
  const toWorld = (c, lx, lz) => { const s = Math.sin(c.ang), co = Math.cos(c.ang); return [c.x + co * lx + s * lz, c.z - s * lx + co * lz]; };
  const easeIO = q => q * q * (3 - 2 * q);
  function takeDriver(c) {
    const h = c.driver; c.driver = null;
    const seat = seatOf(c), S = toWorld(c, seat.x, seat.z), p = makePed('ped', h);
    p.x = S[0]; p.z = S[1]; p.yaw = c.ang; p.y2 = 0; p.state = 'cine'; p.cine = { mode: 'drive', hipY: seat.y };
    { const nb = nearestBlock(p.x, p.z); p.bi = nb.i; p.bj = nb.j; }
    return p;
  }
  function startEnter(c) {
    if (cine || state !== 'play' || P.mode !== 'foot') return;
    const jack = (c.kind === 'traffic' || c.kind === 'cop') && !!c.driver;
    if (c.kind === 'traffic' || c.kind === 'cop') { addHeat(c.kind === 'cop' ? 30 : 16); toast('Carjacking !', '#ff5555'); }
    c.speed = 0; c.kind = 'parked'; c.ai = null; c.direct = false; c.revT = 0;
    ensureDoor(c);
    cine = { type: 'enter', c, t: 0, dur: jack ? 1.8 : 1.0, jack, fx: P.x, fz: P.z, victim: null, released: false };
    P.vx = P.vz = 0; firing = false; heist = null; snd(300, 0.06, 'square');
  }
  const enterCar = startEnter;
  function startExit() {
    const c = P.car; if (!c || cine || state !== 'play') return;
    if (Math.abs(c.speed) > 9) { toast('Ralentis pour descendre', '#ffd23f'); return; }
    c.kind = 'parked'; ensureDoor(c);
    const seat = seatOf(c), S = toWorld(c, seat.x, seat.z);
    c.g.remove(pm.g); scene.add(pm.g); pm.g.scale.set(1, 1, 1);
    P.x = S[0]; P.z = S[1]; P.y = 0; P.yaw = c.ang; P.mode = 'foot'; P.car = null; P.vx = P.vz = 0;
    pm.g.position.set(P.x, P.y, P.z); pm.g.rotation.set(0, P.yaw, 0);
    cine = { type: 'exit', c, t: 0, dur: 0.95 };
  }
  function cancelCine() {
    if (!cine) return;
    const k = cine; cine = null;
    setDoor(k.c, 0);
    if (k.victim && !k.released) { k.released = true; k.victim.state = 'flee'; k.victim.t = 6; k.victim.cine = null; k.victim.fx = 1; k.victim.fz = 0; }
    if (pm.g.parent === k.c.g) { k.c.g.remove(pm.g); scene.add(pm.g); pm.g.scale.set(1, 1, 1); }
  }
  function finishEnter() {
    const c = cine.c; cine = null;
    scene.remove(pm.g); c.g.add(pm.g);
    const seat = seatOf(c);
    pm.g.position.set(seat.x, 0, seat.z); pm.g.rotation.set(0, 0, 0); pm.g.scale.set(0.95, 0.95, 0.95); pm.g.visible = true;
    c.kind = 'player'; P.mode = 'car'; P.car = c; P.vx = P.vz = 0; camYaw = c.ang; setDoor(c, 0);
  }
  function updateCine(dt) {
    const k = cine, c = k.c, hw = c.st.W / 2, seat = seatOf(c);
    k.t += dt;
    const t = k.t, D = toWorld(c, hw + 0.62, seat.z + 0.2), S = toWorld(c, seat.x, seat.z);
    const faceYaw = Math.atan2(-Math.cos(c.ang), Math.sin(c.ang));
    let door = 0, pose = null, y = P.y;
    if (k.type === 'enter') {
      const t0 = 0.3, t1 = k.jack ? 0.6 : 0.5, tin0 = k.jack ? 1.1 : 0.5, tin1 = k.jack ? 1.5 : 0.8;
      if (t < t0) door = 0; else if (t < t1) door = easeIO((t - t0) / (t1 - t0)); else if (t < tin1 + 0.05) door = 1; else door = 1 - easeIO((t - tin1 - 0.05) / Math.max(0.01, k.dur - tin1 - 0.05));
      if (t < t0) { const q = easeIO(t / t0); P.x = lerp(k.fx, D[0], q); P.z = lerp(k.fz, D[1], q); P.yaw += angDiff(P.yaw, faceYaw) * Math.min(1, dt * 10); y = 0.18; pose = { mode: 'walk', speed: 2.2 }; }
      else if (t < tin0) { P.x = D[0]; P.z = D[1]; P.yaw += angDiff(P.yaw, faceYaw) * Math.min(1, dt * 12); y = 0.18; pose = { mode: 'idle', upper: k.jack ? 'grab' : 'reach' }; }
      else if (t < tin1) { const q = easeIO((t - tin0) / (tin1 - tin0)); P.x = lerp(D[0], S[0], q); P.z = lerp(D[1], S[1], q); P.yaw += angDiff(P.yaw, c.ang) * Math.min(1, dt * 10); y = lerp(0.18, 0, q); pose = { mode: 'drive', hipY: lerp(0.95, seat.y, q) }; }
      else { P.x = S[0]; P.z = S[1]; P.yaw = c.ang; y = 0; pose = { mode: 'drive', hipY: seat.y }; }
      if (k.jack && c.driver && t >= 0.5 && !k.victim) k.victim = takeDriver(c);
      if (k.victim && !k.released) {
        const v = k.victim, q = clamp((t - 0.5) / 0.6, 0, 1), e = easeIO(q), out = toWorld(c, hw + 1.1, seat.z + 0.2);
        v.x = lerp(S[0], out[0], e); v.z = lerp(S[1], out[1], e); v.y2 = lerp(0, 0.18, e);
        v.yaw += angDiff(v.yaw, faceYaw + Math.PI) * Math.min(1, dt * 8);
        v.cine = { mode: q < 1 ? 'yank' : 'idle', hipY: lerp(seat.y, 0.95, e) };
        if (q >= 1) {
          k.released = true; v.state = 'flee'; v.t = 7; v.cine = null; v.y2 = 0.18;
          const dx = out[0] - c.x, dz = out[1] - c.z, l = Math.hypot(dx, dz) || 1; v.fx = dx / l; v.fz = dz / l; snd(140, 0.1, 'square');
        }
      }
    } else {
      const tA = 0.25, tB = 0.65;
      door = t < tA ? easeIO(t / tA) : t < tB ? 1 : 1 - easeIO((t - tB) / (k.dur - tB));
      if (t < tA) { P.x = S[0]; P.z = S[1]; y = 0; pose = { mode: 'drive', hipY: seat.y }; }
      else if (t < tB) { const q = easeIO((t - tA) / (tB - tA)); P.x = lerp(S[0], D[0], q); P.z = lerp(S[1], D[1], q); P.yaw += angDiff(P.yaw, faceYaw) * Math.min(1, dt * 10); y = lerp(0, 0.18, q); pose = { mode: q < 0.5 ? 'drive' : 'idle', hipY: lerp(seat.y, 0.95, q) }; }
      else { P.x = D[0]; P.z = D[1]; y = 0.18; pose = { mode: 'idle' }; }
    }
    P.y = y;
    pm.g.position.set(P.x, P.y, P.z); pm.g.rotation.set(0, P.yaw, 0);
    animateHuman(pm, Object.assign({ gun: false }, pose), dt);
    setDoor(c, door);
    if (t >= k.dur) { if (k.type === 'enter') finishEnter(); else { cine = null; setDoor(c, 0); P.y = groundY(P.x, P.z); } }
  }
  function leaveCar() {
    const c = P.car; if (!c) return;
    const lx = Math.cos(c.ang), lz = -Math.sin(c.ang), fx = Math.sin(c.ang), fz = Math.cos(c.ang);
    const tries = [[lx, lz, 2.4], [-lx, -lz, 2.4], [-fx, -fz, 3.4], [fx, fz, 3.4]];
    let px = c.x + lx * 2.4, pz = c.z + lz * 2.4;
    for (const t of tries) { const x = c.x + t[0] * t[2], z = c.z + t[1] * t[2]; if (!pushCircle(x, z, 0.5)) { px = x; pz = z; break; } }
    P.x = px; P.z = pz; P.y = groundY(px, pz); P.mode = 'foot'; P.vx = P.vz = 0; P.car = null;
    if (c.kind === 'player') c.kind = 'parked';
    if (pm.g.parent === c.g) { c.g.remove(pm.g); scene.add(pm.g); pm.g.scale.set(1, 1, 1); }
    pm.g.visible = true; pm.g.position.set(P.x, P.y, P.z); setDoor(c, 0);
  }
  function nearestCar(r) {
    let best = null, bd = r;
    for (const c of cars) { if (c.kind === 'wreck') continue; const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  // ============================================================
  //  BRAQUAGES / MAGASIN
  // ============================================================
  let heist = null, curMarker = null, shopEl = null;
  function startHeist(m) {
    const h = HEISTS[m.key];
    if (m.cool > 0) { toast('Déjà braqué récemment…', '#ffd23f'); return; }
    if (P.weapon === 'fist') { toast('Sors une arme (touches 2 à 4) pour braquer', '#ffd23f'); return; }
    heist = { m, t: 0, dur: h.dur, h };
    addHeat(h.heat); toast('BRAQUAGE EN COURS — reste dans la zone !', '#ff5555'); snd(520, 0.2, 'square');
  }
  function updateHeist(dt) {
    if (!heist) return;
    const m = heist.m;
    if (P.mode !== 'foot' || state !== 'play' || Math.hypot(P.x - m.x, P.z - m.z) > m.r + 1.5) { toast('Braquage raté…', '#ff5555'); heist = null; return; }
    heist.t += dt;
    if (heist.t >= heist.dur) {
      const gain = Math.floor(R(heist.h.min, heist.h.max));
      gainMoney(gain); toast('+$' + gain + ' — Fuis avant la police !', '#7CFF7C');
      m.cool = m.key === 'bank' ? 240 : 120; heist = null; snd(880, 0.3, 'sine');
      if (stars < 3 && m.key === 'bank') addHeat(40);
    }
  }
  function buy(it) {
    if (money < it.price) { toast('Pas assez d\'argent', '#ff5555'); return; }
    money -= it.price; it.apply(); snd(660, 0.1, 'sine'); renderShop(); saveGame();
  }
  const SHOP_ITEMS = () => [
    { label: 'Munitions pistolet (+30)', price: 60, apply: () => { ammo.pistol = (ammo.pistol | 0) + 30; } },
    own.smg ? { label: 'Munitions SMG (+90)', price: 150, apply: () => { ammo.smg = (ammo.smg | 0) + 90; } } : { label: 'Acheter SMG (+90 balles)', price: 900, apply: () => { own.smg = 1; ammo.smg = (ammo.smg | 0) + 90; } },
    own.shotgun ? { label: 'Cartouches fusil (+16)', price: 120, apply: () => { ammo.shotgun = (ammo.shotgun | 0) + 16; } } : { label: 'Acheter fusil à pompe (+16)', price: 1400, apply: () => { own.shotgun = 1; ammo.shotgun = (ammo.shotgun | 0) + 16; } },
    own.rifle ? { label: "Munitions fusil d'assaut (+60)", price: 220, apply: () => { ammo.rifle = (ammo.rifle | 0) + 60; } } : { label: "Acheter fusil d'assaut (+60 balles)", price: 2400, apply: () => { own.rifle = 1; ammo.rifle = (ammo.rifle | 0) + 60; } },
    { label: 'Gilet pare-balles', price: 300, apply: () => { P.armor = 100; } }
  ];
  function renderShop() {
    if (!shopEl) return;
    shopEl.innerHTML = '<div class="g-shopbox"><h3>ARMURERIE</h3><div class="g-shopmoney">$' + money + '</div></div>';
    const box = shopEl.firstChild;
    for (const it of SHOP_ITEMS()) {
      const b = document.createElement('button');
      b.textContent = it.label + '  —  $' + it.price;
      b.addEventListener('click', () => buy(it));
      box.appendChild(b);
    }
    const c = document.createElement('button'); c.className = 'g-close'; c.textContent = 'FERMER';
    c.addEventListener('click', closeShop); box.appendChild(c);
  }
  function openShop() {
    menuOpen = true; firing = false; aimHold = false;
    try { document.exitPointerLock(); } catch (e) {}
    renderShop(); shopEl.style.display = 'flex';
  }
  function closeShop() {
    menuOpen = false; shopEl.style.display = 'none'; lockPointer();
  }

  // ============================================================
  //  JOUEUR
  // ============================================================
  function handleAct() {
    if (state !== 'play') return;
    if (P.mode === 'car') { startExit(); return; }
    if (questAct()) return;
    if (curMarker) {
      if (curMarker.type === 'heist') startHeist(curMarker);
      else if (curMarker.type === 'shop') openShop();
      return;
    }
    const c = nearestCar(3.8);
    if (c) startEnter(c);
  }
  function cycleWeapon(dir) {
    const avail = WORDER.filter(k => own[k]);
    let i = avail.indexOf(P.weapon); i = (i + dir + avail.length) % avail.length;
    P.weapon = avail[i];
  }
  function updatePlayer(dt) {
    P.hurtT = Math.max(0, P.hurtT - dt); aimT -= dt; P.punch = Math.max(0, (P.punch || 0) - dt);
    if (aimHold && P.mode === 'foot' && !cine) aimT = Math.max(aimT, 0.25);
    if (cine) { pressed.act = false; pressed.jump = false; pressed.wpn = false; updateCine(dt); return; }
    if (pressed.act) { pressed.act = false; handleAct(); }
    if (pressed.wpn) { pressed.wpn = false; cycleWeapon(1); }
    for (let k = 1; k <= 5; k++) if (pressed['w' + k]) { pressed['w' + k] = false; if (own[WORDER[k - 1]]) P.weapon = WORDER[k - 1]; }
    if (state !== 'play') { pressed.jump = false; return; }
    if (P.mode === 'car') {
      P.x = P.car.x; P.z = P.car.z; P.y = 0;
      if (keys.horn && hornT <= 0) { hornT = 0.35; snd(330, 0.3, 'square'); }
      return;
    }
    // ----- à pied -----
    let ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + jx;
    const iy = (keys.up ? 1 : 0) - (keys.down ? 1 : 0) + jy;
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
    const mx = fx * iy + rx * ix, mz = fz * iy + rz * ix, ml = Math.hypot(mx, mz);
    const sprint = keys.sprint || (isTouch && Math.hypot(jx, jy) > 0.92);
    const spd = sprint ? 8.2 : 5.2;
    let tvx = 0, tvz = 0;
    if (ml > 0.05) { const k = Math.min(1, ml) / ml * spd; tvx = mx * k; tvz = mz * k; }
    const a = Math.min(1, dt * 12);
    P.vx += (tvx - P.vx) * a; P.vz += (tvz - P.vz) * a;
    P.x += P.vx * dt; P.z += P.vz * dt;
    const pc = pushCircle(P.x, P.z, 0.45); if (pc) { P.x += pc[0]; P.z += pc[1]; }
    // voitures : on est poussé, et blessé si elles roulent vite
    for (const c of cars) {
      const dx = P.x - c.x, dz = P.z - c.z; if (dx * dx + dz * dz > 30) continue;
      for (const cc of carCircles(c)) {
        const ex = P.x - cc.x, ez = P.z - cc.z, d = Math.hypot(ex, ez), m = cc.r + 0.45;
        if (d < m) {
          const l = d || 1; P.x += ex / l * (m - d); P.z += ez / l * (m - d);
          if (Math.abs(c.speed) > 4 && c.hitCd <= 0 && c.kind !== 'parked') { c.hitCd = 0.5; hurtPlayer(Math.abs(c.speed) * 2.2); P.vx += ex / l * 6; P.vz += ez / l * 6; }
        }
      }
    }
    const safeIslandPos = clampToIsland(P.x, P.z, 24); P.x = safeIslandPos[0]; P.z = safeIslandPos[1];
    const gy = groundY(P.x, P.z);
    if (pressed.jump && P.y <= gy + 0.05) P.vy = 8;
    pressed.jump = false;
    if (P.y > gy || P.vy > 0) { P.vy -= 24 * dt; P.y += P.vy * dt; if (P.y <= gy) { P.y = gy; P.vy = 0; } }
    else P.y = lerp(P.y, gy, Math.min(1, dt * 20));
    const sp = Math.hypot(P.vx, P.vz);
    let ty = P.yaw;
    if (aimT > 0 && WEAPONS[P.weapon] && !WEAPONS[P.weapon].melee) ty = camYaw; else if (sp > 0.5) ty = Math.atan2(P.vx, P.vz);
    P.yaw += angDiff(P.yaw, ty) * Math.min(1, dt * 12);
    P.anim += sp * dt * 1.7;
    fireWeapon(dt);
    // ----- ramasser (voiture ou à pied) géré dans updatePickups -----
  }
  function updatePlayerMesh(dt) {
    dt = dt || 0.016;
    const g = pm.g, w = WEAPONS[P.weapon], armed = !w.melee;
    P.recoil = Math.max(0, (P.recoil || 0) - dt * 6);
    if (cine) return;
    if (P.mode === 'car' && P.car) {
      const c = P.car, seat = seatOf(c);
      animateHuman(pm, { mode: 'drive', hipY: seat.y, steer: c.steerVis, gas: keys.up, speed: 0 }, dt);
      return;
    }
    if (state !== 'play') {
      const gy = groundY(P.x, P.z);
      g.position.set(P.x, gy, P.z);
      g.rotation.set(0, P.yaw, 0);
      pm.pivot.rotation.set(0, 0, 0);
      updateRagdollHuman(pm, dt);
      return;
    }
    P.hitStagger = Math.max(0, (P.hitStagger || 0) - dt);
    const sp = Math.hypot(P.vx, P.vz), air = P.y > groundY(P.x, P.z) + 0.08;
    const mode = P.hitStagger > 0 ? 'stagger' : air ? 'jump' : sp > 3.6 ? 'run' : sp > 0.3 ? 'walk' : 'idle';
    const upper = P.hitStagger > 0 ? null : P.punch > 0 ? 'punch' : (armed && aimT > 0 ? 'aim' : null);
    const vsp = Math.max(sp, 0.001), syw = Math.sin(P.yaw), cyw = Math.cos(P.yaw);
    g.position.set(P.x, P.y, P.z); g.rotation.set(0, P.yaw, 0); if (pm.pivot) pm.pivot.rotation.set(0, 0, 0);
    animateHuman(pm, { mode, speed: sp, gun: armed, upper, punch: 1 - P.punch / 0.35, recoil: P.recoil, flinch: P.hurtT > 0 ? P.hurtT * 3 : 0,
      fwd: sp > 0.3 ? (P.vx * syw + P.vz * cyw) / vsp : 1, side: sp > 0.3 ? (P.vx * cyw - P.vz * syw) / vsp : 0,
      wtype: P.weapon, pit: clamp((camPitch - 0.22) * 0.75, -0.45, 0.75), flash: P.recoil > 0.62 }, dt);
  }

  // ============================================================
  //  VOITURES : mise à jour globale
  // ============================================================
  let now = 0;
  function updateCars(dt) {
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      c.hitCd -= dt;
      if (c.importedMixer) c.importedMixer.update(dt);
      if (c.importedSteeringAction && c.importedMixer && c.steerVis !== undefined) {
        const action = c.importedSteeringAction;
        if (!action.isRunning()) { action.setLoop(THREE.LoopRepeat, Infinity); action.play(); }
        action.time = (0.5 + clamp(c.steerVis || 0, -1, 1) * 0.35) * action.getClip().duration;
        action.paused = true; c.importedMixer.update(0.00001);
      }
      if (c.kind === 'player') {
        if (state === 'play') {
          const gas = Math.max(keys.up ? 1 : 0, jy > 0.25 ? jy : 0), brake = Math.max(keys.down ? 1 : 0, jy < -0.25 ? -jy : 0);
          const steer = clamp((keys.left ? 1 : 0) - (keys.right ? 1 : 0) - jx, -1, 1);
          c.steerVis = lerp(c.steerVis, steer, Math.min(1, dt * 8));
          driveCar(c, dt, gas, brake, steer, keys.jump);
        } else driveCar(c, dt, 0, 0.5, 0, false);
      } else if (c.kind === 'traffic') {
        aiDrive(c, dt, false);
        const d = Math.hypot(c.x - P.x, c.z - P.z);
        if (d > 270 || c.stuck > 10) setupTraffic(c, 110);
      } else if (c.kind === 'cop') {
        copUpdate(c, dt);
      } else if (c.kind === 'parked') {
        if (Math.abs(c.speed) > 0.05) { c.speed *= Math.max(0, 1 - 2 * dt); c.x += Math.sin(c.ang) * c.speed * dt; c.z += Math.cos(c.ang) * c.speed * dt; }
      } else if (c.kind === 'wreck') {
        c.speed *= Math.max(0, 1 - 3 * dt); c.x += Math.sin(c.ang) * c.speed * dt; c.z += Math.cos(c.ang) * c.speed * dt;
        c.wreckT -= dt; if (c.wreckT <= 0) { removeCar(c); const n = makeCar(pick(TRAFFIC_KINDS), 0, 0, 0, 'traffic'); setupTraffic(n, 110); continue; }
        if (Math.random() < dt * 6) burst(c.x, 1.2, c.z, 1, 'smoke', 1.5);
      }
      if (c.kind !== 'wreck') {
        if (c.hp <= 0) killCar(c, !!c.byPlayer);
        else if (c.hp < 35 && (c.smokeT -= dt) <= 0) { c.smokeT = 0.18; burst(c.x + Math.sin(c.ang) * 1.5, 1.2, c.z + Math.cos(c.ang) * 1.5, 1, 'smoke', 1); }
      }
      // gyrophares
      if (c.bars && c.kind !== 'wreck') {
        const ph = ((now * 6) | 0) % 2;
        if (ph !== c.lastBlink) { c.lastBlink = ph; c.bars.mr.color.setHex(ph ? 0xff2222 : 0x330000); c.bars.mb.color.setHex(ph ? 0x001133 : 0x2266ff); }
      }
    }
    // collisions
    for (const c of cars) carVsWorld(c);
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i], b = cars[j], dx = a.x - b.x, dz = a.z - b.z;
        if (dx * dx + dz * dz > 40) continue;
        carVsCar(a, b);
      }
    }
    // piétons écrasés
    const pc = P.car;
    if (pc && Math.abs(pc.speed) > 3.5) {
      for (const p of peds) {
        if (p.dead) continue;
        for (const cc of carCircles(pc)) {
          if (Math.hypot(p.x - cc.x, p.z - cc.z) < cc.r + 0.45) { killPed(p, true, { region: 'chest', side: 1, dx: p.x - cc.x, dz: p.z - cc.z, strength: 1.25 }); pc.speed *= 0.94; snd(140, 0.1, 'square'); shake = Math.max(shake, 0.3); break; }
        }
      }
    }
    // explosions en attente
    for (let i = boomQ.length - 1; i >= 0; i--) { boomQ[i].t -= dt; if (boomQ[i].t <= 0) { const b = boomQ.splice(i, 1)[0]; explode(b.x, b.z, 60, b.byPlayer); } }
    for (const c of cars) {
      const d2 = (c.x - P.x) * (c.x - P.x) + (c.z - P.z) * (c.z - P.z);
      c.g.visible = d2 < 62500 || c.kind === 'player';
      if (d2 < 14400 && dt > 0) {
        const ac = (c.speed - c.lastSpeed) / dt, yr = angDiff(c.lastAng, c.ang) / dt, k = Math.min(1, dt * 6);
        c.pitch += (clamp(-ac * 0.0035, -0.06, 0.06) - c.pitch) * k;
        c.roll += (clamp(yr * c.speed * 0.0045, -0.07, 0.07) - c.roll) * k;
      }
      c.lastSpeed = c.speed; c.lastAng = c.ang;
      c.g.position.set(c.x, mountainHeight(c.x, c.z), c.z); c.g.rotation.set(c.pitch, c.ang, c.roll);
      if (mountainHeight(c.x, c.z) !== 0) { const nn = terrainN(c.x, c.z); _tq.setFromUnitVectors(_tUp, _tN.set(nn[0], nn[1], nn[2])); c.g.quaternion.premultiply(_tq); }
      if (c.importedWheels && c.importedWheels.length) {
        const roll = c.speed * dt / Math.max(0.22, c.st.wr);
        for (const wheel of c.importedWheels) {
          const sign = wheel.right ? -1 : 1;
          wheel.node.rotation.set(wheel.base.x + sign * roll, wheel.base.y + (wheel.front ? c.steerVis * 0.42 : 0), wheel.base.z);
        }
      }
    }
  }

  // ============================================================
  //  POLICE
  // ============================================================
  function officerCount() { let n = 0; for (const p of peds) if (p.kind === 'cop' && !p.dead) n++; return n; }
  function copUpdate(c, dt) {
    if (!c.ai) setupTraffic(c, 110);
    const d = Math.hypot(P.x - c.x, P.z - c.z);
    c.copSpeed = 24 + stars * 2.4;
    c.direct = d < 50;
    if (stars === 0) {
      c.calmT = (c.calmT || 0) + dt;
      if (c.calmT > 3) { c.kind = 'traffic'; c.cruise = R(9, 12); c.ai.wp.length = 0; return; }
    } else c.calmT = 0;
    aiDrive(c, dt, true);
    if (P.mode === 'foot' && d < 16 && c.speed < 3 && stars >= 1 && state === 'play') {
      c.deploy -= dt;
      if (c.deploy <= 0) {
        c.deploy = 6;
        if (officerCount() < 3 + stars) {
          spawnOfficer(c.x + Math.cos(c.ang) * 2.4, c.z - Math.sin(c.ang) * 2.4);
          if (stars >= 3) spawnOfficer(c.x - Math.cos(c.ang) * 2.4, c.z + Math.sin(c.ang) * 2.4);
        }
      }
    }
  }
  function spawnCop() {
    for (let t = 0; t < 16; t++) {
      const i = rint(0, NX), j = rint(0, NZ), d = Math.hypot(XS[i] - P.x, ZS[j] - P.z);
      if (d < 110 || d > 260) continue;
      const ds = validDirs(i, j); if (!ds.length) continue;
      const c = makeCar('police', 0, 0, 0, 'cop'), dd = pick(ds);
      placeOnRoad(c, i, j, dd, R(0.2, 0.6) * segLen(i, j, dd)); c.speed = 8;
      return c;
    }
    return null;
  }
  let copTimer = 0;
  function updateWanted(dt) {
    if (heat > 0 && state === 'play') {
      let near = false;
      for (const c of cars) if (c.kind === 'cop' && Math.hypot(c.x - P.x, c.z - P.z) < 75) { near = true; break; }
      if (!near) for (const p of peds) if (p.kind === 'cop' && !p.dead && Math.hypot(p.x - P.x, p.z - P.z) < 60) { near = true; break; }
      if (near) unseenT = 0; else unseenT += dt;
      heat = Math.max(0, heat - (near ? 0.25 : unseenT > 5 ? 7 : 0.5) * dt);
      const s = starsOf(heat);
      if (s < stars) { stars = s; toast(s === 0 ? 'Recherche perdue !' : '★ Niveau de recherche : ' + s, s === 0 ? '#7CFF7C' : '#ffd23f'); }
    }
    const target = [0, 1, 2, 3, 5, 7][stars];
    let n = 0; for (const c of cars) if (c.kind === 'cop') n++;
    copTimer -= dt;
    if (n < target && copTimer <= 0 && state === 'play') { spawnCop(); copTimer = 2.2; }
    if (n > target) for (const c of cars) if (c.kind === 'cop' && Math.hypot(c.x - P.x, c.z - P.z) > 150) { removeCar(c); break; }
    if (stars > 0 && state === 'play') {
      let cnt = 0;
      if (P.mode === 'foot') {
        for (const p of peds) if (p.kind === 'cop' && !p.dead && Math.hypot(p.x - P.x, p.z - P.z) < 2.4) cnt++;
        P.arrest = cnt > 0 ? P.arrest + dt : Math.max(0, P.arrest - dt * 2);
      } else {
        if (Math.abs(P.car.speed) < 3) for (const c of cars) if (c.kind === 'cop' && Math.hypot(c.x - P.x, c.z - P.z) < 7) cnt++;
        P.arrest = cnt >= 2 ? P.arrest + dt : Math.max(0, P.arrest - dt * 2);
      }
      if (P.arrest > 2.8) die('busted');
    } else P.arrest = 0;
  }

  // ============================================================
  //  MORT / ARRESTATION / RESPAWN
  // ============================================================
  let bigEl = null;
  function showBig(t, col, sub) { if (!bigEl) return; bigEl.innerHTML = '<b style="color:' + col + '">' + t + '</b><small>' + (sub || '') + '</small>'; bigEl.style.display = 'flex'; }
  function die(kind) {
    if (state !== 'play') return;
    heist = null; cancelCine();
    const loss = kind === 'busted' ? Math.floor(money * 0.2) : Math.min(money, Math.floor(money * 0.1) + 100);
    money -= loss;
    if (P.mode === 'car') leaveCar();
    state = kind; stateT = 3.4; P.hp = Math.max(P.hp, 0);
    collapseHuman(pm, P.yaw, Math.random() < 0.5 ? -1 : 1);
    showBig(kind === 'busted' ? 'ARRÊTÉ' : 'WASTED', kind === 'busted' ? '#4da3ff' : '#ff3b3b', '−$' + loss);
    snd(100, 0.7, 'sawtooth');
    try { if (typeof updateHighScore === 'function') updateHighScore('gta', earned); } catch (e) {}
    saveGame();
  }
  function respawn() {
    const pt = state === 'busted' ? respawnPolice : respawnHosp;
    P.x = pt.x; P.z = pt.z; P.y = 0.18; P.hp = 100; P.armor = 0; P.vx = P.vz = 0; P.arrest = 0;
    heat = 0; stars = 0; state = 'play';
    resetHumanRagdoll(pm);
    pm.g.position.set(P.x, P.y, P.z); pm.g.rotation.set(0, P.yaw, 0);
    for (const p of peds) if (p.kind === 'cop') p.recycle = true;
    if (bigEl) bigEl.style.display = 'none';
    pm.g.visible = true;
  }


  // ============================================================
  //  POST-TRAITEMENT HDR : MSAA, bloom, étalonnage ciné, flou de vitesse
  // ============================================================
  let post = null;
  function initPost() {
    return null; // Rendu Three.js natif : pas de double exposition / bloom sur Safari.
    if (!qHigh) return null;
    try {
      if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float')) return null;
      const W = 960, H = 540;
      const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
      const sceneRT = new THREE.WebGLMultisampleRenderTarget(W, H, opt); sceneRT.samples = 4;
      const mk = (w, h) => new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), Object.assign({ depthBuffer: false }, opt));
      const b1 = mk(W >> 2, H >> 2), b2 = mk(W >> 2, H >> 2), c1 = mk(W >> 3, H >> 3), c2 = mk(W >> 3, H >> 3);
      const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
      const mkMat = (uniforms, fs) => { const m = new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false }); disposables.push(m); return m; };
      const bright = mkMat({ tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1 / W, 1 / H) }, uThresh: { value: 1.15 } }, `
        uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uThresh; varying vec2 vUv;
        vec3 f(vec2 uv){ vec3 c = texture2D(tDiffuse, uv).rgb; float l = max(max(c.r, c.g), c.b); float k = max(l - uThresh, 0.0) / (l + 0.0001); return c * k; }
        void main(){ vec3 a = f(vUv + uTexel * vec2(-1.5, -1.5)) + f(vUv + uTexel * vec2(1.5, -1.5)) + f(vUv + uTexel * vec2(-1.5, 1.5)) + f(vUv + uTexel * vec2(1.5, 1.5));
          gl_FragColor = vec4(min(a * 0.25, vec3(8.0)), 1.0); }`);
      const blur = mkMat({ tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } }, `
        uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
          c += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.3162162;
          c += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.0702702;
          gl_FragColor = vec4(c, 1.0); }`);
      const comp = mkMat({
        tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, uBloom: { value: 0.6 }, uTime: { value: 0 }, uBlur: { value: 0 },
        uAspect: { value: 16 / 9 }, uExposure: { value: 1.1 }, uVig: { value: 0.5 }, uGrain: { value: 0.016 }, uSat: { value: 1.12 }, uHurt: { value: 0 }, uWet: { value: 0 }
      }, `
        uniform sampler2D tScene, tB1, tB2; uniform float uBloom, uTime, uBlur, uAspect, uExposure, uVig, uGrain, uSat, uHurt, uWet; varying vec2 vUv;
        vec3 RRT(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
        vec3 aces(vec3 c){
          mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
          mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
          c *= uExposure / 0.6; c = inM * c; c = RRT(c); c = outM * c; return clamp(c, 0.0, 1.0); }
        void main(){
          vec2 uv = vUv, d = uv - 0.5; float r2 = dot(d, d);
          vec3 col;
          if (uBlur > 0.02) {
            vec3 acc = vec3(0.0);
            for (int i = 0; i < 9; i++) { float t = float(i) / 8.0; acc += texture2D(tScene, 0.5 + d * (1.0 - uBlur * 0.09 * t)).rgb; }
            col = acc / 9.0;
          } else {
            float ca = 0.0016 * r2 * 4.0;
            col = vec3(texture2D(tScene, uv + d * ca).r, texture2D(tScene, uv).g, texture2D(tScene, uv - d * ca).b);
          }
          col += (texture2D(tB1, uv).rgb * 0.5 + texture2D(tB2, uv).rgb * 0.6) * uBloom;
          col = aces(col);
          float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(l), col, uSat * (1.0 - uWet * 0.12));
          col = mix(col * vec3(0.95, 1.0, 1.05), col * vec3(1.05, 1.0, 0.94), smoothstep(0.25, 0.85, l));
          col = (col - 0.5) * 1.1 + 0.5;
          float vg = smoothstep(0.95, 0.2, length(d * vec2(uAspect, 1.0) * 0.85));
          col *= mix(1.0, vg, uVig);
          col = mix(col, vec3(0.75, 0.04, 0.04), uHurt * (1.0 - vg * 0.7) * 0.7);
          float g = fract(sin(dot(uv * vec2(1920.0, 1080.0) + uTime * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
          col += (g - 0.5) * uGrain;
          gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
        }`);
      const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bright); quad.frustumCulled = false; qs.add(quad);
      disposables.push(quad.geometry, sceneRT, b1, b2, c1, c2);
      let W0 = W, H0 = H;
      const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qs, qc); };
      const p = {
        u: comp.uniforms,
        resize(w, h) { W0 = w; H0 = h; sceneRT.setSize(w, h); b1.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); b2.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); c1.setSize(Math.max(2, w >> 3), Math.max(2, h >> 3)); c2.setSize(Math.max(2, w >> 3), Math.max(2, h >> 3)); bright.uniforms.uTexel.value.set(1 / w, 1 / h); comp.uniforms.uAspect.value = w / h; },
        render() {
          renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
          bright.uniforms.tDiffuse.value = sceneRT.texture; pass(bright, b1);
          blur.uniforms.tDiffuse.value = b1.texture; blur.uniforms.uDir.value.set(1 / (W0 >> 2), 0); pass(blur, b2);
          blur.uniforms.tDiffuse.value = b2.texture; blur.uniforms.uDir.value.set(0, 1 / (H0 >> 2)); pass(blur, b1);
          blur.uniforms.tDiffuse.value = b1.texture; blur.uniforms.uDir.value.set(1 / (W0 >> 2), 0); pass(blur, c1);
          blur.uniforms.tDiffuse.value = c1.texture; blur.uniforms.uDir.value.set(0, 1 / (H0 >> 3)); pass(blur, c2);
          comp.uniforms.tScene.value = sceneRT.texture; comp.uniforms.tB1.value = b1.texture; comp.uniforms.tB2.value = c2.texture;
          pass(comp, null);
        },
        dispose() { try { sceneRT.dispose(); b1.dispose(); b2.dispose(); c1.dispose(); c2.dispose(); } catch (e) {} }
      };
      renderer.toneMapping = THREE.NoToneMapping;
      skyMat.uniforms.uLinear.value = 1;
      return p;
    } catch (e) { console.warn('[GTA] post-traitement indisponible', e); renderer.toneMapping = THREE.ACESFilmicToneMapping; skyMat.uniforms.uLinear.value = 0; return null; }
  }
  function disablePost() {
    try { if (post) post.dispose(); } catch (e) {}
    post = null;
    try { renderer.setRenderTarget(null); } catch (e) {}
    renderer.toneMapping = THREE.ACESFilmicToneMapping; skyMat.uniforms.uLinear.value = 0;
  }

  // ============================================================
  //  MÉTÉO : pluie, routes mouillées, ciel couvert
  // ============================================================
  let wet = 0, wetTarget = 0, weatherT = 70 + Math.random() * 60;
  const RN = 420, rainPos = new Float32Array(RN * 3), rainGeo = new THREE.BufferGeometry();
  for (let i = 0; i < RN; i++) { rainPos[i * 3] = R(-25, 25); rainPos[i * 3 + 1] = R(0, 22); rainPos[i * 3 + 2] = R(-25, 25); }
  rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(RN * 6), 3));
  const rainMat = new THREE.LineBasicMaterial({ color: lin(0xc8d8e8), transparent: true, opacity: 0, depthWrite: false });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false; scene.add(rainLines);
  disposables.push(rainGeo, rainMat);
  let rainSnd = null;
  function rainStart() {
    if (rainSnd) return;
    try {
      if (typeof audioCtx === 'undefined') return;
      const len = audioCtx.sampleRate * 2, buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = audioCtx.createBufferSource(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
      src.buffer = buf; src.loop = true; f.type = 'bandpass'; f.frequency.value = 3200; g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(audioCtx.destination); src.start(); rainSnd = { src, g };
    } catch (e) {}
  }
  function updateWeather(dt, cx, cz) {
    weatherT -= dt;
    if (weatherT <= 0) {
      wetTarget = wetTarget > 0 ? 0 : (Math.random() < 0.65 ? 1 : 0);
      weatherT = R(80, 170);
      if (wetTarget > 0) toast('☔ Il commence à pleuvoir', '#9fd3ff'); else if (wet > 0.3) toast('Le ciel se dégage', '#9fd3ff');
    }
    wet += clamp(wetTarget - wet, -dt * 0.04, dt * 0.04);
    roadMat.roughness = lerp(0.88, 0.28, wet); roadMat.metalness = lerp(0, 0.18, wet);
    walkMat.roughness = lerp(0.9, 0.45, wet);
    skyMat.uniforms.uWet.value = wet;
    scene.fog.near = lerp(160, 50, wet); scene.fog.far = lerp(760, 320, wet);
    rainMat.opacity = 0.42 * wet; rainLines.visible = wet > 0.04;
    if (wet > 0.04) {
      const a = rainGeo.attributes.position.array;
      for (let i = 0; i < RN; i++) {
        let y = rainPos[i * 3 + 1] - 26 * dt, x = rainPos[i * 3] + 3 * dt, z = rainPos[i * 3 + 2];
        if (y < 0 || Math.abs(x - cx) > 26 || Math.abs(z - cz) > 26) { x = cx + R(-25, 25); z = cz + R(-25, 25); y = R(10, 22); }
        rainPos[i * 3] = x; rainPos[i * 3 + 1] = y; rainPos[i * 3 + 2] = z;
        a[i * 6] = x; a[i * 6 + 1] = y; a[i * 6 + 2] = z; a[i * 6 + 3] = x - 0.12; a[i * 6 + 4] = y + 0.75; a[i * 6 + 5] = z;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
    try { if (rainSnd) { const ok = (typeof soundEnabled === 'undefined') || soundEnabled; rainSnd.g.gain.value = ok ? 0.05 * wet : 0; } } catch (e) {}
  }

  // ============================================================
  //  CIEL / JOUR-NUIT
  // ============================================================
  let lightDir = [0.4, 0.8, 0.3];
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const HZ = { day: [0.72, 0.84, 0.96], dusk: [1.0, 0.55, 0.32], night: [0.04, 0.06, 0.14] };
  const ZN = { day: [0.22, 0.46, 0.88], dusk: [0.28, 0.3, 0.55], night: [0.01, 0.015, 0.05] };
  function updateSky(dt) {
    tod = (tod + dt / 300) % 1;
    const ang = TAU * (tod - 0.25), s = Math.sin(ang);
    let sd = [Math.cos(ang) * 0.85, s, 0.35]; const sl = Math.hypot(sd[0], sd[1], sd[2]); sd = [sd[0] / sl, sd[1] / sl, sd[2] / sl];
    const day = clamp((s + 0.12) / 0.4, 0, 1), dusk = Math.max(0, 1 - Math.abs(s) / 0.3);
    const hz = mix3(mix3(HZ.night, HZ.day, day), HZ.dusk, dusk * 0.7), zn = mix3(mix3(ZN.night, ZN.day, day), ZN.dusk, dusk * 0.6);
    const u = skyMat.uniforms;
    u.uSun.value.set(sd[0], sd[1], sd[2]); u.uDay.value = day; u.uHorizon.value.set(hz[0], hz[1], hz[2]); u.uZenith.value.set(zn[0], zn[1], zn[2]); u.uTime.value = now;
    const fl = [s2l(hz[0]), s2l(hz[1]), s2l(hz[2])];
    scene.fog.color.setRGB(fl[0], fl[1], fl[2]); skyCol.setRGB(fl[0], fl[1], fl[2]);
    if (s > 0.02) {
      const w = clamp(s * 2.5, 0, 1);
      sun.color.setRGB(1, lerp(0.62, 0.95, w), lerp(0.38, 0.86, w));
      sun.intensity = 2.6 * clamp(s * 3, 0, 1);
      lightDir = [sd[0], Math.max(sd[1], 0.2), sd[2]];
    } else {
      sun.color.setRGB(0.68, 0.74, 1.0); sun.intensity = 0.95;
      lightDir = [-sd[0], Math.max(-sd[1], 0.3), -sd[2]];
    }
    hemi.intensity = 0.95 + 0.35 * day;
    ambientFill.intensity = 0.72 + 0.28 * day;
    const em = clamp(1 - day * 1.5, 0, 1);
    for (const m of envMats) m.envMapIntensity = 0;
    winGlassMat.envMapIntensity = 0; glassMat.envMapIntensity = 0; facade.glass.mat.envMapIntensity = 0;
    for (const k in facade) facade[k].mat.emissive.setRGB(em, em * 0.9, em * 0.7);
    shopMat.emissive.setRGB(em * 1.1, em, em * 0.8); litMat.emissiveIntensity = em * 1.4;
    glowMat.opacity = em * 0.5;
    const lc = 0.3 + 0.7 * em; lampMat.color.setRGB(lc, lc, lc);
    renderer.toneMappingExposure = 1.0 + 0.08 * em;
    sun.intensity *= (1 - wet * 0.65); hemi.intensity *= (1 - wet * 0.2);
    const hdr = post ? 1 : 0;
    lampMat.color.setRGB(lc * (1 + 0.8 * em * hdr), lc * (1 + 0.8 * em * hdr), lc * (1 + 0.8 * em * hdr));
    const lg = 1 + 0.6 * em * hdr; lightMat.color.setRGB(lg, lg, lg);
    nightK = em;
  }
  let nightK = 0;
  const hlights = [];
  for (let k = 0; k < 2; k++) {
    const sl = new THREE.SpotLight(0xfff0d0, 0, 45, 0.45, 0.85, 1.6);
    scene.add(sl); scene.add(sl.target); hlights.push(sl);
  }
  function afterCamera() {
    skyMesh.position.set(camPos[0], camPos[1], camPos[2]);
    sun.position.set(P.x + lightDir[0] * 160, lightDir[1] * 160, P.z + lightDir[2] * 160);
    sun.target.position.set(P.x, 0, P.z);
    const c = (P.mode === 'car' && P.car && state === 'play') ? P.car : null;
    for (let k = 0; k < 2; k++) {
      const sl = hlights[k];
      if (!c || nightK < 0.05) { sl.intensity = 0; continue; }
      const sx = k ? 1 : -1, s = Math.sin(c.ang), co = Math.cos(c.ang);
      const px = c.x + s * 2.0 + co * sx * 0.6, pz = c.z + co * 2.0 - s * sx * 0.6;
      sl.intensity = 2.6 * nightK; sl.position.set(px, 0.8, pz); sl.target.position.set(px + s * 24, 0, pz + co * 24);
    }
  }

  // ============================================================
  //  MARQUEURS / RAMASSAGES
  // ============================================================
  function updateMarkers(dt) {
    let near = null;
    for (const m of markers) {
      if (m.cool > 0) m.cool -= dt;
      const off = m.cool > 0;
      m.ring.material.opacity = off ? 0.2 : 0.7 + Math.sin(now * 4) * 0.2;
      m.beam.visible = !off;
      if (state === 'play' && P.mode === 'foot' && Math.hypot(P.x - m.x, P.z - m.z) < m.r + 0.3) near = m;
    }
    curMarker = near;
    if (near && near.type === 'hospital' && P.hp < 100) P.hp = Math.min(100, P.hp + 25 * dt);
  }
  function updatePickups(dt) {
    for (let i = pickups.length - 1; i >= 0; i--) {
      const k = pickups[i];
      if (!k.on) {
        if (k.temp) { scene.remove(k.m); pickups.splice(i, 1); continue; }
        k.respawn -= dt; if (k.respawn <= 0) { k.on = true; k.m.visible = true; }
        continue;
      }
      if (k.temp) { k.life -= dt; if (k.life <= 0) { k.on = false; k.m.visible = false; continue; } }
      k.m.rotation.y += dt * 2; k.m.position.y = terrainH(k.x, k.z) + 0.8 + Math.sin(now * 3 + k.ph) * 0.12;
      if (state !== 'play') continue;
      if (Math.hypot(P.x - k.x, P.z - k.z) < (P.mode === 'car' ? 3 : 1.8)) {
        if (k.type === 'cash') { gainMoney(k.val); snd(900, 0.06, 'sine'); }
        else if (k.type === 'hp') { if (P.hp >= 100) continue; P.hp = Math.min(100, P.hp + k.val); snd(600, 0.08, 'sine'); toast('+ Santé', '#ff8aa0'); }
        else { if (P.armor >= 100) continue; P.armor = Math.min(100, P.armor + k.val); snd(500, 0.08, 'sine'); toast('+ Armure', '#7fbaff'); }
        k.on = false; k.m.visible = false; k.respawn = 90;
      }
    }
  }

  // ============================================================
  //  CAMÉRA
  // ============================================================
  function updateCamera(dt) {
    if (!locked && started && !paused && !menuOpen && !isTouch) edgeTurn(dt);
    const car = P.mode === 'car' ? P.car : null, aim = !car && !cine && (aimHold || aimT > 0.05);
    let tx = P.x, tz = P.z;
    const ty = car ? 1.5 : P.y + 1.5;
    const dist = car ? 8.2 + Math.min(Math.abs(car.speed) * 0.05, 2.2) : (aim ? 1.9 : 3.4);
    camSO += ((car ? 0 : (aim ? 0.78 : 0.52)) - camSO) * Math.min(1, dt * 8);
    tx += -Math.cos(camYaw) * camSO; tz += Math.sin(camYaw) * camSO;
    if (car && now - lastLook > 1.5 && Math.abs(car.speed) > 2) {
      camYaw += angDiff(camYaw, car.ang + (car.speed < -1 ? Math.PI : 0)) * Math.min(1, dt * 2.5);
      camPitch += (0.2 - camPitch) * Math.min(1, dt * 1.5);
    }
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    const dx = -Math.sin(camYaw) * cp, dz = -Math.cos(camYaw) * cp, dy = sp;
    let d = dist;
    for (let s = 1; s <= 10; s++) {
      const t = dist * s / 10;
      if (camBlocked(tx + dx * t, ty + dy * t, tz + dz * t) || ty + dy * t < 0.5) { d = Math.max(0.9, t - dist * 0.15); break; }
    }
    camD = d < camD ? d : lerp(camD, d, Math.min(1, dt * 4));
    shake = Math.max(0, shake - dt * 1.6);
    const ox = (Math.random() - 0.5) * shake * 0.6, oy = (Math.random() - 0.5) * shake * 0.6;
    camPos = [tx + dx * camD + ox, Math.max(0.6, ty + dy * camD + oy), tz + dz * camD];
    camera.position.set(camPos[0], camPos[1], camPos[2]);
    camera.lookAt(tx, ty, tz);
    const vx = tx - camPos[0], vy = ty - camPos[1], vz = tz - camPos[2], vl = Math.hypot(vx, vy, vz) || 1;
    camDir = [vx / vl, vy / vl, vz / vl];
    const fov = car ? 65 + Math.min(Math.abs(car.speed), 40) * 0.4 : (aim ? 46 : 58);
    if (Math.abs(camera.fov - fov) > 0.15) { camera.fov = lerp(camera.fov, fov, Math.min(1, dt * 6)); camera.updateProjectionMatrix(); }
  }

  // ============================================================
  //  HUD
  // ============================================================
  const styleEl = document.createElement('style'); styleEl.id = 'gta-style';
  styleEl.textContent = `
  .gta-hud{position:absolute;inset:0;pointer-events:none;color:#fff;font-family:'Rajdhani',sans-serif;text-shadow:0 1px 3px #000;user-select:none;-webkit-user-select:none}
  .gta-hud button{pointer-events:auto;font-family:'Rajdhani',sans-serif;cursor:pointer}
  .g-vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 58%,rgba(0,0,0,.42) 100%)}
  .g-start .g-q{margin-top:8px;font-size:10px;padding:7px 12px;border-color:#888;color:#bbb}
  .g-map{position:absolute;left:10px;top:10px;width:132px;height:132px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 12px #000;background:#111}
  .g-money{position:absolute;left:152px;top:8px;font-weight:900;font-size:26px;color:#7CFF7C;letter-spacing:1px}
  .g-toasts{position:absolute;left:152px;top:42px;font-weight:700;font-size:17px;max-width:55%}
  .g-top{position:absolute;right:12px;top:10px;text-align:right}
  .g-stars{font-size:26px;letter-spacing:3px;color:#444}
  .g-stars .on{color:#ffd23f;text-shadow:0 0 8px #ff9800}
  .g-weapon{font-weight:700;font-size:17px}
  .g-bars{position:absolute;left:12px;bottom:12px;width:170px}
  .g-bar{height:12px;background:rgba(0,0,0,.55);border:1px solid #fff;margin-top:4px}
  .g-bar i{display:block;height:100%;width:100%}
  .g-bar.hp i{background:#e53935}.g-bar.ar i{background:#4da3ff}
  .g-speed{position:absolute;right:14px;bottom:10px;font-weight:900;font-size:28px}
  .g-quest{position:absolute;left:50%;top:14px;transform:translateX(-50%);background:rgba(0,0,0,.58);color:#fff;padding:8px 18px;border-radius:10px;font:700 15px system-ui,sans-serif;text-align:center;white-space:pre-line;max-width:70%;border:1px solid rgba(255,210,63,.6);display:none;pointer-events:none}
  .g-lockhint{position:absolute;left:50%;bottom:16%;transform:translateX(-50%);padding:8px 14px;background:rgba(0,0,0,.6);color:#fff;border-radius:8px;font:600 14px system-ui,sans-serif;display:none;pointer-events:none;white-space:nowrap}
  .g-cross::after{content:'';position:absolute;left:50%;top:50%;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;background:#fff}
  .g-cross{position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border:2px solid #fff;border-radius:50%;opacity:.8;display:none}
  .g-prompt{position:absolute;left:50%;bottom:60px;transform:translateX(-50%);background:rgba(0,0,0,.6);padding:4px 12px;border-radius:6px;font-weight:700;font-size:18px;white-space:nowrap;display:none}
  .g-prog{position:absolute;left:50%;top:62%;transform:translateX(-50%);width:240px;height:16px;border:2px solid #fff;background:rgba(0,0,0,.6);display:none}
  .g-prog i{display:block;height:100%;width:0;background:#ff5252}
  .g-prog span{position:absolute;left:0;right:0;top:-24px;text-align:center;font-weight:700}
  .g-big{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}
  .g-big b{font:400 42px 'Press Start 2P',cursive;text-shadow:0 0 18px #000}
  .g-big small{font-weight:700;font-size:24px;margin-top:12px}
  .g-fs{position:absolute;right:12px;bottom:50px;background:rgba(0,0,0,.5);border:1px solid #fff;color:#fff;border-radius:6px;font-size:18px;padding:2px 8px}
  .g-shop{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.6);pointer-events:auto}
  .g-shopbox{background:#12122a;border:2px solid #ff5533;border-radius:10px;padding:16px 20px;min-width:300px;display:flex;flex-direction:column;gap:8px}
  .g-shopbox h3{margin:0;font:400 14px 'Press Start 2P',cursive;color:#ff5533}
  .g-shopmoney{color:#7CFF7C;font-weight:900;font-size:20px}
  .g-shopbox button{background:#1f1f44;color:#fff;border:1px solid #ff5533;border-radius:6px;padding:8px 10px;font-size:16px;font-weight:700}
  .g-shopbox button:hover{background:#ff5533}
  .g-shopbox .g-close{border-color:#888}
  .g-start{position:absolute;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(5,5,20,.84);pointer-events:auto;text-align:center;padding:12px}
  .g-start h2{font:400 20px 'Press Start 2P',cursive;color:#00f3ff;margin-bottom:10px;text-shadow:0 0 12px #00f3ff}
  .g-start p{font-size:16px;line-height:1.35;max-width:600px;margin:2px 0;color:#ddd}
  .g-start button{margin-top:14px;padding:10px 22px;font:400 13px 'Press Start 2P',cursive;color:#00f3ff;background:transparent;border:2px solid #00f3ff;border-radius:4px}
  .g-touch{position:absolute;inset:0;pointer-events:none}
  .g-look{position:absolute;right:0;top:0;width:55%;height:100%;pointer-events:auto;touch-action:none}
  .g-joy{position:absolute;left:18px;bottom:18px;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.4);pointer-events:auto;touch-action:none}
  .g-joy i{position:absolute;left:35px;top:35px;width:50px;height:50px;border-radius:50%;background:rgba(255,255,255,.45)}
  .g-b{position:absolute;pointer-events:auto;touch-action:none;width:48px;height:48px;border-radius:50%;background:rgba(0,0,0,.5);border:2px solid #fff;color:#fff;font-size:18px;font-weight:900}
  .g-b.g-fire{right:14px;bottom:60px;width:66px;height:66px;background:rgba(229,57,53,.6)}
  .g-b.g-act{right:90px;bottom:18px}.g-b.g-jump{right:14px;bottom:8px}.g-b.g-wpn{right:90px;bottom:74px}
  @media (pointer:coarse){.g-bars{bottom:150px}.g-fs{bottom:auto;top:150px;right:12px}.g-speed{bottom:150px}}
  `;
  document.head.appendChild(styleEl);

  hud = document.createElement('div'); hud.className = 'gta-hud';
  const helpDesktop = '<p><b>ZQSD / flèches</b> : bouger ou conduire &nbsp;·&nbsp; <b>Souris</b> : tourner / viser (elle se verrouille au démarrage, sans cliquer pour tourner) &nbsp;·&nbsp; <b>Clic gauche</b> (maintenir = rafale) / X : tirer &nbsp;·&nbsp; <b>Clic droit</b> : viser</p><p><b>E</b> : monter / descendre, braquer, acheter &nbsp;·&nbsp; <b>Maj</b> : courir &nbsp;·&nbsp; <b>Espace</b> : sauter / frein à main</p><p><b>1-5</b> ou <b>R</b> : armes &nbsp;·&nbsp; <b>H</b> : klaxon &nbsp;·&nbsp; <b>Échap</b> : pause (libère la souris)</p>';
  const helpTouch = '<p>Joystick à gauche : bouger / conduire. Glisse à droite : caméra.</p><p>🔫 tirer · E : monter, braquer, acheter · ⤒ sauter / frein · 🔁 arme</p>';
  hud.innerHTML = '<div class="g-vig"></div><canvas class="g-map" width="132" height="132"></canvas>' +
    '<div class="g-money">$<span class="v-money">0</span></div><div class="g-toasts"></div>' +
    '<div class="g-top"><div class="g-stars"></div><div class="g-weapon"></div></div>' +
    '<div class="g-bars"><div class="g-bar hp"><i></i></div><div class="g-bar ar"><i></i></div></div>' +
    '<div class="g-speed"></div><div class="g-cross"></div><div class="g-prompt"></div><div class="g-quest"></div><div class="g-lockhint">🖱️ Clique ou appuie sur une touche pour capturer la souris (tourner sans cliquer)</div>' +
    '<div class="g-prog"><span></span><i></i></div><div class="g-big"></div>' +
    '<button class="g-fs" title="Plein écran">⛶</button><div class="g-shop"></div>' +
    '<div class="g-start"><h2>ARBEST CITY</h2><p>Ville ouverte : vole des voitures, braque la banque et les magasins, fuis la police. Gagne un maximum d\'argent !</p>' +
    (isTouch ? helpTouch : helpDesktop) + '<button class="g-go">JOUER</button><button class="g-q">GRAPHISMES : ' + (qHigh ? 'ÉLEVÉS' : 'NORMAUX') + '</button></div>';
  container.appendChild(hud);
  const q = s => hud.querySelector(s);
  toastsEl = q('.g-toasts'); shopEl = q('.g-shop'); bigEl = q('.g-big');
  const H = { money: q('.v-money'), stars: q('.g-stars'), weapon: q('.g-weapon'), hp: q('.g-bar.hp i'), ar: q('.g-bar.ar i'), speed: q('.g-speed'), cross: q('.g-cross'), lock: q('.g-lockhint'), quest: q('.g-quest'), prompt: q('.g-prompt'), prog: q('.g-prog'), progI: q('.g-prog i'), progT: q('.g-prog span'), start: q('.g-start'), map: q('.g-map') };
  const mctx = H.map.getContext('2d');
  const scoreEl = document.getElementById('current-score');
  const hc = {};
  const setT = (el, k, v) => { if (hc[k] !== v) { hc[k] = v; el.textContent = v; } };
  const setD = (el, k, v) => { if (hc[k] !== v) { hc[k] = v; el.style.display = v; } };

  function drawMap() {
    const g = mctx, W = 132, c = W / 2, s = 0.55;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, W);
    g.save(); g.beginPath(); g.arc(c, c, c - 2, 0, TAU); g.clip();
    g.fillStyle = '#243a28'; g.fillRect(0, 0, W, W);
    const sy = Math.sin(camYaw), cy = Math.cos(camYaw);
    const a = -cy * s, b = -sy * s, cc = sy * s, d = -cy * s;
    g.setTransform(a, b, cc, d, c - (a * P.x + cc * P.z), c - (b * P.x + d * P.z));
    for (const m of mapShapes) {
      g.fillStyle = g.strokeStyle = m.c;
      if (m.poly) { g.beginPath(); m.poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); }
      else if (m.line) { g.lineWidth = m.w; g.lineJoin = 'round'; g.beginPath(); m.line.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (m.closed) g.closePath(); g.stroke(); }
      else if (m.rect) g.fillRect(m.rect[0], m.rect[1], m.rect[2], m.rect[3]);
      else if (m.fn) m.fn(g);
    }
    g.fillStyle = '#8d939c';
    for (let i = 0; i <= NX; i++) { g.fillStyle = RW[i] >= 36 ? '#b9a27a' : '#8d939c'; g.fillRect(XS[i] - RW[i] / 2, -HALF - RW[0] / 2, RW[i], 2 * HALF + RW[0]); }
    for (let j = 0; j <= NZ; j++) { g.fillStyle = RW[j] >= 36 ? '#b9a27a' : '#8d939c'; g.fillRect(-HALF - RW[0] / 2, ZS[j] - RW[j] / 2, 2 * HALF + RW[0], RW[j]); }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const bl = BL[i][j];
      if (Math.abs(bl.cx - P.x) > 230 || Math.abs(bl.cz - P.z) > 230) continue;
      g.fillStyle = bl.type === 'park' ? '#3e7a3a' : bl.type === 'suburb' ? '#5a6a52' : bl.type === 'industrial' ? '#6a5f55' : '#51565e';
      g.fillRect(bl.x0, bl.z0, 2 * bl.hx, 2 * bl.hz);
    }
    for (const m of markers) {
      g.fillStyle = '#' + m.color.toString(16).padStart(6, '0');
      g.globalAlpha = m.cool > 0 ? 0.3 : 1;
      g.beginPath(); g.arc(m.x, m.z, 9, 0, TAU); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    }
    g.globalAlpha = 1;
    const ph = ((now * 6) | 0) % 2;
    for (const car of cars) if (car.kind === 'cop') { g.fillStyle = ph ? '#ff2a2a' : '#2a5bff'; g.beginPath(); g.arc(car.x, car.z, 6, 0, TAU); g.fill(); }
    for (const p of peds) if (p.kind === 'cop' && !p.dead) { g.fillStyle = '#4da3ff'; g.beginPath(); g.arc(p.x, p.z, 4, 0, TAU); g.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.translate(c, c); g.rotate(-(P.yaw - camYaw));
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  function updateHud() {
    setT(H.money, 'money', String(Math.floor(money)));
    if (scoreEl && hc.score !== earned) { hc.score = earned; scoreEl.innerText = earned; }
    if (hc.stars !== stars) { hc.stars = stars; let h = ''; for (let i = 0; i < 5; i++) h += '<span class="' + (i < stars ? 'on' : '') + '">★</span>'; H.stars.innerHTML = h; }
    const w = WEAPONS[P.weapon];
    setT(H.weapon, 'wpn', w.name + (w.melee ? '' : '  ' + (ammo[P.weapon] | 0)));
    const hp = Math.max(0, P.hp) + '%', ar = P.armor + '%';
    if (hc.hp !== hp) { hc.hp = hp; H.hp.style.width = hp; }
    if (hc.ar !== ar) { hc.ar = ar; H.ar.style.width = ar; }
    const inCar = P.mode === 'car' && P.car;
    setT(H.speed, 'spd', inCar ? Math.round(Math.abs(P.car.speed) * 3.6) + ' km/h' : '');
    setD(H.cross, 'cross', (!inCar && !w.melee && state === 'play' && started && !cine) ? 'block' : 'none');
    setT(H.quest, 'quest', questBanner()); setD(H.quest, 'questd', quest ? 'block' : 'none');
    setD(H.lock, 'lock', (started && !paused && !menuOpen && !isTouch && !locked && state === 'play') ? 'block' : 'none');
    H.cross.style.borderColor = hitT > 0 ? '#ff4d4d' : '#fff'; H.cross.style.transform = 'scale(' + (hitT > 0 ? 1.5 : (aimHold || aimT > 0) ? 0.8 : 1) + ')';
    // invite contextuelle
    let pr = '';
    if (state === 'play' && !cine) {
      if (qPrompt && !inCar) pr = qPrompt;
      else if (inCar) pr = Math.abs(P.car.speed) < 9 ? 'E : Descendre' : '';
      else if (curMarker) {
        const m = curMarker;
        if (m.type === 'heist') pr = m.cool > 0 ? 'Déjà braqué récemment' : (P.weapon === 'fist' ? 'Sors une arme (2-4) puis E : braquer ' + m.name : 'E : Braquer — ' + m.name);
        else if (m.type === 'shop') pr = 'E : Armurerie';
        else if (m.type === 'hospital') pr = 'Soins en cours…';
        else pr = 'Commissariat — évite-le !';
      } else { const c = nearestCar(3.8); if (c) pr = (c.kind === 'traffic' || c.kind === 'cop') ? 'E : Voler le véhicule' : 'E : Monter'; }
    }
    setT(H.prompt, 'prompt', pr); setD(H.prompt, 'promptd', pr ? 'block' : 'none');
    // jauge (braquage / arrestation)
    let pv = -1, pl = '';
    if (heist) { pv = heist.t / heist.dur; pl = 'BRAQUAGE…'; }
    else if (quest && quest.prog >= 0) { pv = quest.prog; pl = quest.progLabel || ''; }
    else if (P.arrest > 0.2) { pv = P.arrest / 2.8; pl = 'ARRESTATION !'; }
    setD(H.prog, 'progd', pv >= 0 ? 'block' : 'none');
    if (pv >= 0) { H.progI.style.width = Math.min(100, pv * 100) + '%'; setT(H.progT, 'progt', pl); }
  }

  // ============================================================
  //  ENTRÉES
  // ============================================================
  const KMAP = { z: 'up', w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down', q: 'left', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right', shift: 'sprint', ' ': 'jump', x: 'fire', h: 'horn' };
  function onKeyDown(e) {
    if (started && !paused && !menuOpen && !locked && !isTouch) lockPointer();
    if (!running) return;
    const k = e.key.toLowerCase();
    if (KMAP[k]) { keys[KMAP[k]] = true; if (k.indexOf('arrow') === 0 || k === ' ') e.preventDefault(); }
    if (e.repeat) return;
    if (k === ' ') pressed.jump = true;
    if (k === 'e' || k === 'f') pressed.act = true;
    if (k === 'r') pressed.wpn = true;
    if (k.length === 1 && k >= '1' && k <= '5') pressed['w' + k] = true;
    if (k === 'escape') {
      if (menuOpen) { closeShop(); e.preventDefault(); }
      else if (started) {
        if (!paused) { paused = true; firing = false; aimHold = false; showPause(); try { document.exitPointerLock(); } catch (er) {} }
        else if (performance.now() - pauseT > 350) begin();
        e.preventDefault();
      }
    }
  }
  function onKeyUp(e) { const k = e.key.toLowerCase(); if (KMAP[k]) keys[KMAP[k]] = false; }
  let lastMouseX = null, lastMouseY = null;
  function onBlur() { for (const k in keys) keys[k] = false; firing = false; lastMouseX = lastMouseY = null; }
  function onMouseEnter(e) { lastMouseX = e.clientX; lastMouseY = e.clientY; }
  function onMouseLeave() { lastMouseX = lastMouseY = null; }
  // La caméra suit directement les déplacements du curseur sur le jeu : aucun clic ni maintien requis.
  function lockPointer() {
    if (isTouch || locked || !canvas.requestPointerLock) return;
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
  }
  function edgeTurn(dt) {   // secours si le navigateur refuse le verrouillage : la caméra continue de tourner quand le curseur est au bord
    if (curX === null) return;
    const r = canvas.getBoundingClientRect(), fx = (curX - r.left) / r.width, fy = (curY - r.top) / r.height;
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return;
    if (fx < 0.1) camYaw += (0.1 - fx) / 0.1 * 2.4 * dt; else if (fx > 0.9) camYaw -= (fx - 0.9) / 0.1 * 2.4 * dt;
    if (fy < 0.08) camPitch = clamp(camPitch - (0.08 - fy) / 0.08 * 1.2 * dt, -0.2, 1.15); else if (fy > 0.92) camPitch = clamp(camPitch + (fy - 0.92) / 0.08 * 1.2 * dt, -0.2, 1.15);
  }
  function onLockChange() {
    locked = document.pointerLockElement === canvas;
    if (locked) { lastMouseX = lastMouseY = null; canvas.style.cursor = 'none'; return; }
    canvas.style.cursor = '';
    if (running && started && !paused && !menuOpen) { paused = true; firing = false; aimHold = false; pauseT = performance.now(); showPause(); }
  }
  // Souris verrouillée : la caméra tourne sans limite d'écran, sans cliquer. Sans verrou (secours) : suit le curseur.
  function onMouseMove(e) {
    if (!started || paused || menuOpen || isTouch) return;
    let dx, dy;
    if (locked) { dx = clamp(e.movementX || 0, -180, 180); dy = clamp(e.movementY || 0, -180, 180); }
    else {
      if (lastMouseX === null || lastMouseY === null) { lastMouseX = e.clientX; lastMouseY = e.clientY; return; }
      dx = e.clientX - lastMouseX; dy = e.clientY - lastMouseY; lastMouseX = e.clientX; lastMouseY = e.clientY; curX = e.clientX; curY = e.clientY;
    }
    const sens = aimHold ? 0.62 : 1;
    camYaw -= dx * 0.0024 * sens;
    camPitch = clamp(camPitch + dy * 0.0021 * sens, -0.2, 1.15);
    if (dx || dy) lastLook = now;
  }
  function onMouseDown(e) {
    if (!started || paused || menuOpen) return;
    if (!locked && !isTouch) lockPointer();
    if (e.button === 0) { firing = true; fireBuf = 0.22; } else if (e.button === 2) aimHold = true;
  }
  function onMouseUp(e) { if (e.button === 0) firing = false; if (e.button === 2) aimHold = false; }
  function onWheel(e) { if (started && !paused && !menuOpen && e.deltaY !== 0) cycleWeapon(e.deltaY > 0 ? 1 : -1); }
  let eng = null;
  function engineStart() {
    if (eng) return;
    try {
      if (typeof audioCtx === 'undefined') return;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 45; g.gain.value = 0; o.connect(g); g.connect(audioCtx.destination); o.start(); eng = { o, g };
    } catch (e) {}
  }
  function engineUpdate(on) {
    if (!eng) return;
    try {
      const snd_ok = (typeof soundEnabled === 'undefined') || soundEnabled;
      const act = on && P.mode === 'car' && P.car && state === 'play' && snd_ok, sp = act ? Math.abs(P.car.speed) : 0;
      eng.g.gain.value = act ? 0.018 + Math.min(sp, 40) / 40 * 0.03 : 0; eng.o.frequency.value = 38 + sp * 3.2;
    } catch (e) {}
  }
  function begin() {
    started = true; paused = false; H.start.style.display = 'none';
    engineStart(); rainStart(); lockPointer();
    lastMouseX = lastMouseY = null;
  }
  function showPause() {
    H.start.querySelector('h2').textContent = 'PAUSE';
    H.start.querySelector('.g-go').textContent = 'REPRENDRE';
    H.start.style.display = 'flex';
  }
  H.start.querySelector('.g-go').addEventListener('click', begin);
  H.start.querySelector('.g-q').addEventListener('click', () => {
    try { localStorage.setItem('gta_q', qHigh ? 'low' : 'high'); } catch (e) {}
    const f = window._gtaCleanup; if (typeof f === 'function') f();
    startGTAGame();
  });
  q('.g-fs').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (container.requestFullscreen) container.requestFullscreen();
  });
  function setSize(w, h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (post) post.resize(w, h); }
  function onFullscreen() {
    if (!running) return;
    if (document.fullscreenElement === container) {
      container.style.maxWidth = 'none'; container.style.width = '100vw'; container.style.height = '100vh'; container.style.border = '0'; container.style.borderRadius = '0';
      canvas.style.height = '100%';
      const k = Math.min(1, 1280 / window.innerWidth); setSize(Math.round(window.innerWidth * k), Math.round(window.innerHeight * k));
    } else {
      container.style.maxWidth = '960px'; container.style.width = ''; container.style.height = ''; container.style.border = ''; container.style.borderRadius = '';
      canvas.style.height = ''; setSize(960, 540);
    }
  }
  window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
  canvas.addEventListener('mouseenter', onMouseEnter); window.addEventListener('mousemove', onMouseMove); canvas.addEventListener('mouseleave', onMouseLeave);
  window.addEventListener('mousedown', onMouseDown); canvas.addEventListener('contextmenu', e => e.preventDefault()); window.addEventListener('mouseup', onMouseUp);
  document.addEventListener('fullscreenchange', onFullscreen); canvas.addEventListener('wheel', onWheel, { passive: true });
  document.addEventListener('pointerlockchange', onLockChange);

  if (isTouch) {
    const t = document.createElement('div'); t.className = 'g-touch';
    t.innerHTML = '<div class="g-look"></div><div class="g-joy"><i></i></div><button class="g-b g-fire">🔫</button><button class="g-b g-act">E</button><button class="g-b g-jump">⤒</button><button class="g-b g-wpn">🔁</button>';
    hud.appendChild(t);
    const joy = t.querySelector('.g-joy'), knob = joy.querySelector('i'), look = t.querySelector('.g-look');
    let joyId = null, lookId = null, lx = 0, ly = 0;
    const moveJoy = e => {
      const r = joy.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.min(1, Math.hypot(dx, dy) / (r.width / 2)), a = Math.atan2(dy, dx);
      jx = Math.cos(a) * m; jy = -Math.sin(a) * m;
      knob.style.transform = 'translate(' + (jx * 35) + 'px,' + (-jy * 35) + 'px)';
    };
    joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); moveJoy(e); e.preventDefault(); });
    joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) moveJoy(e); });
    const endJoy = e => { if (e.pointerId === joyId) { joyId = null; jx = jy = 0; knob.style.transform = ''; } };
    joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
    look.addEventListener('pointerdown', e => { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; look.setPointerCapture(e.pointerId); e.preventDefault(); });
    look.addEventListener('pointermove', e => {
      if (e.pointerId !== lookId) return;
      camYaw -= (e.clientX - lx) * 0.006; camPitch = clamp(camPitch + (e.clientY - ly) * 0.005, -0.2, 1.15);
      lx = e.clientX; ly = e.clientY; lastLook = now;
    });
    const endLook = e => { if (e.pointerId === lookId) lookId = null; };
    look.addEventListener('pointerup', endLook); look.addEventListener('pointercancel', endLook);
    const bind = (sel, down, up) => {
      const b = t.querySelector(sel);
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); down(); });
      const u = () => { if (up) up(); };
      b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u);
    };
    bind('.g-fire', () => { firing = true; }, () => { firing = false; });
    bind('.g-act', () => { pressed.act = true; });
    bind('.g-jump', () => { pressed.jump = true; keys.jump = true; }, () => { keys.jump = false; });
    bind('.g-wpn', () => { pressed.wpn = true; });
  }


  // ============================================================
  //  QUÊTES : donneurs, acteurs animés, 8 missions
  // ============================================================
  const QDONE = (() => { try { return JSON.parse(localStorage.getItem('gta_quests') || '{}'); } catch (e) { return {}; } })();
  let quest = null, qPrompt = '', qInited = false, qBeacon = null;
  const qGiverObjs = [], QDEF = {}, QCRATES = [], VILLAGERS = [];
  const GIVERS = [
    { id: 'braquage', x: -1124, z: 292, name: 'Vinnie', outfit: { shirt: 0x1b1b1b, pants: 0x222222, top: 'jacket', jacket: true, long: true } },
    { id: 'livraison', x: -1010, z: 316, name: 'Luigi', outfit: { shirt: 0xd94a3a, pants: 0xe8e8e8, top: 'tee', long: false } },
    { id: 'course', x: 0, z: 0, name: 'Rico', outfit: { shirt: 0x111111, pants: 0x1d3b8a, top: 'jacket', jacket: true, long: true } },
    { id: 'taxi', x: -1048, z: 340, name: 'Max', outfit: { shirt: 0xf1c40f, pants: 0x222222, top: 'tee', long: false } },
    { id: 'voleur', x: -1046, z: 318, name: 'Mme Colette', outfit: { shirt: 0x8e44ad, pants: 0x444444, female: true, top: 'tee', long: false, hs: 'long' } },
    { id: 'voiture', x: -958, z: 376, name: 'Dante', outfit: { shirt: 0x2c3e50, pants: 0x1a1a1a, top: 'long', long: true } },
    { id: 'caisses', x: -1000, z: 348, name: 'Ranger Paul', outfit: { shirt: 0x2f7a4a, pants: 0x5a4a30, top: 'long', long: true } },
    { id: 'chaud', x: -1052, z: 442, name: 'Tony', outfit: { shirt: 0xc0392b, pants: 0x222222, top: 'hoodie', long: true } }
  ];
  const qDist = (x, z) => Math.hypot(P.x - x, P.z - z);
  const qSave = () => { try { localStorage.setItem('gta_quests', JSON.stringify(QDONE)); } catch (e) {} };
  function inLot(x, z, m) { for (const L of VLOTS) { const dx = x - L.cx, dz = z - L.cz, c = Math.cos(L.a), s = Math.sin(L.a), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < L.w / 2 + m && Math.abs(lz) < L.d / 2 + m) return true; } return false; }
  function freeSpot(x, z) { for (let r = 0; r <= 24; r += 3) for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!inLot(px, pz, 1.5) && streetClear(px, pz, -1) > 0.8) return [px, pz]; } return [x, z]; }
  // acteurs scriptés (piétons en état « cine » : animations, tirs et morts gérés par le moteur)
  function spawnActor(over, x, z, yaw, gun, proc) {
    const p = makePed('ped', buildHuman(Object.assign(makeOutfit(), over || {}), !!gun));
    if (proc) p.photoModelFailed = true;   // reste sur le modèle animé par code (mains en l'air, accroupi…)
    p.state = 'cine'; p.x = x; p.z = z; p.y = p.y2 = terrainH(x, z) + 0.1; p.yaw = yaw || 0; p.cine = { mode: 'idle' }; p.script = true; p.hp = 60;
    p.g.position.set(x, p.y2, z); p.g.rotation.y = p.yaw; return p;
  }
  function dropActor(p) { if (!p) return; p.recycle = true; p.g.visible = false; }
  function actorWalk(p, tx, tz, spd, dt) {
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.45) { p.cine = { mode: 'idle' }; return true; }
    p.yaw = Math.atan2(dx, dz); p.x += dx / d * spd * dt; p.z += dz / d * spd * dt;
    const pc = pushCircle(p.x, p.z, 0.4); if (pc) { p.x += pc[0]; p.z += pc[1]; }
    p.y = p.y2 = terrainH(p.x, p.z) + 0.1; p.cine = { mode: spd > 3.2 ? 'run' : 'walk', speed: spd }; return false;
  }
  const faceP = p => { p.yaw = Math.atan2(P.x - p.x, P.z - p.z); };
  function qSet(text, tgt) { quest.text = text; quest.tgt = tgt || null; }
  function qEnd() { if (quest && quest.def.cleanup) quest.def.cleanup(quest); quest = null; }
  function qFail(msg) { toast(msg, '#ff5555'); snd(180, 0.4, 'sawtooth'); qEnd(); }
  function qDone(reward, msg) {
    const q = quest, r = Math.floor(reward * (QDONE[q.id] ? 0.5 : 1));
    gainMoney(r); toast(msg + '  +$' + r, '#7CFF7C'); snd(880, 0.3, 'sine'); QDONE[q.id] = (QDONE[q.id] || 0) + 1; qSave(); qEnd();
  }
  function startQuest(id) {
    const def = QDEF[id]; if (!def || quest) return;
    quest = { id, def, text: '', tgt: null, s: 0, act: null, prog: -1 };
    toast('QUÊTE : ' + def.title, '#ffd23f'); setTimeout(() => { if (quest && quest.id === id) toast(def.intro, '#ffffff'); }, 1200);
    def.begin(quest);
  }
  function questAct() {
    if (state !== 'play' || P.mode !== 'foot') return false;
    if (quest) { if (quest.act && qDist(quest.act.x, quest.act.z) < quest.act.r && quest.def.onAct) { quest.def.onAct(quest); return true; } return false; }
    for (const g of GIVERS) if (qDist(g.x, g.z) < 3.4) { startQuest(g.id); return true; }
    return false;
  }
  function questBanner() {
    if (!quest) return '';
    let t = '★ ' + quest.def.title + '\n' + quest.text;
    if (quest.timer !== undefined) { const s = Math.max(0, quest.timer); t += '\n⏱ ' + Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
    return t;
  }
  function qInit() {
    qInited = true;
    const lp = LOOPPTS ? LOOPPTS[150] : [-586, 0]; GIVERS[2].x = lp[0] + 9; GIVERS[2].z = lp[1] + 3;
    const dia = new THREE.OctahedronGeometry(0.38), dmat = new THREE.MeshBasicMaterial({ color: lin(0xffd23f) }), rg = new THREE.RingGeometry(1.1, 1.5, 28), rmat = new THREE.MeshBasicMaterial({ color: lin(0xffd23f), transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    disposables.push(dia, dmat, rg, rmat);
    for (const g of GIVERS) {
      if (g.id !== 'course') { const sp = freeSpot(g.x, g.z); g.x = sp[0]; g.z = sp[1]; }
      g.actor = spawnActor(g.outfit, g.x, g.z, Math.atan2(-g.x, -g.z), false); g.actor.cine = { mode: 'talk' };
      const m = new THREE.Mesh(dia, dmat), r = new THREE.Mesh(rg, rmat), y = terrainH(g.x, g.z); m.position.set(g.x, y + 2.9, g.z); r.rotation.x = -Math.PI / 2; r.position.set(g.x, y + 0.35, g.z); scene.add(m); scene.add(r);
      addLabel(g.x, y + 3.6, g.z, g.name, '#ffd23f', 12); qGiverObjs.push({ g, m, r });
    }
    const bg = new THREE.RingGeometry(2.6, 3.2, 36), bm = new THREE.MeshBasicMaterial({ color: lin(0x39d0ff), transparent: true, opacity: 0.85, side: THREE.DoubleSide }), cg = new THREE.CylinderGeometry(2.6, 2.6, 22, 20, 1, true), cm = new THREE.MeshBasicMaterial({ color: lin(0x39d0ff), transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
    qBeacon = { ring: new THREE.Mesh(bg, bm), beam: new THREE.Mesh(cg, cm) }; qBeacon.ring.rotation.x = -Math.PI / 2; qBeacon.ring.visible = qBeacon.beam.visible = false; scene.add(qBeacon.ring); scene.add(qBeacon.beam); disposables.push(bg, bm, cg, cm);
    // villageois qui se promènent sur les trottoirs + voitures garées devant les maisons
    for (let i = 0; i < 14; i++) {
      const st = VST[i % VST.length], P2 = st.pts, k = 1 + ((Math.random() * (P2.length - 3)) | 0), a = spawnActor({}, P2[k][0], P2[k][1], 0, false);
      a.st = st; a.k = k; a.dir = Math.random() < 0.5 ? 1 : -1; a.off = (Math.random() < 0.5 ? 1 : -1) * (st.hw + 1.8); a.speed2 = 1.0 + Math.random() * 0.5; VILLAGERS.push(a);
    }
    const homes = VLOTS.filter(l => l.type === 'house' || l.type === 'villa' || l.type === 'shop');
    for (let i = 0; i < 18 && homes.length; i++) {
      const L = homes.splice((Math.random() * homes.length) | 0, 1)[0], fx = Math.sin(L.a) * L.fz, fz = Math.cos(L.a) * L.fz, tx = Math.cos(L.a), tz = -Math.sin(L.a), off = L.d / 2 + (L.type === 'shop' ? 4.5 : 3.2);
      makeCar(['sedan', 'hatch', 'suv', 'sedan', 'van'][(Math.random() * 5) | 0], L.cx + fx * off + tx * L.w * 0.25, L.cz + fz * off + tz * L.w * 0.25, Math.atan2(-tz, tx), 'parked');
    }
    mapShapes.push({ fn: g => {
      if (!quest) { g.fillStyle = '#ffd23f'; for (const o of qGiverObjs) { g.beginPath(); g.arc(o.g.x, o.g.z, 9, 0, TAU); g.fill(); } }
      else if (quest.tgt) { g.fillStyle = '#39d0ff'; g.beginPath(); g.arc(quest.tgt.x, quest.tgt.z, 14, 0, TAU); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke(); }
    } });
  }
  function updateQuests(dt) {
    if (!qInited) qInit();
    qPrompt = '';
    if (SMR.roof) SMR.roof.visible = !(P.mode === 'foot' && P.x > SUPER.x0 - 2 && P.x < SUPER.x1 + 2 && P.z > SUPER.z0 - 2 && P.z < SUPER.z1 + 2);
    for (const o of qGiverObjs) { o.m.visible = o.r.visible = !quest; o.m.rotation.y += dt * 2; o.m.position.y = terrainH(o.g.x, o.g.z) + 2.9 + Math.sin(now * 3) * 0.15; faceNearP(o.g.actor); if (!quest && state === 'play' && P.mode === 'foot' && qDist(o.g.x, o.g.z) < 3.4) qPrompt = 'E : Parler à ' + o.g.name + ' — ' + QDEF[o.g.id].title; }
    if (Math.hypot(P.x - TOWN.x, P.z - TOWN.z) < 420) for (const a of VILLAGERS) {
      if (a.dead || a.state !== 'cine') continue;
      const P2 = a.st.pts, A = P2[a.k], B = P2[Math.min(P2.length - 1, a.k + 1)], tx = B[0] - A[0], tz = B[1] - A[1], l = Math.hypot(tx, tz) || 1;
      if (actorWalk(a, A[0] - tz / l * a.off, A[1] + tx / l * a.off, a.speed2, dt)) { a.k += a.dir; if (a.k < 1 || a.k >= P2.length - 2) { a.dir = -a.dir; a.k = clamp(a.k, 1, P2.length - 3); } }
    }
    if (!quest) { qBeacon.ring.visible = qBeacon.beam.visible = false; return; }
    if (state !== 'play') { qFail('Quête échouée'); return; }
    if (quest.timer !== undefined) { quest.timer -= dt; if (quest.timer <= 0) { qFail('Temps écoulé !'); return; } }
    quest.def.tick(quest, dt);
    if (!quest) { qBeacon.ring.visible = qBeacon.beam.visible = false; return; }
    if (quest.act && P.mode === 'foot' && qDist(quest.act.x, quest.act.z) < quest.act.r) qPrompt = quest.act.label;
    if (quest.tgt) { const t = quest.tgt, y = terrainH(t.x, t.z), sc = (t.r || 4) / 3.2; qBeacon.ring.visible = qBeacon.beam.visible = true; qBeacon.ring.position.set(t.x, y + 0.45, t.z); qBeacon.ring.scale.set(sc, sc, 1); qBeacon.beam.position.set(t.x, y + 11, t.z); qBeacon.beam.scale.set(sc, 1, sc); qBeacon.ring.material.opacity = 0.6 + Math.sin(now * 5) * 0.25; }
    else qBeacon.ring.visible = qBeacon.beam.visible = false;
  }
  function faceNearP(a) { if (!a || a.dead) return; if (Math.hypot(P.x - a.x, P.z - a.z) < 9) { const want = Math.atan2(P.x - a.x, P.z - a.z); let d = want - a.yaw; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; a.yaw += d * 0.08; } }

  // ---------- 1. BRAQUAGE DU SUPERMARCHÉ ----------
  const SM_REG = { x: -1146.5, z: 346.1 }, SM_DOOR = { x: -1132, z: 336 }, CASHIER_POS = { x: -1146.5, z: 347.7 };
  QDEF.braquage = {
    title: 'BRAQUAGE AU SUPER SOLEIL', intro: 'Un caissier, trois clients, une caisse pleine. Entre arme au poing, fais-le ouvrir… et disparais.',
    begin(q) { q.actors = []; q.s = P.weapon === 'fist' ? 0 : 1; this.sync(q); },
    sync(q) { if (q.s === 0) qSet('Équipe une arme (touches 2 à 5)'); else if (q.s === 1) qSet('Rends-toi au Super Soleil', { x: SM_DOOR.x, z: SM_DOOR.z - 2, r: 7 }); },
    spawn(q) {
      const A = (o, x, z, yaw) => { const a = spawnActor(o, x, z, yaw, false, true); q.actors.push(a); return a; };
      q.cashier = A({ shirt: 0x2f7a4a, pants: 0x222831, top: 'tee', long: false, hs: 'short' }, CASHIER_POS.x, CASHIER_POS.z, Math.PI); q.cashier.cine = { mode: 'talk' };
      q.clerk = A({ shirt: 0xd0483a, pants: 0x222831, top: 'tee', long: false, female: true, hs: 'long' }, -1130, 359.5, 0);
      q.cust = [A({}, -1140, 350, 1), A({}, -1126, 356, 2), A({}, -1118, 361, 4)];
      q.wps = [[[-1140, 350], [-1124, 350], [-1124, 355]], [[-1126, 356], [-1144, 360], [-1130, 355]], [[-1118, 361], [-1140, 366], [-1148, 358]]];
      q.wi = [0, 0, 0]; q.wait = [0, 0, 0];
    },
    tick(q, dt) {
      if (q.s === 0 && P.weapon !== 'fist') { q.s = 1; this.sync(q); }
      if (q.s === 1 && P.mode === 'foot' && qDist(SM_DOOR.x, SM_DOOR.z) < 10) { this.spawn(q); q.s = 2; qSet('Menace le caissier : arme en main, vise-le (clic droit)', { x: CASHIER_POS.x, z: CASHIER_POS.z - 1, r: 3 }); }
      if (q.s >= 2 && q.s <= 5 && q.cust && q.s < 3) {   // clients qui flânent dans les rayons
        q.cust.forEach((a, i) => { if (a.dead) return; q.wait[i] -= dt; if (q.wait[i] > 0) return; const w = q.wps[i][q.wi[i] % 3]; if (actorWalk(a, w[0], w[1], 1.3, dt)) { q.wi[i]++; q.wait[i] = 2 + Math.random() * 3; } });
        if (q.clerk && !q.clerk.dead) q.clerk.cine = { mode: 'talk' };
      }
      if (q.s === 2) {
        const c = q.cashier, armed = P.weapon !== 'fist' && (aimHold || firing);
        if (P.mode === 'foot' && ((qDist(c.x, c.z) < 13 && armed) || c.dead || qDist(c.x, c.z) < 3.5 && P.weapon !== 'fist' && P.recoil > 0.3)) {
          q.s = 3; if (!c.dead) { c.cine = { mode: 'handsup' }; faceP(c); }
          q.cust.forEach((a, i) => { if (a.dead) return; if (i === 0) { q.runner = a; } else { a.cine = { mode: 'cower' }; faceP(a); } });
          if (q.clerk && !q.clerk.dead) { q.clerk.cine = { mode: 'cower' }; faceP(q.clerk); }
          toast('« TOUS À TERRE ! »', '#ff5555'); snd(260, 0.5, 'square'); addHeat(30);
          q.act = { x: SM_REG.x, z: SM_REG.z, r: 3, label: 'E : Vider la caisse' }; qSet('Vide la caisse (E) !', { x: SM_REG.x, z: SM_REG.z - 1.6, r: 2.5 });
        }
      }
      if (q.runner && !q.runner.dead && q.runner.alive !== false) { const r = q.runner; if (!actorWalk(r, SM_DOOR.x, SM_DOOR.z - 6, 5.8, dt) && qDist(r.x, r.z) < 60) r.cine = { mode: 'run', speed: 5.8 }; else if (r.z < SM_DOOR.z - 4) { dropActor(r); q.runner = null; } }
      if (q.s === 3 && P.weapon === 'fist') { qSet('Remets ton arme en main… pour impressionner la caisse (touche 2-5)'); }
      if (q.s === 4) {
        const c = q.cashier; if (c && !c.dead) { c.cine = { mode: 'handsup' }; faceP(c); }
        if (qDist(SM_REG.x, SM_REG.z) > 4.2) { q.s = 3; q.prog = -1; q.act = { x: SM_REG.x, z: SM_REG.z, r: 3, label: 'E : Vider la caisse' }; qSet('Reste près de la caisse !', { x: SM_REG.x, z: SM_REG.z - 1.6, r: 2.5 }); }
        else {
          q.pt += dt; q.prog = q.pt / 4.5; q.progLabel = 'VIDER LA CAISSE…';
          if (q.pt >= 4.5) {
            const gain = rint(2200, 3800); gainMoney(gain); toast('+$' + gain + ' — FUIS ! L\'alarme est déclenchée', '#7CFF7C'); addHeat(85); snd(520, 0.5, 'square');
            q.prog = -1; q.s = 5; qSet('Fuis jusqu\'à la planque (la cabane dans la forêt)', { x: -800, z: 40, r: 9 });
          }
        }
      }
      if (q.s === 5 && qDist(-800, 40) < 9) qDone(1200, 'BRAQUAGE RÉUSSI');
    },
    onAct(q) { if (q.s === 3) { q.s = 4; q.pt = 0; q.act = null; } },
    cleanup(q) { (q.actors || []).forEach(dropActor); }
  };

  // ---------- 2. LIVRAISON DE PIZZAS ----------
  QDEF.livraison = {
    title: 'PIZZA EXPRESS', intro: 'Trois pizzas chaudes à livrer dans le village avant qu\'elles refroidissent. Sers-toi de tes jambes… ou d\'une voiture.',
    begin(q) {
      const hs = VLOTS.filter(l => l.type === 'house' || l.type === 'villa'); q.dest = [];
      while (q.dest.length < 3 && hs.length) { const l = hs.splice((Math.random() * hs.length) | 0, 1)[0], fx = Math.sin(l.a) * l.fz, fz = Math.cos(l.a) * l.fz; q.dest.push({ x: l.cx + fx * (l.d / 2 + 3.6), z: l.cz + fz * (l.d / 2 + 3.6) }); }
      q.n = 0; q.timer = 300; this.sync(q);
    },
    sync(q) { qSet('Livre la pizza ' + (q.n + 1) + '/3', Object.assign({ r: 4 }, q.dest[q.n])); },
    tick(q) { const d = q.dest[q.n]; if (qDist(d.x, d.z) < 4.2) { q.n++; gainMoney(350); toast('Pizza livrée !  +$350', '#7CFF7C'); snd(700, 0.15, 'sine'); if (q.n >= 3) qDone(900, 'LIVRAISONS TERMINÉES'); else { q.timer += 25; this.sync(q); } } }
  };

  // ---------- 3. COURSE DE LA CORNICHE ----------
  QDEF.course = {
    title: 'COURSE DE LA CORNICHE', intro: 'Dix points de contrôle sur la route sinueuse de la corniche. Chaque point te rend du temps. Pied au plancher !',
    begin(q) { const N = LOOPPTS.length; q.cps = []; for (let j = 1; j <= 10; j++) q.cps.push(LOOPPTS[(150 + 14 * j) % N]); q.k = 0; q.timer = 50; this.sync(q); },
    sync(q) { if (P.mode !== 'car') qSet('Prends une voiture !'); else qSet('Point de contrôle ' + (q.k + 1) + '/10', { x: q.cps[q.k][0], z: q.cps[q.k][1], r: 14 }); },
    tick(q) {
      this.sync(q); if (P.mode !== 'car') return;
      const c = q.cps[q.k]; if (qDist(c[0], c[1]) < 15) { q.k++; q.timer += 13; snd(900, 0.12, 'sine'); toast('Point ' + q.k + '/10  +13 s', '#7CFF7C'); if (q.k >= 10) qDone(2800, 'COURSE TERMINÉE'); }
    }
  };

  // ---------- 4. TAXI ----------
  QDEF.taxi = {
    title: 'COURSE DE TAXI', intro: 'Un client attend au sud du village : il veut aller au phare, dans l\'angle nord-est de l\'île. Conduis sans l\'abîmer !',
    begin(q) { q.pick = { x: -984, z: 460 }; q.dest = { x: 770, z: -764 }; q.client = spawnActor({ shirt: 0x8e44ad, pants: 0x333333, top: 'jacket', jacket: true, long: true }, q.pick.x + 4, q.pick.z, Math.PI / 2); q.client.cine = { mode: 'talk' }; q.timer = 480; q.s = 0; },
    tick(q) {
      if (q.s === 0) { if (P.mode !== 'car') qSet('Prends une voiture'); else { q.s = 1; } }
      if (q.s === 1) { qSet('Va chercher le client', Object.assign({ r: 9 }, q.pick)); if (P.mode === 'car' && Math.hypot(P.car.x - q.client.x, P.car.z - q.client.z) < 10 && Math.abs(P.car.speed) < 6) { q.client.g.visible = false; q.hp0 = P.car.hp; q.s = 2; toast('« Au phare, et vite ! »', '#ffffff'); } }
      if (q.s === 2) {
        qSet(P.mode === 'car' ? 'Dépose le client au phare' : 'Retourne dans ta voiture !', Object.assign({ r: 12 }, q.dest));
        if (P.mode === 'car' && P.car.hp < q.hp0 - 35 && !q.cried) { q.cried = true; toast('« Doucement, vous allez me tuer ! »', '#ffd23f'); }
        if (P.mode === 'car' && Math.hypot(P.car.x - q.dest.x, P.car.z - q.dest.z) < 12) qDone(1800 + Math.max(0, Math.floor(P.car.hp)) * 6, 'CLIENT DÉPOSÉ');
      }
    },
    cleanup(q) { dropActor(q.client); }
  };

  // ---------- 5. LE VOLEUR DE SAC ----------
  QDEF.voleur = {
    title: 'AU VOLEUR !', intro: 'Un voleur vient d\'arracher le sac de Mme Colette ! Rattrape-le avant qu\'il ne quitte le village : plaque-le (E) ou abats-le.',
    begin(q) { q.path = VST[3].pts; q.pi = 1; q.thief = spawnActor({ shirt: 0x2b2b2b, pants: 0x14141a, top: 'hoodie', long: true, hs: 'buzz' }, q.path[0][0], q.path[0][1], 0, false, true); q.timer = 110; qSet('Rattrape le voleur !'); },
    tick(q, dt) {
      const t = q.thief;
      if (t.dead) { qDone(1400, 'VOLEUR NEUTRALISÉ'); return; }
      const near = Math.hypot(P.x - t.x, P.z - t.z), sp = near < 18 ? 6.6 : 3.4, w = q.path[Math.min(q.pi, q.path.length - 1)];
      if (actorWalk(t, w[0], w[1], sp, dt)) q.pi += 3;
      if (q.pi >= q.path.length - 1) { qFail('Le voleur s\'est échappé…'); return; }
      t.cine = Object.assign({}, t.cine, { mode: sp > 3.2 ? 'run' : 'walk', speed: sp });
      qSet('Rattrape le voleur !  (' + Math.floor(near) + ' m)', { x: t.x, z: t.z, r: 3 }); q.act = { x: t.x, z: t.z, r: 2.4, label: 'E : Plaquer le voleur' };
    },
    onAct(q) { q.thief.cine = { mode: 'handsup' }; qDone(1700, 'SAC RÉCUPÉRÉ'); },
    cleanup(q) { dropActor(q.thief); }
  };

  // ---------- 6. VOL DE VOITURE SUR COMMANDE ----------
  QDEF.voiture = {
    title: 'VOITURE SUR COMMANDE', intro: 'Dante veut une Sport garée près du lac, au nord. Vole-la sans la casser et ramène-la à la station-service du village.',
    begin(q) { q.car = makeCar('sport', -62, -762, 0.5, 'parked'); q.s = 0; qSet('Va voler la Sport garée près du lac nord', { x: -62, z: -762, r: 10 }); q.dx = GIVERS[5].x; q.dz = GIVERS[5].z; },
    tick(q) {
      if (cars.indexOf(q.car) < 0 || q.car.hp <= 0) { qFail('La voiture est détruite…'); return; }
      if (q.s === 0 && P.mode === 'car' && P.car === q.car) { q.s = 1; addHeat(30); toast('ALARME ! La police est prévenue', '#ff5555'); snd(420, 0.5, 'square'); }
      if (q.s === 1) { qSet(P.car === q.car ? 'Ramène la Sport à Dante (station-service)' : 'Remonte dans la Sport !', { x: q.dx, z: q.dz, r: 12 }); if (P.mode === 'car' && P.car === q.car && Math.hypot(q.car.x - q.dx, q.car.z - q.dz) < 12) qDone(2600 + Math.floor(q.car.hp) * 10, 'COMMANDE LIVRÉE'); }
    }
  };

  // ---------- 7. CAISSES PERDUES (tour des biomes) ----------
  QDEF.caisses = {
    title: 'CAISSES PERDUES', intro: 'Six caisses de matériel ont été perdues aux quatre coins de l\'île : montagne, forêt, lac, plage, port et grande roue. Retrouve-les toutes.',
    begin(q) {
      q.pts = [[-650, -642], [-1180, -120], [-122, -728], [-90, coastRadius(Math.PI / 2) - 178], [745, -300], [790, 98]];
      q.got = q.pts.map(() => false); q.meshes = q.pts.map(p => { const y = terrainH(p[0], p[1]), g = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), new THREE.MeshStandardMaterial({ color: 0x9a7a4a })), band = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.2, 1.12), new THREE.MeshBasicMaterial({ color: 0xffd23f })); g.add(box); g.add(band); g.position.set(p[0], y + 0.6, p[1]); scene.add(g); return g; });
    },
    tick(q) {
      let best = -1, bd = 1e9; q.pts.forEach((p, i) => { if (q.got[i]) return; const d = qDist(p[0], p[1]); if (d < bd) { bd = d; best = i; } });
      const n = q.got.filter(Boolean).length; qSet('Caisses retrouvées : ' + n + '/6  (la plus proche : ' + Math.floor(bd) + ' m)', { x: q.pts[best][0], z: q.pts[best][1], r: 5 });
      if (bd < 3.2) { q.got[best] = true; q.meshes[best].visible = false; snd(800, 0.15, 'sine'); toast('Caisse ' + (n + 1) + '/6 récupérée', '#7CFF7C'); if (n + 1 >= 6) qDone(3600, 'TOUTES LES CAISSES RETROUVÉES'); }
    },
    cleanup(q) { (q.meshes || []).forEach(m => scene.remove(m)); }
  };

  // ---------- 8. COUP DE CHAUD (survivre à la police) ----------
  QDEF.chaud = {
    title: 'COUP DE CHAUD', intro: 'Tony a mis la police sur le dos de toute l\'île. Reste en vie 90 secondes… ou sème-les.',
    begin(q) { addHeat(170); q.t = 90; qSet('Survis ! (ou sème la police)'); },
    tick(q, dt) { q.t -= dt; q.text = 'Survis encore ' + Math.ceil(q.t) + ' s  —  ★' + stars; if (q.t <= 0 || (stars === 0 && q.t < 80)) qDone(2200, 'TU L\'AS SEMÉE'); }
  };
  if (typeof window !== 'undefined' && window.__GTA_DEBUG) window.__gta = { updateHud, drawMap, coastRadius, mountainHeight, scene, renderer, QDEF, startQuest, getQuest: () => quest, P, VLOTS, VST, peds, cars, step, terrainH, setHeat: v => { heat = v; stars = starsOf(v); }, GIVERS, SM_REG, SMR };

  // ============================================================
  //  BOUCLE PRINCIPALE
  // ============================================================
  let loopId = 0, last = 0;
  function step(dt) {
    now += dt; hornT -= dt;
    updateWeather(dt, camPos[0], camPos[2]);
    updateSky(dt);
    if (state !== 'play') { stateT -= dt; if (stateT <= 0) respawn(); }
    updatePlayer(dt);
    updateCars(dt);
    if (P.mode === 'car' && P.car) { P.x = P.car.x; P.z = P.car.z; P.yaw = P.car.ang; }
    updatePeds(dt);
    updateMarkers(dt);
    updateHeist(dt); updateVTL(dt); updateQuests(dt);
    updatePickups(dt);
    updateWanted(dt);
    updateParticles(dt);
    for (const t of tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.line.visible = false; }
    updatePlayerMesh(dt);
    updateCamera(dt);
    updateDetail();
    afterCamera();
    updateHud();
    engineUpdate(true);
    saveT += dt; if (saveT > 12) { saveT = 0; saveGame(); try { if (typeof updateHighScore === 'function') updateHighScore('gta', earned); } catch (e) {} }
  }
  // Ombres : les matériaux éclairés projettent/reçoivent les ombres ;
  // les matériaux Basic/Shader (HUD, particules, ciel et blobs) restent non concernés.
  scene.traverse(o => {
    if (!o || !o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const shadowable = list.some(m => m && !m.isMeshBasicMaterial && !m.isShaderMaterial && !(m.transparent && m.opacity < 0.55));
    o.castShadow = !!(useRealShadows && shadowable);
    o.receiveShadow = !!(useRealShadows && shadowable);
  });

  function frame(ts) {
    if (!running) return;
    loopId = requestAnimationFrame(frame);
    try { currentGameLoop = loopId; } catch (e) {}
    const dt = Math.min(0.05, ((ts - last) / 1000) || 0.016); last = ts;
    if (started && !paused && !menuOpen) step(dt);
    else { updatePlayerMesh(dt); updateCamera(0.016); afterCamera(); updateHud(); engineUpdate(false); }
    drawMap();
    if (post) {
      try {
        const u = post.u, inCar = P.mode === 'car' && P.car;
        u.uTime.value = now; u.uExposure.value = renderer.toneMappingExposure; u.uWet.value = wet;
        u.uBlur.value = inCar ? clamp((Math.abs(P.car.speed) - 22) / 22, 0, 1) : 0;
        u.uBloom.value = 0.3 + 0.05 * nightK; u.uHurt.value = P.hurtT > 0 ? clamp(P.hurtT * 4, 0, 1) : 0;
        post.render();
      } catch (e) { console.warn('[GTA] post-traitement désactivé', e); disablePost(); renderer.render(scene, camera); }
    } else renderer.render(scene, camera);
  }

  // ============================================================
  //  NETTOYAGE (appelé par stopAllGames)
  // ============================================================
  window._gtaCleanup = function () {
    if (!running) return;
    running = false;
    try { cancelAnimationFrame(loopId); } catch (e) {}
    saveGame();
    try { if (typeof updateHighScore === 'function') updateHighScore('gta', earned); } catch (e) {}
    window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('mouseenter', onMouseEnter); window.removeEventListener('mousemove', onMouseMove); canvas.removeEventListener('mouseleave', onMouseLeave);
    window.removeEventListener('mousedown', onMouseDown); window.removeEventListener('mouseup', onMouseUp);
    document.removeEventListener('fullscreenchange', onFullscreen); document.removeEventListener('pointerlockchange', onLockChange);
    try { document.exitPointerLock(); } catch (e) {}
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    try { if (eng) { eng.g.gain.value = 0; eng.o.stop(); eng = null; } } catch (e) {}
    try { if (scanEl) scanEl.style.display = scanPrev; } catch (e) {}
    try { if (photoHumanStatusTimer) clearTimeout(photoHumanStatusTimer); if (photoHumanStatus && photoHumanStatus.parentNode) photoHumanStatus.parentNode.removeChild(photoHumanStatus); } catch (e) {}
    try {
      const disposedGeometry = new Set(), disposedMaterials = new Set(), disposedTextures = new Set(), disposedSkeletons = new Set();
      for (const model of photoHumanTemplates) model.traverse(o => {
        if (!o.isMesh) return;
        if (o.geometry && !disposedGeometry.has(o.geometry)) { disposedGeometry.add(o.geometry); o.geometry.dispose(); }
        if (o.isSkinnedMesh && o.skeleton && !disposedSkeletons.has(o.skeleton)) { disposedSkeletons.add(o.skeleton); o.skeleton.dispose(); }
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const material of mats) if (material && !disposedMaterials.has(material)) {
          disposedMaterials.add(material);
          for (const key of Object.keys(material)) {
            const value = material[key];
            if (value && value.isTexture && !disposedTextures.has(value)) { disposedTextures.add(value); value.dispose(); }
          }
          material.dispose();
        }
      });
      photoHumanTemplates = [];
    } catch (e) {}
    try { if (hud && hud.parentNode) hud.parentNode.removeChild(hud); if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl); } catch (e) {}
    try { for (const d of disposables) if (d && d.dispose) d.dispose(); } catch (e) {}
    try { disposeDetail(); } catch (e) {}
    try { if (post) post.dispose(); } catch (e) {}
    try { if (rainSnd) { rainSnd.g.gain.value = 0; rainSnd.src.stop(); rainSnd = null; } } catch (e) {}
    try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) {}
    const fresh = document.createElement('canvas');
    fresh.id = 'game-canvas'; fresh.width = 600; fresh.height = 400;
    if (canvas.parentNode) canvas.parentNode.replaceChild(fresh, canvas);
    container.style.maxWidth = ''; container.style.width = ''; container.style.height = ''; container.style.border = ''; container.style.borderRadius = '';
    window._gtaCleanup = null;
  };

  // ---------- Lancement ----------
  // Les façades proches du point de départ sont détaillées dès la première image
  // au lieu d'attendre leur création progressive pendant plusieurs secondes.
  prebuildSpawnFacades();
  post = initPost();
  if (post) { const v = hud.querySelector('.g-vig'); if (v) v.style.display = 'none'; }
  setTimeout(() => toast('Ta voiture de sport est garée juste à côté — E pour monter', '#7fe8ff'), 400);
  loopId = requestAnimationFrame(frame);
  try { currentGameLoop = loopId; } catch (e) {}
  // Chargement non bloquant : le monde et le jeu démarrent tout de suite,
  // les GLB remplacent progressivement les modèles de secours s'ils répondent.
  loadExternalWorldModels();
}