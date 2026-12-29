// Cryo Heliostat — Core 2D Game Engine (Phase 1 Foundation)

(function () {
  const DIRS = [
    { dx: 1, dy: 0 },   // 0 E
    { dx: 1, dy: 1 },   // 1 SE
    { dx: 0, dy: 1 },   // 2 S
    { dx: -1, dy: 1 },  // 3 SW
    { dx: -1, dy: 0 },  // 4 W
    { dx: -1, dy: -1 }, // 5 NW
    { dx: 0, dy: -1 },  // 6 N
    { dx: 1, dy: -1 }   // 7 NE
  ];

  // Angle lookup: 0="—", 1="\\", 2="|", 3="/"
  function reflectDir(dir, angle) {
    const { dx, dy } = DIRS[dir];
    let rdx = dx;
    let rdy = dy;
    if (angle === 0) {
      // horizontal mirror: flip dy
      rdy = -dy;
    } else if (angle === 1) {
      // backslash "\" : swap dx, dy
      rdx = dy;
      rdy = dx;
    } else if (angle === 2) {
      // vertical mirror: flip dx
      rdx = -dx;
    } else if (angle === 3) {
      // slash "/" : swap and negate
      rdx = -dy;
      rdy = -dx;
    }
    if (rdx === dx && rdy === dy) return null; // grazing pass-through
    for (let i = 0; i < DIRS.length; i++) {
      if (DIRS[i].dx === rdx && DIRS[i].dy === rdy) return i;
    }
    return null;
  }

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const hudSector = document.getElementById("hudSector");
  const hudCores = document.getElementById("hudCores");
  const hudProgressFill = document.getElementById("hudProgressFill");
  const hudTimer = document.getElementById("hudTimer");
  const hudEmp = document.getElementById("hudEmp");
  const hudMoves = document.getElementById("hudMoves");
  const hudPar = document.getElementById("hudPar");
  const sectorTip = document.getElementById("sectorTip");
  const menuTelemetry = document.getElementById("menuTelemetry");
  const btnMenuAudio = document.getElementById("btnMenuAudio");

  function updateMenuTelemetry() {
    if (!menuTelemetry) return;
    let totalStars = 0;
    for (const lvl of LEVELS) {
      totalStars += progress[lvl.id] || 0;
    }
    menuTelemetry.textContent = `STARS ★ ${totalStars} / ${LEVELS.length * 3}`;
  }

  const titleOverlay = document.getElementById("titleOverlay");
  const instructionsOverlay = document.getElementById("instructionsOverlay");
  const sectorOverlay = document.getElementById("sectorOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const completeOverlay = document.getElementById("completeOverlay");
  const victoryOverlay = document.getElementById("victoryOverlay");
  const sectorGrid = document.getElementById("sectorGrid");

  const completeTitle = document.getElementById("completeTitle");
  const completeMoves = document.getElementById("completeMoves");
  const completePar = document.getElementById("completePar");
  const completeRating = document.getElementById("completeRating");

  // Game state
  let currentLevelIdx = 0;
  let state = null;
  let hoverCell = null;
  let selectedMirrorIdx = 0;
  let lastUsedSwitch = null;
  let empTimer = 8.0;
  let empWave = null;
  let sectorElapsed = 0;
  let transitionAlpha = 0;
  let beamSegments = [];
  let bouncePoints = [];
  let energizedCores = new Set();
  let hitMirrors = new Set();
  let lastEnergizedCount = 0;
  let moves = 0;
  let levelSolved = false;
  let paused = false;
  let started = false;
  let animTime = 0;
  let lastTime = performance.now();

  // Particles (ambient frost + beam sparks)
  const frostParticles = [];
  const sparkParticles = [];
  for (let i = 0; i < 42; i++) {
    frostParticles.push({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 0.012,
      vy: 0.008 + Math.random() * 0.018,
      alpha: 0.12 + Math.random() * 0.28
    });
  }

  const tutorialBanner = document.getElementById("tutorialBanner");
  const tutStepBadge = document.getElementById("tutStepBadge");
  const tutText = document.getElementById("tutText");
  const btnTutNext = document.getElementById("btnTutNext");
  const btnTutDismiss = document.getElementById("btnTutDismiss");

  const TUTORIAL_STEPS = [
    "Follow the amber solar beam from the emitter to the heliostat mirror.",
    "Left-click the mirror (or press E / Space) to rotate it 45° clockwise; right-click or Q for counter-clockwise.",
    "Align the mirror to a / angle so the beam travels north and energizes the cryo-core!"
  ];
  let tutStepIdx = 0;
  let tutDismissed = false;

  function updateTutorialBanner() {
    if (!tutorialBanner) return;
    const show = started && state && state.id === 1 && !levelSolved && !tutDismissed;
    tutorialBanner.classList.toggle("hidden", !show);
    if (show) {
      tutStepBadge.textContent = `STEP ${tutStepIdx + 1} / ${TUTORIAL_STEPS.length}`;
      tutText.textContent = TUTORIAL_STEPS[tutStepIdx];
      btnTutNext.textContent = tutStepIdx < TUTORIAL_STEPS.length - 1 ? "NEXT →" : "GOT IT";
    }
  }

  if (btnTutNext) {
    btnTutNext.addEventListener("click", () => {
      if (tutStepIdx < TUTORIAL_STEPS.length - 1) {
        tutStepIdx++;
      } else {
        tutDismissed = true;
      }
      updateTutorialBanner();
    });
  }
  if (btnTutDismiss) {
    btnTutDismiss.addEventListener("click", () => {
      tutDismissed = true;
      updateTutorialBanner();
    });
  }

  // Persistence for best star ratings
  const STORAGE_KEY = "cryo_heliostat_progress_v1";
  let progress = {};
  try {
    progress = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch (e) {
    progress = {};
  }
  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (e) { }
  }

  // Board layout metrics
  let layout = { x: 0, y: 0, w: 0, h: 0, cell: 64 };
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padX = 48;
    const padY = 40;
    const availW = Math.max(200, rect.width - padX * 2);
    const availH = Math.max(200, rect.height - padY * 2);
    const cell = Math.floor(Math.min(availW / GRID_COLS, availH / GRID_ROWS));
    const boardW = cell * GRID_COLS;
    const boardH = cell * GRID_ROWS;
    layout = {
      x: Math.floor((rect.width - boardW) / 2),
      y: Math.floor((rect.height - boardH) / 2),
      w: boardW,
      h: boardH,
      cell
    };
  }

  function loadLevel(idx) {
    currentLevelIdx = idx;
    const def = LEVELS[idx];
    state = {
      id: def.id,
      name: def.name,
      par: def.par,
      tip: def.tip,
      emitter: { ...def.emitter },
      cores: def.cores.map((c, idx) => ({
        ...c,
        charge: 0,
        railAxis: idx % 2 === 0 ? "y" : "x",
        railAmp: def.id === 1 ? 0.14 : 0.16,
        railSpeed: 1.4 + (def.id - 1) * 0.25 + idx * 0.35
      })),
      walls: def.walls.map((w) => ({ ...w })),
      fractures: (def.fractures || []).map((f) => ({ ...f })),
      mirrors: def.mirrors.map((m) => ({
        ...m,
        visualAngle: m.angle * (Math.PI / 4)
      })),
      switches: (def.switches || []).map((s) => ({
        ...s,
        spin: 0,
        targetSpin: 0,
        lockedTimer: 0
      }))
    };
    moves = 0;
    levelSolved = false;
    paused = false;
    lastEnergizedCount = 0;
    selectedMirrorIdx = 0;
    lastUsedSwitch = null;
    empTimer = 8.0;
    empWave = null;
    sectorElapsed = 0;
    transitionAlpha = 0.85;
    tutStepIdx = 0;
    tutDismissed = false;
    recomputeBeams();
    updateHUD();
    updateTutorialBanner();
    hideAllOverlays();
  }

  function hideAllOverlays() {
    titleOverlay.classList.add("hidden");
    if (instructionsOverlay) instructionsOverlay.classList.add("hidden");
    sectorOverlay.classList.add("hidden");
    if (pauseOverlay) pauseOverlay.classList.add("hidden");
    completeOverlay.classList.add("hidden");
    victoryOverlay.classList.add("hidden");
  }

  function setPaused(val) {
    if (!started || levelSolved) return;
    paused = val;
    if (pauseOverlay) pauseOverlay.classList.toggle("hidden", !paused);
  }

  function updateHUD() {
    const num = String(state.id).padStart(2, "0");
    const total = String(LEVELS.length).padStart(2, "0");
    hudSector.textContent = `${num} / ${total}`;
    hudCores.textContent = `${energizedCores.size} / ${state.cores.length}`;
    if (hudProgressFill) {
      const pct = state.cores.length > 0 ? (energizedCores.size / state.cores.length) * 100 : 0;
      hudProgressFill.style.width = `${pct}%`;
    }
    hudMoves.textContent = moves;
    hudPar.textContent = state.par;
    sectorTip.textContent = state.tip;
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function recomputeBeams() {
    beamSegments = [];
    bouncePoints = [];
    energizedCores = new Set();
    hitMirrors = new Set();

    const queue = [
      {
        x: state.emitter.x,
        y: state.emitter.y,
        dir: state.emitter.dir,
        depth: 0
      }
    ];
    const visited = new Set();
    const MAX_DEPTH = 32;

    while (queue.length > 0) {
      const ray = queue.shift();
      if (ray.depth > MAX_DEPTH) continue;
      const key = `${ray.x},${ray.y},${ray.dir}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const { dx, dy } = DIRS[ray.dir];
      let cx = ray.x;
      let cy = ray.y;
      let segStartX = cx;
      let segStartY = cy;

      for (let step = 0; step < 30; step++) {
        const nx = cx + dx;
        const ny = cy + dy;

        if (nx < 0 || nx >= GRID_COLS || ny < 0 || ny >= GRID_ROWS) {
          // Stop at vault wall edge
          beamSegments.push({
            x1: segStartX,
            y1: segStartY,
            x2: cx + dx * 0.45,
            y2: cy + dy * 0.45
          });
          break;
        }

        // Check wall
        if (state.walls.some((w) => w.x === nx && w.y === ny)) {
          beamSegments.push({
            x1: segStartX,
            y1: segStartY,
            x2: nx - dx * 0.42,
            y2: ny - dy * 0.42
          });
          spawnSparks(nx - dx * 0.42, ny - dy * 0.42, 4);
          break;
        }

        // Check frost fracture hazard (shatters/absorbs beam)
        if (state.fractures.some((f) => f.x === nx && f.y === ny)) {
          beamSegments.push({
            x1: segStartX,
            y1: segStartY,
            x2: nx,
            y2: ny
          });
          spawnSparks(nx, ny, 6);
          break;
        }

        // Check cryo core
        const coreIdx = state.cores.findIndex((c) => c.x === nx && c.y === ny);
        if (coreIdx !== -1) {
          energizedCores.add(coreIdx);
          beamSegments.push({ x1: segStartX, y1: segStartY, x2: nx, y2: ny });
          break;
        }

        // Check mirror / splitter
        const mirrorIdx = state.mirrors.findIndex((m) => m.x === nx && m.y === ny);
        if (mirrorIdx !== -1) {
          const mirror = state.mirrors[mirrorIdx];
          hitMirrors.add(mirrorIdx);
          bouncePoints.push({ x: nx, y: ny, type: mirror.type });
          beamSegments.push({ x1: segStartX, y1: segStartY, x2: nx, y2: ny });
          const rdir = reflectDir(ray.dir, mirror.angle);
          if (mirror.type === "splitter") {
            // Transmit straight through
            queue.push({ x: nx, y: ny, dir: ray.dir, depth: ray.depth + 1 });
            // Reflect
            if (rdir !== null) {
              queue.push({ x: nx, y: ny, dir: rdir, depth: ray.depth + 1 });
            }
          } else {
            if (rdir !== null) {
              queue.push({ x: nx, y: ny, dir: rdir, depth: ray.depth + 1 });
            } else {
              // Grazing along mirror surface continues straight
              queue.push({ x: nx, y: ny, dir: ray.dir, depth: ray.depth + 1 });
            }
          }
          break;
        }

        cx = nx;
        cy = ny;
      }
    }

    if (energizedCores.size > lastEnergizedCount) {
      window.cryoAudio.playCoreLock();
    }
    lastEnergizedCount = energizedCores.size;

    updateHUD();
  }

  function handleSectorComplete() {
    window.cryoAudio.playSectorComplete();
    const stars = moves <= state.par ? 3 : moves <= state.par + 2 ? 2 : 1;
    const prev = progress[state.id] || 0;
    if (stars > prev) {
      progress[state.id] = stars;
      saveProgress();
      updateMenuTelemetry();
    }
    setTimeout(() => {
      if (currentLevelIdx === LEVELS.length - 1) {
        let totalStars = 0;
        for (const lvl of LEVELS) totalStars += progress[lvl.id] || 0;
        const vs = document.getElementById("victoryStars");
        const vsec = document.getElementById("victorySectors");
        if (vs) vs.textContent = `★ ${totalStars} / ${LEVELS.length * 3}`;
        if (vsec) vsec.textContent = `${LEVELS.length} / ${LEVELS.length}`;
        victoryOverlay.classList.remove("hidden");
      } else {
        completeTitle.textContent = `Sector ${String(state.id).padStart(2, "0")} Stabilized`;
        completeMoves.textContent = moves;
        completePar.textContent = state.par;
        completeRating.textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
        completeOverlay.classList.remove("hidden");
      }
    }, 450);
  }

  function spawnSparks(gx, gy, count) {
    for (let i = 0; i < count; i++) {
      if (sparkParticles.length > 80) break;
      const a = Math.random() * Math.PI * 2;
      const sp = 0.6 + Math.random() * 1.8;
      sparkParticles.push({
        gx,
        gy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6
      });
    }
  }

  function screenToCell(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const cx = Math.floor((px - layout.x) / layout.cell);
    const cy = Math.floor((py - layout.y) / layout.cell);
    if (cx < 0 || cx >= GRID_COLS || cy < 0 || cy >= GRID_ROWS) return null;
    return { x: cx, y: cy };
  }

  function rotateMirrorAt(cell, delta) {
    if (!cell || levelSolved || paused) return;
    // Check frost-valve switch first
    const sw = state.switches.find((s) => s.x === cell.x && s.y === cell.y);
    if (sw && state.mirrors[sw.targetMirror]) {
      if (sw.lockedTimer > 0) {
        spawnSparks(sw.x, sw.y, 4);
        return;
      }
      lastUsedSwitch = sw;
      sw.targetSpin += delta * (Math.PI / 2);
      selectedMirrorIdx = sw.targetMirror;
      const mirror = state.mirrors[sw.targetMirror];
      mirror.angle = (mirror.angle + delta + 4) % 4;
      moves++;
      window.cryoAudio.playSwitch();
      spawnSparks(sw.x, sw.y, 5);
      spawnSparks(mirror.x, mirror.y, 5);
      recomputeBeams();
      return;
    }

    const idx = state.mirrors.findIndex((m) => m.x === cell.x && m.y === cell.y);
    if (idx === -1) return;
    selectedMirrorIdx = idx;
    const mirror = state.mirrors[idx];
    mirror.angle = (mirror.angle + delta + 4) % 4;
    moves++;
    window.cryoAudio.playRotate();
    spawnSparks(mirror.x, mirror.y, 6);
    recomputeBeams();
  }

  function rotateSelectedMirror(delta) {
    if (!state || levelSolved || state.mirrors.length === 0) return;
    const mirror = state.mirrors[selectedMirrorIdx % state.mirrors.length];
    if (!mirror) return;
    mirror.angle = (mirror.angle + delta + 4) % 4;
    moves++;
    window.cryoAudio.playRotate();
    spawnSparks(mirror.x, mirror.y, 6);
    recomputeBeams();
  }

  // Rendering helpers
  function cellCenter(gx, gy) {
    return {
      x: layout.x + (gx + 0.5) * layout.cell,
      y: layout.y + (gy + 0.5) * layout.cell
    };
  }

  function render(dt) {
    animTime += dt;
    if (started && !levelSolved && !paused && state) {
      sectorElapsed += dt;
      if (hudTimer) hudTimer.textContent = formatTime(sectorElapsed);
      if (hudEmp) {
        hudEmp.textContent = state.switches.length > 0 ? `${Math.ceil(empTimer)}s` : "OFF";
      }
    }
    const rect = canvas.parentElement.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);

    // 1. Vault frame & metallic floor
    const { x, y, w, h, cell } = layout;
    ctx.save();
    ctx.fillStyle = "#081423";
    ctx.fillRect(x - 10, y - 10, w + 20, h + 20);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 10, y - 10, w + 20, h + 20);

    // Inner grid tiles
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const tx = x + c * cell;
        const ty = y + r * cell;
        ctx.fillStyle = (r + c) % 2 === 0 ? "#0a192c" : "#091626";
        ctx.fillRect(tx, ty, cell, cell);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
        ctx.lineWidth = 1;
        ctx.strokeRect(tx, ty, cell, cell);
      }
    }

    // Hover highlight
    if (hoverCell && state) {
      const hasInteractive =
        state.mirrors.some((m) => m.x === hoverCell.x && m.y === hoverCell.y) ||
        state.switches.some((s) => s.x === hoverCell.x && s.y === hoverCell.y);
      if (hasInteractive) {
        const hx = x + hoverCell.x * cell;
        const hy = y + hoverCell.y * cell;
        ctx.fillStyle = "rgba(56, 189, 248, 0.12)";
        ctx.fillRect(hx + 2, hy + 2, cell - 4, cell - 4);
        ctx.strokeStyle = "rgba(125, 211, 252, 0.7)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(hx + 3, hy + 3, cell - 6, cell - 6);
      }
    }

    // Keyboard-selected mirror reticle (pulsing cyan ring)
    if (started && state && state.mirrors[selectedMirrorIdx]) {
      const sel = state.mirrors[selectedMirrorIdx];
      const sc = cellCenter(sel.x, sel.y);
      const pulseR = cell * (0.38 + Math.sin(animTime * 5) * 0.03);
      ctx.save();
      ctx.strokeStyle = "rgba(125, 211, 252, 0.72)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (state) {
      // 2. Solar-Thermal Heliostat Beams
      ctx.save();
      ctx.lineCap = "round";
      const pulse = 0.85 + Math.sin(animTime * 6) * 0.15;
      for (const seg of beamSegments) {
        const p1 = cellCenter(seg.x1, seg.y1);
        const p2 = cellCenter(seg.x2, seg.y2);

        // Outer glow
        ctx.strokeStyle = `rgba(251, 191, 36, ${0.26 * pulse})`;
        ctx.lineWidth = Math.max(10, cell * 0.22);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Mid beam
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = Math.max(4, cell * 0.08);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Hot core
        ctx.strokeStyle = "#fef3c7";
        ctx.lineWidth = Math.max(1.8, cell * 0.032);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Traveling photon pulse showing direction of light propagation
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 12) {
          const t = (animTime * 1.45) % 1;
          const fx = p1.x + dx * t;
          const fy = p1.y + dy * t;
          const fg = ctx.createRadialGradient(fx, fy, 1, fx, fy, 9);
          fg.addColorStop(0, "rgba(255, 255, 255, 0.95)");
          fg.addColorStop(0.5, "rgba(251, 191, 36, 0.55)");
          fg.addColorStop(1, "rgba(251, 191, 36, 0)");
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(fx, fy, 9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Specular bounce flares at reflection / split points
      for (const bp of bouncePoints) {
        const p = cellCenter(bp.x, bp.y);
        const fr = (bp.type === "splitter" ? 16 : 12) + Math.sin(animTime * 10) * 2;
        const bg = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, fr);
        bg.addColorStop(0, "rgba(255, 251, 235, 0.9)");
        bg.addColorStop(0.45, "rgba(251, 191, 36, 0.45)");
        bg.addColorStop(1, "rgba(251, 191, 36, 0)");
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, fr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Ice Walls / Cryo Bulkheads
      for (const wall of state.walls) {
        const wx = x + wall.x * cell;
        const wy = y + wall.y * cell;
        const pad = Math.max(3, cell * 0.06);
        const bw = cell - pad * 2;
        const bh = cell - pad * 2;

        // Crystalline ice-wall gradient
        const wg = ctx.createLinearGradient(wx + pad, wy + pad, wx + pad + bw, wy + pad + bh);
        wg.addColorStop(0, "#1f4769");
        wg.addColorStop(0.5, "#14314c");
        wg.addColorStop(1, "#0d2136");
        ctx.fillStyle = wg;
        ctx.fillRect(wx + pad, wy + pad, bw, bh);

        // Frosted inner facet highlight
        ctx.fillStyle = "rgba(186, 230, 253, 0.14)";
        ctx.beginPath();
        ctx.moveTo(wx + pad, wy + pad);
        ctx.lineTo(wx + pad + bw, wy + pad);
        ctx.lineTo(wx + pad + bw * 0.65, wy + pad + bh * 0.35);
        ctx.lineTo(wx + pad, wy + pad + bh * 0.6);
        ctx.closePath();
        ctx.fill();

        // Outer rim
        ctx.strokeStyle = "rgba(125, 211, 252, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(wx + pad, wy + pad, bw, bh);

        // Subtle glowing cryo core vent dot
        ctx.fillStyle = "rgba(56, 189, 248, 0.5)";
        ctx.fillRect(wx + cell * 0.5 - 3, wy + cell * 0.5 - 1.5, 6, 3);
      }

      // 3b. Brittle Frost Fracture Hazards
      for (const frac of state.fractures) {
        const fx = x + frac.x * cell;
        const fy = y + frac.y * cell;
        const pad = Math.max(4, cell * 0.08);
        const pulse = 0.45 + Math.sin(animTime * 4 + frac.x + frac.y) * 0.25;

        ctx.save();
        ctx.fillStyle = `rgba(244, 63, 94, ${0.08 * pulse})`;
        ctx.fillRect(fx + pad, fy + pad, cell - pad * 2, cell - pad * 2);
        ctx.strokeStyle = `rgba(248, 113, 113, ${0.5 * pulse})`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(fx + pad, fy + pad, cell - pad * 2, cell - pad * 2);
        ctx.setLineDash([]);

        // Jagged brittle ice fissure lines
        ctx.strokeStyle = "rgba(224, 242, 254, 0.72)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(fx + cell * 0.18, fy + cell * 0.22);
        ctx.lineTo(fx + cell * 0.48, fy + cell * 0.46);
        ctx.lineTo(fx + cell * 0.42, fy + cell * 0.62);
        ctx.lineTo(fx + cell * 0.80, fy + cell * 0.78);
        ctx.moveTo(fx + cell * 0.48, fy + cell * 0.46);
        ctx.lineTo(fx + cell * 0.76, fy + cell * 0.28);
        ctx.stroke();
        ctx.restore();
      }

      // 4. Emitter
      drawEmitter(state.emitter);

      // 5. Moving Cryo Energy Collectors
      let allCharged = state.cores.length > 0;
      state.cores.forEach((core, idx) => {
        const isLit = energizedCores.has(idx);
        if (!paused) {
          core.charge = Math.max(0, Math.min(1, core.charge + (isLit ? dt * 0.9 : -dt * 0.35)));
        }
        if (core.charge < 1) allCharged = false;
        drawCore(core, isLit);
      });

      if (!levelSolved && started && allCharged) {
        levelSolved = true;
        updateTutorialBanner();
        handleSectorComplete();
      }

      // 6. Heliostat Mirrors & Splitters
      state.mirrors.forEach((m, idx) => {
        // Smooth visual rotation
        const targetRad = m.angle * (Math.PI / 4);
        let diff = targetRad - m.visualAngle;
        while (diff > Math.PI / 2) diff -= Math.PI;
        while (diff < -Math.PI / 2) diff += Math.PI;
        m.visualAngle += diff * Math.min(1, dt * 16);
        drawMirror(m, hitMirrors.has(idx));
      });

      // 6b. Frost-Valve Switches & Linked Conduit Lines
      state.switches.forEach((sw) => {
        sw.spin += (sw.targetSpin - sw.spin) * Math.min(1, dt * 12);
        if (sw.lockedTimer > 0) sw.lockedTimer = Math.max(0, sw.lockedTimer - dt);
        const isHovered = hoverCell && hoverCell.x === sw.x && hoverCell.y === sw.y;
        drawSwitch(sw, isHovered);
      });

      // 6c. Periodic EMP Pulse (temporarily locks most recently used switch)
      if (started && !levelSolved && !paused && state.switches.length > 0) {
        empTimer -= dt;
        const target = lastUsedSwitch || state.switches[0];

        // Pre-EMP warning glow when pulse is about to fire (< 1.5s)
        if (empTimer > 0 && empTimer <= 1.5 && target) {
          const wp = cellCenter(target.x, target.y);
          const warnAlpha = 0.25 + Math.abs(Math.sin(animTime * 14)) * 0.45;
          ctx.save();
          ctx.strokeStyle = `rgba(251, 113, 133, ${warnAlpha})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(wp.x, wp.y, layout.cell * 0.34, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (empTimer <= 0) {
          empTimer = state.id >= 4 ? 4.5 : state.id === 3 ? 5.0 : 6.5;
          target.lockedTimer = state.id >= 4 ? 3.5 : 3.0;
          window.cryoAudio.playEmp();
          empWave = { x: target.x, y: target.y, r: 0, alpha: 0.9 };
        }
      }
      if (empWave) {
        empWave.r += dt * layout.cell * 5.5;
        empWave.alpha -= dt * 1.15;
        if (empWave.alpha <= 0) {
          empWave = null;
        } else {
          const ep = cellCenter(empWave.x, empWave.y);
          ctx.save();
          ctx.strokeStyle = `rgba(244, 63, 94, ${empWave.alpha})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, empWave.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 7. Ambient frost particles
    for (const p of frostParticles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > 1) {
        p.y = 0;
        p.x = Math.random();
      }
      if (p.x < 0) p.x = 1;
      if (p.x > 1) p.x = 0;
      ctx.fillStyle = `rgba(186, 230, 253, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x * rect.width, p.y * rect.height, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 8. Beam / Mirror sparks
    for (let i = sparkParticles.length - 1; i >= 0; i--) {
      const s = sparkParticles[i];
      s.life -= dt;
      if (s.life <= 0) {
        sparkParticles.splice(i, 1);
        continue;
      }
      s.gx += s.vx * dt * 0.4;
      s.gy += s.vy * dt * 0.4;
      const sp = cellCenter(s.gx, s.gy);
      ctx.fillStyle = `rgba(253, 224, 71, ${s.life / s.maxLife})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 9. Subtle frost edge vignette
    const vig = ctx.createRadialGradient(
      rect.width / 2, rect.height / 2, Math.min(rect.width, rect.height) * 0.35,
      rect.width / 2, rect.height / 2, Math.max(rect.width, rect.height) * 0.72
    );
    vig.addColorStop(0, "rgba(186, 230, 253, 0)");
    vig.addColorStop(1, "rgba(56, 189, 248, 0.08)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, rect.width, rect.height);

    // 10. Smooth sector screen transition fade
    if (transitionAlpha > 0.01) {
      transitionAlpha = Math.max(0, transitionAlpha - dt * 2.2);
      ctx.fillStyle = `rgba(3, 8, 16, ${transitionAlpha})`;
      ctx.fillRect(0, 0, rect.width, rect.height);
    }

    ctx.restore();
  }

  function drawVaultBorderMachinery(x, y, w, h, cell) {
    // Glowing inner border frame
    ctx.strokeStyle = "rgba(56, 189, 248, 0.48)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 10, y - 10, w + 20, h + 20);

    // Outer steel rim
    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 18, y - 18, w + 36, h + 36);

    // Corner cryo stanchions with glowing status LEDs
    const corners = [
      { cx: x - 14, cy: y - 14 },
      { cx: x + w + 14, cy: y - 14 },
      { cx: x - 14, cy: y + h + 14 },
      { cx: x + w + 14, cy: y + h + 14 }
    ];
    const ledPulse = 0.55 + Math.sin(animTime * 4) * 0.45;
    for (const c of corners) {
      ctx.fillStyle = "#162d47";
      ctx.fillRect(c.cx - 6, c.cy - 6, 12, 12);
      ctx.strokeStyle = "rgba(125, 211, 252, 0.5)";
      ctx.strokeRect(c.cx - 6, c.cy - 6, 12, 12);
      ctx.fillStyle = `rgba(56, 189, 248, ${ledPulse})`;
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top & bottom cryogenic cooling pipes with glowing light strips
    const pipeCount = Math.max(3, Math.floor(w / (cell * 2.5)));
    for (let i = 1; i < pipeCount; i++) {
      const px = x + (w * i) / pipeCount;
      ctx.fillStyle = "#11253c";
      ctx.fillRect(px - 14, y - 17, 28, 7);
      ctx.fillStyle = "rgba(56, 189, 248, 0.55)";
      ctx.fillRect(px - 10, y - 14.5, 20, 2);

      ctx.fillStyle = "#11253c";
      ctx.fillRect(px - 14, y + h + 10, 28, 7);
      ctx.fillStyle = "rgba(56, 189, 248, 0.55)";
      ctx.fillRect(px - 10, y + h + 12.5, 20, 2);
    }

    // Left & right conduit clamps
    const sideCount = Math.max(2, Math.floor(h / (cell * 2.2)));
    for (let i = 1; i < sideCount; i++) {
      const py = y + (h * i) / sideCount;
      ctx.fillStyle = "#11253c";
      ctx.fillRect(x - 17, py - 10, 7, 20);
      ctx.fillStyle = "rgba(251, 191, 36, 0.55)";
      ctx.fillRect(x - 14.5, py - 6, 2, 12);

      ctx.fillStyle = "#11253c";
      ctx.fillRect(x + w + 10, py - 10, 7, 20);
      ctx.fillStyle = "rgba(251, 191, 36, 0.55)";
      ctx.fillRect(x + w + 12.5, py - 6, 2, 12);
    }
  }

  function drawSwitch(sw, isHovered) {
    const p = cellCenter(sw.x, sw.y);
    const target = state.mirrors[sw.targetMirror];
    const r = layout.cell * 0.25;

    ctx.save();
    // Dashed cryo control conduit linking valve to its mirror
    if (target) {
      const tp = cellCenter(target.x, target.y);
      ctx.strokeStyle = isHovered
        ? "rgba(125, 211, 252, 0.72)"
        : "rgba(56, 189, 248, 0.22)";
      ctx.lineWidth = isHovered ? 2 : 1.2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(tp.x, tp.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.translate(p.x, p.y);
    // Valve housing
    const isLocked = sw.lockedTimer > 0;
    ctx.fillStyle = isLocked ? "#3b1020" : isHovered ? "#133454" : "#0b2238";
    ctx.strokeStyle = isLocked ? "#fb7185" : isHovered ? "#a5f3fc" : "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // EMP lock countdown ring
    if (isLocked) {
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + (sw.lockedTimer / 3.0) * Math.PI * 2);
      ctx.stroke();
    }

    // Rotating frost-valve wheel spokes
    ctx.rotate(sw.spin);
    ctx.strokeStyle = isHovered ? "#fbbf24" : "#7dd3fc";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (r - 2), Math.sin(a) * (r - 2));
      ctx.stroke();
    }

    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawEmitter(em) {
    const { x, y } = cellCenter(em.x, em.y);
    const r = layout.cell * 0.34;
    ctx.save();
    ctx.translate(x, y);

    // Base ring
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing solar core
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.8);
    g.addColorStop(0, "#fffbeb");
    g.addColorStop(0.5, "#fbbf24");
    g.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Direction chevron
    const angle = em.dir * (Math.PI / 4);
    ctx.rotate(angle);
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.moveTo(r + 6, 0);
    ctx.lineTo(r - 4, -5);
    ctx.lineTo(r - 4, 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawCore(core, active) {
    const base = cellCenter(core.x, core.y);
    const offsetPx = core.railAmp
      ? Math.sin(animTime * core.railSpeed) * layout.cell * core.railAmp
      : 0;
    const x = base.x + (core.railAxis === "x" ? offsetPx : 0);
    const y = base.y + (core.railAxis === "y" ? offsetPx : 0);
    const r = layout.cell * 0.32;
    const pulse = 0.9 + Math.sin(animTime * 5) * 0.1;

    ctx.save();

    // Glowing cryo slide rail underneath moving collector
    if (core.railAmp > 0) {
      const span = layout.cell * (core.railAmp + 0.18);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      if (core.railAxis === "x") {
        ctx.moveTo(base.x - span, base.y);
        ctx.lineTo(base.x + span, base.y);
      } else {
        ctx.moveTo(base.x, base.y - span);
        ctx.lineTo(base.x, base.y + span);
      }
      ctx.stroke();
    }

    ctx.translate(x, y);

    if (active) {
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.9 * pulse);
      glow.addColorStop(0, "rgba(52, 211, 153, 0.7)");
      glow.addColorStop(1, "rgba(52, 211, 153, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    // Outer hexagonal housing
    ctx.fillStyle = active ? "#064e3b" : "#0c253d";
    ctx.strokeStyle = active ? "#34d399" : "#38bdf8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Charge lock progress ring (fills while illuminated)
    if (core.charge > 0.01) {
      ctx.strokeStyle = core.charge >= 0.99 ? "#a7f3d0" : "#fbbf24";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + core.charge * Math.PI * 2);
      ctx.stroke();
    }

    // Inner crystal
    ctx.fillStyle = active ? "#a7f3d0" : "#7dd3fc";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawMirror(m, isLit) {
    const { x, y } = cellCenter(m.x, m.y);
    const len = layout.cell * 0.36;
    const baseR = layout.cell * 0.30;

    ctx.save();
    ctx.translate(x, y);

    // Active solar reflection halo when beam hits mirror
    if (isLit) {
      const hg = ctx.createRadialGradient(0, 0, 2, 0, 0, baseR * 1.45);
      hg.addColorStop(0, "rgba(251, 191, 36, 0.38)");
      hg.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Armored octagonal mount pedestal
    ctx.fillStyle = "#0e2035";
    ctx.strokeStyle = isLit
      ? "rgba(251, 191, 36, 0.65)"
      : m.type === "splitter"
        ? "rgba(251, 191, 36, 0.38)"
        : "rgba(56, 189, 248, 0.38)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const px = Math.cos(a) * baseR;
      const py = Math.sin(a) * baseR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Calibrated 45-degree azimuth tick marks
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (baseR - 4), Math.sin(a) * (baseR - 4));
      ctx.lineTo(Math.cos(a) * (baseR + 1), Math.sin(a) * (baseR + 1));
      ctx.stroke();
    }

    ctx.rotate(m.visualAngle);

    // Servo actuator cradle arms
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-len * 0.55, 5);
    ctx.lineTo(len * 0.55, 5);
    ctx.stroke();

    if (m.type === "splitter") {
      // Translucent half-silvered prism bar
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.globalAlpha = isLit ? 0.55 : 0.35;
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = isLit ? "#fef3c7" : "#e0f2fe";
      ctx.lineWidth = 2.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Solid reflective heliostat mirror housing
      ctx.strokeStyle = isLit ? "#f59e0b" : "#0ea5e9";
      ctx.lineWidth = 7.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();

      // Mirror specular glass face
      ctx.strokeStyle = isLit ? "#fffbeb" : "#e0f2fe";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
    }

    // Center gimbal hub
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = m.type === "splitter" || isLit ? "#fbbf24" : "#38bdf8";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  // Sector Select UI
  function buildSectorGrid() {
    sectorGrid.innerHTML = "";
    LEVELS.forEach((lvl, i) => {
      const btn = document.createElement("button");
      btn.className = "sector-tile" + (i === currentLevelIdx ? " active" : "");
      const stars = progress[lvl.id] || 0;
      const starStr = "★".repeat(stars) + "☆".repeat(3 - stars);
      btn.innerHTML = `
        <div class="sec-num">SECTOR ${String(lvl.id).padStart(2, "0")}</div>
        <div class="sec-name">${lvl.name}</div>
        <div class="sec-stars">${starStr}</div>
      `;
      btn.addEventListener("click", () => {
        started = true;
        loadLevel(i);
      });
      sectorGrid.appendChild(btn);
    });
  }

  // Event listeners
  window.addEventListener("resize", resizeCanvas);

  canvas.addEventListener("mousemove", (e) => {
    hoverCell = screenToCell(e.clientX, e.clientY);
  });
  canvas.addEventListener("mouseleave", () => {
    hoverCell = null;
  });
  canvas.addEventListener("click", (e) => {
    if (!started) return;
    const cell = screenToCell(e.clientX, e.clientY);
    rotateMirrorAt(cell, e.shiftKey ? -1 : 1);
  });
  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!started) return;
    const cell = screenToCell(e.clientX, e.clientY);
    rotateMirrorAt(cell, -1);
  });

  canvas.addEventListener("wheel", (e) => {
    if (!started) return;
    const cell = screenToCell(e.clientX, e.clientY);
    if (!cell) return;
    const hasMirror = state.mirrors.some((m) => m.x === cell.x && m.y === cell.y);
    if (!hasMirror) return;
    e.preventDefault();
    rotateMirrorAt(cell, e.deltaY > 0 ? 1 : -1);
  }, { passive: false });

  window.addEventListener("keydown", (e) => {
    if (!completeOverlay.classList.contains("hidden") && (e.key === "Enter" || e.key === " ")) {
      loadLevel(currentLevelIdx + 1);
      return;
    }

    if (e.key === "r" || e.key === "R") {
      if (started) loadLevel(currentLevelIdx);
    } else if (e.key === "p" || e.key === "P") {
      if (started && !levelSolved) setPaused(!paused);
    } else if (e.key === "m" || e.key === "M") {
      const muted = window.cryoAudio.toggleMute();
      document.getElementById("btnAudio").classList.toggle("muted", muted);
      if (btnMenuAudio) btnMenuAudio.textContent = muted ? "♪ AUDIO: OFF" : "♪ AUDIO: ON";
    } else if (e.key === "Escape") {
      if (started) {
        sectorOverlay.classList.toggle("hidden");
        if (!sectorOverlay.classList.contains("hidden")) buildSectorGrid();
      }
    } else if (started && state && state.mirrors.length > 0) {
      if (e.key === "Tab" || e.key === "ArrowRight" || e.key === "d" || e.key === "D" || e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        selectedMirrorIdx = (selectedMirrorIdx + 1) % state.mirrors.length;
      } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A" || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        selectedMirrorIdx = (selectedMirrorIdx - 1 + state.mirrors.length) % state.mirrors.length;
      } else if (e.key === "q" || e.key === "Q") {
        rotateSelectedMirror(-1);
      } else if (e.key === "e" || e.key === "E" || e.key === " ") {
        e.preventDefault();
        rotateSelectedMirror(1);
      } else if (e.key >= "1" && e.key <= "9") {
        const idx = parseInt(e.key, 10) - 1;
        if (idx < state.mirrors.length) selectedMirrorIdx = idx;
      }
    }
  });

  // Buttons
  document.getElementById("btnPlay").addEventListener("click", () => {
    window.cryoAudio.ensureContext();
    hideAllOverlays();
    if (instructionsOverlay) {
      instructionsOverlay.classList.remove("hidden");
    } else {
      started = true;
      recomputeBeams();
    }
  });

  const btnBriefingBack = document.getElementById("btnBriefingBack");
  if (btnBriefingBack) {
    btnBriefingBack.addEventListener("click", () => {
      hideAllOverlays();
      titleOverlay.classList.remove("hidden");
    });
  }

  const btnStartGame = document.getElementById("btnStartGame");
  if (btnStartGame) {
    btnStartGame.addEventListener("click", () => {
      started = true;
      window.cryoAudio.ensureContext();
      hideAllOverlays();
      recomputeBeams();
      updateTutorialBanner();
    });
  }

  document.getElementById("btnReset").addEventListener("click", () => {
    loadLevel(currentLevelIdx);
  });

  const btnPause = document.getElementById("btnPause");
  if (btnPause) {
    btnPause.addEventListener("click", () => setPaused(!paused));
  }
  const btnResume = document.getElementById("btnResume");
  if (btnResume) {
    btnResume.addEventListener("click", () => setPaused(false));
  }
  const btnPauseRestart = document.getElementById("btnPauseRestart");
  if (btnPauseRestart) {
    btnPauseRestart.addEventListener("click", () => loadLevel(currentLevelIdx));
  }
  const btnPauseHome = document.getElementById("btnPauseHome");
  if (btnPauseHome) {
    btnPauseHome.addEventListener("click", () => {
      started = false;
      paused = false;
      hideAllOverlays();
      titleOverlay.classList.remove("hidden");
    });
  }

  document.getElementById("btnAudio").addEventListener("click", (e) => {
    const muted = window.cryoAudio.toggleMute();
    e.currentTarget.classList.toggle("muted", muted);
    if (btnMenuAudio) btnMenuAudio.textContent = muted ? "♪ AUDIO: OFF" : "♪ AUDIO: ON";
  });

  if (btnMenuAudio) {
    btnMenuAudio.addEventListener("click", () => {
      const muted = window.cryoAudio.toggleMute();
      document.getElementById("btnAudio").classList.toggle("muted", muted);
      btnMenuAudio.textContent = muted ? "♪ AUDIO: OFF" : "♪ AUDIO: ON";
    });
  }

  const btnMenuSectors = document.getElementById("btnMenuSectors");
  if (btnMenuSectors) {
    btnMenuSectors.addEventListener("click", () => {
      buildSectorGrid();
      sectorOverlay.classList.remove("hidden");
    });
  }

  document.getElementById("btnMenu").addEventListener("click", () => {
    buildSectorGrid();
    sectorOverlay.classList.remove("hidden");
  });

  document.getElementById("btnCloseSectors").addEventListener("click", () => {
    sectorOverlay.classList.add("hidden");
  });

  document.getElementById("btnReplay").addEventListener("click", () => {
    loadLevel(currentLevelIdx);
  });

  document.getElementById("btnNext").addEventListener("click", () => {
    loadLevel(Math.min(LEVELS.length - 1, currentLevelIdx + 1));
  });

  const btnVictoryHome = document.getElementById("btnVictoryHome");
  if (btnVictoryHome) {
    btnVictoryHome.addEventListener("click", () => {
      started = false;
      paused = false;
      hideAllOverlays();
      titleOverlay.classList.remove("hidden");
    });
  }

  document.getElementById("btnRestartAll").addEventListener("click", () => {
    started = true;
    loadLevel(0);
  });

  // Main loop
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    render(dt);
    requestAnimationFrame(loop);
  }

  // Boot
  resizeCanvas();
  loadLevel(0);
  updateMenuTelemetry();
  titleOverlay.classList.remove("hidden");
  requestAnimationFrame(loop);
})();
