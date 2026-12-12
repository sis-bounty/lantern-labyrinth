// Lantern Labyrinth: carry your lantern to the glowing EXIT portal.
// Keyboard (WASD / arrows) or mouse (click a cell and walk the route).
// Your explored map fills in as you go; lantern oil drains, gems reward detours,
// a hint paints the true path but costs +10 seconds on the clock.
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
  px: 0, py: 0, tx: 0, ty: 0, moving: null, queue: [],
  steps: 0, gems: [], oils: [], gemsGot: 0, oilLevel: 100,
  startedAt: 0, elapsed: 0, running: false, won: false, hintUntil: 0, hintPath: [],
  trail: [], explored: new Set(), particles: [], bumpAt: 0, message: "",
  totalScore: 0, best: JSON.parse(localStorage.getItem("lantern-best") || "{}"),
};
const key = (c) => c.y * state.maze.cols + c.x;
const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;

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
  state.message = `Reach the glowing EXIT portal — click any cell to walk there`;
  statusEl.textContent = `Level ${level + 1} ${cfg.name}. Reach the exit.`;
}

function reveal(cell) {
  // Lantern light spills two cells through open passages: the map fills as you go.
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
    burst(cell, PALETTE.gem); state.message = `Gem ${state.gemsGot}/${state.gems.length} — detours pay!`;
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
  for (let i = 0; i < 90; i++) burst(state.exit, [PALETTE.exit, PALETTE.trail, PALETTE.gem][i % 3]);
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
  const box = { x: 36, y: 118, w: 856, h: 512 };
  const cell = Math.min(box.w / cfg.cols, box.h / cfg.rows);
  return { x: box.x + (box.w - cell * cfg.cols) / 2, y: box.y + (box.h - cell * cfg.rows) / 2, cell, box };
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function draw(now) {
  const cfg = LEVELS[state.level];
  const g = geometry();
  ctx.fillStyle = PALETTE.ink; ctx.fillRect(0, 0, W, H);
  const grad = ctx.createRadialGradient(430, 360, 60, 430, 360, 760);
  grad.addColorStop(0, "#1c2560"); grad.addColorStop(1, PALETTE.ink);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = PALETTE.trail; ctx.font = "900 40px system-ui, sans-serif";
  ctx.fillText("🏮 LANTERN LABYRINTH", 36, 54);
  ctx.fillStyle = PALETTE.muted; ctx.font = "600 17px system-ui, sans-serif";
  ctx.fillText(`Level ${state.level + 1}/${LEVELS.length} · ${cfg.name} · carry the light to the EXIT`, 38, 84);

  const exploredPct = Math.round((state.explored.size / state.maze.cells.length) * 100);
  const hud = [
    ["⏱ TIME", fmtTime(state.elapsed)], ["👣 STEPS", String(state.steps)],
    ["💎 GEMS", `${state.gemsGot}/${state.gems.length}`],
    ["🗺 MAP", `${exploredPct}%`], ["⭐ SCORE", String(state.totalScore)],
  ];
  hud.forEach(([label, value], i) => {
    const x = 928, y = 24 + i * 0; // drawn in side panel below instead
    void x; void y; void label; void value;
  });

  // Maze panel
  ctx.fillStyle = "rgba(10,14,40,.72)"; roundRect(24, 104, 880, 540, 18); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2; ctx.stroke();

  const lightR = 1.6 + (state.oilLevel / 100) * 3.4;
  for (const cell of state.maze.cells) {
    const x = g.x + cell.x * g.cell, y = g.y + cell.y * g.cell;
    const dist = Math.hypot(cell.x - state.px, cell.y - state.py);
    const lit = Math.max(0, 1 - dist / lightR);
    const known = state.explored.has(key(cell));
    ctx.fillStyle = known ? PALETTE.floorSeen : PALETTE.floor;
    ctx.fillRect(x, y, g.cell, g.cell);
    if (lit > 0) { ctx.fillStyle = `rgba(255,196,86,${0.34 * lit})`; ctx.fillRect(x, y, g.cell, g.cell); }
    if (!known && lit === 0) { ctx.fillStyle = "rgba(4,6,20,.55)"; ctx.fillRect(x, y, g.cell, g.cell); }
  }
  // Trail of breadcrumbs
  ctx.strokeStyle = "rgba(255,209,102,.85)"; ctx.lineWidth = Math.max(2, g.cell * 0.14);
  ctx.lineJoin = "round"; ctx.beginPath();
  state.trail.forEach((p, i) => {
    const x = g.x + (p.x + 0.5) * g.cell, y = g.y + (p.y + 0.5) * g.cell;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
  // Hint path
  if (now < state.hintUntil && state.hintPath.length) {
    ctx.strokeStyle = PALETTE.exit; ctx.lineWidth = Math.max(3, g.cell * 0.22);
    ctx.setLineDash([8, 6]); ctx.beginPath();
    state.hintPath.forEach((c, i) => {
      const x = g.x + (c.x + 0.5) * g.cell, y = g.y + (c.y + 0.5) * g.cell;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  // Walls
  ctx.strokeStyle = PALETTE.wall; ctx.lineCap = "round";
  ctx.lineWidth = Math.max(3, g.cell * 0.2);
  ctx.beginPath();
  for (const cell of state.maze.cells) {
    const x = g.x + cell.x * g.cell, y = g.y + cell.y * g.cell, s = g.cell;
    if (cell.walls[0]) { ctx.moveTo(x, y); ctx.lineTo(x + s, y); }
    if (cell.walls[3]) { ctx.moveTo(x, y); ctx.lineTo(x, y + s); }
    if (cell.y === state.maze.rows - 1 && cell.walls[2]) { ctx.moveTo(x, y + s); ctx.lineTo(x + s, y + s); }
    if (cell.x === state.maze.cols - 1 && cell.walls[1]) { ctx.moveTo(x + s, y); ctx.lineTo(x + s, y + s); }
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(150,165,255,.5)"; ctx.lineWidth = 1.5; ctx.stroke();

  // Exit portal
  const ex = g.x + (state.exit.x + 0.5) * g.cell, ey = g.y + (state.exit.y + 0.5) * g.cell;
  const pulse = 1 + Math.sin(now / 260) * 0.14;
  const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, g.cell * 1.5 * pulse);
  glow.addColorStop(0, "rgba(46,230,168,.95)"); glow.addColorStop(1, "rgba(46,230,168,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(ex, ey, g.cell * 1.5 * pulse, 0, 7); ctx.fill();
  ctx.fillStyle = "#06392a"; ctx.beginPath(); ctx.arc(ex, ey, g.cell * 0.42 * pulse, 0, 7); ctx.fill();
  ctx.strokeStyle = PALETTE.exit; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = PALETTE.exit; ctx.font = `900 ${Math.max(11, g.cell * 0.34)}px system-ui`;
  ctx.textAlign = "center"; ctx.fillText("EXIT", ex, ey - g.cell * 0.62);
  ctx.font = `${g.cell * 0.55}px system-ui`; ctx.fillText("🚪", ex, ey + g.cell * 0.2);
  ctx.textAlign = "left";

  for (const gem of state.gems) if (!gem.got) drawPickup(gem.cell, "💎", g, now);
  for (const oil of state.oils) if (!oil.got) drawPickup(oil.cell, "🛢", g, now);

  // Player lantern keeper
  const bump = now - state.bumpAt < 160 ? Math.sin((now - state.bumpAt) / 16) * 2 : 0;
  const px = g.x + (state.px + 0.5) * g.cell + bump, py = g.y + (state.py + 0.5) * g.cell;
  const halo = ctx.createRadialGradient(px, py, 2, px, py, g.cell * 1.7);
  halo.addColorStop(0, "rgba(255,214,110,.9)"); halo.addColorStop(1, "rgba(255,214,110,0)");
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(px, py, g.cell * 1.7, 0, 7); ctx.fill();
  ctx.font = `${g.cell * 0.78}px system-ui`; ctx.textAlign = "center";
  ctx.fillText("🧙", px, py + g.cell * 0.28);
  ctx.font = `${g.cell * 0.5}px system-ui`;
  ctx.fillText("🏮", px + g.cell * 0.42, py + g.cell * 0.34);
  ctx.textAlign = "left";

  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawSidePanel(now, exploredPct);
  // Footer message + controls
  ctx.fillStyle = PALETTE.text; ctx.font = "700 19px system-ui";
  ctx.fillText(state.message, 36, 676);
  ctx.fillStyle = PALETTE.muted; ctx.font = "600 16px system-ui";
  ctx.fillText("WASD / ←↑↓→ move · Click a cell to walk there · H hint (+10s) · R new maze · 1–5 level · M sound", 36, 704);

  if (state.won) drawWin(now);
}

function drawPickup(cell, emoji, g, now) {
  const bob = Math.sin(now / 320 + cell.x) * 2;
  ctx.font = `${g.cell * 0.58}px system-ui`; ctx.textAlign = "center";
  ctx.fillText(emoji, g.x + (cell.x + 0.5) * g.cell, g.y + (cell.y + 0.5) * g.cell + g.cell * 0.2 + bob);
  ctx.textAlign = "left";
}

const BUTTONS = [
  { id: "hint", label: "✨ HINT +10s", y: 512 },
  { id: "new", label: "🎲 NEW MAZE", y: 560 },
  { id: "sound", label: "🔊 SOUND", y: 608 },
];

function drawSidePanel(now, exploredPct) {
  const x = 928, w = 316;
  ctx.fillStyle = "rgba(20,27,61,.92)"; roundRect(x, 104, w, 540, 18); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2; ctx.stroke();
  const rows = [
    ["⏱ TIME", fmtTime(state.elapsed), PALETTE.text],
    ["👣 STEPS", String(state.steps), PALETTE.text],
    ["💎 GEMS", `${state.gemsGot} / ${state.gems.length}`, PALETTE.gem],
    ["⭐ SCORE", String(state.totalScore), PALETTE.trail],
  ];
  rows.forEach(([label, value, color], i) => {
    const y = 146 + i * 52;
    ctx.fillStyle = PALETTE.muted; ctx.font = "800 16px system-ui"; ctx.fillText(label, x + 22, y);
    ctx.fillStyle = color; ctx.font = "900 30px system-ui"; ctx.textAlign = "right";
    ctx.fillText(value, x + w - 22, y + 4); ctx.textAlign = "left";
  });
  // Oil bar
  ctx.fillStyle = PALETTE.muted; ctx.font = "800 16px system-ui";
  ctx.fillText("🏮 LANTERN OIL", x + 22, 366);
  ctx.fillStyle = "#0d1330"; roundRect(x + 22, 376, w - 44, 18, 9); ctx.fill();
  ctx.fillStyle = state.oilLevel < 25 ? "#ff5964" : PALETTE.oil;
  roundRect(x + 22, 376, (w - 44) * (state.oilLevel / 100), 18, 9); ctx.fill();

  // Minimap that fills as you explore
  ctx.fillStyle = PALETTE.text; ctx.font = "900 16px system-ui";
  ctx.fillText(`🗺 MAP FILLS AS YOU GO · ${exploredPct}%`, x + 22, 430);
  const mw = w - 44, mh = 62;
  const cw = mw / state.maze.cols, ch = mh / state.maze.rows;
  ctx.fillStyle = "#0d1330"; roundRect(x + 22, 442, mw, mh, 8); ctx.fill();
  for (const cell of state.maze.cells) {
    if (!state.explored.has(key(cell))) continue;
    ctx.fillStyle = "#46539f";
    ctx.fillRect(x + 22 + cell.x * cw, 442 + cell.y * ch, Math.max(1, cw - 0.5), Math.max(1, ch - 0.5));
  }
  ctx.fillStyle = PALETTE.exit;
  ctx.fillRect(x + 22 + state.exit.x * cw - 2, 442 + state.exit.y * ch - 2, 7, 7);
  ctx.fillStyle = PALETTE.trail;
  ctx.beginPath();
  ctx.arc(x + 22 + (state.px + 0.5) * cw, 442 + (state.py + 0.5) * ch, 4.5, 0, 7); ctx.fill();
  // Compass to exit
  const ang = Math.atan2(state.exit.y - state.py, state.exit.x - state.px);
  ctx.save(); ctx.translate(x + w - 42, 430); ctx.rotate(ang);
  ctx.fillStyle = PALETTE.exit; ctx.beginPath();
  ctx.moveTo(14, 0); ctx.lineTo(-8, -7); ctx.lineTo(-8, 7); ctx.closePath(); ctx.fill();
  ctx.restore();

  for (const b of BUTTONS) {
    ctx.fillStyle = "#26306b"; roundRect(x + 22, b.y, w - 44, 40, 12); ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();
    ctx.fillStyle = PALETTE.text; ctx.font = "900 18px system-ui"; ctx.textAlign = "center";
    ctx.fillText(b.id === "sound" && !audio.enabled ? "🔇 SOUND OFF" : b.label, x + w / 2, b.y + 27);
    ctx.textAlign = "left";
  }
  void now;
}

function drawWin(now) {
  ctx.fillStyle = "rgba(5,8,26,.62)"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(20,27,61,.97)"; roundRect(340, 170, 600, 380, 24); ctx.fill();
  ctx.strokeStyle = PALETTE.exit; ctx.lineWidth = 3; ctx.stroke();
  ctx.textAlign = "center";
  ctx.font = "64px system-ui"; ctx.fillText("🏆", 640, 262);
  ctx.fillStyle = PALETTE.exit; ctx.font = "900 38px system-ui";
  ctx.fillText("YOU FOUND THE WAY OUT!", 640, 322);
  ctx.fillStyle = PALETTE.text; ctx.font = "700 24px system-ui";
  ctx.fillText(`Time ${fmtTime(state.elapsed)} · Steps ${state.steps} · Gems ${state.gemsGot}/${state.gems.length}`, 640, 372);
  ctx.fillStyle = PALETTE.trail; ctx.font = "900 30px system-ui";
  ctx.fillText(`⭐ SCORE ${state.totalScore}`, 640, 420);
  ctx.fillStyle = PALETTE.muted; ctx.font = "700 20px system-ui";
  ctx.fillText(state.level < LEVELS.length - 1 ? "Press ENTER or click for the next, harder maze →" : "You conquered every labyrinth! Press ENTER to play again", 640, 478);
  ctx.textAlign = "left";
  void now;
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
    if (mx >= 950 && mx <= 1222 && my >= b.y && my <= b.y + 40) {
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
  else if (["1", "2", "3", "4", "5"].includes(k)) startLevel(Number(k) - 1, state.seed);
});

// Deterministic screenshot scenes: ?shot=play|hint|win|deep&seed=7
function stageShot(name, seed) {
  const level = name === "deep" ? 3 : name === "win" ? 1 : 0;
  startLevel(level, seed);
  const path = findPath(state.maze, state.player, state.exit);
  const walk = name === "win" ? path.length - 1 : Math.floor(path.length * (name === "deep" ? 0.55 : 0.42));
  for (let i = 1; i <= walk; i++) {
    state.player = path[i];
    state.steps++;
    state.trail.push({ x: path[i].x, y: path[i].y });
    reveal(path[i]);
    for (const gem of state.gems) if (gem.cell === path[i] && !gem.got) { gem.got = true; state.gemsGot++; }
  }
  state.px = state.player.x; state.py = state.player.y;
  state.elapsed = name === "win" ? 58.4 : 34.7;
  state.startedAt = performance.now() - state.elapsed * 1000;
  state.oilLevel = 68;
  state.totalScore = name === "win" ? 1840 : 0;
  if (name === "hint") {
    state.hintPath = findPath(state.maze, state.player, state.exit);
    state.hintUntil = performance.now() + 60000;
    state.message = "Hint: the true path glows (+10s) — follow it to the EXIT";
  }
  if (name === "win") { state.won = true; state.running = false; }
  if (name === "play") state.message = "The map fills as you explore — gems reward the brave detour";
  if (name === "deep") state.message = "Level 4 · Crystal Dark — oil drains, wrong turns cost light";
}

const shot = params.get("shot");
if (shot) stageShot(shot, Number(params.get("seed") || 7));
else startLevel(0, 20261212);
requestAnimationFrame(frame);
