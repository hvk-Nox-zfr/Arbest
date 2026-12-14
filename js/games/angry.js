/* ============================================================
   ANGRY HERO — Moteur Pro (Images Séparées, Animations, FX)
   ============================================================ */

window.startAngryGame = async function () {
  // 1. Chargement de Matter.js
  if (typeof Matter === 'undefined') {
    await new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.19.0/matter.min.js';
      script.onload = resolve;
      document.head.appendChild(script);
    });
  }

  const { Engine, World, Bodies, Body, Events, Composite } = Matter;
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const worldWidth = 1500;
  const floorY = height - 40;

  // 2. Gestionnaire d'Assets Pro (Images individuelles)
  const assets = { bg: null, cannon: null, bomb: null, pig: null };
  let loadedCount = 0;

  function loadImg(name, src) {
    const img = new Image();
    img.src = src;
    img.onload = () => { assets[name] = img; loadedCount++; };
    img.onerror = () => { console.warn('Image manquante:', src); };
  }
  
  loadImg('bg', 'images/angry/bg.png');
  loadImg('cannon', 'images/angry/cannon.png');
  loadImg('bomb', 'images/angry/bomb.png');
  loadImg('pig', 'images/angry/pig.png');

  // 3. Moteur Physique
  const engine = Engine.create();
  const world = engine.world;
  engine.gravity.y = 1.2; // Gravité équilibrée

  const cannonX = 100;
  const cannonY = floorY - 30;
  let aimAngle = -Math.PI / 6;
  let aimPower = 15;
  let gameState = 'IDLE'; // IDLE, AIMING, FIRING, TRANSITION
  let currentLevel = 0;
  let bombsLeft = 3;
  let activeBomb = null;
  let cameraX = 0;
  let targetCameraX = 0;
  let frame = 0;

  const pigs = [];
  const blocks = [];
  const particles = [];

  // 4. Conception des Niveaux
  const levels = [
    {
      bombs: 3,
      pigs: [{ x: 700, y: floorY - 20 }],
      blocks: [
        { x: 650, y: floorY - 40, w: 20, h: 80 },
        { x: 750, y: floorY - 40, w: 20, h: 80 },
        { x: 700, y: floorY - 90, w: 140, h: 20 }
      ]
    },
    {
      bombs: 4,
      pigs: [{ x: 800, y: floorY - 20 }, { x: 950, y: floorY - 20 }],
      blocks: [
        { x: 750, y: floorY - 40, w: 20, h: 80 }, { x: 850, y: floorY - 40, w: 20, h: 80 },
        { x: 800, y: floorY - 90, w: 140, h: 20 },
        { x: 900, y: floorY - 40, w: 20, h: 80 }, { x: 1000, y: floorY - 40, w: 20, h: 80 },
        { x: 950, y: floorY - 90, w: 140, h: 20 },
        { x: 875, y: floorY - 110, w: 280, h: 20 } // Grand toit
      ]
    }
  ];

  function buildLevel(idx) {
    if (idx >= levels.length) {
      alert("🏆 VICTOIRE TOTALE !");
      return;
    }
    World.clear(world);
    Engine.clear(engine);
    pigs.length = 0;
    blocks.length = 0;
    particles.length = 0;
    activeBomb = null;

    // Sol
    World.add(world, Bodies.rectangle(worldWidth / 2, floorY + 50, worldWidth, 100, { isStatic: true, friction: 1 }));

    const data = levels[idx];
    bombsLeft = data.bombs;

    data.blocks.forEach(b => {
      const block = Bodies.rectangle(b.x, b.y, b.w, b.h, { density: 0.02, friction: 0.5, restitution: 0.1, label: 'block' });
      block.w = b.w; block.h = b.h; block.hp = 100;
      blocks.push(block);
      World.add(world, block);
    });

    data.pigs.forEach(p => {
      const pig = Bodies.circle(p.x, p.y, 22, { density: 0.01, restitution: 0.4, label: 'pig' });
      pig.hp = 50;
      pigs.push(pig);
      World.add(world, pig);
    });

    gameState = 'IDLE';
    cameraX = 0;
  }

  // 5. Système de Particules (Explosions)
  function createParticles(x, y, color, isSmoke = false) {
    for (let i = 0; i < 15; i++) {
      particles.push({
        x: x, y: y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8 - 2,
        life: 1.0,
        color: color,
        size: Math.random() * 6 + 4,
        isSmoke: isSmoke
      });
    }
  }

  // 6. Gestion des Collisions (Dégâts)
  Events.on(engine, 'collisionStart', (e) => {
    e.pairs.forEach(pair => {
      const impact = Math.max(pair.bodyA.speed || 0, pair.bodyB.speed || 0);
      if (impact < 2) return;
      
      const dmg = impact * 5;
      [pair.bodyA, pair.bodyB].forEach(body => {
        if (body.label === 'block' || body.label === 'pig') {
          body.hp -= dmg;
          if (body.hp <= 0 && !body.isDead) {
            body.isDead = true;
            createParticles(body.position.x, body.position.y, body.label === 'pig' ? '#FF69B4' : '#8B4513');
            World.remove(world, body);
          }
        }
      });
    });
  });

  // 7. Contrôles à la souris
  function getMousePos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width) + cameraX,
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  canvas.addEventListener('mousedown', (e) => {
    if (gameState !== 'IDLE' || bombsLeft <= 0) return;
    const pos = getMousePos(e);
    if (Math.hypot(pos.x - cannonX, pos.y - cannonY) < 100) gameState = 'AIMING';
  });

  window.addEventListener('mousemove', (e) => {
    if (gameState !== 'AIMING') return;
    const pos = getMousePos(e);
    const dx = pos.x - cannonX;
    const dy = pos.y - cannonY;
    aimAngle = Math.max(-Math.PI * 0.45, Math.min(0.1, Math.atan2(dy, dx)));
    aimPower = Math.max(8, Math.min(Math.hypot(dx, dy) * 0.12, 28));
  });

  window.addEventListener('mouseup', () => {
    if (gameState !== 'AIMING') return;
    gameState = 'FIRING';
    bombsLeft--;
    createParticles(cannonX + Math.cos(aimAngle) * 50, cannonY + Math.sin(aimAngle) * 50, '#555', true);

    activeBomb = Bodies.circle(cannonX + Math.cos(aimAngle)*50, cannonY + Math.sin(aimAngle)*50, 16, { 
      restitution: 0.5, density: 0.06, friction: 0.4, label: 'bomb' 
    });
    Body.setVelocity(activeBomb, { x: Math.cos(aimAngle) * aimPower, y: Math.sin(aimAngle) * aimPower });
    World.add(world, activeBomb);
  });

  // 8. Boucle de Rendu Pro
  function render() {
    frame++;
    Engine.update(engine, 1000 / 60);

    // Suivi de caméra fluide
    if (gameState === 'FIRING' && activeBomb) {
      targetCameraX = activeBomb.position.x - 200;
      if (activeBomb.speed < 0.5 || activeBomb.position.y > height + 50) {
        if (!activeBomb.stoppedTime) activeBomb.stoppedTime = frame;
        if (frame - activeBomb.stoppedTime > 60) {
          World.remove(world, activeBomb);
          activeBomb = null;
          gameState = 'TRANSITION';
          targetCameraX = 0;
          setTimeout(() => {
            if (pigs.filter(p => !p.isDead).length === 0) { currentLevel++; buildLevel(currentLevel); }
            else if (bombsLeft === 0) buildLevel(currentLevel); // Reset si perdu
            else gameState = 'IDLE';
          }, 1000);
        }
      }
    }
    cameraX += (targetCameraX - cameraX) * 0.1;
    cameraX = Math.max(0, Math.min(cameraX, worldWidth - width));

    // Nettoyage des morts
    for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].isDead) blocks.splice(i, 1);
    for (let i = pigs.length - 1; i >= 0; i--) if (pigs[i].isDead) pigs.splice(i, 1);

    // --- DESSIN ---
    ctx.clearRect(0, 0, width, height);

    // Décor en parallaxe
    if (assets.bg) {
      const px = -(cameraX * 0.3) % width;
      ctx.drawImage(assets.bg, px, 0, width, height);
      ctx.drawImage(assets.bg, px + width, 0, width, height);
    } else {
      ctx.fillStyle = '#87CEEB'; ctx.fillRect(0, 0, width, height);
    }

    ctx.save();
    ctx.translate(-cameraX, 0);

    // Trajectoire
    if (gameState === 'AIMING') {
      let sx = cannonX + Math.cos(aimAngle)*50, sy = cannonY + Math.sin(aimAngle)*50;
      let vx = Math.cos(aimAngle)*aimPower, vy = Math.sin(aimAngle)*aimPower;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      for (let i = 0; i < 30; i++) {
        vy += engine.gravity.y; sx += vx; sy += vy;
        if (sy > floorY) break;
        if (i % 2 === 0) { ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI*2); ctx.fill(); }
      }
    }

    // Le Canon (Incline légèrement selon la visée)
    ctx.save();
    ctx.translate(cannonX, cannonY);
    ctx.rotate(gameState === 'AIMING' || gameState === 'FIRING' ? aimAngle * 0.5 : -0.1);
    if (assets.cannon) ctx.drawImage(assets.cannon, -40, -40, 90, 80);
    else { ctx.fillStyle = '#333'; ctx.fillRect(-20, -20, 60, 30); }
    ctx.restore();

    // Les Blocs (Dessinés avec un beau dégradé façon bois texturé)
    blocks.forEach(b => {
      ctx.save();
      ctx.translate(b.position.x, b.position.y);
      ctx.rotate(b.angle);
      const grad = ctx.createLinearGradient(-b.w/2, -b.h/2, b.w/2, b.h/2);
      grad.addColorStop(0, '#D2691E'); grad.addColorStop(1, '#8B4513');
      ctx.fillStyle = grad;
      ctx.fillRect(-b.w/2, -b.h/2, b.w, b.h);
      ctx.strokeStyle = '#5C2E0B'; ctx.lineWidth = 2;
      ctx.strokeRect(-b.w/2, -b.h/2, b.w, b.h);
      if (b.hp < 50) { ctx.beginPath(); ctx.moveTo(-b.w/3, -b.h/3); ctx.lineTo(b.w/4, 0); ctx.stroke(); }
      ctx.restore();
    });

    // Les Cochons (Animation de respiration)
    pigs.forEach((p, idx) => {
      ctx.save();
      ctx.translate(p.position.x, p.position.y);
      ctx.rotate(p.angle);
      const breathe = 1 + Math.sin(frame * 0.1 + idx) * 0.05;
      ctx.scale(breathe, 1 / breathe); // Squash & Stretch
      if (assets.pig) ctx.drawImage(assets.pig, -28, -28, 56, 56);
      else { ctx.fillStyle = 'pink'; ctx.beginPath(); ctx.arc(0,0,22,0,Math.PI*2); ctx.fill(); }
      ctx.restore();
    });

    // La Bombe
    if (activeBomb) {
      ctx.save();
      ctx.translate(activeBomb.position.x, activeBomb.position.y);
      // La bombe regarde dans la direction où elle vole
      const flightAngle = Math.atan2(activeBomb.velocity.y, activeBomb.velocity.x);
      ctx.rotate(flightAngle);
      if (assets.bomb) ctx.drawImage(assets.bomb, -24, -24, 48, 48);
      else { ctx.fillStyle = 'black'; ctx.beginPath(); ctx.arc(0,0,16,0,Math.PI*2); ctx.fill(); }
      ctx.restore();
    }

    // Munitions restantes
    for (let i = 0; i < bombsLeft; i++) {
      if (assets.bomb) ctx.drawImage(assets.bomb, cannonX - 60 - i*30, floorY - 15, 30, 30);
    }

    // Particules
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.2; p.life -= 0.03;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      if (p.isSmoke) { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI*2); ctx.fill(); }
      else ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.globalAlpha = 1.0;
    }

    ctx.restore();

    // UI
    ctx.fillStyle = 'white';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`NIVEAU ${currentLevel + 1}`, 20, 40);

    window.requestAnimationFrame(render);
  }

  buildLevel(currentLevel);
  render();

  window._angryCleanup = function () {
    Engine.clear(engine);
    World.clear(world);
  };
};