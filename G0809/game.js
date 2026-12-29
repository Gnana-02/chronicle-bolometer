(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");
  const overlayScore = document.getElementById("overlay-score");
  const startBtn = document.getElementById("start-btn");
  const retryBtn = document.getElementById("retry-btn");

  const hudPage = document.getElementById("hud-page");
  const hudMapped = document.getElementById("hud-mapped");
  const hudScore = document.getElementById("hud-score");
  const hudTime = document.getElementById("hud-time");
  const hudTideWrap = document.getElementById("hud-tide-wrap");
  const hudTide = document.getElementById("hud-tide");
  const hudHp = document.getElementById("hud-hp");
  const muteBtn = document.getElementById("mute-btn");

  const W = canvas.width;
  const H = canvas.height;
  let canvasBounds = canvas.getBoundingClientRect();

  function updateCanvasBounds() {
    canvasBounds = canvas.getBoundingClientRect();
  }

  window.addEventListener("resize", updateCanvasBounds);
  window.addEventListener("scroll", updateCanvasBounds, { passive: true });

  const MARGIN = { left: 56, right: 56, top: 44, bottom: 52 };
  const CHAMBER = {
    x: MARGIN.left,
    y: MARGIN.top,
    w: W - MARGIN.left - MARGIN.right,
    h: H - MARGIN.top - MARGIN.bottom,
  };
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const TIDE_INTERVAL = 10; // seconds per water rise step
  const MAX_WATER_STEPS = 5;

  const keys = new Set();
  const pointer = { x: W / 2, y: H / 2, down: false };

  let rafId = null;
  let lastTime = 0;

  const state = {
    mode: "menu", // menu | playing | gameover
    time: 0,
    elapsedTime: 0,
    page: 1,
    score: 0,
    hp: 3,
    invuln: 0,
    shake: 0,
    waterLevel: 0, // 0..1 of chamber height
    waterStep: 0,
    tideTimer: TIDE_INTERVAL,
    tideSurgeActive: 0,
    tideRecovery: 0,
    pulseFlash: 0,
    firstSealMapped: false,
    showHelp: false,
    muted: false,
    warningPlayedForCycle: false,
    heatReading: 0,
    missMarkers: [],
    player: { x: W / 2, y: H * 0.45, r: 16, angle: 0, speed: 235 },
    seals: [],
    levers: [],
    inks: [],
    particles: [],
  };

  const GLYPHS = ["§", "¶", "†", "‡", "⌘", "✦", "❖", "❧"];

  const LEVEL_CONFIGS = {
    1: {
      title: "Folio I — Tutorial Chamber",
      tideActive: false,
      tideInterval: 10,
      maxWaterSteps: 5,
      sealRevealRate: 0.65,
      inkCount: 0,
      inkSpeed: 0,
      seals: [
        { x: CHAMBER.x + CHAMBER.w * 0.28, y: CHAMBER.y + CHAMBER.h * 0.34, r: 22 },
        { x: CHAMBER.x + CHAMBER.w * 0.72, y: CHAMBER.y + CHAMBER.h * 0.32, r: 22 },
        { x: CHAMBER.x + CHAMBER.w * 0.36, y: CHAMBER.y + CHAMBER.h * 0.62, r: 22 },
        { x: CHAMBER.x + CHAMBER.w * 0.66, y: CHAMBER.y + CHAMBER.h * 0.60, r: 22 },
      ],
    },
    2: {
      title: "Folio II — High-Pressure Finale",
      tideActive: true,
      tideInterval: 10,
      maxWaterSteps: 5,
      sealRevealRate: 0.65,
      inkCount: 4,
      inkSpeed: 58,
      seals: [
        { x: CHAMBER.x + CHAMBER.w * 0.18, y: CHAMBER.y + CHAMBER.h * 0.24, r: 22 },
        { x: CHAMBER.x + CHAMBER.w * 0.82, y: CHAMBER.y + CHAMBER.h * 0.24, r: 22 },
        { x: CHAMBER.x + CHAMBER.w * 0.50, y: CHAMBER.y + CHAMBER.h * 0.38, r: 22 },
        { x: CHAMBER.x + CHAMBER.w * 0.26, y: CHAMBER.y + CHAMBER.h * 0.66, r: 22 },
        { x: CHAMBER.x + CHAMBER.w * 0.74, y: CHAMBER.y + CHAMBER.h * 0.66, r: 22 },
      ],
    },
  };

  let audioCtx = null;

  function ensureAudioContext() {
    if (state.muted || typeof window === "undefined") return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function playCue(type) {
    if (state.muted) return;
    const ctxAudio = ensureAudioContext();
    if (!ctxAudio) return;

    const now = ctxAudio.currentTime;
    const playTone = (freq, endFreq, duration, wave, gainVal, offset = 0) => {
      const osc = ctxAudio.createOscillator();
      const gain = ctxAudio.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + offset);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + offset + duration);
      }
      gain.gain.setValueAtTime(gainVal, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + duration);
      osc.connect(gain);
      gain.connect(ctxAudio.destination);
      osc.start(now + offset);
      osc.stop(now + offset + duration + 0.01);
    };

    if (type === "valid") {
      playTone(660, 880, 0.11, "triangle", 0.09);
    } else if (type === "warning") {
      playTone(240, 185, 0.18, "sawtooth", 0.06);
    } else if (type === "complete") {
      playTone(523.25, 523.25, 0.12, "triangle", 0.08, 0);
      playTone(659.25, 659.25, 0.12, "triangle", 0.08, 0.07);
      playTone(783.99, 783.99, 0.18, "triangle", 0.09, 0.14);
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    muteBtn.setAttribute("aria-pressed", String(state.muted));
    muteBtn.textContent = state.muted ? "Sound: Muted (M)" : "Sound: On (M)";
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function spawnParticles(x, y, color, count, speed = 80) {
    if (prefersReducedMotion) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(speed * 0.3, speed);
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rand(0.35, 0.8),
        maxLife: 0.8,
        r: rand(2, 5),
        color,
      });
    }
  }

  function setupPage(pageNum) {
    state.page = pageNum;
    state.seals = [];
    state.levers = [];
    state.inks = [];
    state.particles = [];
    state.missMarkers = [];
    state.pulseFlash = 0;
    state.shake = 0;
    state.invuln = 0;

    const cfg = LEVEL_CONFIGS[pageNum];
    const sealCount = cfg ? cfg.seals.length : Math.min(4 + pageNum - 1, 8);
    for (let i = 0; i < sealCount; i++) {
      let sx = 0;
      let sy = 0;
      if (cfg && i < cfg.seals.length) {
        sx = cfg.seals[i].x;
        sy = cfg.seals[i].y;
      } else {
        let tries = 0;
        do {
          sx = rand(CHAMBER.x + 70, CHAMBER.x + CHAMBER.w - 70);
          sy = rand(CHAMBER.y + 64, CHAMBER.y + CHAMBER.h - 140);
          tries++;
        } while (
          tries < 30 &&
          state.seals.some((s) => dist(s.x, s.y, sx, sy) < 95)
        );
      }

      state.seals.push({
        id: `seal-${i + 1}`,
        shape: "circle",
        x: sx,
        y: sy,
        r: 22,
        reveal: 0, // 0..1
        mapped: false,
        status: "idle", // idle | selected | completed
        pulse: i * 0.9,
        reset: { x: sx, y: sy, r: 22, reveal: 0, mapped: false, status: "idle" },
      });
    }

    // Three lower control levers that can be submerged as water rises
    const leverPositions = [0.22, 0.5, 0.78];
    for (let i = 0; i < leverPositions.length; i++) {
      const lx = CHAMBER.x + CHAMBER.w * leverPositions[i];
      const ly = CHAMBER.y + CHAMBER.h - 46 - (i === 1 ? 18 : 0);
      state.levers.push({
        id: `lever-${i + 1}`,
        shape: "rect",
        x: lx,
        y: ly,
        w: 36,
        h: 44,
        cooldown: 0,
        pulled: 0,
        submerged: false,
        status: "idle", // idle | selected | completed | submerged
        reset: { x: lx, y: ly, w: 36, h: 44, cooldown: 0, pulled: 0, submerged: false, status: "idle" },
      });
    }

    // Spawn fading marginalia ink hazards from level config
    const inkCount = cfg ? cfg.inkCount : 2 + Math.min(pageNum, 4);
    const inkSpeed = cfg ? cfg.inkSpeed : 58 + pageNum * 6;
    for (let i = 0; i < inkCount; i++) {
      spawnInkHazard(inkSpeed);
    }
  }

  function spawnInkHazard(baseSpeed = 58) {
    const fromLeft = Math.random() < 0.5;
    const x = fromLeft ? CHAMBER.x + 18 : CHAMBER.x + CHAMBER.w - 18;
    const y = rand(CHAMBER.y + 50, CHAMBER.y + CHAMBER.h - 110);
    const angle = fromLeft ? rand(-0.6, 0.6) : Math.PI + rand(-0.6, 0.6);
    const speed = rand(baseSpeed * 0.85, baseSpeed * 1.2);
    state.inks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: rand(14, 21),
      phase: rand(0, Math.PI * 2),
      glyph: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
      alpha: 0.2,
    });
  }

  function startGame() {
    state.mode = "playing";
    state.time = 0;
    state.elapsedTime = 0;
    state.score = 0;
    state.hp = 3;
    state.invuln = 0;
    state.shake = 0;
    state.waterStep = 0;
    state.waterLevel = 0.04;
    state.tideTimer = TIDE_INTERVAL;
    state.tideSurgeActive = 0;
    state.tideRecovery = 0;
    state.pulseFlash = 0;
    state.firstSealMapped = false;
    state.heatReading = 0;
    state.missMarkers = [];
    state.particles = [];
    state.player.x = CHAMBER.x + CHAMBER.w / 2;
    state.player.y = CHAMBER.y + CHAMBER.h * 0.42;

    setupPage(1);
    overlay.classList.add("hidden");
    overlayScore.classList.add("hidden");
    retryBtn.classList.add("hidden");
    startBtn.textContent = "Open Folio & Start";
    syncHud();
  }

  function restartCurrentStage() {
    const currentPage = state.page || 1;
    state.mode = "playing";
    state.hp = 3;
    state.invuln = 0;
    state.shake = 0;
    state.waterStep = 0;
    state.waterLevel = 0.04;
    state.tideTimer = TIDE_INTERVAL;
    state.tideSurgeActive = 0;
    state.tideRecovery = 0;
    state.warningPlayedForCycle = false;
    state.pulseFlash = 0;
    state.player.x = CHAMBER.x + CHAMBER.w / 2;
    state.player.y = CHAMBER.y + CHAMBER.h * 0.42;

    setupPage(currentPage);
    overlay.classList.add("hidden");
    overlayScore.classList.add("hidden");
    retryBtn.classList.add("hidden");
    syncHud();
  }

  function winLevelOne() {
    state.mode = "victory";
    syncHud();
    overlayTitle.textContent = "Folio I Mapped";
    overlayDesc.textContent =
      "All hidden heat sources aligned and mapped before fading marginalia ink began cycling.";
    overlayScore.textContent = `Score: ${state.score} · Time: ${Math.floor(state.elapsedTime)}s`;
    overlayScore.classList.remove("hidden");
    startBtn.textContent = "Continue to Folio II";
    retryBtn.classList.remove("hidden");
    overlay.classList.remove("hidden");
  }

  function winFinalChronicle() {
    if (state.mode !== "playing") return;
    state.mode = "final_victory";
    syncHud();
    overlayTitle.textContent = "Chronicle Sealed";
    overlayDesc.textContent =
      "All hidden heat sources mapped across the dark chambers before marginalia ink or rising water overwhelmed the folio.";
    overlayScore.textContent = `Final Score: ${state.score} · Time: ${Math.floor(state.elapsedTime)}s`;
    overlayScore.classList.remove("hidden");
    startBtn.textContent = "Play Again (R)";
    retryBtn.classList.add("hidden");
    overlay.classList.remove("hidden");
  }

  function endGame(reason) {
    if (state.mode !== "playing") return;
    state.mode = "gameover";
    syncHud();
    overlayTitle.textContent = "Folio Submerged";
    overlayDesc.textContent = reason;
    overlayScore.textContent = `Final Score: ${state.score} · Page ${state.page} · Time: ${Math.floor(state.elapsedTime)}s`;
    overlayScore.classList.remove("hidden");
    startBtn.textContent = "Retry (R)";
    retryBtn.classList.add("hidden");
    overlay.classList.remove("hidden");
  }

  function syncHud() {
    const mapped = state.seals.filter((s) => s.mapped).length;
    hudPage.textContent = String(state.page);
    hudMapped.textContent = `${mapped}/${state.seals.length}`;
    hudScore.textContent = String(state.score);
    hudTime.textContent = `${Math.floor(state.elapsedTime)}s`;
    if (state.page > 1) {
      hudTideWrap.style.display = "";
      hudTide.textContent = `${Math.ceil(state.tideTimer)}s`;
    } else {
      hudTideWrap.style.display = "none";
    }
    hudHp.textContent = String(state.hp);
  }

  function completeSeal(seal) {
    if (seal.mapped || seal.status === "completed") return false;
    seal.mapped = true;
    seal.status = "completed";
    seal.reveal = 1;
    seal.successAnim = 0.6;
    state.firstSealMapped = true;
    state.score += 150;
    if (!prefersReducedMotion) state.shake = 4;
    spawnParticles(seal.x, seal.y, "#ffcf6e", 18, 130);
    playCue("complete");
    return true;
  }

  function triggerPulse() {
    if (state.mode !== "playing") return;

    state.elapsedTime += dt;
    state.pulseFlash = 0.25;

    const p = state.player;
    const beamAngle = Math.atan2(pointer.y - p.y, pointer.x - p.x);

    // Check levers first: clicking/pulsing near an unsubmerged lever drains water
    for (const lever of state.levers) {
      if (lever.submerged || lever.cooldown > 0) continue;
      const dPtr = dist(pointer.x, pointer.y, lever.x, lever.y);
      const dPlr = dist(p.x, p.y, lever.x, lever.y);
      if (dPtr < 44 || dPlr < 68) {
        lever.pulled = 0.4;
        lever.cooldown = 3.5;
        state.waterStep = Math.max(0, state.waterStep - 1);
        state.tideTimer = TIDE_INTERVAL;
        state.score += 40;
        spawnParticles(lever.x, lever.y, "#e8b954", 12, 100);
        playCue("valid");
        return;
      }
    }

    // Radiance burst verifies placed marker against hidden heat sources in the aimed cone
    let hitSource = false;
    for (const seal of state.seals) {
      if (seal.mapped) continue;
      const d = dist(p.x, p.y, seal.x, seal.y);
      if (d < 290) {
        const ang = Math.atan2(seal.y - p.y, seal.x - p.x);
        const diff = Math.abs(Math.atan2(Math.sin(ang - beamAngle), Math.cos(ang - beamAngle)));
        if (diff < 0.34) {
          hitSource = true;
          seal.reveal = clamp(seal.reveal + 0.32, 0, 1);
          spawnParticles(seal.x, seal.y, "#f5c25b", 8, 90);
          playCue("valid");
          if (seal.reveal >= 1) {
            completeSeal(seal);
          }
        }
      }
    }

    if (!hitSource) {
      state.missMarkers.push({ x: pointer.x, y: pointer.y, life: 0.7 });
      spawnParticles(pointer.x, pointer.y, "#8c7a6b", 4, 40);
    }
  }

  function pointToSegmentDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return dist(px, py, ax, ay);
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
    return dist(px, py, ax + t * dx, ay + t * dy);
  }

  function update(dt) {
    state.time += dt;
    if (state.pulseFlash > 0) state.pulseFlash = Math.max(0, state.pulseFlash - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 28);
    if (state.invuln > 0) state.invuln = Math.max(0, state.invuln - dt);

    // Update particles regardless of mode for polish
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    if (state.mode !== "playing") return;

    state.elapsedTime += dt;

    const p = state.player;
    let mx = 0;
    let my = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      p.x += (mx / len) * p.speed * dt;
      p.y += (my / len) * p.speed * dt;
    }

    p.x = clamp(p.x, CHAMBER.x + p.r + 4, CHAMBER.x + CHAMBER.w - p.r - 4);
    p.y = clamp(p.y, CHAMBER.y + p.r + 4, CHAMBER.y + CHAMBER.h - p.r - 4);
    p.angle = Math.atan2(pointer.y - p.y, pointer.x - p.x);

    // Rising water every 10 seconds (driven by separate level constraint)
    if (state.tideSurgeActive > 0) state.tideSurgeActive = Math.max(0, state.tideSurgeActive - dt);
    if (state.tideRecovery > 0) state.tideRecovery = Math.max(0, state.tideRecovery - dt);

    const activeCfg = LEVEL_CONFIGS[state.page];
    const tideActive = activeCfg ? activeCfg.tideActive : state.page > 1;
    const tideInterval = activeCfg ? activeCfg.tideInterval : TIDE_INTERVAL;
    const maxWaterSteps = activeCfg ? activeCfg.maxWaterSteps : MAX_WATER_STEPS;
    if (tideActive) {
      state.tideTimer -= dt;
      if (state.tideTimer <= 3.0 && !state.warningPlayedForCycle) {
        state.warningPlayedForCycle = true;
        playCue("warning");
      }
      if (state.tideTimer <= 0) {
        state.waterStep += 1;
        state.tideTimer = tideInterval;
        state.warningPlayedForCycle = false;
        state.tideSurgeActive = 1.2;
        state.tideRecovery = 2.0;
        state.shake = 5;
        if (state.waterStep >= maxWaterSteps) {
          endGame("The rising tide flooded every lower control lever and drowned the chamber.");
          return;
        }
      }
    } else {
      state.tideTimer = tideInterval;
    }

    const targetWater = 0.04 + (state.waterStep / MAX_WATER_STEPS) * 0.52;
    state.waterLevel += (targetWater - state.waterLevel) * Math.min(1, dt * 3);
    const waterY = CHAMBER.y + CHAMBER.h * (1 - state.waterLevel);

    // Update levers
    for (const lever of state.levers) {
      lever.submerged = lever.y + 8 >= waterY;
      if (lever.cooldown > 0) lever.cooldown = Math.max(0, lever.cooldown - dt);
      if (lever.pulled > 0) lever.pulled = Math.max(0, lever.pulled - dt);

      if (lever.submerged) {
        lever.status = "submerged";
      } else if (lever.cooldown > 0) {
        lever.status = "completed";
      } else if (dist(pointer.x, pointer.y, lever.x, lever.y) < 44 || dist(p.x, p.y, lever.x, lever.y) < 68) {
        lever.status = "selected";
      } else {
        lever.status = "idle";
      }
    }

    // Beam segment
    const beamLen = 290;
    const bx = p.x + Math.cos(p.angle) * beamLen;
    const by = p.y + Math.sin(p.angle) * beamLen;

    // Update fading miss markers from pulses that did not hit a heat source
    for (let i = state.missMarkers.length - 1; i >= 0; i--) {
      state.missMarkers[i].life -= dt;
      if (state.missMarkers[i].life <= 0) state.missMarkers.splice(i, 1);
    }

    // Update parchment seal bolometers and compute distance-based heat reading
    let mappedCount = 0;
    let nearestDist = Infinity;
    for (const seal of state.seals) {
      seal.pulse += dt * 3;
      if (seal.successAnim > 0) seal.successAnim = Math.max(0, seal.successAnim - dt);
      if (seal.mapped) {
        seal.status = "completed";
        mappedCount++;
        continue;
      }
      const dToSeal = dist(p.x, p.y, seal.x, seal.y);
      if (dToSeal < nearestDist) nearestDist = dToSeal;
      const beamDist = pointToSegmentDist(seal.x, seal.y, p.x, p.y, bx, by);
      const inBeam = beamDist < seal.r + 22;
      if (inBeam) {
        seal.status = "selected";
        const revealRate = activeCfg ? activeCfg.sealRevealRate : 0.65;
        seal.reveal = clamp(seal.reveal + dt * revealRate, 0, 1);
        if (Math.random() < 0.25) {
          spawnParticles(seal.x, seal.y, "#f7c966", 1, 45);
        }
        if (seal.reveal >= 1 && completeSeal(seal)) {
          mappedCount++;
        }
      } else {
        seal.status = "idle";
        seal.reveal = Math.max(0, seal.reveal - dt * 0.08);
      }
    }

    state.heatReading = nearestDist < Infinity
      ? Math.round(clamp(1 - nearestDist / 320, 0, 1) * 100)
      : 0;

    // All seals mapped -> Level 1 victory or Level 2 final victory
    if (
      state.mode === "playing" &&
      mappedCount === state.seals.length &&
      state.seals.length > 0 &&
      state.hp > 0 &&
      state.waterStep < maxWaterSteps
    ) {
      state.score += 200;
      spawnParticles(p.x, p.y, "#ffe08a", 24, 150);
      if (state.page === 1) {
        winLevelOne();
        return;
      }
      if (state.page >= 2) {
        winFinalChronicle();
        return;
      }
    }

    // Update fading marginalia ink hazards
    for (const ink of state.inks) {
      ink.phase += dt * 2.2;
      ink.alpha = 0.22 + 0.68 * (0.5 + 0.5 * Math.sin(ink.phase));
      ink.x += ink.vx * dt;
      ink.y += ink.vy * dt;

      if (ink.x < CHAMBER.x + ink.r || ink.x > CHAMBER.x + CHAMBER.w - ink.r) {
        ink.vx *= -1;
        ink.x = clamp(ink.x, CHAMBER.x + ink.r, CHAMBER.x + CHAMBER.w - ink.r);
      }
      if (ink.y < CHAMBER.y + ink.r || ink.y > CHAMBER.y + CHAMBER.h - ink.r - 12) {
        ink.vy *= -1;
        ink.y = clamp(ink.y, CHAMBER.y + ink.r, CHAMBER.y + CHAMBER.h - ink.r - 12);
      }

      if (ink.alpha > 0.45 && state.invuln <= 0 && dist(p.x, p.y, ink.x, ink.y) < p.r + ink.r - 4) {
        state.hp -= 1;
        state.invuln = 1.4;
        state.shake = 10;
        spawnParticles(p.x, p.y, "#8f2d24", 16, 120);
        if (state.hp <= 0) {
          endGame("Fading marginalia ink blotted out your radiant sensor.");
          return;
        }
      }
    }

    syncHud();
  }

  function drawManuscriptFrame() {
    // Parchment margin background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#ead8b0");
    bg.addColorStop(1, "#cfb47f");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle ruled lines on margins
    ctx.strokeStyle = "rgba(102, 70, 38, 0.16)";
    ctx.lineWidth = 1;
    for (let y = 18; y < H; y += 22) {
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(W - 14, y);
      ctx.stroke();
    }

    // Gold inner border around dark chamber
    ctx.fillStyle = "#120d14";
    ctx.fillRect(CHAMBER.x, CHAMBER.y, CHAMBER.w, CHAMBER.h);

    // Subtle low-contrast chamber masonry & astrolabe arcs (keeps usable objects prominent)
    ctx.save();
    ctx.strokeStyle = "rgba(186, 152, 92, 0.08)";
    ctx.lineWidth = 1;
    const cx = CHAMBER.x + CHAMBER.w / 2;
    const cy = CHAMBER.y + CHAMBER.h / 2;
    for (const r of [90, 170, 250]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, CHAMBER.y);
    ctx.lineTo(cx, CHAMBER.y + CHAMBER.h);
    ctx.moveTo(CHAMBER.x, cy);
    ctx.lineTo(CHAMBER.x + CHAMBER.w, cy);
    ctx.stroke();
    ctx.restore();

    // Folio label etched on top parchment margin
    ctx.fillStyle = "#6e4b28";
    ctx.font = "italic bold 13px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cfg = LEVEL_CONFIGS[state.page];
    const folioLabel = cfg ? cfg.title : `Folio ${state.page}`;
    ctx.fillText(folioLabel, W / 2, CHAMBER.y / 2);

    ctx.strokeStyle = "#c9963b";
    ctx.lineWidth = 4;
    ctx.strokeRect(CHAMBER.x, CHAMBER.y, CHAMBER.w, CHAMBER.h);

    // Corner flourishes
    const corners = [
      [CHAMBER.x, CHAMBER.y],
      [CHAMBER.x + CHAMBER.w, CHAMBER.y],
      [CHAMBER.x, CHAMBER.y + CHAMBER.h],
      [CHAMBER.x + CHAMBER.w, CHAMBER.y + CHAMBER.h],
    ];
    ctx.fillStyle = "#8f2d24";
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e6b95c";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function render() {
    ctx.save();
    if (state.shake > 0 && !prefersReducedMotion) {
      ctx.translate(rand(-state.shake, state.shake), rand(-state.shake, state.shake));
    }

    drawManuscriptFrame();

    // Clip to dark chamber
    ctx.save();
    ctx.beginPath();
    ctx.rect(CHAMBER.x + 2, CHAMBER.y + 2, CHAMBER.w - 4, CHAMBER.h - 4);
    ctx.clip();

    // Radiant chamber background glow
    const p = state.player;
    const glow = ctx.createRadialGradient(p.x, p.y, 12, p.x, p.y, 260);
    glow.addColorStop(0, "rgba(232, 185, 84, 0.22)");
    glow.addColorStop(1, "rgba(22, 17, 22, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(CHAMBER.x, CHAMBER.y, CHAMBER.w, CHAMBER.h);

    // Radiant sensor cone beam
    const beamLen = 290;
    const spread = 0.26 + state.pulseFlash * 0.4;
    const beamGrad = ctx.createRadialGradient(p.x, p.y, 8, p.x, p.y, beamLen);
    beamGrad.addColorStop(0, `rgba(255, 222, 130, ${0.42 + state.pulseFlash})`);
    beamGrad.addColorStop(1, "rgba(235, 165, 65, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.arc(p.x, p.y, beamLen, p.angle - spread, p.angle + spread);
    ctx.closePath();
    ctx.fill();

    // Hidden heat sources / parchment seal bolometers (distinct idle, selected, completed states)
    for (const seal of state.seals) {
      const isSelected = seal.status === "selected";
      const isCompleted = seal.status === "completed";
      const heatAlpha = isCompleted ? 0.95 : 0.16 + seal.reveal * 0.78 + 0.06 * Math.sin(seal.pulse);

      const sealGlow = ctx.createRadialGradient(seal.x, seal.y, 4, seal.x, seal.y, seal.r + (isSelected ? 30 : 22));
      if (isCompleted) {
        sealGlow.addColorStop(0, "rgba(255, 214, 102, 0.7)");
        sealGlow.addColorStop(1, "rgba(255, 214, 102, 0)");
      } else if (isSelected) {
        sealGlow.addColorStop(0, "rgba(255, 168, 76, 0.75)");
        sealGlow.addColorStop(1, "rgba(204, 82, 46, 0)");
      } else {
        sealGlow.addColorStop(0, `rgba(180, 72, 42, ${heatAlpha})`);
        sealGlow.addColorStop(1, "rgba(143, 45, 36, 0)");
      }
      ctx.fillStyle = sealGlow;
      ctx.beginPath();
      ctx.arc(seal.x, seal.y, seal.r + (isSelected ? 30 : 22), 0, Math.PI * 2);
      ctx.fill();

      // Wax seal circle
      ctx.beginPath();
      ctx.arc(seal.x, seal.y, seal.r, 0, Math.PI * 2);
      ctx.fillStyle = isCompleted
        ? "#c9963b"
        : isSelected
          ? "#c24f2c"
          : `rgba(143, 45, 36, ${Math.max(0.28, heatAlpha)})`;
      ctx.fill();
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.strokeStyle = isCompleted
        ? "#fff4cf"
        : isSelected
          ? "#ffe08a"
          : `rgba(240, 200, 120, ${Math.max(0.3, heatAlpha)})`;
      ctx.stroke();

      // Selected dashed reticle
      if (isSelected) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(seal.x, seal.y, seal.r + 11, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 224, 138, 0.9)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Completed double-ring emblem + clear success outline
      if (isCompleted) {
        ctx.beginPath();
        const extraR = seal.successAnim > 0 && !prefersReducedMotion ? (0.6 - seal.successAnim) * 26 : 0;
        ctx.arc(seal.x, seal.y, seal.r + 5 + extraR, 0, Math.PI * 2);
        ctx.strokeStyle = "#fff4cf";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = "#fff4cf";
        ctx.font = "bold 16px Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("✦", seal.x, seal.y + 1);
      }

      // Progress ring
      if (!isCompleted && seal.reveal > 0) {
        ctx.beginPath();
        ctx.arc(seal.x, seal.y, seal.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * seal.reveal);
        ctx.strokeStyle = "#ffd977";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    // First-interaction hint (removed automatically once the first seal is mapped)
    if (!state.firstSealMapped && state.mode === "playing") {
      const targetSeal = state.seals.find((s) => !s.mapped);
      if (targetSeal) {
        const hx = targetSeal.x;
        const hy = targetSeal.y - targetSeal.r - 24;
        ctx.save();
        ctx.font = "bold 12px Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const text = "Aim beam here";
        const tw = ctx.measureText(text).width + 16;
        ctx.fillStyle = "rgba(245, 232, 200, 0.94)";
        ctx.strokeStyle = "#c9963b";
        ctx.lineWidth = 1.5;
        ctx.fillRect(hx - tw / 2, hy - 11, tw, 22);
        ctx.strokeRect(hx - tw / 2, hy - 11, tw, 22);
        ctx.fillStyle = "#2a1d14";
        ctx.fillText(text, hx, hy + 1);
        ctx.restore();
      }
    }

    // Lower control levers (distinct idle, selected, completed, submerged states)
    for (const lever of state.levers) {
      const isSelected = lever.status === "selected";
      const isCompleted = lever.status === "completed";
      const isSubmerged = lever.status === "submerged";

      ctx.save();
      ctx.translate(lever.x, lever.y);
      if (isSelected) {
        ctx.fillStyle = "rgba(255, 216, 110, 0.22)";
        ctx.fillRect(-23, -27, 46, 54);
      }

      ctx.fillStyle = isSubmerged ? "#39464f" : isCompleted ? "#495439" : "#6b4c2d";
      ctx.strokeStyle = isSubmerged
        ? "#5a7282"
        : isSelected
          ? "#ffe48f"
          : isCompleted
            ? "#9ac27e"
            : "#e3b559";
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.fillRect(-16, -20, 32, 40);
      ctx.strokeRect(-16, -20, 32, 40);

      // Lever arm
      const armY = isCompleted || lever.pulled > 0 ? 10 : -10;
      ctx.strokeStyle = isSubmerged ? "#6f8696" : isCompleted ? "#d4e8bf" : "#f0cf84";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, armY);
      ctx.stroke();

      ctx.fillStyle = isSubmerged ? "#4e6473" : isCompleted ? "#6ca156" : "#c93f32";
      ctx.beginPath();
      ctx.arc(0, armY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Rising water overlay
    const waterY = CHAMBER.y + CHAMBER.h * (1 - state.waterLevel);
    const waterGrad = ctx.createLinearGradient(0, waterY, 0, CHAMBER.y + CHAMBER.h);
    waterGrad.addColorStop(0, "rgba(38, 92, 122, 0.72)");
    waterGrad.addColorStop(1, "rgba(18, 42, 62, 0.92)");
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.moveTo(CHAMBER.x, CHAMBER.y + CHAMBER.h);
    for (let x = CHAMBER.x; x <= CHAMBER.x + CHAMBER.w; x += 20) {
      const wave = Math.sin(x * 0.03 + state.time * 2.5) * 4;
      ctx.lineTo(x, waterY + wave);
    }
    ctx.lineTo(CHAMBER.x + CHAMBER.w, CHAMBER.y + CHAMBER.h);
    ctx.closePath();
    ctx.fill();

    // Fading marginalia ink hazards
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const ink of state.inks) {
      ctx.save();
      ctx.globalAlpha = ink.alpha;
      ctx.fillStyle = "#120c14";
      ctx.beginPath();
      ctx.arc(ink.x, ink.y, ink.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#8d79b5";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#d9c8f5";
      ctx.font = `bold ${Math.round(ink.r * 1.1)}px Georgia, serif`;
      ctx.fillText(ink.glyph, ink.x, ink.y + 1);
      ctx.restore();
    }

    // Player radiant sensor
    ctx.save();
    ctx.translate(p.x, p.y);
    if (state.invuln > 0 && Math.floor(state.time * 12) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.rotate(p.angle);
    ctx.fillStyle = "#e0b04e";
    ctx.strokeStyle = "#fff1c2";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sensor lens pointer
    ctx.fillStyle = "#8f2d24";
    ctx.beginPath();
    ctx.moveTo(p.r + 8, 0);
    ctx.lineTo(4, -7);
    ctx.lineTo(4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Distinct invalid-action cue (crimson ring + X at miss coordinates)
    for (const m of state.missMarkers) {
      ctx.save();
      ctx.globalAlpha = clamp(m.life / 0.7, 0, 1);
      const radius = prefersReducedMotion ? 12 : 12 + (0.7 - m.life) * 16;
      ctx.strokeStyle = "#d9534f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(m.x - 5, m.y - 5);
      ctx.lineTo(m.x + 5, m.y + 5);
      ctx.moveTo(m.x + 5, m.y - 5);
      ctx.lineTo(m.x - 5, m.y + 5);
      ctx.stroke();
      ctx.restore();
    }

    // Distance-based bolometer heat reading readout
    if (state.mode === "playing") {
      ctx.save();
      ctx.fillStyle = "rgba(245, 232, 200, 0.92)";
      ctx.strokeStyle = "#c9963b";
      ctx.lineWidth = 1.5;
      ctx.fillRect(CHAMBER.x + 12, CHAMBER.y + 12, 118, 26);
      ctx.strokeRect(CHAMBER.x + 12, CHAMBER.y + 12, 118, 26);
      ctx.fillStyle = state.heatReading > 65 ? "#8f2d24" : "#2a1d14";
      ctx.font = "bold 12px Georgia, serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(`Heat: ${state.heatReading}%`, CHAMBER.x + 22, CHAMBER.y + 25);
      ctx.restore();
    }

    // Help banner (toggled with H)
    if (state.showHelp && state.mode === "playing") {
      ctx.save();
      ctx.fillStyle = "rgba(245, 232, 200, 0.94)";
      ctx.strokeStyle = "#c9963b";
      ctx.lineWidth = 1.5;
      ctx.fillRect(CHAMBER.x + 140, CHAMBER.y + 12, CHAMBER.w - 280, 26);
      ctx.strokeRect(CHAMBER.x + 140, CHAMBER.y + 12, CHAMBER.w - 280, 26);
      ctx.fillStyle = "#2a1d14";
      ctx.font = "bold 12px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Aim beam at wax seals to map · Click/Space near levers to drain tide · H: Hide", W / 2, CHAMBER.y + 25);
      ctx.restore();
    }

    // Visible tide warning (last 3 seconds before surge)
    const cfg = LEVEL_CONFIGS[state.page];
    const tideOn = cfg ? cfg.tideActive : state.page > 1;
    if (state.mode === "playing" && tideOn && state.tideTimer <= 3.0) {
      ctx.save();
      const pulse = 0.65 + 0.35 * Math.sin(state.time * 10);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "rgba(143, 45, 36, 0.92)";
      ctx.strokeStyle = "#ffd977";
      ctx.lineWidth = 1.5;
      ctx.fillRect(W / 2 - 145, CHAMBER.y + 12, 290, 26);
      ctx.strokeRect(W / 2 - 145, CHAMBER.y + 12, 290, 26);
      ctx.fillStyle = "#fff3da";
      ctx.font = "bold 12px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`⚠ Tide Surge in ${Math.ceil(state.tideTimer)}s — Pull Lower Lever`, W / 2, CHAMBER.y + 25);
      ctx.restore();
    }

    // Particles
    for (const pt of state.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // end chamber clip
    ctx.restore(); // end shake
  }

  // Single requestAnimationFrame loop
  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    render();

    rafId = window.requestAnimationFrame(loop);
  }

  function updatePointer(evt) {
    updateCanvasBounds();
    const scaleX = canvasBounds.width > 0 ? W / canvasBounds.width : 1;
    const scaleY = canvasBounds.height > 0 ? H / canvasBounds.height : 1;
    pointer.x = clamp((evt.clientX - canvasBounds.left) * scaleX, 0, W);
    pointer.y = clamp((evt.clientY - canvasBounds.top) * scaleY, 0, H);
  }

  function clearHeldInputs() {
    keys.clear();
    pointer.down = false;
  }

  function actionPulse() {
    triggerPulse();
  }

  canvas.addEventListener("mousemove", updatePointer);
  canvas.addEventListener("mousedown", (evt) => {
    ensureAudioContext();
    updatePointer(evt);
    pointer.down = true;
    actionPulse();
  });
  window.addEventListener("mouseup", () => {
    pointer.down = false;
  });

  window.addEventListener("keydown", (evt) => {
    keys.add(evt.code);
    if ((evt.code === "Space" || evt.code === "Enter") && state.mode === "playing" && !evt.repeat) {
      evt.preventDefault();
      actionPulse();
    } else if (evt.code === "KeyR" && !evt.repeat) {
      evt.preventDefault();
      if (state.mode === "final_victory" || state.mode === "menu") {
        startGame();
      } else {
        restartCurrentStage();
      }
    } else if (evt.code === "KeyH" && !evt.repeat) {
      evt.preventDefault();
      state.showHelp = !state.showHelp;
    } else if (evt.code === "KeyM" && !evt.repeat) {
      evt.preventDefault();
      toggleMute();
    }
  });
  window.addEventListener("keyup", (evt) => {
    keys.delete(evt.code);
  });

  window.addEventListener("blur", clearHeldInputs);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearHeldInputs();
  });

  muteBtn.addEventListener("click", toggleMute);

  startBtn.addEventListener("click", () => {
    ensureAudioContext();
    if (state.mode === "victory") {
      state.mode = "playing";
      state.waterStep = 0;
      state.tideTimer = TIDE_INTERVAL;
      state.warningPlayedForCycle = false;
      setupPage(2);
      overlay.classList.add("hidden");
      overlayScore.classList.add("hidden");
      retryBtn.classList.add("hidden");
      syncHud();
    } else if (state.mode === "gameover") {
      restartCurrentStage();
    } else {
      startGame();
    }
  });
  retryBtn.addEventListener("click", restartCurrentStage);

  // Initialize and start the single rAF loop
  setupPage(1);
  syncHud();
  rafId = window.requestAnimationFrame(loop);
})();
