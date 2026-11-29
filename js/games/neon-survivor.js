
function startNeonSurvivorGame() {
  const oldCleanup = window._neonSurvivorCleanup;
  if (oldCleanup) oldCleanup();

  const originalCanvas = document.getElementById("game-canvas");
  if (!originalCanvas) {
    console.error("NEON SURVIVOR : #game-canvas introuvable");
    return;
  }

  const oldParent = originalCanvas.parentNode;
  const oldNext = originalCanvas.nextSibling;
  const host = oldParent;
  const root = document.createElement("div");
  root.id = "neon-survivor";
  root.innerHTML = `
    <div class="ns-top">
      <div class="ns-brand">
        <span class="ns-logo">✦</span>
        <div><b>NEON SURVIVOR</b><small>ARCADE SURVIVAL</small></div>
      </div>
      <div class="ns-stats">
        <div><small>SCORE</small><b id="ns-score">0</b></div>
        <div><small>VAGUE</small><b id="ns-wave">1</b></div>
        <div><small>RECORD</small><b id="ns-best">0</b></div>
      </div>
      <button class="ns-pause" id="ns-pause">Ⅱ</button>
    </div>

    <div class="ns-arena">
      <canvas id="ns-canvas" width="900" height="560"></canvas>
      <div class="ns-overlay" id="ns-overlay">
        <div class="ns-panel">
          <div class="ns-emblem">✦</div>
          <div class="ns-kicker">MISSION CRITIQUE</div>
          <h1 id="ns-title">NEON<br><span>SURVIVOR</span></h1>
          <p id="ns-description">Survis aux vagues. Deviens une légende.</p>
          <div class="ns-features">
            <span>✧ VAGUES INFINIES</span>
            <span>✧ AMÉLIORATIONS</span>
            <span>✧ BOSS</span>
          </div>
          <button class="ns-main-btn" id="ns-start">JOUER <span>→</span></button>
          <small class="ns-hint" id="ns-hint">ZQSD / FLÈCHES POUR BOUGER</small>
        </div>
      </div>
      <div class="ns-toast" id="ns-toast"></div>
      <div class="ns-wave-banner" id="ns-wave-banner"></div>
    </div>

    <div class="ns-bottom">
      <div class="ns-health">
        <span>ÉNERGIE</span>
        <div class="ns-health-track"><div id="ns-health-fill"></div></div>
        <b id="ns-health-text">100 / 100</b>
      </div>
      <div class="ns-xp">
        <span>EXPÉRIENCE</span>
        <div class="ns-xp-track"><div id="ns-xp-fill"></div></div>
        <b id="ns-level">NIVEAU 1</b>
      </div>
      <div class="ns-controls">ESPACE : DASH <span>•</span> SOURIS : VISER</div>
    </div>
    <div class="ns-mobile">
      <div class="ns-joystick" id="ns-joystick"><div></div></div>
      <button id="ns-dash">⚡</button>
    </div>
  `;

  const style = document.createElement("style");
  style.id = "ns-style";
  style.textContent = `
    #neon-survivor {
      --cyan:#42e9ff;
      --purple:#a16aff;
      --pink:#ff4d9d;
      --bg:#080b19;
      width:100%;max-width:1050px;margin:0 auto;
      padding:14px;box-sizing:border-box;
      color:#f4f5ff;font-family:Arial,sans-serif;
      background:linear-gradient(145deg,#10162b,#080b18);
      border:1px solid #283552;border-radius:19px;
      box-shadow:0 15px 55px #0007;
      position:relative;overflow:hidden;
    }
    #neon-survivor *{box-sizing:border-box}
    #neon-survivor button{font:inherit;cursor:pointer}
    .ns-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
    .ns-brand{display:flex;align-items:center;gap:10px}
    .ns-logo{font-size:32px;color:var(--cyan);text-shadow:0 0 20px var(--cyan)}
    .ns-brand b{display:block;font-size:15px;letter-spacing:2px}
    .ns-brand small{font-size:9px;color:#8290b3;letter-spacing:2px}
    .ns-stats{display:flex;gap:22px}
    .ns-stats div{text-align:center}
    .ns-stats small{display:block;font-size:9px;letter-spacing:1px;color:#8390ae}
    .ns-stats b{font-size:17px;color:white}
    .ns-pause{width:36px;height:36px;border-radius:9px;border:1px solid #344563;background:#172039;color:white}
    .ns-arena{position:relative;width:100%;aspect-ratio:900/560;overflow:hidden;border-radius:12px;background:#080c1c;border:1px solid #283858}
    #ns-canvas{width:100%;height:100%;display:block}
    .ns-overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#070b19d9;backdrop-filter:blur(5px);z-index:3}
    .ns-panel{text-align:center;padding:20px;max-width:430px;width:100%}
    .ns-emblem{font-size:34px;color:var(--cyan);text-shadow:0 0 30px var(--cyan);margin-bottom:7px}
    .ns-kicker{font-size:10px;letter-spacing:5px;color:var(--pink);font-weight:bold}
    .ns-panel h1{font-size:clamp(34px,7vw,64px);line-height:.92;letter-spacing:4px;margin:13px 0}
    .ns-panel h1 span{color:var(--cyan);text-shadow:0 0 25px #42e9ff66}
    .ns-panel p{font-size:13px;color:#aab5d2;margin:15px 0 20px}
    .ns-features{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;font-size:9px;color:#8f9cbd;margin-bottom:23px}
    .ns-main-btn{padding:14px 38px;border:0;border-radius:8px;background:linear-gradient(100deg,#42dff4,#8b71ff);color:#071020;font-weight:900;letter-spacing:2px;box-shadow:0 0 28px #42e9ff44;transition:.2s}
    .ns-main-btn:hover{transform:translateY(-3px);box-shadow:0 0 38px #42e9ff88}
    .ns-main-btn span{margin-left:15px}
    .ns-hint{display:block;margin-top:17px;color:#7483a7;font-size:9px;letter-spacing:1px}
    .ns-bottom{display:flex;align-items:center;gap:20px;margin-top:13px;flex-wrap:wrap}
    .ns-health,.ns-xp{display:grid;grid-template-columns:auto minmax(65px,130px) auto;align-items:center;gap:8px;font-size:9px;color:#9ba8c6}
    .ns-health b,.ns-xp b{font-size:9px;color:white}
    .ns-health-track,.ns-xp-track{height:7px;background:#202a43;border-radius:9px;overflow:hidden}
    #ns-health-fill{height:100%;width:100%;background:linear-gradient(90deg,#ff497e,#ff8e78);transition:width .2s}
    #ns-xp-fill{height:100%;width:0;background:linear-gradient(90deg,#42e9ff,#a16aff)}
    .ns-controls{margin-left:auto;font-size:9px;color:#8592b0}
    .ns-controls span{color:var(--cyan);padding:0 5px}
    .ns-toast{position:absolute;top:14px;left:50%;transform:translateX(-50%);background:#111b32dd;padding:9px 16px;border:1px solid #42e9ff66;border-radius:20px;color:var(--cyan);font-size:12px;opacity:0;transition:.2s;pointer-events:none;z-index:2;white-space:nowrap}
    .ns-toast.show{opacity:1}
    .ns-wave-banner{position:absolute;top:40%;left:0;right:0;text-align:center;font-weight:900;font-size:30px;letter-spacing:5px;color:white;text-shadow:0 0 20px var(--cyan);opacity:0;pointer-events:none}
    .ns-mobile{display:none;justify-content:space-between;align-items:center;padding:10px 8px 0}
    .ns-joystick{width:75px;height:75px;border-radius:50%;border:2px solid #42e9ff55;background:#42e9ff12;display:grid;place-items:center;touch-action:none}
    .ns-joystick div{width:29px;height:29px;border-radius:50%;background:#42e9ff66;border:1px solid var(--cyan)}
    #ns-dash{width:65px;height:65px;border-radius:50%;border:1px solid #a16aff;background:#a16aff22;color:white;font-size:25px;touch-action:none}
    @media(max-width:600px){
      #neon-survivor{padding:8px;border-radius:12px}
      .ns-stats{gap:10px}.ns-stats b{font-size:14px}
      .ns-brand b{font-size:12px}
      .ns-bottom{gap:9px}
      .ns-health,.ns-xp{grid-template-columns:auto minmax(45px,1fr) auto;flex:1}
      .ns-controls{width:100%;text-align:center}
      .ns-mobile{display:flex}
      .ns-features{gap:7px}
    }
  `;

  host.insertBefore(root, originalCanvas);
  root.appendChild(originalCanvas);
  root.appendChild(style);
  const arena = root.querySelector(".ns-arena");
  const canvas = root.querySelector("#ns-canvas");
  const ctx = canvas.getContext("2d");
  const $ = id => root.querySelector("#" + id);

  originalCanvas.style.display = "none";

  let raf = 0, running = false, paused = false;
  let last = 0, elapsed = 0, spawnTimer = 0;
  let score = 0, wave = 1, health = 100, maxHealth = 100;
  let xp = 0, level = 1, nextXp = 100;
  let kills = 0, dashCooldown = 0, dashTime = 0;
  let damageBoost = 0, speedBoost = 0, fireBoost = 0;
  let enemies = [], bullets = [], particles = [], gems = [], stars = [];
  let keys = {};
  let player = {x:450,y:280,vx:0,vy:0,r:13,angle:0,invincible:0};
  let pointer = {x:650,y:280,active:false};
  let joystick = {x:0,y:0};
  let touchOrigin = null;
  let best = Number(localStorage.getItem("neonSurvivorBest") || 0);
  let selectedUpgrade = false;

  $("ns-best").textContent = best;
  for(let i=0;i<100;i++) stars.push({
    x:Math.random()*900,y:Math.random()*560,
    size:Math.random()*1.8+.3,alpha:Math.random()*.5+.1
  });

  function text(id,value){$(id).textContent=value}
  function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
  function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
  function rand(a,b){return a+Math.random()*(b-a)}

  function toast(message){
    text("ns-toast",message);
    $("ns-toast").classList.add("show");
    clearTimeout(toast.timer);
    toast.timer=setTimeout(()=>$("ns-toast").classList.remove("show"),1700);
  }

  function banner(message){
    text("ns-wave-banner",message);
    $("ns-wave-banner").style.opacity=1;
    $("ns-wave-banner").style.transition="none";
    setTimeout(()=>{
      $("ns-wave-banner").style.transition="opacity .6s";
      $("ns-wave-banner").style.opacity=0;
    },1000);
  }

  function updateHUD(){
    text("ns-score",score.toLocaleString("fr-FR"));
    text("ns-wave",wave);
    text("ns-best",Math.max(best,score).toLocaleString("fr-FR"));
    $("ns-health-fill").style.width=(health/maxHealth*100)+"%";
    text("ns-health-text",Math.ceil(health)+" / "+maxHealth);
    $("ns-xp-fill").style.width=(xp/nextXp*100)+"%";
    text("ns-level","NIVEAU "+level);
  }

  function start(){
    score=0;wave=1;health=100;maxHealth=100;
    xp=0;level=1;nextXp=100;kills=0;
    damageBoost=0;speedBoost=0;fireBoost=0;
    enemies=[];bullets=[];particles=[];gems=[];
    elapsed=0;spawnTimer=0;dashCooldown=0;
    player={x:450,y:280,vx:0,vy:0,r:13,angle:0,invincible:1};
    running=true;paused=false;selectedUpgrade=false;
    $("ns-overlay").style.display="none";
    $("ns-pause").textContent="Ⅱ";
    updateHUD();
    banner("VAGUE 1");
    last=performance.now();
    cancelAnimationFrame(raf);
    raf=requestAnimationFrame(loop);
  }

  function endGame(){
    running=false;
    cancelAnimationFrame(raf);
    if(score>best){
      best=score;
      localStorage.setItem("neonSurvivorBest",best);
    }
    $("ns-overlay").style.display="flex";
    text("ns-title","MISSION<br><span>TERMINÉE</span>");
    $("ns-title").innerHTML="MISSION<br><span>TERMINÉE</span>";
    text("ns-description",`Score : ${score.toLocaleString("fr-FR")} • ${kills} ennemis éliminés`);
    $("ns-hint").textContent="RECORD : "+best.toLocaleString("fr-FR");
    text("ns-start","REJOUER →");
    $("ns-start").innerHTML='REJOUER <span>↻</span>';
  }

  function togglePause(){
    if(!running)return;
    paused=!paused;
    $("ns-pause").textContent=paused?"▶":"Ⅱ";
    if(paused){
      $("ns-overlay").style.display="flex";
      $("ns-title").innerHTML="JEU<br><span>EN PAUSE</span>";
      text("ns-description","Prends ton temps. La bataille t'attend.");
      $("ns-start").textContent="REPRENDRE";
      $("ns-hint").textContent="ÉCHAP POUR REPRENDRE";
      cancelAnimationFrame(raf);
    }else{
      $("ns-overlay").style.display="none";
      last=performance.now();
      raf=requestAnimationFrame(loop);
    }
  }

  function burst(x,y,color,count=10){
    for(let i=0;i<count;i++){
      let a=rand(0,Math.PI*2),s=rand(35,190);
      particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,
        life:rand(.25,.65),max:.65,size:rand(2,5),color});
    }
  }

  function spawnEnemy(){
    const side=Math.floor(Math.random()*4);
    let x=side===0?rand(0,900):side===1?900:rand(0,900);
    let y=side===2?rand(0,560):side===3?560:side===0?0:rand(0,560);
    let boss=wave%5===0&&kills>0&&Math.random()<.22;
    let type=Math.random();
    let e={
      x,y,r:boss?27:type<.2?17:12,
      hp:boss?16+wave*2:type<.2?4:2,
      maxHp:boss?16+wave*2:type<.2?4:2,
      speed:boss?45: type<.2?40:rand(65,90)+wave*2,
      damage:boss?22: type<.2?16:10,
      color:boss?"#ffb13b":type<.2?"#ff4d9d":"#a16aff",
      boss
    };
    enemies.push(e);
    if(boss)banner("⚠ BOSS DÉTECTÉ");
  }

  function shoot(){
    if(!running||paused)return;
    let target=null,dist=Infinity;
    for(const e of enemies){
      const d=distance(player,e);
      if(d<dist){dist=d;target=e}
    }
    if(!target)return;
    let a=Math.atan2(target.y-player.y,target.x-player.x);
    player.angle=a;
    let s=540;
    bullets.push({
      x:player.x+Math.cos(a)*17,y:player.y+Math.sin(a)*17,
      vx:Math.cos(a)*s,vy:Math.sin(a)*s,
      life:1.1,damage:1+damageBoost,color:"#42e9ff"
    });
  }

  let fireTimer=0;
  function update(dt){
    elapsed+=dt;
    spawnTimer-=dt;
    dashCooldown=Math.max(0,dashCooldown-dt);
    dashTime=Math.max(0,dashTime-dt);
    player.invincible=Math.max(0,player.invincible-dt);

    let ix=(keys.ArrowRight||keys.d?1:0)-(keys.ArrowLeft||keys.q?1:0)+joystick.x;
    let iy=(keys.ArrowDown||keys.s?1:0)-(keys.ArrowUp||keys.z?1:0)+joystick.y;
    const len=Math.hypot(ix,iy);
    if(len>1){ix/=len;iy/=len}

    const speed=220+speedBoost*28;
    player.vx+=(ix*speed-player.vx)*Math.min(1,dt*12);
    player.vy+=(iy*speed-player.vy)*Math.min(1,dt*12);
    player.x=clamp(player.x+player.vx*dt,player.r,900-player.r);
    player.y=clamp(player.y+player.vy*dt,player.r,560-player.r);

    if(dashTime>0){
      player.x=clamp(player.x+player.vx*dt*2,player.r,900-player.r);
      player.y=clamp(player.y+player.vy*dt*2,player.r,560-player.r);
      particles.push({x:player.x,y:player.y,vx:rand(-15,15),vy:rand(-15,15),life:.2,max:.2,size:8,color:"#42e9ff"});
    }

    fireTimer-=dt;
    if(fireTimer<=0){
      shoot();
      fireTimer=Math.max(.12,.32-fireBoost*.045);
    }

    const spawnRate=Math.max(.23,1.3-wave*.055);
    if(spawnTimer<=0){
      spawnEnemy();
      spawnTimer=spawnRate;
    }

    if(elapsed>25&&wave<Math.floor(elapsed/25)+1){
      wave=Math.floor(elapsed/25)+1;
      banner("VAGUE "+wave);
      toast("DIFFICULTÉ AUGMENTÉE");
    }

    for(let i=enemies.length-1;i>=0;i--){
      let e=enemies[i];
      let a=Math.atan2(player.y-e.y,player.x-e.x);
      e.x+=Math.cos(a)*e.speed*dt;
      e.y+=Math.sin(a)*e.speed*dt;

      if(distance(e,player)<e.r+player.r){
        if(player.invincible<=0){
          health-=e.damage;
          player.invincible=.7;
          burst(player.x,player.y,"#ff4d9d",12);
          if(health<=0){health=0;updateHUD();endGame();return}
        }
      }
      for(let j=bullets.length-1;j>=0;j--){
        let b=bullets[j];
        if(Math.hypot(e.x-b.x,e.y-b.y)<e.r+4){
          e.hp-=b.damage;
          bullets.splice(j,1);
          burst(b.x,b.y,e.color,3);
          if(e.hp<=0){
            score+=e.boss?500: e.maxHp>2?100:50;
            kills++;
            gems.push({x:e.x,y:e.y,r:7,life:12});
            burst(e.x,e.y,e.color,e.boss?28:12);
            enemies.splice(i,1);
            if(e.boss)toast("BOSS ÉLIMINÉ +500");
            if(kills%12===0)health=Math.min(maxHealth,health+10);
          }
          break;
        }
      }
    }

    for(let i=bullets.length-1;i>=0;i--){
      let b=bullets[i];b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;
      if(b.life<=0||b.x<0||b.x>900||b.y<0||b.y>560)bullets.splice(i,1);
    }

    for(let i=gems.length-1;i>=0;i--){
      let g=gems[i];g.life-=dt;
      if(distance(g,player)<g.r+player.r+9){
        gems.splice(i,1);
        xp+=25;score+=10;
        burst(g.x,g.y,"#42e9ff",8);
        while(xp>=nextXp){
          xp-=nextXp;level++;nextXp=Math.floor(nextXp*1.35);
          showUpgrade();
          break;
        }
      }else if(g.life<=0)gems.splice(i,1);
    }

    for(let i=particles.length-1;i>=0;i--){
      let p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;
      p.life-=dt;p.vx*=.97;p.vy*=.97;
      if(p.life<=0)particles.splice(i,1);
    }
    updateHUD();
  }

  function showUpgrade(){
    running=false;selectedUpgrade=false;
    const choices=[
      {name:"⚡ PROPULSEUR",desc:"Vitesse de déplacement +",apply:()=>speedBoost++},
      {name:"✦ CANON RENFORCÉ",desc:"Dégâts des tirs +",apply:()=>damageBoost++},
      {name:"◈ CADENCE RAPIDE",desc:"Tirs plus fréquents",apply:()=>fireBoost++},
      {name:"♥ RÉPARATION",desc:"Récupère 35 points de vie",apply:()=>health=Math.min(maxHealth,health+35)},
      {name:"⬡ ARMURE",desc:"Augmente la vie maximale",apply:()=>{maxHealth+=20;health+=20}}
    ].sort(()=>Math.random()-.5).slice(0,3);

    $("ns-overlay").style.display="flex";
    $("ns-title").innerHTML="CHOISIS TON<br><span>AMÉLIORATION</span>";
    text("ns-description","NIVEAU "+level+" • Sélectionne un bonus");
    const panel=$("ns-overlay").querySelector(".ns-panel");
    panel.querySelectorAll(".ns-upgrade").forEach(e=>e.remove());
    $("ns-start").style.display="none";
    $("ns-hint").style.display="none";
    for(const c of choices){
      let b=document.createElement("button");
      b.className="ns-upgrade";
      b.innerHTML=`<b>${c.name}</b><small>${c.desc}</small>`;
      b.onclick=()=>{
        if(selectedUpgrade)return;
        selectedUpgrade=true;c.apply();
        panel.querySelectorAll(".ns-upgrade").forEach(e=>e.remove());
        $("ns-start").style.display="";
        $("ns-hint").style.display="";
        $("ns-overlay").style.display="none";
        running=true;last=performance.now();
        toast("AMÉLIORATION ACTIVÉE");
        raf=requestAnimationFrame(loop);
        updateHUD();
      };
      panel.insertBefore(b,$("ns-start"));
    }
    banner("NIVEAU "+level);
  }

  const upgradeStyle=document.createElement("style");
  upgradeStyle.textContent=`
    #neon-survivor .ns-upgrade{
      display:block;width:100%;margin:8px 0;padding:12px;
      text-align:left;border:1px solid #42e9ff66;
      background:#18233d;color:white;border-radius:9px;
      transition:.2s
    }
    #neon-survivor .ns-upgrade:hover{background:#25385d;transform:translateX(4px)}
    #neon-survivor .ns-upgrade b{display:block;color:#42e9ff;font-size:12px}
    #neon-survivor .ns-upgrade small{display:block;color:#aab5d2;margin-top:5px}
  `;
  root.appendChild(upgradeStyle);

  function draw(){
    ctx.clearRect(0,0,900,560);
    ctx.fillStyle="#080c1c";ctx.fillRect(0,0,900,560);

    ctx.strokeStyle="#182644";ctx.lineWidth=1;
    for(let x=0;x<=900;x+=45){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,560);ctx.stroke()}
    for(let y=0;y<=560;y+=45){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(900,y);ctx.stroke()}

    for(const s of stars){
      ctx.globalAlpha=s.alpha;
      ctx.fillStyle="#8beaff";ctx.fillRect(s.x,s.y,s.size,s.size);
    }
    ctx.globalAlpha=1;

    for(const g of gems){
      ctx.save();ctx.translate(g.x,g.y);ctx.rotate(elapsed*2);
      ctx.shadowBlur=15;ctx.shadowColor="#42e9ff";
      ctx.fillStyle="#42e9ff";ctx.beginPath();
      ctx.moveTo(0,-8);ctx.lineTo(7,0);ctx.lineTo(0,8);ctx.lineTo(-7,0);
      ctx.closePath();ctx.fill();ctx.restore();
    }

    for(const b of bullets){
      ctx.shadowBlur=15;ctx.shadowColor=b.color;ctx.fillStyle=b.color;
      ctx.beginPath();ctx.arc(b.x,b.y,4,0,Math.PI*2);ctx.fill();
    }
    ctx.shadowBlur=0;

    for(const e of enemies){
      ctx.save();ctx.translate(e.x,e.y);
      ctx.shadowBlur=18;ctx.shadowColor=e.color;
      ctx.fillStyle=e.color;
      ctx.beginPath();
      if(e.boss){
        for(let i=0;i<8;i++){
          let a=i*Math.PI/4;
          ctx.lineTo(Math.cos(a)*e.r,Math.sin(a)*e.r);
        }
      }else{
        ctx.arc(0,0,e.r,0,Math.PI*2);
      }
      ctx.closePath();ctx.fill();
      ctx.shadowBlur=0;
      ctx.fillStyle="#160e25";
      ctx.beginPath();ctx.arc(-4,-2,2.5,0,7);ctx.arc(4,-2,2.5,0,7);ctx.fill();
      if(e.maxHp>2){
        ctx.fillStyle="#182039";ctx.fillRect(-e.r,-e.r-9,e.r*2,4);
        ctx.fillStyle=e.color;ctx.fillRect(-e.r,-e.r-9,e.r*2*(e.hp/e.maxHp),4);
      }
      ctx.restore();
    }

    for(const p of particles){
      ctx.globalAlpha=Math.max(0,p.life/p.max);
      ctx.fillStyle=p.color;ctx.shadowBlur=10;ctx.shadowColor=p.color;
      ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;ctx.shadowBlur=0;

    ctx.save();ctx.translate(player.x,player.y);
    ctx.rotate(player.angle);
    if(player.invincible>0&&Math.floor(elapsed*15)%2===0)ctx.globalAlpha=.4;
    ctx.shadowBlur=25;ctx.shadowColor="#42e9ff";
    ctx.fillStyle="#42e9ff";
    ctx.beginPath();ctx.moveTo(20,0);ctx.lineTo(-12,-12);ctx.lineTo(-7,0);ctx.lineTo(-12,12);ctx.closePath();ctx.fill();
    ctx.shadowBlur=0;
    ctx.fillStyle="#e7fcff";ctx.beginPath();ctx.arc(0,0,4,0,Math.PI*2);ctx.fill();
    ctx.restore();

    if(dashCooldown>0){
      ctx.fillStyle="#42e9ff";ctx.globalAlpha=.5;
      ctx.fillRect(20,540,80*(1-dashCooldown/2),3);
      ctx.globalAlpha=1;
    }
  }

  function loop(now){
    if(!running||paused)return;
    let dt=Math.min((now-last)/1000,.035);
    last=now;
    update(dt);
    if(!running)return;
    draw();
    raf=requestAnimationFrame(loop);
  }

  function dash(){
    if(!running||paused||dashCooldown>0)return;
    let dx=(keys.ArrowRight||keys.d?1:0)-(keys.ArrowLeft||keys.q?1:0)+joystick.x;
    let dy=(keys.ArrowDown||keys.s?1:0)-(keys.ArrowUp||keys.z?1:0)+joystick.y;
    let l=Math.hypot(dx,dy);
    if(l===0){dx=Math.cos(player.angle);dy=Math.sin(player.angle);l=1}
    player.vx=dx/l*650;player.vy=dy/l*650;
    dashTime=.16;dashCooldown=2;
    player.invincible=.3;
    burst(player.x,player.y,"#42e9ff",15);
  }

  function keyDown(e){
    const k=e.key.toLowerCase();
    if(["arrowup","arrowdown","arrowleft","arrowright"," "].includes(k))e.preventDefault();
    keys[k]=true;
    if(k===" "&&!e.repeat)dash();
    if(k==="escape")togglePause();
  }
  function keyUp(e){keys[e.key.toLowerCase()]=false}

  function pointerMove(e){
    const r=canvas.getBoundingClientRect();
    pointer.x=(e.clientX-r.left)/r.width*900;
    pointer.y=(e.clientY-r.top)/r.height*560;
    pointer.active=true;
  }

  // Le tir automatique vise l'ennemi le plus proche.
  canvas.addEventListener("pointermove",pointerMove);
  window.addEventListener("keydown",keyDown);
  window.addEventListener("keyup",keyUp);
  $("ns-start").addEventListener("click",()=>{
    if(paused){togglePause();return}
    start();
  });
  $("ns-pause").addEventListener("click",togglePause);

  const joy=$("ns-joystick");
  joy.addEventListener("pointerdown",e=>{
    touchOrigin={x:e.clientX,y:e.clientY};
    joy.setPointerCapture(e.pointerId);
  });
  joy.addEventListener("pointermove",e=>{
    if(!touchOrigin)return;
    const dx=e.clientX-touchOrigin.x,dy=e.clientY-touchOrigin.y;
    const len=Math.hypot(dx,dy),max=28;
    const scale=len>max?max/len:1;
    joystick.x=dx*scale/max;
    joystick.y=dy*scale/max;
    joy.firstElementChild.style.transform=`translate(${joystick.x*17}px,${joystick.y*17}px)`;
  });
  function joyEnd(){
    touchOrigin=null;joystick.x=0;joystick.y=0;
    joy.firstElementChild.style.transform="";
  }
  joy.addEventListener("pointerup",joyEnd);
  joy.addEventListener("pointercancel",joyEnd);
  $("ns-dash").addEventListener("pointerdown",dash);

  draw();
  updateHUD();

  window._neonSurvivorCleanup=()=>{
    cancelAnimationFrame(raf);
    clearTimeout(toast.timer);
    window.removeEventListener("keydown",keyDown);
    window.removeEventListener("keyup",keyUp);
    canvas.removeEventListener("pointermove",pointerMove);
    if(root.contains(originalCanvas))root.removeChild(originalCanvas);
    if(oldNext&&oldNext.parentNode===oldParent)oldParent.insertBefore(originalCanvas,oldNext);
    else oldParent.appendChild(originalCanvas);
    originalCanvas.style.display="";
    root.remove();
    style.remove();
    upgradeStyle.remove();
    delete window._neonSurvivorCleanup;
  };
}
