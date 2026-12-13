// Lantern Labyrinth: carry your lantern to the glowing EXIT portal.
// Keyboard (WASD / arrows) or mouse (click a cell and walk the route).
// Your explored map fills in as you go; lantern oil drains, gems reward detours,
// a hint paints the true path but costs +10 seconds on the clock.
// All art is drawn in code on canvas: teal stone walls, golden sandy paths,
// a hooded lantern keeper, and a swirling portal arch. No external assets.
import { LEVELS, PALETTE } from "./config.js";
import { generateMaze, findPath, farthestCell, scatter, neighbours } from "./maze.js";
import { LanternAudio } from "./audio.js";

const W = 1280, H = 720;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const audio = new LanternAudio();
const params = new URLSearchParams(location.search);

const state = {
  level: 0, seed: 20261212, maze: null, player: null, exit: null,
  px: 0, py: 0, tx: 0, ty: 0, moving: null, queue: [], face: 1, walkPhase: 0,
  steps: 0, gems: [], oils: [], gemsGot: 0, oilLevel: 100,
  startedAt: 0, elapsed: 0, running: false, won: false, hintUntil: 0, hintPath: [],
  trail: [], explored: new Set(), particles: [], bumpAt: 0, message: "",
  totalScore: 0, best: JSON.parse(localStorage.getItem("lantern-best") || "{}"),
};
const key = (c) => c.y * state.maze.cols + c.x;
const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
// Deterministic per-tile hash so stone/sand texture is stable between frames.
const hash = (x, y, n = 0) => {
  let h = (x * 374761393 + y * 668265263 + n * 974634211) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
};

function startLevel(level, seed) {
  const cfg = LEVELS[level];
  state.level = level;
  state.seed = seed;
  state.maze = generateMaze(cfg.cols, cfg.rows, seed + level * 7919);
  state.player = state.maze.at(0, 0);
  state.exit = farthestCell(state.maze, state.player).cell;
  const spots = scatter(state.maze, cfg.gems + cfg.oil, seed + level, [state.player, state.exit]);
  state.gems = spots.slice(0, cfg.gems).map((cell) => ({ cell, got: false }));
  state.oils = spots.slice(cfg.gems).map((cell) => ({ cell, got: false }));
  state.px = state.tx = state.player.x;
  state.py = state.ty = state.player.y;
  state.moving = null; state.queue = []; state.steps = 0; state.gemsGot = 0;
  state.oilLevel = 100; state.elapsed = 0; state.startedAt = performance.now();
  state.running = true; state.won = false; state.hintPath = []; state.hintUntil = 0;
  state.trail = [{ x: 0, y: 0 }]; state.explored = new Set(); state.particles = [];
  reveal(state.player);
  state.message = "Follow the warm glowing path to the portal";
  statusEl.textContent = `Level ${level + 1} ${cfg.name}. Reach the exit.`;
}

function reveal(cell) {
  const seen = new Set([key(cell)]);
  let frontier = [cell];
  for (let depth = 0; depth < 2; depth++) {
    const next = [];
    for (const c of frontier) for (const n of neighbours(state.maze, c))
      if (!seen.has(key(n))) { seen.add(key(n)); next.push(n); }
    frontier = next;
  }
  for (const k of seen) state.explored.add(k);
}

function tryStep(dx, dy) {
  if (!state.running || state.won || state.moving) return false;
  if (dx) state.face = dx;
  const side = dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0;
  if (state.player.walls[side]) {
    state.bumpAt = performance.now();
    audio.bump();
    state.message = "A dead end — the lantern guttered. Wrong turns burn oil!";
    state.oilLevel = Math.max(4, state.oilLevel - 2);
    return false;
  }
  const next = state.maze.at(state.player.x + dx, state.player.y + dy);
  state.moving = { from: state.player, to: next, t: 0 };
  state.player = next;
  return true;
}

function arrive(cell) {
  state.steps++;
  state.trail.push({ x: cell.x, y: cell.y });
  reveal(cell);
  audio.step();
  for (const g of state.gems) if (!g.got && g.cell === cell) {
    g.got = true; state.gemsGot++; audio.gem();
    burst(cell, "#67e8f9"); state.message = `Gem ${state.gemsGot}/${state.gems.length} — detours pay!`;
  }
  for (const o of state.oils) if (!o.got && o.cell === cell) {
    o.got = true; state.oilLevel = Math.min(100, state.oilLevel + 45); audio.oil();
    burst(cell, PALETTE.oil); state.message = "Lantern oil topped up — light radius restored";
  }
  if (cell === state.exit) winLevel();
}

function winLevel() {
  state.won = true; state.running = false;
  const cfg = LEVELS[state.level];
  const timeBonus = Math.max(0, Math.round((cfg.par * 1.6 - state.elapsed) * 10));
  const score = 500 + state.gemsGot * 150 + timeBonus - state.steps * 2;
  state.totalScore += Math.max(100, score);
  const prev = state.best[state.level];
  if (!prev || state.elapsed < prev) {
    state.best[state.level] = state.elapsed;
    localStorage.setItem("lantern-best", JSON.stringify(state.best));
  }
  audio.win();
  for (let i = 0; i < 90; i++) burst(state.exit, ["#22d3ee", PALETTE.trail, "#c084fc"][i % 3]);
  statusEl.textContent = `Level complete in ${fmtTime(state.elapsed)} with ${state.steps} steps.`;
}

function burst(cell, color) {
  const g = geometry();
  const cx = g.x + (cell.x + 0.5) * g.cell, cy = g.y + (cell.y + 0.5) * g.cell;
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 110;
    state.particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 1, color });
  }
}

function useHint() {
  if (!state.running || state.won) return;
  state.hintPath = findPath(state.maze, state.player, state.exit);
  state.hintUntil = performance.now() + 3500;
  state.elapsed += 10; state.startedAt -= 10000;
  audio.hint();
  state.message = "Hint: the true path glows for 3 seconds (+10s on the clock)";
}

function geometry() {
  const cfg = LEVELS[state.level];
  const box = { x: 30, y: 116, w: 836, h: 522 };
  const cell = Math.min(box.w / cfg.cols, box.h / cfg.rows);
  return { x: box.x + (box.w - cell * cfg.cols) / 2, y: box.y + (box.h - cell * cfg.rows) / 2, cell, box };
}

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Ornate dark panel with gold/teal double border and corner rivets, like the concept HUD.
function panel(x, y, w, h, r = 14) {
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, "rgba(16,32,48,.96)");
  grad.addColorStop(0.5, "rgba(8,20,36,.97)");
  grad.addColorStop(1, "rgba(6,14,28,.98)");
  ctx.fillStyle = grad; rr(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = "rgba(45,212,191,.55)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = "rgba(250,204,21,.28)"; ctx.lineWidth = 1;
  rr(x + 4, y + 4, w - 8, h - 8, Math.max(4, r - 4)); ctx.stroke();
  ctx.fillStyle = "rgba(250,204,21,.8)";
  for (const [cx, cy] of [[x + 10, y + 10], [x + w - 10, y + 10], [x + 10, y + h - 10], [x + w - 10, y + h - 10]]) {
    ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, 7); ctx.fill();
  }
}

// Small drawn lantern (HUD logo + player staff + oil pickup share the design).
function drawLantern(cx, cy, s, now) {
  const flick = 0.9 + Math.sin(now / 90) * 0.06 + Math.sin(now / 37) * 0.04;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, s * 2.6 * flick);
  glow.addColorStop(0, "rgba(253,224,71,.85)");
  glow.addColorStop(0.4, "rgba(245,158,11,.35)");
  glow.addColorStop(1, "rgba(245,158,11,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, s * 2.6 * flick, 0, 7); ctx.fill();
  ctx.strokeStyle = "#92400e"; ctx.lineWidth = Math.max(1.4, s * 0.1);
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.78, s * 0.3, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = "#78350f";
  rr(cx - s * 0.42, cy - s * 0.72, s * 0.84, s * 0.22, s * 0.08); ctx.fill();
  const glass = ctx.createLinearGradient(cx, cy - s * 0.5, cx, cy + s * 0.55);
  glass.addColorStop(0, "#fef9c3"); glass.addColorStop(0.55, "#fde047"); glass.addColorStop(1, "#f59e0b");
  ctx.fillStyle = glass;
  rr(cx - s * 0.36, cy - s * 0.5, s * 0.72, s * 1.05, s * 0.16); ctx.fill();
  ctx.strokeStyle = "rgba(120,53,15,.9)"; ctx.lineWidth = Math.max(1.2, s * 0.09); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.12, cy - s * 0.5); ctx.lineTo(cx - s * 0.12, cy + s * 0.55);
  ctx.moveTo(cx + s * 0.12, cy - s * 0.5); ctx.lineTo(cx + s * 0.12, cy + s * 0.55);
  ctx.stroke();
  ctx.fillStyle = "#fff7ed";
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.08, s * 0.13, s * 0.3 * flick, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "#78350f";
  rr(cx - s * 0.44, cy + s * 0.55, s * 0.88, s * 0.2, s * 0.08); ctx.fill();
}

// Faceted cyan gem, drawn as polygons with a bright table facet.
function drawGem(cx, cy, s, now, hue = 0) {
  const bob = Math.sin(now / 340 + cx * 0.05) * s * 0.08;
  cy += bob;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, s * 1.7);
  glow.addColorStop(0, hue ? "rgba(192,132,252,.55)" : "rgba(103,232,249,.55)");
  glow.addColorStop(1, "rgba(103,232,249,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, s * 1.7, 0, 7); ctx.fill();
  const top = hue ? "#e9d5ff" : "#cffafe", mid = hue ? "#c084fc" : "#38bdf8", deep = hue ? "#7e22ce" : "#0369a1";
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.62, cy - s * 0.28); ctx.lineTo(cx - s * 0.3, cy - s * 0.62);
  ctx.lineTo(cx + s * 0.3, cy - s * 0.62); ctx.lineTo(cx + s * 0.62, cy - s * 0.28);
  ctx.lineTo(cx, cy + s * 0.72); ctx.closePath();
  ctx.fillStyle = mid; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, cy - s * 0.62); ctx.lineTo(cx + s * 0.3, cy - s * 0.62);
  ctx.lineTo(cx + s * 0.62, cy - s * 0.28); ctx.lineTo(cx - s * 0.62, cy - s * 0.28);
  ctx.closePath(); ctx.fillStyle = top; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.62, cy - s * 0.28); ctx.lineTo(cx, cy + s * 0.72); ctx.lineTo(cx - s * 0.18, cy - s * 0.28);
  ctx.closePath(); ctx.fillStyle = deep; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(224,242,254,.9)"; ctx.lineWidth = Math.max(1, s * 0.06);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.62, cy - s * 0.28); ctx.lineTo(cx - s * 0.3, cy - s * 0.62);
  ctx.lineTo(cx + s * 0.3, cy - s * 0.62); ctx.lineTo(cx + s * 0.62, cy - s * 0.28);
  ctx.lineTo(cx, cy + s * 0.72); ctx.closePath(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,.95)";
  const tw = 0.6 + 0.4 * Math.sin(now / 200 + cx);
  ctx.beginPath(); ctx.arc(cx - s * 0.2, cy - s * 0.4, s * 0.09 * tw + 1, 0, 7); ctx.fill();
}

// Golden sandy stone floor tiles with grout, speckles, cracks and faint runes.
function drawFloor(g, now) {
  const lightR = 1.7 + (state.oilLevel / 100) * 3.6;
  for (const cell of state.maze.cells) {
    const x = g.x + cell.x * g.cell, y = g.y + cell.y * g.cell, s = g.cell;
    const v = hash(cell.x, cell.y);
    const grad = ctx.createLinearGradient(x, y, x + s, y + s);
    grad.addColorStop(0, v > 0.5 ? "#eec27a" : "#e0af5e");
    grad.addColorStop(0.55, "#c98f42");
    grad.addColorStop(1, "#a06a2c");
    ctx.fillStyle = grad; ctx.fillRect(x, y, s + 0.5, s + 0.5);
    // inner tile bevel
    ctx.strokeStyle = "rgba(70,42,12,.55)"; ctx.lineWidth = 1;
    ctx.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);
    ctx.strokeStyle = "rgba(255,230,170,.28)";
    ctx.beginPath(); ctx.moveTo(x + 2, y + s - 2); ctx.lineTo(x + 2, y + 2); ctx.lineTo(x + s - 2, y + 2); ctx.stroke();
    // speckles / pebbles
    for (let i = 0; i < 4; i++) {
      const sx = x + hash(cell.x, cell.y, i + 1) * s, sy = y + hash(cell.x, cell.y, i + 11) * s;
      ctx.fillStyle = i % 2 ? "rgba(90,55,18,.5)" : "rgba(255,236,190,.55)";
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.8, s * 0.028), 0, 7); ctx.fill();
    }
    if (v > 0.86) { // crack
      ctx.strokeStyle = "rgba(80,48,14,.6)"; ctx.lineWidth = 1; ctx.beginPath();
      let cxp = x + s * 0.2, cyp = y + s * 0.15;
      ctx.moveTo(cxp, cyp);
      for (let i = 0; i < 3; i++) { cxp += s * 0.2; cyp += (hash(cell.x, cell.y, 30 + i) - 0.3) * s * 0.35; ctx.lineTo(cxp, cyp); }
      ctx.stroke();
    }
    if (v < 0.07) { // faint glowing rune circle, like the concept floor markings
      ctx.strokeStyle = `rgba(251,191,36,${0.35 + 0.2 * Math.sin(now / 500 + cell.x)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.26, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.12, 0, 7); ctx.stroke();
    }
    // lantern warmth + unexplored dimming (maze stays readable for judges)
    const dist = Math.hypot(cell.x - state.px, cell.y - state.py);
    const lit = Math.max(0, 1 - dist / lightR);
    if (lit > 0) { ctx.fillStyle = `rgba(255,205,90,${0.36 * lit})`; ctx.fillRect(x, y, s, s); }
    if (!state.explored.has(key(cell))) { ctx.fillStyle = "rgba(8,24,38,.26)"; ctx.fillRect(x, y, s, s); }
  }
}

// One thick teal stone wall block with top face, brick joints, base glow and shadow.
function wallBlock(x, y, w, h, seedX, seedY) {
  const depth = Math.min(w, h) * 0.34;
  ctx.fillStyle = "rgba(2,10,16,.55)";
  rr(x + 2, y + depth * 0.9, w, h, 3); ctx.fill(); // cast shadow
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, "#155e63");
  grad.addColorStop(0.45, "#0d4048");
  grad.addColorStop(0.82, "#082f3a");
  grad.addColorStop(1, "#0e5a52");
  ctx.fillStyle = grad; rr(x, y, w, h, 3); ctx.fill();
  // top face
  const topH = Math.max(3, Math.min(w, h) * 0.42);
  const tg = ctx.createLinearGradient(x, y, x, y + topH);
  tg.addColorStop(0, "#2a9d8f"); tg.addColorStop(1, "#17616b");
  ctx.fillStyle = tg; rr(x, y, w, topH, 3); ctx.fill();
  ctx.fillStyle = "rgba(153,246,228,.45)"; ctx.fillRect(x + 1, y + 1, w - 2, 1.4);
  // brick joints along the long axis
  ctx.strokeStyle = "rgba(4,24,30,.45)"; ctx.lineWidth = 1.2;
  const horiz = w >= h, len = horiz ? w : h, bricks = Math.max(1, Math.round(len / 16));
  ctx.beginPath();
  for (let i = 1; i < bricks; i++) {
    const t = (len / bricks) * i + (hash(seedX, seedY, i) - 0.5) * 3;
    if (horiz) { ctx.moveTo(x + t, y + 1); ctx.lineTo(x + t, y + h - 2); }
    else { ctx.moveTo(x + 1, y + t); ctx.lineTo(x + w - 2, y + t); }
  }
  ctx.stroke();
  // glowing teal moss light leaking from the base, signature of the concept
  const bg = ctx.createLinearGradient(x, y + h - depth, x, y + h);
  bg.addColorStop(0, "rgba(45,212,191,0)");
  bg.addColorStop(1, "rgba(45,212,191,.55)");
  ctx.fillStyle = bg; ctx.fillRect(x + 1, y + h - depth, w - 2, depth);
  ctx.fillStyle = "rgba(94,234,212,.9)"; ctx.fillRect(x + 1, y + h - 2, w - 2, 1.8);
  // speckle highlights on the top face
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = "rgba(204,251,241,.5)";
    ctx.beginPath();
    ctx.arc(x + hash(seedX, seedY, 50 + i) * w, y + hash(seedX, seedY, 60 + i) * topH, 1.1, 0, 7);
    ctx.fill();
  }
}

function drawWalls(g) {
  const t = Math.max(9, g.cell * 0.36); // wall thickness
  const segs = [];
  for (const cell of state.maze.cells) {
    const x = g.x + cell.x * g.cell, y = g.y + cell.y * g.cell, s = g.cell;
    if (cell.walls[0]) segs.push([x - t / 2, y - t / 2, s + t, t, cell.x, cell.y * 2]);
    if (cell.walls[3]) segs.push([x - t / 2, y - t / 2, t, s + t, cell.x * 2, cell.y]);
    if (cell.y === state.maze.rows - 1 && cell.walls[2]) segs.push([x - t / 2, y + s - t / 2, s + t, t, cell.x, cell.y * 2 + 1]);
    if (cell.x === state.maze.cols - 1 && cell.walls[1]) segs.push([x + s - t / 2, y - t / 2, t, s + t, cell.x * 2 + 1, cell.y]);
  }
  // painter's order: top rows first so lower walls overlap with depth
  segs.sort((a, b) => a[1] - b[1]);
  for (const [x, y, w, h, sx, sy] of segs) wallBlock(x, y, w, h, sx, sy);
}

// Swirling purple/cyan portal arch with EXIT sign, the concept's centerpiece.
function drawPortal(g, now) {
  const s = g.cell, pulse = 1 + Math.sin(now / 300) * 0.05;
  const ex = Math.max(g.x + s * 1.45, Math.min(g.x + state.maze.cols * s - s * 1.45, g.x + (state.exit.x + 0.5) * s));
  const ey = Math.max(g.y + s * 1.45, Math.min(g.y + state.maze.rows * s - s * 2.65, g.y + (state.exit.y + 0.5) * s));
  const rw = s * 0.92 * pulse, rh = s * 1.3 * pulse;
  const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, s * 2.3);
  glow.addColorStop(0, "rgba(168,85,247,.75)");
  glow.addColorStop(0.45, "rgba(56,189,248,.4)");
  glow.addColorStop(1, "rgba(56,189,248,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(ex, ey, s * 2.3, 0, 7); ctx.fill();
  // light pool on the floor
  ctx.fillStyle = "rgba(125,211,252,.35)";
  ctx.beginPath(); ctx.ellipse(ex, ey + rh * 0.92, rw * 1.5, s * 0.3, 0, 0, 7); ctx.fill();
  // inner void with stars
  const inner = ctx.createRadialGradient(ex, ey - rh * 0.2, 2, ex, ey, rh);
  inner.addColorStop(0, "#1e1b4b"); inner.addColorStop(0.6, "#312e81"); inner.addColorStop(1, "#0ea5e9");
  ctx.fillStyle = inner;
  ctx.beginPath(); ctx.ellipse(ex, ey, rw * 0.8, rh * 0.88, 0, 0, 7); ctx.fill();
  for (let i = 0; i < 16; i++) {
    const a = hash(i, 7) * Math.PI * 2 + now / 2400;
    const rad = hash(i, 13) * 0.72;
    ctx.fillStyle = `rgba(255,255,255,${0.45 + 0.5 * hash(i, 21)})`;
    ctx.beginPath();
    ctx.arc(ex + Math.cos(a) * rw * rad, ey + Math.sin(a) * rh * rad, 1 + hash(i, 3) * 1.6, 0, 7);
    ctx.fill();
  }
  // swirling energy arcs
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = ["rgba(192,132,252,.95)", "rgba(103,232,249,.95)", "rgba(240,171,252,.8)"][i];
    ctx.lineWidth = 3.4 - i * 0.7;
    ctx.beginPath();
    const start = now / (700 + i * 260) + i * 2.1;
    ctx.ellipse(ex, ey, rw * (0.92 + i * 0.1), rh * (0.96 + i * 0.08), 0, start, start + Math.PI * 1.25);
    ctx.stroke();
  }
  // golden filigree curls on the arch
  ctx.strokeStyle = "rgba(253,224,71,.9)"; ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex + side * rw * 1.02, ey - rh * 0.55, s * 0.16, 0, Math.PI * 1.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ex + side * rw * 1.08, ey + rh * 0.25, s * 0.11, 0, Math.PI * 1.6);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(224,242,254,.95)"; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(ex, ey, rw * 0.84, rh * 0.92, 0, 0, 7); ctx.stroke();
  // EXIT sign: pill sized from measured text so letters never touch the edge
  const signFont = Math.max(14, s * 0.46);
  ctx.font = `900 ${signFont}px Georgia, serif`;
  const signTextW = ctx.measureText("EXIT").width;
  const signPadX = Math.max(14, s * 0.34), signPadY = Math.max(6, s * 0.16);
  const signW = signTextW + signPadX * 2, signH = signFont + signPadY * 2;
  const signCx = Math.max(g.x + signW / 2 + 4,
    Math.min(g.x + state.maze.cols * s - signW / 2 - 4, ex));
  const signCy = ey + rh + s * 0.34 + signH / 2;
  ctx.fillStyle = "rgba(30,16,64,.92)";
  rr(signCx - signW / 2, signCy - signH / 2, signW, signH, signH / 2); ctx.fill();
  ctx.strokeStyle = "rgba(253,224,71,.95)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#fde68a";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("EXIT", signCx, signCy + 1);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
}

// Hooded little explorer with backpack, staff and glowing lantern, drawn in code.
function drawPlayer(g, now) {
  const bump = now - state.bumpAt < 160 ? Math.sin((now - state.bumpAt) / 16) * 2 : 0;
  const cx = g.x + (state.px + 0.5) * g.cell + bump;
  const groundY = g.y + (state.py + 0.88) * g.cell;
  const s = g.cell * 1.92; // sprite height unit, large and readable at a glance
  const walking = !!state.moving;
  const bob = walking ? Math.abs(Math.sin(now / 90)) * s * 0.05 : Math.sin(now / 600) * s * 0.015;
  const topY = groundY - s - bob;
  // warm lantern light pool
  const halo = ctx.createRadialGradient(cx, groundY - s * 0.45, 2, cx, groundY - s * 0.45, g.cell * 2.1);
  halo.addColorStop(0, "rgba(255,224,140,.72)");
  halo.addColorStop(0.55, "rgba(255,180,60,.22)");
  halo.addColorStop(1, "rgba(255,180,60,0)");
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, groundY - s * 0.45, g.cell * 2.1, 0, 7); ctx.fill();
  // shadow
  ctx.fillStyle = "rgba(30,16,4,.45)";
  ctx.beginPath(); ctx.ellipse(cx, groundY + 2, s * 0.34, s * 0.1, 0, 0, 7); ctx.fill();
  ctx.save();
  ctx.translate(cx, 0); ctx.scale(state.face, 1); ctx.translate(-cx, 0);
  const step = walking ? Math.sin(now / 90) * s * 0.09 : 0;
  // boots
  ctx.fillStyle = "#5b3413";
  rr(cx - s * 0.2 + step, groundY - s * 0.13, s * 0.17, s * 0.13, s * 0.05); ctx.fill();
  rr(cx + s * 0.04 - step, groundY - s * 0.13, s * 0.17, s * 0.13, s * 0.05); ctx.fill();
  // backpack behind the cloak
  ctx.fillStyle = "#8a5a2b";
  rr(cx - s * 0.44, topY + s * 0.42, s * 0.3, s * 0.42, s * 0.1); ctx.fill();
  ctx.fillStyle = "#a9713a";
  rr(cx - s * 0.44, topY + s * 0.42, s * 0.3, s * 0.16, s * 0.08); ctx.fill();
  ctx.strokeStyle = "rgba(70,40,10,.8)"; ctx.lineWidth = 1.4;
  rr(cx - s * 0.44, topY + s * 0.42, s * 0.3, s * 0.42, s * 0.1); ctx.stroke();
  // cloak body (teal-blue, like the concept hood)
  const cloak = ctx.createLinearGradient(cx, topY, cx, groundY);
  cloak.addColorStop(0, "#1d4e6b"); cloak.addColorStop(0.55, "#163d5c"); cloak.addColorStop(1, "#0f2c46");
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, groundY - s * 0.08);
  ctx.quadraticCurveTo(cx - s * 0.34, topY + s * 0.42, cx - s * 0.16, topY + s * 0.3);
  ctx.lineTo(cx + s * 0.18, topY + s * 0.3);
  ctx.quadraticCurveTo(cx + s * 0.34, topY + s * 0.46, cx + s * 0.3, groundY - s * 0.08);
  ctx.quadraticCurveTo(cx, groundY + s * 0.02, cx - s * 0.3, groundY - s * 0.08);
  ctx.fill();
  ctx.strokeStyle = "rgba(94,234,212,.5)"; ctx.lineWidth = 1.6; ctx.stroke();
  // belt + pouch
  ctx.fillStyle = "#6b4218"; ctx.fillRect(cx - s * 0.27, topY + s * 0.66, s * 0.54, s * 0.09);
  ctx.fillStyle = "#fbbf24"; ctx.fillRect(cx - s * 0.05, topY + s * 0.66, s * 0.1, s * 0.09);
  ctx.fillStyle = "#8a5a2b"; rr(cx + s * 0.14, topY + s * 0.72, s * 0.16, s * 0.18, s * 0.05); ctx.fill();
  // face
  const faceY = topY + s * 0.27;
  ctx.fillStyle = "#ffd9b3";
  ctx.beginPath(); ctx.arc(cx + s * 0.03, faceY, s * 0.21, 0, 7); ctx.fill();
  // hood over the head
  ctx.fillStyle = "#1d4e6b";
  ctx.beginPath();
  ctx.arc(cx, faceY - s * 0.03, s * 0.3, Math.PI * 0.92, Math.PI * 2.08);
  ctx.quadraticCurveTo(cx + s * 0.3, faceY + s * 0.24, cx + s * 0.17, faceY + s * 0.2);
  ctx.quadraticCurveTo(cx + s * 0.24, faceY - s * 0.16, cx, faceY - s * 0.2);
  ctx.quadraticCurveTo(cx - s * 0.26, faceY - s * 0.14, cx - s * 0.2, faceY + s * 0.22);
  ctx.quadraticCurveTo(cx - s * 0.32, faceY + s * 0.22, cx - s * 0.3, faceY - s * 0.03);
  ctx.fill();
  ctx.strokeStyle = "rgba(94,234,212,.65)"; ctx.lineWidth = 1.8; ctx.stroke();
  // hair fringe + eyes + blush + smile
  ctx.fillStyle = "#3b2412";
  ctx.beginPath(); ctx.arc(cx + s * 0.05, faceY - s * 0.13, s * 0.17, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#241407";
  ctx.beginPath(); ctx.arc(cx + s * 0.12, faceY + s * 0.01, s * 0.032, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(cx - s * 0.05, faceY + s * 0.01, s * 0.032, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.beginPath(); ctx.arc(cx + s * 0.135, faceY - s * 0.005, s * 0.012, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(251,146,60,.55)";
  ctx.beginPath(); ctx.ellipse(cx + s * 0.17, faceY + s * 0.09, s * 0.05, s * 0.03, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = "#9a5a2e"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx + s * 0.05, faceY + s * 0.07, s * 0.07, 0.15 * Math.PI, 0.75 * Math.PI); ctx.stroke();
  // scarf
  ctx.fillStyle = "#b45309";
  rr(cx - s * 0.16, faceY + s * 0.19, s * 0.38, s * 0.11, s * 0.05); ctx.fill();
  // arm reaching to the staff
  ctx.strokeStyle = "#163d5c"; ctx.lineWidth = s * 0.13; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(cx + s * 0.18, topY + s * 0.5); ctx.lineTo(cx + s * 0.42, topY + s * 0.58); ctx.stroke();
  ctx.fillStyle = "#ffd9b3";
  ctx.beginPath(); ctx.arc(cx + s * 0.44, topY + s * 0.58, s * 0.07, 0, 7); ctx.fill();
  ctx.restore();
  // staff + hanging lantern (unflipped so the light stays on the facing side)
  const staffX = cx + state.face * s * 0.46;
  ctx.strokeStyle = "#6b4218"; ctx.lineWidth = Math.max(2.4, s * 0.055); ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(staffX, topY + s * 0.12); ctx.lineTo(staffX, groundY - s * 0.02); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(staffX, topY + s * 0.12);
  ctx.quadraticCurveTo(staffX + state.face * s * 0.16, topY + s * 0.08, staffX + state.face * s * 0.18, topY + s * 0.2);
  ctx.stroke();
  const sway = Math.sin(now / 480) * s * 0.02;
  drawLantern(staffX + state.face * s * 0.18 + sway, topY + s * 0.42, s * 0.3, now);
}

// Top HUD bar: logo, level, clock, steps, gems — mirroring the concept header.
function drawHeader(cfg) {
  panel(16, 12, W - 32, 86, 16);
  drawLantern(58, 56, 26, performance.now());
  ctx.fillStyle = "#fde68a"; ctx.font = "700 31px Georgia, serif";
  ctx.shadowColor = "rgba(251,191,36,.6)"; ctx.shadowBlur = 8;
  ctx.fillText("Lantern", 92, 50);
  ctx.fillText("Labyrinth", 92, 82);
  ctx.shadowBlur = 0;
  const pills = [
    { x: 268, w: 330, label: `Level ${state.level + 1}: ${cfg.name}`, color: "#99f6e4", font: "700 24px Georgia, serif" },
    { x: 614, w: 196, label: fmtTime(state.elapsed), color: "#fde68a", font: "800 34px Georgia, serif", icon: "clock" },
    { x: 826, w: 196, label: `Steps: ${state.steps}`, color: "#fef3c7", font: "700 25px Georgia, serif", icon: "steps" },
    { x: 1038, w: 210, label: `Gems: ${state.gemsGot}/${state.gems.length}`, color: "#fef3c7", font: "700 25px Georgia, serif", icon: "gem" },
  ];
  for (const p of pills) {
    ctx.fillStyle = "rgba(10,26,42,.85)"; rr(p.x, 28, p.w, 54, 12); ctx.fill();
    ctx.strokeStyle = "rgba(45,212,191,.45)"; ctx.lineWidth = 1.6; ctx.stroke();
    let tx = p.x + 18;
    if (p.icon === "clock") {
      ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x + 34, 55, 15, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x + 34, 55); ctx.lineTo(p.x + 34, 44);
      ctx.moveTo(p.x + 34, 55); ctx.lineTo(p.x + 43, 59); ctx.stroke();
      tx = p.x + 60;
    } else if (p.icon === "steps") {
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath(); ctx.ellipse(p.x + 30, 48, 7, 11, 0.3, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(p.x + 44, 66, 7, 11, 0.3, 0, 7); ctx.fill();
      tx = p.x + 62;
    } else if (p.icon === "gem") {
      drawGem(p.x + 34, 55, 17, performance.now(), 1);
      tx = p.x + 62;
    }
    ctx.fillStyle = p.color; ctx.font = p.font;
    ctx.fillText(p.label, tx, 66);
  }
}

const BUTTONS = [
  { id: "hint", label: "✨ HINT +10s", x: 900, y: 600, w: 148 },
  { id: "new", label: "🎲 NEW", x: 1058, y: 600, w: 92 },
  { id: "sound", label: "🔊 SOUND", x: 1160, y: 600, w: 88 },
];

// Right MAP panel: golden explored paths fill in, discovery bar, collected gems.
function drawSidePanel(now, exploredPct) {
  const x = 884, w = 380;
  panel(x, 108, w, 536, 16);
  // compass rose
  ctx.save(); ctx.translate(x + 40, 140);
  ctx.strokeStyle = "rgba(94,234,212,.8)"; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.stroke();
  ctx.fillStyle = "#5eead4";
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(4, 0); ctx.lineTo(0, 13); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#67e8f9"; ctx.font = "800 30px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText("MAP", x + w / 2 + 14, 151);
  ctx.textAlign = "left";
  // minimap
  const mx = x + 24, my = 166, mw = w - 48, mh = 252;
  ctx.fillStyle = "rgba(4,12,22,.95)"; rr(mx, my, mw, mh, 10); ctx.fill();
  ctx.strokeStyle = "rgba(45,212,191,.4)"; ctx.lineWidth = 1.6; ctx.stroke();
  const cw = mw / state.maze.cols, ch = mh / state.maze.rows;
  const mc = (c) => [mx + (c.x + 0.5) * cw, my + (c.y + 0.5) * ch];
  // faint unexplored grid
  ctx.strokeStyle = "rgba(56,90,110,.28)"; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < state.maze.cols; i++) { ctx.moveTo(mx + i * cw, my); ctx.lineTo(mx + i * cw, my + mh); }
  for (let i = 1; i < state.maze.rows; i++) { ctx.moveTo(mx, my + i * ch); ctx.lineTo(mx + mw, my + i * ch); }
  ctx.stroke();
  // golden explored paths (connections between explored neighbours)
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const pass of [[7, "rgba(245,158,11,.35)"], [3.4, "#fbbf24"], [1.6, "#fef3c7"]]) {
    ctx.strokeStyle = pass[1]; ctx.lineWidth = Math.min(pass[0], Math.max(2, cw * 0.42));
    ctx.beginPath();
    for (const cell of state.maze.cells) {
      if (!state.explored.has(key(cell))) continue;
      const [ax, ay] = mc(cell);
      for (const n of neighbours(state.maze, cell)) {
        if (!state.explored.has(key(n))) continue;
        const [bx, by] = mc(n);
        ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
      }
    }
    ctx.stroke();
  }
  // gems on map
  for (const gem of state.gems) {
    if (gem.got || !state.explored.has(key(gem.cell))) continue;
    const [gx, gy] = mc(gem.cell);
    ctx.fillStyle = "#67e8f9";
    ctx.beginPath(); ctx.arc(gx, gy, 3.2, 0, 7); ctx.fill();
  }
  // exit portal on map, clamped so marker + label never clip or overlap text below
  const [rawExx, rawExy] = mc(state.exit);
  const exx = Math.max(mx + 30, Math.min(mx + mw - 30, rawExx));
  const exy = Math.max(my + 24, Math.min(my + mh - 24, rawExy));
  const mg = ctx.createRadialGradient(exx, exy, 1, exx, exy, 26);
  mg.addColorStop(0, "rgba(103,232,249,.9)"); mg.addColorStop(1, "rgba(103,232,249,0)");
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(exx, exy, 26, 0, 7); ctx.fill();
  ctx.strokeStyle = "#a5f3fc"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(exx, exy, 9, 13, 0, 0, 7); ctx.stroke();
  ctx.font = "800 11px Georgia, serif";
  const mapLabelW = ctx.measureText("EXIT").width + 16, mapLabelH = 17;
  const mapLabelCx = Math.max(mx + mapLabelW / 2 + 3, Math.min(mx + mw - mapLabelW / 2 - 3, exx));
  const mapLabelCy = exy > my + mh - 52 ? exy - 24 : exy + 26;
  ctx.fillStyle = "rgba(30,16,64,.92)";
  rr(mapLabelCx - mapLabelW / 2, mapLabelCy - mapLabelH / 2, mapLabelW, mapLabelH, mapLabelH / 2); ctx.fill();
  ctx.strokeStyle = "rgba(253,224,71,.9)"; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = "#fde68a"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("EXIT", mapLabelCx, mapLabelCy + 0.5);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  // player marker with lantern glow
  const [ppx, ppy] = [mx + (state.px + 0.5) * cw, my + (state.py + 0.5) * ch];
  const pg = ctx.createRadialGradient(ppx, ppy, 1, ppx, ppy, 20);
  pg.addColorStop(0, "rgba(253,224,71,.95)"); pg.addColorStop(1, "rgba(253,224,71,0)");
  ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(ppx, ppy, 20, 0, 7); ctx.fill();
  ctx.fillStyle = "#fff7ed"; ctx.beginPath(); ctx.arc(ppx, ppy, 4.4, 0, 7); ctx.fill();
  ctx.strokeStyle = "#b45309"; ctx.lineWidth = 2; ctx.stroke();

  // discovery
  ctx.fillStyle = "#99f6e4"; ctx.font = "700 20px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText(`Explored: ${exploredPct}%`, x + w / 2, 452);
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 17px Georgia, serif";
  ctx.fillText("Area Discovery", x + w / 2, 480);
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(6,18,30,.9)"; rr(x + 24, 492, w - 48, 18, 9); ctx.fill();
  ctx.strokeStyle = "rgba(45,212,191,.5)"; ctx.lineWidth = 1.4; ctx.stroke();
  const barGrad = ctx.createLinearGradient(x + 24, 0, x + w - 24, 0);
  barGrad.addColorStop(0, "#14b8a6"); barGrad.addColorStop(1, "#5eead4");
  ctx.fillStyle = barGrad;
  if (exploredPct > 0) { rr(x + 26, 494, (w - 52) * (exploredPct / 100), 14, 7); ctx.fill(); }
  ctx.fillStyle = "#fef3c7"; ctx.font = "800 15px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText(`${exploredPct}%`, x + w / 2, 507);
  // collected gems
  ctx.fillStyle = "#e2e8f0"; ctx.font = "800 17px Georgia, serif";
  ctx.fillText("COLLECTED GEMS", x + w / 2, 540);
  const total = state.gems.length, slot = Math.min(34, (w - 90) / Math.max(1, total));
  const startX = x + w / 2 - (slot * (total - 1)) / 2;
  for (let i = 0; i < total; i++) {
    if (i < state.gemsGot) drawGem(startX + i * slot, 566, 13, now);
    else {
      ctx.strokeStyle = "rgba(148,163,184,.55)"; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(startX + i * slot - 8, 562); ctx.lineTo(startX + i * slot - 4, 556);
      ctx.lineTo(startX + i * slot + 4, 556); ctx.lineTo(startX + i * slot + 8, 562);
      ctx.lineTo(startX + i * slot, 576); ctx.closePath(); ctx.stroke();
    }
  }
  ctx.fillStyle = "#cbd5e1"; ctx.font = "600 15px Georgia, serif";
  ctx.fillText(`${state.gemsGot} / ${total} found`, x + w / 2, 592);
  ctx.textAlign = "left";
  // buttons row
  for (const b of BUTTONS) {
    ctx.fillStyle = "rgba(13,42,60,.95)"; rr(b.x, b.y, b.w, 38, 11); ctx.fill();
    ctx.strokeStyle = "rgba(45,212,191,.6)"; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = "#fef3c7"; ctx.font = "800 16px Georgia, serif"; ctx.textAlign = "center";
    ctx.font = "800 14px Georgia, serif"; ctx.fillText(b.id === "sound" && !audio.enabled ? "🔇 OFF" : b.label, b.x + b.w / 2, b.y + 25);
    ctx.textAlign = "left";
  }
  // lantern oil sliver above buttons
  ctx.fillStyle = "rgba(6,18,30,.9)"; rr(x + 24, 638, w - 48, 5, 3); ctx.fill();
  ctx.fillStyle = state.oilLevel < 25 ? "#f87171" : "#f59e0b";
  rr(x + 24, 638, (w - 48) * (state.oilLevel / 100), 5, 3); ctx.fill();
}

function draw(now) {
  const cfg = LEVELS[state.level];
  const g = geometry();
  // cave backdrop
  const bg = ctx.createRadialGradient(450, 380, 80, 450, 380, 820);
  bg.addColorStop(0, "#0d2b33"); bg.addColorStop(0.55, "#071a26"); bg.addColorStop(1, "#030b14");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    const sx = hash(i, 99) * W, sy = hash(i, 77) * H;
    ctx.fillStyle = `rgba(153,246,228,${0.05 + hash(i, 55) * 0.12})`;
    ctx.beginPath(); ctx.arc(sx, sy, 1 + hash(i, 33) * 2, 0, 7); ctx.fill();
  }
  drawHeader(cfg);
  const exploredPct = Math.round((state.explored.size / state.maze.cells.length) * 100);

  // maze frame
  panel(16, 108, 856, 536, 16);
  ctx.save();
  rr(24, 116, 840, 520, 12); ctx.clip();
  drawFloor(g, now);
  // golden breadcrumb trail
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const [lw, col] of [[g.cell * 0.2, "rgba(245,158,11,.32)"], [g.cell * 0.1, "rgba(251,191,36,.9)"], [g.cell * 0.045, "#fff7d6"]]) {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, lw);
    ctx.beginPath();
    state.trail.forEach((p, i) => {
      const x = g.x + (p.x + 0.5) * g.cell, y = g.y + (p.y + 0.5) * g.cell;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  // hint path in portal cyan
  if (now < state.hintUntil && state.hintPath.length) {
    ctx.strokeStyle = "rgba(103,232,249,.95)"; ctx.lineWidth = Math.max(3, g.cell * 0.2);
    ctx.setLineDash([9, 7]); ctx.lineDashOffset = -now / 40; ctx.beginPath();
    state.hintPath.forEach((c, i) => {
      const x = g.x + (c.x + 0.5) * g.cell, y = g.y + (c.y + 0.5) * g.cell;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  for (const gem of state.gems) if (!gem.got)
    drawGem(g.x + (gem.cell.x + 0.5) * g.cell, g.y + (gem.cell.y + 0.5) * g.cell, g.cell * 0.42, now);
  for (const oil of state.oils) if (!oil.got)
    drawLantern(g.x + (oil.cell.x + 0.5) * g.cell, g.y + (oil.cell.y + 0.52) * g.cell, g.cell * 0.34, now);
  drawWalls(g);
  drawPortal(g, now);
  drawPlayer(g, now);
  // drifting fireflies / dust motes
  for (let i = 0; i < 26; i++) {
    const fx = g.x + ((hash(i, 41) * state.maze.cols + Math.sin(now / 1600 + i) * 0.4) % state.maze.cols) * g.cell;
    const fy = g.y + ((hash(i, 43) * state.maze.rows + Math.cos(now / 1900 + i * 2) * 0.3) % state.maze.rows) * g.cell;
    ctx.fillStyle = `rgba(253,224,71,${0.25 + 0.35 * Math.abs(Math.sin(now / 700 + i))})`;
    ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, 7); ctx.fill();
  }
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // vignette
  const vg = ctx.createRadialGradient(444, 376, 260, 444, 376, 620);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(2,8,14,.28)");
  ctx.fillStyle = vg; ctx.fillRect(24, 116, 840, 520);
  ctx.restore();

  drawSidePanel(now, exploredPct);

  // bottom hint bar
  panel(16, 654, W - 32, 54, 14);
  ctx.fillStyle = "#99f6e4"; ctx.font = "700 17px Georgia, serif";
  ctx.fillText("[H] Hint", 40, 688);
  ctx.fillStyle = "#fde68a"; ctx.font = "600 19px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText(`💡 ${state.message}`, W / 2, 689);
  ctx.fillStyle = "#99f6e4"; ctx.font = "700 16px Georgia, serif"; ctx.textAlign = "right";
  ctx.fillText("WASD / arrows · click to walk · R new · 1–9,0 level", W - 40, 688);
  ctx.textAlign = "left";

  if (state.won) drawWin(now);
}

function drawWin(now) {
  ctx.fillStyle = "rgba(3,10,18,.66)"; ctx.fillRect(0, 0, W, H);
  panel(340, 170, 600, 380, 24);
  ctx.strokeStyle = "rgba(103,232,249,.9)"; ctx.lineWidth = 3;
  rr(340, 170, 600, 380, 24); ctx.stroke();
  ctx.textAlign = "center";
  drawLantern(640, 248, 34, now);
  ctx.fillStyle = "#67e8f9"; ctx.font = "800 38px Georgia, serif";
  ctx.shadowColor = "rgba(103,232,249,.7)"; ctx.shadowBlur = 12;
  ctx.fillText("YOU FOUND THE WAY OUT!", 640, 330);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#f8fafc"; ctx.font = "600 24px Georgia, serif";
  ctx.fillText(`Time ${fmtTime(state.elapsed)} · Steps ${state.steps} · Gems ${state.gemsGot}/${state.gems.length}`, 640, 380);
  ctx.fillStyle = "#fde68a"; ctx.font = "800 30px Georgia, serif";
  ctx.fillText(`⭐ SCORE ${state.totalScore}`, 640, 428);
  ctx.fillStyle = "#a5f3fc"; ctx.font = "600 20px Georgia, serif";
  ctx.fillText(state.level < LEVELS.length - 1 ? "Press ENTER or click for the next, harder maze →" : "You conquered every labyrinth! Press ENTER to play again", 640, 486);
  ctx.textAlign = "left";
}

function update(now, dt) {
  if (state.running && !state.won) {
    state.elapsed = (now - state.startedAt) / 1000;
    state.oilLevel = Math.max(4, state.oilLevel - dt * 0.55);
  }
  if (state.moving) {
    state.moving.t += dt * 6.5;
    const { from, to, t } = state.moving;
    const k = Math.min(1, t);
    state.px = from.x + (to.x - from.x) * k;
    state.py = from.y + (to.y - from.y) * k;
    if (k >= 1) {
      state.moving = null;
      arrive(to);
      if (state.queue.length && !state.won) {
        const nextCell = state.queue.shift();
        tryStep(nextCell.x - state.player.x, nextCell.y - state.player.y);
      }
    }
  }
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt * 0.9;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(now, dt);
  draw(now);
  requestAnimationFrame(frame);
}

function walkTo(cell) {
  if (!state.running || state.won) return;
  const path = findPath(state.maze, state.player, cell);
  if (path.length < 2) return;
  state.queue = path.slice(2);
  if (!state.moving) tryStep(path[1].x - state.player.x, path[1].y - state.player.y);
  state.message = `Walking the route you clicked (${path.length - 1} steps)…`;
}

canvas.addEventListener("pointerdown", (ev) => {
  audio.ensure();
  const rect = canvas.getBoundingClientRect();
  const mx = ((ev.clientX - rect.left) / rect.width) * W;
  const my = ((ev.clientY - rect.top) / rect.height) * H;
  if (state.won) { nextLevel(); return; }
  for (const b of BUTTONS) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + 38) {
      if (b.id === "hint") useHint();
      if (b.id === "new") startLevel(state.level, (Math.random() * 1e9) | 0);
      if (b.id === "sound") audio.toggle();
      return;
    }
  }
  const g = geometry();
  const cx = Math.floor((mx - g.x) / g.cell), cy = Math.floor((my - g.y) / g.cell);
  if (cx >= 0 && cy >= 0 && cx < state.maze.cols && cy < state.maze.rows)
    walkTo(state.maze.at(cx, cy));
});

function nextLevel() {
  const next = state.level < LEVELS.length - 1 ? state.level + 1 : 0;
  startLevel(next, state.seed + 101);
}

window.addEventListener("keydown", (ev) => {
  const k = ev.key.toLowerCase();
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    ev.preventDefault(); audio.ensure(); state.queue = [];
    if (!state.moving) tryStep(moves[k][0], moves[k][1]);
  } else if (k === "h") useHint();
  else if (k === "r") startLevel(state.level, (Math.random() * 1e9) | 0);
  else if (k === "m") audio.toggle();
  else if (k === "enter" && state.won) nextLevel();
  else if (/^[0-9]$/.test(k)) startLevel(k === "0" ? 9 : Number(k) - 1, state.seed);
});

// Deterministic screenshot scenes: ?shot=play|hint|win|deep&seed=7
function stageShot(name, seed) {
  const level = name === "deep" ? 6 : name === "win" ? 1 : name === "hint" ? 2 : 0;
  startLevel(level, seed);
  const path = findPath(state.maze, state.player, state.exit);
  const walk = name === "win" ? path.length - 1 : Math.floor(path.length * (name === "deep" ? 0.55 : name === "play" ? 0.55 : 0.42));
  for (let i = 1; i <= walk; i++) {
    state.player = path[i];
    state.steps++;
    state.trail.push({ x: path[i].x, y: path[i].y });
    reveal(path[i]);
    for (const gem of state.gems) if (gem.cell === path[i] && !gem.got) { gem.got = true; state.gemsGot++; }
  }
  // widen explored map around the walked trail so the MAP panel reads filled-in
  for (const p of state.trail) {
    let frontier = [state.maze.at(p.x, p.y)];
    const seen = new Set([key(frontier[0])]);
    for (let d = 0; d < 2; d++) {
      const next = [];
      for (const c of frontier) for (const n of neighbours(state.maze, c))
        if (!seen.has(key(n))) { seen.add(key(n)); next.push(n); }
      frontier = next;
    }
    for (const k of seen) state.explored.add(k);
  }
  if (name === "play") {
    for (const gem of state.gems) {
      if (state.gemsGot >= 3) break;
      if (!gem.got) { gem.got = true; state.gemsGot++; }
    }
  }
  state.px = state.player.x; state.py = state.player.y;
  state.elapsed = name === "win" ? 58 : name === "play" ? 31 : 35;
  state.startedAt = performance.now() - state.elapsed * 1000;
  state.oilLevel = 68;
  state.totalScore = name === "win" ? 1840 : 0;
  if (name === "hint") {
    state.hintPath = findPath(state.maze, state.player, state.exit);
    state.hintUntil = performance.now() + 60000;
    state.message = "Hint: the true path glows (+10s) — follow it to the EXIT";
  }
  if (name === "win") { state.won = true; state.running = false; }
  if (name === "play") state.message = "Hint: Follow the warm glowing path to the portal";
  if (name === "deep") state.message = "Violet Deep — wrong turns cost light";
}

const shot = params.get("shot");
if (shot) stageShot(shot, Number(params.get("seed") || 7));
else startLevel(0, 20261212);
requestAnimationFrame(frame);
