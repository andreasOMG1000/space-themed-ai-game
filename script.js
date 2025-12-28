/* ============================================================
   RED GARGANTUA – REALISTIC COSMIC HORROR BOSS FIGHT
   PART 1 / 4
   Core engine, state, input, player, projectiles, base loop
============================================================ */

/* ------------------------------------------------------------
   CONFIG
------------------------------------------------------------ */
const CONFIG = {
  boss: {
    maxHp: 1,                 // normalized (0–1)
    radiusFactor: 0.28        // fraction of boss width used for hit radius
  },
  player: {
    moveSpeed: 0.8,           // horizontal speed in screen fractions per second
    moveResponsiveness: 8,    // how fast velocity follows input
    minX: 0.08,
    maxX: 0.92,
    baseDepth: 200,           // translateZ base
    gravityDrift: 0.03,       // small inward drift factor
  },
  projectiles: {
    speed: -0.9,              // upwards in screen-fraction per second
    maxAge: 4,                // seconds
    horizGravityCurve: 0.5,   // how strongly shots bend toward the boss
  },
  world: {
    gravityPullBase: 0.05,    // base radial pull (scaled by boss phase later)
  },
  ui: {
    centerMessageDuration: 2600
  }
};

/* ============================================================
   GLOBAL STATE
============================================================ */
const state = {
  // core
  running: false,
  lastTime: null,
  elapsed: 0,

  // boss
  bossHp: 1,
  phase: 1,                  // 1 or 2 (phase 2 unlocked later)
  gravityFactor: 1,          // boosted in phase 2

  // player
  playerHp: 1,
  playerX: 0.5,              // 0–1 across the screen
  playerVelX: 0,
  radialOffset: 0,           // abstract “distance from horizon” for gravity drift

  // input
  keys: {},

  // projectiles
  projectiles: [],
  shotsFired: 0,
  shotsHit: 0,

  // audio
  musicLoaded: false,
  muted: false,

  // scoring (expanded later)
  score: {
    timeAlive: 0,
    totalDamage: 0,
    minRadiusObserved: 1,   // how close you ever got to danger
  },

  // flags
  gameOver: false,
};

/* ============================================================
   DOM ELEMENTS
============================================================ */
const playerEl       = document.getElementById("player");
const bossEl         = document.getElementById("black-hole");
const dangerRingEl   = document.getElementById("danger-ring");

const bossHpFill     = document.getElementById("boss-hp-fill");
const playerHpFill   = document.getElementById("player-hp-fill");
const bossHpLabel    = document.getElementById("boss-hp-label");
const playerHpLabel  = document.getElementById("player-hp-label");

const damageFlash    = document.getElementById("damage-flash");
const centerMsg      = document.getElementById("center-message");
const centerBig      = document.getElementById("center-big");
const centerSmall    = document.getElementById("center-small");
const fightStatus    = document.getElementById("fight-status");

const musicInput     = document.getElementById("music-file-input");
const musicStatus    = document.getElementById("music-status");
const startBtn       = document.getElementById("start-btn");
const toggleMusicBtn = document.getElementById("toggle-music-btn");
const audioEl        = document.getElementById("boss-music");

const sceneInner     = document.querySelector(".scene-inner");

/* ============================================================
   UTILS
============================================================ */
function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

/* ============================================================
   MUSIC HANDLING (BASE)
   – Attacks / phase changes will modulate this later
============================================================ */
musicInput.addEventListener("change", () => {
  const file = musicInput.files[0];
  if (!file) {
    musicStatus.textContent = "No track loaded.";
    state.musicLoaded = false;
    return;
  }
  const url = URL.createObjectURL(file);
  audioEl.src = url;
  state.musicLoaded = true;
  musicStatus.textContent = "Track loaded: " + file.name;
});

toggleMusicBtn.addEventListener("click", () => {
  state.muted = !state.muted;
  if (state.muted) {
    audioEl.pause();
    toggleMusicBtn.textContent = "Unmute";
  } else {
    toggleMusicBtn.textContent = "Mute";
    if (state.running && state.musicLoaded) {
      audioEl.play().catch(() => {});
    }
  }
});

/* ============================================================
   CENTER MESSAGE FX
============================================================ */
function showCenterMessage(big, small) {
  centerBig.textContent = big;
  centerSmall.textContent = small;

  centerMsg.classList.add("visible");
  setTimeout(() => {
    centerMsg.classList.remove("visible");
  }, CONFIG.ui.centerMessageDuration);
}

/* ============================================================
   DAMAGE FLASH FX
============================================================ */
function showDamageFlash(intensity = 1) {
  damageFlash.style.opacity = String(clamp(intensity, 0.3, 1));
  damageFlash.classList.add("active");
  setTimeout(() => damageFlash.classList.remove("active"), 150);
}

/* ============================================================
   HP + UI
============================================================ */
function updateHpBars() {
  const bossHp = clamp(state.bossHp, 0, 1);
  const playerHp = clamp(state.playerHp, 0, 1);

  bossHpFill.style.transform   = `scaleX(${bossHp})`;
  playerHpFill.style.transform = `scaleX(${playerHp})`;

  bossHpLabel.textContent   = Math.round(bossHp * 100) + "%";
  playerHpLabel.textContent = Math.round(playerHp * 100) + "%";
}

/* ============================================================
   GAME RESET / START
============================================================ */
function resetGame() {
  state.running       = false;
  state.gameOver      = false;
  state.lastTime      = null;
  state.elapsed       = 0;

  state.bossHp        = 1;
  state.phase         = 1;
  state.gravityFactor = 1;

  state.playerHp      = 1;
  state.playerX       = 0.5;
  state.playerVelX    = 0;
  state.radialOffset  = 0;

  state.projectiles.forEach(p => p.el.remove());
  state.projectiles.length = 0;

  state.shotsFired = 0;
  state.shotsHit   = 0;

  state.score.timeAlive        = 0;
  state.score.totalDamage      = 0;
  state.score.minRadiusObserved = 1;

  updateHpBars();
  fightStatus.textContent = "Awaiting gravitational alignment…";
  fightStatus.classList.remove("hidden");

  // Reset basic transforms
  playerEl.style.transform = `translateX(0px) translateZ(${CONFIG.player.baseDepth}px)`;
  sceneInner.style.transform = `rotateX(18deg) translateY(-40px) rotateZ(0deg)`;
}

/* Start button */
startBtn.addEventListener("click", () => {
  resetGame();
  state.running = true;
  state.gameOver = false;

  fightStatus.textContent = "Singularity engaged. Avoid the red ring.";

  showCenterMessage("HORIZON BREACH", "The anomaly awakens…");

  if (state.musicLoaded && !state.muted) {
    audioEl.currentTime = 0;
    audioEl.volume = 0.95;
    audioEl.play().catch(() => {});
  }
});

/* ============================================================
   INPUT HANDLING
============================================================ */
window.addEventListener("keydown", e => {
  state.keys[e.key.toLowerCase()] = true;

  if (e.code === "Space") {
    e.preventDefault();
    if (state.running && !state.gameOver) {
      fireProjectile();
    }
  }
});

window.addEventListener("keyup", e => {
  state.keys[e.key.toLowerCase()] = false;
});

/* ============================================================
   PROJECTILES – RELATIVISTIC BEND TOWARD THE BOSS
============================================================ */
function fireProjectile() {
  const rect = playerEl.getBoundingClientRect();
  const projEl = document.createElement("div");
  projEl.className = "projectile";
  sceneInner.appendChild(projEl);

  const screenW = window.innerWidth;
  const screenH = window.innerHeight;

  // Normalized starting position
  const startX = (rect.left + rect.width / 2) / screenW;
  const startY = (rect.top + 20) / screenH;

  const p = {
    el: projEl,
    x: startX,
    y: startY,
    vy: CONFIG.projectiles.speed,
    vx: 0,          // will be curved toward the boss
    age: 0
  };

  state.projectiles.push(p);
  state.shotsFired++;
}

function updateProjectiles(dt) {
  const screenW = window.innerWidth;
  const screenH = window.innerHeight;

  const bossRect = bossEl.getBoundingClientRect();
  const bossCenterX = (bossRect.left + bossRect.width / 2) / screenW;
  const bossCenterY = (bossRect.top + bossRect.height / 2) / screenH;

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.age += dt;

    if (p.age > CONFIG.projectiles.maxAge || p.y < -0.2) {
      p.el.remove();
      state.projectiles.splice(i, 1);
      continue;
    }

    // Compute direction from projectile to boss center (for gravitational curvature)
    const dx = bossCenterX - p.x;
    const dy = bossCenterY - p.y;
    const distSq = dx * dx + dy * dy + 0.0001; // avoid div by zero

    // Gravity curvature: stronger when nearer to the boss
    const gravStrength = CONFIG.projectiles.horizGravityCurve * state.gravityFactor;
    const gravFactor = gravStrength / distSq;

    p.vx += dx * gravFactor * dt;          // curve horizontally toward boss
    // vertical component is mostly upward; slight influence from dy
    p.vy = CONFIG.projectiles.speed - dy * gravFactor * 0.3;

    // Update position
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Visual wiggle
    const wiggle = Math.sin(p.age * 10) * 0.0015;
    const renderX = (p.x + wiggle) * screenW;
    const renderY = p.y * screenH;

    p.el.style.transform =
      `translate3d(${renderX - 7}px, ${renderY - 7}px, 160px) scale(1.1)`;
  }
}

/* ============================================================
   PLAYER MOVEMENT – WITH SUBTLE GRAVITY DRIFT
============================================================ */
function updatePlayer(dt) {
  const left  = state.keys["a"] || state.keys["arrowleft"];
  const right = state.keys["d"] || state.keys["arrowright"];

  let targetVel = 0;
  if (left && !right)      targetVel = -CONFIG.player.moveSpeed;
  else if (right && !left) targetVel =  CONFIG.player.moveSpeed;

  // Smooth velocity change (like inertial thrust)
  state.playerVelX += (targetVel - state.playerVelX) *
    CONFIG.player.moveResponsiveness * dt;

  // Apply velocity to horizontal position
  state.playerX += state.playerVelX * dt;

  // Gravity drift pulls you slowly toward the horizon center
  const bossRect = bossEl.getBoundingClientRect();
  const playerRect = playerEl.getBoundingClientRect();

  const px = playerRect.left + playerRect.width / 2;
  const py = playerRect.top + playerRect.height / 2;

  const cx = bossRect.left + bossRect.width / 2;
  const cy = bossRect.top + bossRect.height / 2;

  const dx = (px - cx) / window.innerWidth;
  const dy = (py - cy) / window.innerHeight;
  const radialDist = Math.sqrt(dx * dx + dy * dy);

  // Store minimum distance ever recorded (for scoring later)
  state.score.minRadiusObserved =
    Math.min(state.score.minRadiusObserved, radialDist);

  // Abstract radial offset (player being dragged inward)
  const pull = CONFIG.world.gravityPullBase * state.gravityFactor;
  state.radialOffset = lerp(state.radialOffset, -pull, dt);

  // Clamp horizontal movement
  state.playerX = clamp(state.playerX, CONFIG.player.minX, CONFIG.player.maxX);

  // Convert normalized X into pixel offset from screen center
  const screenW = window.innerWidth;
  const offsetX = state.playerX * screenW - screenW / 2;

  // Ship tilt based on lateral velocity
  const tilt = state.playerVelX * 12;

  // Depth wobble based on radialOffset (falling inward)
  const depth = CONFIG.player.baseDepth + state.radialOffset * 200;

  playerEl.style.transform =
    `translateX(${offsetX}px) translateZ(${depth}px) rotateZ(${-tilt}deg)`;

  // Scene wobble: makes whole arena feel like it's tilting due to gravity
  const wobble = state.playerVelX * 1.4;
  sceneInner.style.transform =
    `rotateX(18deg) translateY(-40px) rotateZ(${wobble}deg)`;
}

/* ============================================================
   COLLISION + ATTACK SYSTEM PLACEHOLDERS
   (Fully implemented in PART 2–3)
============================================================ */
function checkProjectileHitsBoss(dt) {
  // Implemented in Part 2:
  // - Precise collision with event horizon
  // - Damage scaling
  // - Phase triggers
}

function checkPlayerInDangerRing(dt) {
  // Implemented in Part 2:
  // - Spaghettification detection
  // - Instant death if too deep inside ring
}

function updateAttacks(dt) {
  // Implemented in Part 2:
  // - Gravity jets
  // - Disk flares
  // - Shockwaves
  // - Tendril strikes
}

function updateCinematics(dt) {
  // Implemented in Part 3:
  // - Win / loss / spaghettification sequences
}

function updateScore(dt) {
  // Implemented in Part 4:
  // - Score accumulation
  // - Ratings
}

/* ============================================================
   END FIGHT (BASIC VERSION – EXTENDED LATER)
============================================================ */
function endFight(victory, reason = "core") {
  state.running = false;
  state.gameOver = true;

  if (!state.muted) {
    audioEl.pause();
  }

  if (victory) {
    showCenterMessage("SINGULARITY COLLAPSED", "The red horizon has been broken.");
    fightStatus.textContent = "The anomaly has been neutralized.";
  } else {
    if (reason === "spaghettified") {
      showCenterMessage("SPAGHETTIFIED", "Your atoms stretch into infinity.");
      fightStatus.textContent = "You crossed the forbidden ring.";
    } else {
      showCenterMessage("CORE FAILURE", "Your telekinesis vector collapsed.");
      fightStatus.textContent = "Hull integrity lost.";
    }
  }
}

/* ============================================================
   MAIN LOOP
============================================================ */
function loop(timestamp) {
  if (!state.lastTime) state.lastTime = timestamp;
  let dt = (timestamp - state.lastTime) / 1000;
  state.lastTime = timestamp;

  // Clamp dt to avoid huge jumps on tab switch
  dt = Math.min(dt, 0.033);

  if (state.running && !state.gameOver) {
    state.elapsed += dt;
    state.score.timeAlive += dt;

    updatePlayer(dt);
    updateProjectiles(dt);

    checkProjectileHitsBoss(dt);
    checkPlayerInDangerRing(dt);
    updateAttacks(dt);
    updateCinematics(dt);
    updateScore(dt);
  }

  requestAnimationFrame(loop);
}

/* ============================================================
   INITIAL SETUP
============================================================ */
resetGame();
showCenterMessage("SUPER-MASSIVE ANOMALY", "Load a track, then press Start Fight.");
requestAnimationFrame(loop);
/* ============================================================
   PART 2 / 4
   Boss collision, gravity kill, core attack scaffolding
============================================================ */

/* ============================================================
   BOSS COLLISION – PROJECTILES HITTING THE EVENT HORIZON
============================================================ */
function checkProjectileHitsBoss(dt) {
  if (state.bossHp <= 0) return;

  const bossRect = bossEl.getBoundingClientRect();
  const screenW = window.innerWidth;
  const screenH = window.innerHeight;

  const centerX = bossRect.left + bossRect.width / 2;
  const centerY = bossRect.top + bossRect.height / 2;
  const radius  = bossRect.width * CONFIG.boss.radiusFactor;

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    const x = p.x * screenW;
    const y = p.y * screenH;

    const dx = x - centerX;
    const dy = y - centerY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < radius) {
      // Hit confirmed
      const damage = 0.06 * (state.phase === 1 ? 1 : 0.7);
      state.bossHp = Math.max(0, state.bossHp - damage);
      state.shotsHit++;
      state.score.totalDamage += damage;

      // Visual burst at impact
      spawnHitBurst(x, y);

      // Slight lensing / wobble via gravityFactor
      state.gravityFactor = 1 + (1 - state.bossHp) * 0.7;

      updateHpBars();

      p.el.remove();
      state.projectiles.splice(i, 1);

      // Phase transition trigger
      if (state.phase === 1 && state.bossHp <= 0.5) {
        enterPhaseTwo();
      }

      if (state.bossHp <= 0) {
        // Boss defeated – full cinematic & scoring will extend in Part 3–4
        endFight(true, "boss");
      }
    }
  }
}

/* ============================================================
   PLAYER DEATH – GRAVITY KILL VIA DANGER RING
============================================================ */
function checkPlayerInDangerRing(dt) {
  if (state.playerHp <= 0 || state.gameOver) return;

  const playerRect = playerEl.getBoundingClientRect();
  const bossRect   = bossEl.getBoundingClientRect();
  const ringRect   = dangerRingEl.getBoundingClientRect();

  const px = playerRect.left + playerRect.width / 2;
  const py = playerRect.top + playerRect.height / 2;

  const cx = bossRect.left + bossRect.width / 2;
  const cy = bossRect.top + bossRect.height / 2;

  const dx = px - cx;
  const dy = py - cy;
  const dist = Math.sqrt(dx * dx + dy * dy);

  const ringRadiusInner = ringRect.width * 0.35;
  const ringRadiusOuter = ringRect.width * 0.5;

  // If inside inner ring → instant spaghettification
  if (dist < ringRadiusInner) {
    state.playerHp = 0;
    updateHpBars();
    showDamageFlash(1);
    // Spaghettification cinematic added in Part 3
    endFight(false, "spaghettified");
    return;
  }

  // If within dangerous zone, apply continuous damage & pull
  if (dist < ringRadiusOuter) {
    const dangerFactor = 1 - (dist / ringRadiusOuter);  // closer -> higher
    const damage = dangerFactor * 0.4 * dt;             // per second
    state.playerHp = Math.max(0, state.playerHp - damage);
    updateHpBars();

    showDamageFlash(0.4 + dangerFactor * 0.4);

    // Additional inward drift
    state.radialOffset -= dangerFactor * dt * 0.8;

    if (state.playerHp <= 0) {
      endFight(false, "core");
      return;
    }
  }
}

/* ============================================================
   VISUAL IMPACT BURST (ON BOSS HIT)
============================================================ */
function spawnHitBurst(x, y) {
  const burst = document.createElement("div");
  burst.style.position = "fixed";
  burst.style.left = x - 20 + "px";
  burst.style.top = y - 20 + "px";
  burst.style.width = "40px";
  burst.style.height = "40px";
  burst.style.borderRadius = "50%";
  burst.style.pointerEvents = "none";
  burst.style.background =
    "radial-gradient(circle, rgba(255,255,255,0.9), rgba(255,0,40,0.9), transparent)";
  burst.style.boxShadow =
    "0 0 30px rgba(255,0,40,1), 0 0 60px rgba(255,0,40,1)";
  burst.style.opacity = "1";
  burst.style.zIndex = "25";

  document.body.appendChild(burst);

  setTimeout(() => {
    burst.style.transition = "transform 0.3s, opacity 0.3s";
    burst.style.transform = "scale(2.2)";
    burst.style.opacity = "0";
  }, 10);

  setTimeout(() => burst.remove(), 400);
}

/* ============================================================
   PHASE 2 TRANSITION – RED GARGANTUA AWAKENS
============================================================ */
function enterPhaseTwo() {
  if (state.phase === 2) return;
  state.phase = 2;

  // Increase gravity effect on projectiles & player
  state.gravityFactor = 1.8;

  // Visual cue
  showCenterMessage("PHASE SHIFT", "The horizon burns white-hot.");

  fightStatus.textContent = "Phase 2: Gravity is no longer stable.";

  // Boost music intensity a bit by volume; pitch-shift would require playbackRate
  if (state.musicLoaded && !state.muted) {
    try {
      audioEl.playbackRate = 1.06;
      audioEl.volume = 1;
    } catch (e) {}
  }

  // Add a quick, bright flash to simulate disk brightening
  showDamageFlash(0.7);
}

/* ============================================================
   ATTACK SYSTEM – REALISTIC-STYLE SCHEDULER (CHAOTIC)
============================================================ */

/*
  We model attacks as loosely astrophysical phenomena:
  - Gravity jets (relativistic beams along a preferred axis)
  - Disk flares (plasma ejections from the accretion disk)
  - Shockwaves (gravitational wave bursts)
  - Tendril strikes (magnetic flux tubes lashing out)

  There is no rigid pattern – instead, these are scheduled with
  weighted randomness influenced by:
  - Boss HP (more desperate as HP falls)
  - Phase (phase 2 is more violent and frequent)
*/

const attacks = {
  timeSinceLast: 0,
  cooldownMin: 2.0,
  cooldownMax: 5.0,
  nextAttackIn: 3.0,
  active: [],   // will hold ongoing attacks with lifetimes etc.
};

/* Each active attack will be an object:
   {
     type: 'jet' | 'flare' | 'shockwave' | 'tendril',
     t: 0,
     duration: number,
     ...typeSpecificData
   }
*/

function scheduleNextAttack() {
  const hp = state.bossHp;
  const phase = state.phase;

  // Cooldowns get shorter as HP falls / phase rises
  const hpFactor = 1 - hp; // 0 at full HP, 1 at 0 HP
  const phaseFactor = (phase === 1 ? 0.0 : 0.4);

  const baseMin = 2.0;
  const baseMax = 5.0;

  const minCooldown = baseMin - hpFactor * 0.8 - phaseFactor;
  const maxCooldown = baseMax - hpFactor * 1.4 - phaseFactor * 1.2;

  attacks.cooldownMin = Math.max(0.8, minCooldown);
  attacks.cooldownMax = Math.max(attacks.cooldownMin + 0.3, maxCooldown);

  attacks.nextAttackIn = rand(attacks.cooldownMin, attacks.cooldownMax);
  attacks.timeSinceLast = 0;
}

function pickAttackType() {
  const hp = state.bossHp;
  const phase = state.phase;

  // Weighted randomness; more extreme attacks favored at low HP / phase 2
  const weights = {
    jet:       0.25 + (phase === 2 ? 0.15 : 0) + (1 - hp) * 0.2,
    flare:     0.30 + (phase === 2 ? 0.1  : 0),
    shockwave: 0.25 + (1 - hp) * 0.25,
    tendril:   0.20 + (phase === 2 ? 0.15 : 0),
  };

  const total = weights.jet + weights.flare + weights.shockwave + weights.tendril;
  let r = Math.random() * total;

  if (r < weights.jet) return "jet";
  r -= weights.jet;
  if (r < weights.flare) return "flare";
  r -= weights.flare;
  if (r < weights.shockwave) return "shockwave";
  return "tendril";
}

function createAttack(type) {
  const a = { type, t: 0 };

  switch (type) {
    case "jet":
      Object.assign(a, createGravityJetAttack());
      break;
    case "flare":
      Object.assign(a, createDiskFlareAttack());
      break;
    case "shockwave":
      Object.assign(a, createShockwaveAttack());
      break;
    case "tendril":
      Object.assign(a, createTendrilAttack());
      break;
  }

  attacks.active.push(a);
}

/* Main attack update called from main loop */
function updateAttacks(dt) {
  if (!state.running || state.gameOver) return;

  // Schedule new attacks
  attacks.timeSinceLast += dt;
  if (attacks.timeSinceLast >= attacks.nextAttackIn) {
    const type = pickAttackType();
    createAttack(type);
    scheduleNextAttack();
  }

  // Update active attacks
  for (let i = attacks.active.length - 1; i >= 0; i--) {
    const a = attacks.active[i];
    a.t += dt;

    let alive = true;
    switch (a.type) {
      case "jet":
        alive = updateGravityJetAttack(a, dt);
        break;
      case "flare":
        alive = updateDiskFlareAttack(a, dt);
        break;
      case "shockwave":
        alive = updateShockwaveAttack(a, dt);
        break;
      case "tendril":
        alive = updateTendrilAttack(a, dt);
        break;
    }

    if (!alive) {
      if (a.el) a.el.remove();
      if (a.extraEls) a.extraEls.forEach(el => el.remove());
      attacks.active.splice(i, 1);
    }
  }
}

/* ============================================================
   GRAVITY JET (Relativistic Beam)
============================================================ */
function createGravityJetAttack() {
  // Choose an angle around the black hole (in screen space)
  const angle = rand(-Math.PI * 0.6, Math.PI * 0.6); // mostly horizontal-ish
  const duration = rand(2.5, 4.0);
  const phase = state.phase;

  const jetEl = document.createElement("div");
  jetEl.style.position = "absolute";
  jetEl.style.left = "50%";
  jetEl.style.top = "18%";
  jetEl.style.width = "4px";
  jetEl.style.height = "900px";
  jetEl.style.background =
    "linear-gradient(to bottom, rgba(255,255,255,0.1), rgba(255,0,32,0.95))";
  jetEl.style.transformOrigin = "50% 0%";
  jetEl.style.pointerEvents = "none";
  jetEl.style.mixBlendMode = "screen";
  jetEl.style.filter = "blur(1px)";
  jetEl.style.opacity = "0";

  // place in scene
  sceneInner.appendChild(jetEl);

  return {
    duration,
    angle,
    phaseAtStart: phase,
    el: jetEl
  };
}

function updateGravityJetAttack(a, dt) {
  const { duration, angle, el } = a;

  const life = a.t / duration;
  if (life >= 1) return false;

  // Opacity ramp: fade in then out
  let alpha;
  if (life < 0.2) alpha = life / 0.2;
  else if (life > 0.8) alpha = (1 - life) / 0.2;
  else alpha = 1;

  el.style.opacity = String(alpha * 0.95);

  // Slight precession of angle (frame dragging)
  const precession = (life - 0.5) * 0.3; // small curve
  const totalAngle = angle + precession;

  el.style.transform = `translateX(-50%) rotateZ(${totalAngle}rad)`;

  // Damage zone: a narrow beam line that can slash across the player
  applyJetDamage(a, dt, totalAngle, alpha);

  return true;
}

function applyJetDamage(a, dt, angle, alpha) {
  if (state.playerHp <= 0 || state.gameOver) return;

  const playerRect = playerEl.getBoundingClientRect();
  const bossRect   = bossEl.getBoundingClientRect();

  const px = playerRect.left + playerRect.width / 2;
  const py = playerRect.top + playerRect.height / 2;

  const cx = bossRect.left + bossRect.width / 2;
  const cy = bossRect.top + bossRect.height / 2;

  // Parametric beam line from boss outward
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  // Project vector from boss→player onto jet direction
  const vx = px - cx;
  const vy = py - cy;

  const proj = vx * dx + vy * dy; // along the beam
  const perp = Math.abs(vx * dy - vy * dx); // perpendicular distance

  // If player is roughly in front of the black hole along the jet
  if (proj > 0 && proj < 900) {
    // If perpendicular distance is small, they are very close to the beam
    const beamWidth = 40;  // pixels
    if (perp < beamWidth) {
      const damage = dt * 0.6 * alpha * state.gravityFactor;
      state.playerHp = Math.max(0, state.playerHp - damage);
      updateHpBars();

      showDamageFlash(0.4 + alpha * 0.3);

      if (state.playerHp <= 0) {
        endFight(false, "core");
      }
    }
  }
}

/* ============================================================
   DISK FLARES (Plasma Ejections)
============================================================ */
function createDiskFlareAttack() {
  const duration = rand(1.8, 3.2);
  const count = state.phase === 1 ? 3 : 6;

  const flares = [];
  for (let i = 0; i < count; i++) {
    const flare = document.createElement("div");
    flare.style.position = "absolute";
    flare.style.left = "50%";
    flare.style.top = "18%";
    flare.style.width = "18px";
    flare.style.height = "18px";
    flare.style.borderRadius = "50%";
    flare.style.background =
      "radial-gradient(circle, rgba(255,255,255,1), rgba(255,150,80,1), rgba(255,0,32,0.0))";
    flare.style.pointerEvents = "none";
    flare.style.mixBlendMode = "screen";
    flare.style.opacity = "0";

    sceneInner.appendChild(flare);
    flares.push({
      el: flare,
      angle: rand(0, Math.PI * 2),
      radial: rand(0.4, 0.8),
      wobble: rand(0.8, 1.6)
    });
  }

  return {
    duration,
    extraEls: flares.map(f => f.el),
    flares
  };
}

function updateDiskFlareAttack(a, dt) {
  const { duration, flares } = a;
  const life = a.t / duration;

  if (life >= 1) return false;

  const bossRect = bossEl.getBoundingClientRect();
  const screenW = window.innerWidth;
  const screenH = window.innerHeight;

  const cx = (bossRect.left + bossRect.width / 2);
  const cy = (bossRect.top + bossRect.height / 2);

  // Flares swirl around and shoot outward
  flares.forEach((f, idx) => {
    const phaseOffset = idx / flares.length;
    const localLife = life + phaseOffset * 0.15;

    const spin = localLife * Math.PI * (state.phase === 2 ? 5 : 3);
    const angle = f.angle + spin;

    const radialBase = bossRect.width * f.radial;
    const outward = life * bossRect.width * (state.phase === 2 ? 1.4 : 1.0);
    const wobble = Math.sin(localLife * 10 * f.wobble) * 16;

    const r = radialBase + outward + wobble;

    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r * 0.5; // vertical squashing for disk plane

    const el = f.el;
    el.style.opacity = String(0.2 + life * 0.8);
    el.style.transform =
      `translate3d(${x - 9}px, ${y - 9}px, -360px) scale(${1 + life * 0.8})`;

    // Damage if flares pass near player
    applyFlareDamage(x, y, life, dt);
  });

  return true;
}

function applyFlareDamage(fx, fy, life, dt) {
  if (state.playerHp <= 0 || state.gameOver) return;

  const playerRect = playerEl.getBoundingClientRect();
  const px = playerRect.left + playerRect.width / 2;
  const py = playerRect.top + playerRect.height / 2;

  const dx = fx - px;
  const dy = fy - py;
  const dist = Math.sqrt(dx * dx + dy * dy);

  const maxDamRange = 120;
  if (dist < maxDamRange) {
    const factor = 1 - dist / maxDamRange;
    const damage = dt * 0.5 * factor * state.gravityFactor;
    state.playerHp = Math.max(0, state.playerHp - damage);
    updateHpBars();
    showDamageFlash(0.35 + factor * 0.3);

    if (state.playerHp <= 0) {
      endFight(false, "core");
    }
  }
}

/* ============================================================
   SHOCKWAVE (Gravitational Wave Burst)
============================================================ */
function createShockwaveAttack() {
  const duration = rand(2.5, 4.0);

  const shockEl = document.createElement("div");
  shockEl.style.position = "absolute";
  shockEl.style.left = "50%";
  shockEl.style.top = "18%";
  shockEl.style.width = "80px";
  shockEl.style.height = "80px";
  shockEl.style.borderRadius = "50%";
  shockEl.style.border = "2px solid rgba(255,0,40,0.6)";
  shockEl.style.boxShadow =
    "0 0 30px rgba(255,0,40,0.9), 0 0 120px rgba(255,0,40,0.8)";
  shockEl.style.transformOrigin = "50% 50%";
  shockEl.style.opacity = "0.0";
  shockEl.style.mixBlendMode = "screen";
  shockEl.style.pointerEvents = "none";

  sceneInner.appendChild(shockEl);

  return {
    duration,
    el: shockEl,
  };
}

function updateShockwaveAttack(a, dt) {
  const { duration, el } = a;
  const life = a.t / duration;

  if (life >= 1) {
    return false;
  }

  // Expand ring
  const scale = 1 + life * 6;
  const alpha = life < 0.2 ? life / 0.2 : (1 - life);

  el.style.opacity = String(alpha);
  el.style.transform = `translate(-50%, -50%) scale(${scale})`;

  applyShockwaveEffects(life, dt, alpha);

  return true;
}

function applyShockwaveEffects(life, dt, alpha) {
  if (state.playerHp <= 0 || state.gameOver) return;

  // Visual "compression" of sceneInner using scale & rotation flicker
  const shock = (Math.sin(life * Math.PI * 4) * 0.8) * alpha;

  const baseRotX = 18;
  const baseY = -40;

  const extraTilt = shock * 4;
  const extraY = shock * 12;

  sceneInner.style.transform =
    `rotateX(${baseRotX + extraTilt}deg) translateY(${baseY + extraY}px) rotateZ(${state.playerVelX * 1.4}deg)`;

  // Player "pushed" radially out or in slightly
  const push = (Math.sin(life * Math.PI * 2) * 0.6) * alpha;
  state.radialOffset += push * dt;

  // Minimal direct HP damage, more about control disruption
  const damage = dt * 0.15 * alpha * state.gravityFactor;
  state.playerHp = Math.max(0, state.playerHp - damage);
  updateHpBars();

  if (state.playerHp <= 0) {
    endFight(false, "core");
  }
}

/* ============================================================
   TENDRIL STRIKES (Magnetic Flux Lashes)
============================================================ */
function createTendrilAttack() {
  const duration = rand(1.6, 2.6);
  const count = state.phase === 1 ? 2 : 4;

  const tendrils = [];

  for (let i = 0; i < count; i++) {
    const tendril = document.createElement("div");
    tendril.style.position = "absolute";
    tendril.style.left = "50%";
    tendril.style.top = "18%";
    tendril.style.width = "140px";
    tendril.style.height = "6px";
    tendril.style.borderRadius = "20px";
    tendril.style.background =
      "linear-gradient(to right, rgba(255,0,40,0.0), rgba(255,0,40,0.9))";
    tendril.style.transformOrigin = "0% 50%";
    tendril.style.opacity = "0";
    tendril.style.pointerEvents = "none";
    tendril.style.mixBlendMode = "screen";
    tendril.style.filter = "blur(0.6px)";

    sceneInner.appendChild(tendril);

    tendrils.push({
      el: tendril,
      baseAngle: rand(-Math.PI, Math.PI),
      delay: rand(0, 0.5),
      whipSpeed: rand(3, 6)
    });
  }

  return {
    duration,
    extraEls: tendrils.map(t => t.el),
    tendrils
  };
}

function updateTendrilAttack(a, dt) {
  const { duration, tendrils } = a;
  const life = a.t / duration;

  if (life >= 1) {
    return false;
  }

  const bossRect = bossEl.getBoundingClientRect();
  const cx = bossRect.left + bossRect.width / 2;
  const cy = bossRect.top + bossRect.height / 2;

  tendrils.forEach(t => {
    const tLife = Math.max(0, life - t.delay);
    if (tLife <= 0) {
      t.el.style.opacity = "0";
      return;
    }

    const f = Math.min(1, tLife * t.whipSpeed);
    const swing = Math.sin(f * Math.PI * 2) * 0.6;

    const angle = t.baseAngle + swing;

    const length = bossRect.width * 0.8;

    const x = cx + Math.cos(angle) * bossRect.width * 0.05;
    const y = cy + Math.sin(angle) * bossRect.height * 0.05;

    t.el.style.opacity = String(0.2 + f * 0.8);
    t.el.style.transform =
      `translate3d(${x}px, ${y}px, -380px) rotateZ(${angle}rad) scaleX(${1 + f * 0.8})`;

    applyTendrilDamage(x, y, angle, length, f, dt);
  });

  return true;
}

function applyTendrilDamage(tx, ty, angle, length, f, dt) {
  if (state.playerHp <= 0 || state.gameOver) return;

  const playerRect = playerEl.getBoundingClientRect();
  const px = playerRect.left + playerRect.width / 2;
  const py = playerRect.top + playerRect.height / 2;

  // Line from tendril origin along angle
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  // Vector from origin to player
  const vx = px - tx;
  const vy = py - ty;

  // Projection along tendril
  const proj = vx * dx + vy * dy;
  const perp = Math.abs(vx * dy - vy * dx);

  if (proj > 0 && proj < length) {
    const width = 40;
    if (perp < width) {
      const damage = dt * 0.7 * f * state.gravityFactor;
      state.playerHp = Math.max(0, state.playerHp - damage);
      updateHpBars();
      showDamageFlash(0.5 + f * 0.3);

      if (state.playerHp <= 0) {
        endFight(false, "core");
      }
    }
  }
}
/* ============================================================
   PART 3 / 4
   Cinematics, enhanced endFight, visual distortion
============================================================ */

/* ============================================================
   VISUAL DISTORTION – LENSING & HORROR TIED TO BOSS HP
============================================================ */

/*
  We’ll distort:
  - sceneInner tilt & wobble
  - subtle zoom toward the black hole
  - red fog pulses (via CSS already)
  based on:
  - boss HP (the closer to death, the more unstable)
  - phase (phase 2 is worse)
*/

function applyGlobalDistortion(dt) {
  const hp = clamp(state.bossHp, 0, 1);
  const phase = state.phase;

  const instability = (1 - hp) * (phase === 2 ? 1.0 : 0.6);

  // micro jitter to simulate spacetime noise
  const jitterX = (Math.random() - 0.5) * instability * 0.4;
  const jitterY = (Math.random() - 0.5) * instability * 0.4;

  // mild zoom-in as the boss weakens
  const zoom = 1 + instability * 0.08;

  // we already set a rotateX & translateY+rotateZ combo in updatePlayer
  // so we only gently add scaling via a CSS transform on sceneInner's parent
  const scene = document.querySelector(".scene");
  if (scene) {
    scene.style.transform =
      `scale(${zoom}) translate(${jitterX}px, ${jitterY}px)`;
  }
}

/* ============================================================
   CINEMATICS – BASE HELPERS
============================================================ */

/*
  We’ll build three main cinematics:
  - bossCollapseCinematic()      – when boss HP reaches 0
  - playerCoreFailureCinematic() – standard death
  - spaghettificationCinematic() – inside the inner ring

  These cinematics override or heavily influence:
  - sceneInner transform
  - player transform
  - global opacity / fade
*/

let cinematicState = null;
/*
  cinematicState = {
    type: 'bossCollapse' | 'coreFailure' | 'spaghettification',
    t: 0,
    duration: number
  }
*/

function startCinematic(type, duration = 3.5) {
  cinematicState = { type, t: 0, duration };
}

function updateCinematics(dt) {
  if (!cinematicState) return;

  cinematicState.t += dt;
  const { type, t, duration } = cinematicState;
  const life = clamp(t / duration, 0, 1);

  switch (type) {
    case "bossCollapse":
      updateBossCollapseCinematic(life);
      break;
    case "coreFailure":
      updateCoreFailureCinematic(life);
      break;
    case "spaghettification":
      updateSpaghettificationCinematic(life);
      break;
  }

  if (life >= 1) {
    cinematicState = null;
  }
}

/* ============================================================
   BOSS COLLAPSE – WIN CINEMATIC
============================================================ */
function updateBossCollapseCinematic(life) {
  // Disk & hole collapse – we simulate by scaling black hole down
  const ease = life < 0.5 ? life / 0.5 : 1;

  const scale = 1 - ease * 0.8;

  bossEl.style.transform =
    `translateX(-50%) translateZ(-420px) scale(${scale})`;

  // Screen fade to white flash then black
  const overlay = getOrCreateScreenOverlay();
  if (life < 0.5) {
    const f = life / 0.5;
    overlay.style.background =
      `radial-gradient(circle at 50% 50%, rgba(255,255,255,${f}), rgba(0,0,0,${0.9 * f}))`;
    overlay.style.opacity = String(f);
  } else {
    const f = (life - 0.5) / 0.5;
    overlay.style.background = "black";
    overlay.style.opacity = String(f);
  }
}

/* ============================================================
   CORE FAILURE – NORMAL DEATH CINEMATIC
============================================================ */
function updateCoreFailureCinematic(life) {
  const ease = life;

  // Player compresses then vanishes
  const squashX = 1 + ease * 0.1;
  const squashY = 1 - ease * 0.7;
  const fade = 1 - ease;

  playerEl.style.transform +=
    ` scale(${squashX}, ${squashY})`;

  playerEl.style.opacity = String(fade);

  // Slight red vignette intensification
  const overlay = getOrCreateScreenOverlay();
  overlay.style.background =
    `radial-gradient(circle at 50% 50%, rgba(255,0,32,${ease * 0.7}), rgba(0,0,0,1))`;
  overlay.style.opacity = String(ease * 0.9);
}

/* ============================================================
   SPAGHETTIFICATION – INNER RING DEATH CINEMATIC
============================================================ */
function updateSpaghettificationCinematic(life) {
  const ease = life;

  // Player stretches vertically, compresses horizontally
  const stretchY = 1 + ease * 3.5;
  const squashX = 1 - ease * 0.6;
  const fade = 1 - ease * 0.9;

  playerEl.style.transform +=
    ` scale(${squashX}, ${stretchY})`;
  playerEl.style.opacity = String(fade);

  // Scene vertical “fall” into the horizon
  const fall = ease * 200;
  sceneInner.style.transform =
    `rotateX(40deg) translateY(${fall}px) rotateZ(0deg)`;

  // Red-shift and darkening
  const overlay = getOrCreateScreenOverlay();
  overlay.style.background =
    `radial-gradient(circle at 50% 60%, rgba(255,0,32,${ease}), rgba(0,0,0,1))`;
  overlay.style.opacity = String(ease);
}

/* ============================================================
   SCREEN OVERLAY (for fades & color washes)
============================================================ */
let screenOverlayEl = null;

function getOrCreateScreenOverlay() {
  if (!screenOverlayEl) {
    screenOverlayEl = document.createElement("div");
    screenOverlayEl.style.position = "fixed";
    screenOverlayEl.style.left = "0";
    screenOverlayEl.style.top = "0";
    screenOverlayEl.style.width = "100vw";
    screenOverlayEl.style.height = "100vh";
    screenOverlayEl.style.pointerEvents = "none";
    screenOverlayEl.style.mixBlendMode = "screen";
    screenOverlayEl.style.opacity = "0";
    screenOverlayEl.style.transition = "opacity 0.3s linear";
    screenOverlayEl.style.zIndex = "50";
    document.body.appendChild(screenOverlayEl);
  }
  return screenOverlayEl;
}

/* ============================================================
   ENHANCED endFight – TRIGGER CINEMATICS + SCORE
============================================================ */
function endFight(victory, reason = "core") {
  if (state.gameOver) return;

  state.running = false;
  state.gameOver = true;

  if (!state.muted) {
    try {
      audioEl.pause();
    } catch (e) {}
  }

  if (victory) {
    showCenterMessage("SINGULARITY COLLAPSED", "The red horizon has been broken.");
    fightStatus.textContent = "The anomaly has been neutralized.";

    // Cinematic: boss collapse
    startCinematic("bossCollapse", 4.0);
  } else {
    if (reason === "spaghettified") {
      showCenterMessage("SPAGHETTIFIED", "Your atoms stretch into infinity.");
      fightStatus.textContent = "You crossed the forbidden ring.";

      startCinematic("spaghettification", 4.0);
    } else {
      showCenterMessage("CORE FAILURE", "Your telekinesis vector collapsed.");
      fightStatus.textContent = "Hull integrity lost.";

      startCinematic("coreFailure", 3.0);
    }
  }

  // Final score summary will be computed in Part 4
}

/* ============================================================
   OVERRIDE: MAIN LOOP – ADD DISTORTION + CINEMATICS
============================================================ */
/*
  We replace the previous loop definition from Part 1
  with an enhanced version that also:
  - applies global distortion tied to HP/phase
  - updates cinematics properly
*/

(function overrideMainLoop() {
  const originalLoop = loop;

  // We define a new loop function, shadowing the old one
  window.loop = function (timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    let dt = (timestamp - state.lastTime) / 1000;
    state.lastTime = timestamp;

    dt = Math.min(dt, 0.033);

    if (state.running && !state.gameOver) {
      state.elapsed += dt;
      state.score.timeAlive += dt;

      updatePlayer(dt);
      updateProjectiles(dt);

      checkProjectileHitsBoss(dt);
      checkPlayerInDangerRing(dt);
      updateAttacks(dt);
      applyGlobalDistortion(dt);
      updateCinematics(dt);
      updateScore(dt);
    } else {
      // even when not running, we still update cinematics to finish them
      updateCinematics(dt);
    }

    requestAnimationFrame(window.loop);
  };
})();

// restart the loop using the new function
requestAnimationFrame(window.loop);
/* ============================================================
   PART 4 / 4
   Scoring, final summary display, glue
============================================================ */

/* ============================================================
   SCORING SYSTEM
============================================================ */
/*
  We track:
  - timeAlive                – total fight time
  - totalDamage              – normalized damage dealt
  - minRadiusObserved        – closest approach to the black hole
  - accuracy                 – shotsHit / shotsFired
  - jetDodgeScore            – based on how long you survive while jets are active
  - shockwaveStabilityScore  – based on time alive during shockwaves

  We’ll keep jet/shockwave metrics relatively simple: just accumulate
  their active time while the player is alive.
*/

const scoreState = {
  jetActiveTime: 0,
  shockwaveActiveTime: 0,
};

function updateScore(dt) {
  if (!state.running || state.gameOver) return;

  // Count how long jets / shockwaves are active
  let jetActive = false;
  let shockActive = false;

  for (const a of attacks.active) {
    if (a.type === "jet") jetActive = true;
    if (a.type === "shockwave") shockActive = true;
  }

  if (jetActive) scoreState.jetActiveTime += dt;
  if (shockActive) scoreState.shockwaveActiveTime += dt;
}

/* ============================================================
   SCORE COMPUTATION
============================================================ */
function computeFinalScore() {
  const timeAlive = state.score.timeAlive;
  const damage = clamp(state.score.totalDamage, 0, CONFIG.boss.maxHp);

  const accuracy =
    state.shotsFired > 0 ? state.shotsHit / state.shotsFired : 0;

  // minRadiusObserved is in normalized screen coords, smaller = closer = braver
  const closest = clamp(1 - state.score.minRadiusObserved, 0, 1);

  // Jet / shockwave survivals: normalized by total time
  const jetScore = clamp(scoreState.jetActiveTime / Math.max(1, timeAlive), 0, 1);
  const shockScore = clamp(scoreState.shockwaveActiveTime / Math.max(1, timeAlive), 0, 1);

  // Weighted overall score (purely for flavor)
  const totalScore =
    timeAlive * 10 +           // time matters a lot
    damage * 500 +             // killing the boss is huge
    accuracy * 200 +           // hitting matters
    closest * 200 +            // daring close passes
    jetScore * 150 +
    shockScore * 150;

  // Rank based on score magnitude
  let rank = "F";
  if (totalScore > 1800) rank = "S";
  else if (totalScore > 1400) rank = "A";
  else if (totalScore > 1000) rank = "B";
  else if (totalScore > 700)  rank = "C";
  else if (totalScore > 400)  rank = "D";

  return {
    timeAlive,
    damage,
    accuracy,
    closest,
    jetScore,
    shockScore,
    totalScore,
    rank
  };
}

/* ============================================================
   SCORE SUMMARY DISPLAY (IN CENTER MESSAGE)
============================================================ */
function showScoreSummary(victory) {
  const s = computeFinalScore();

  const timeStr =
    s.timeAlive >= 120
      ? `${(s.timeAlive / 60).toFixed(1)} min`
      : `${s.timeAlive.toFixed(1)} s`;

  const dmgPercent = Math.round(s.damage * 100);
  const accPercent = Math.round(s.accuracy * 100);
  const nearPercent = Math.round(s.closest * 100);
  const jetPercent = Math.round(s.jetScore * 100);
  const shockPercent = Math.round(s.shockScore * 100);

  const big = victory
    ? `RANK ${s.rank} – HORIZON BREAKER`
    : `RANK ${s.rank} – FALLEN VECTOR`;

  const small =
    `Time: ${timeStr} | Damage: ${dmgPercent}% | Accuracy: ${accPercent}%\n` +
    `Closest Approach: ${nearPercent}% | Jets: ${jetPercent}% | Waves: ${shockPercent}%`;

  // We’ll re-use the center message but override its duration
  centerBig.textContent = big;
  centerSmall.textContent = small;

  centerMsg.classList.add("visible");

  // Leave the score up longer than usual
  setTimeout(() => {
    centerMsg.classList.remove("visible");
  }, 6000);
}

/* ============================================================
   HOOK SCORE SUMMARY INTO endFight
============================================================ */
/*
  We override endFight one more time and call the original logic
  while appending score display.
*/

(function overrideEndFightForScore() {
  const prevEndFight = endFight;

  window.endFight = function (victory, reason = "core") {
    prevEndFight(victory, reason);

    // Delay a bit so the cinematic text appears first,
    // then overlay the score summary.
    setTimeout(() => {
      showScoreSummary(victory);
    }, 1400);
  };
})();

/* ============================================================
   SMALL CLEANUP / SAFETY
============================================================ */
/*
  If the user reloads or restarts a lot, make sure
  the overlay and transforms are not in a broken state.
*/

window.addEventListener("resize", () => {
  // Not strictly needed, but future-proof for resizing.
  // Player position & projectiles use normalized coords,
  // so we just gently reset radialOffset.
  state.radialOffset = 0;
});

/* Optionally expose a debug object in the console */
window.__RED_GARGANTUA_DEBUG__ = {
  state,
  attacks,
  scoreState,
  computeFinalScore
};
// Make the custom file button update when a track is chosen
const fileLabel = document.querySelector(".custom-file-btn");

musicInput.addEventListener("change", () => {
  const file = musicInput.files[0];

  if (file) {
    fileLabel.textContent = "Loaded: " + file.name;
  } else {
    fileLabel.textContent = "Choose Track";
  }
});
