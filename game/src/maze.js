// Maze generation (recursive backtracker with braided loops) and BFS pathfinding.
import { mulberry32 } from "./config.js";

export function generateMaze(cols, rows, seed) {
  const rand = mulberry32(seed);
  const cells = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++)
      cells.push({ x, y, walls: [true, true, true, true], seen: false }); // N E S W
  const at = (x, y) => cells[y * cols + x];
  const stack = [at(0, 0)];
  at(0, 0).seen = true;
  const dirs = [[0, -1, 0], [1, 0, 1], [0, 1, 2], [-1, 0, 3]];
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = dirs.filter(([dx, dy]) => {
      const nx = cur.x + dx, ny = cur.y + dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !at(nx, ny).seen;
    });
    if (!options.length) { stack.pop(); continue; }
    const [dx, dy, side] = options[Math.floor(rand() * options.length)];
    const next = at(cur.x + dx, cur.y + dy);
    cur.walls[side] = false;
    next.walls[(side + 2) % 4] = false;
    next.seen = true;
    stack.push(next);
  }
  // Braid: knock out extra walls so loops reward route choices, not just memory.
  const loops = Math.floor(cols * rows * 0.09);
  for (let i = 0; i < loops; i++) {
    const c = cells[Math.floor(rand() * cells.length)];
    const side = Math.floor(rand() * 4);
    const [dx, dy] = dirs[side];
    const nx = c.x + dx, ny = c.y + dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    c.walls[side] = false;
    at(nx, ny).walls[(side + 2) % 4] = false;
  }
  for (const c of cells) c.seen = false;
  return { cols, rows, cells, at };
}

export function neighbours(maze, cell) {
  const out = [];
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let side = 0; side < 4; side++) {
    if (cell.walls[side]) continue;
    const nx = cell.x + dirs[side][0], ny = cell.y + dirs[side][1];
    if (nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows) out.push(maze.at(nx, ny));
  }
  return out;
}

export function findPath(maze, from, to) {
  const key = (c) => c.y * maze.cols + c.x;
  const prev = new Map([[key(from), null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === to) break;
    for (const n of neighbours(maze, cur)) {
      if (!prev.has(key(n))) { prev.set(key(n), cur); queue.push(n); }
    }
  }
  if (!prev.has(key(to))) return [];
  const path = [];
  let cur = to;
  while (cur) { path.unshift(cur); cur = prev.get(key(cur)); }
  return path;
}

export function farthestCell(maze, from) {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  let best = from;
  while (queue.length) {
    const cur = queue.shift();
    if (dist.get(cur) > dist.get(best)) best = cur;
    for (const n of neighbours(maze, cur))
      if (!dist.has(n)) { dist.set(n, dist.get(cur) + 1); queue.push(n); }
  }
  return { cell: best, distance: dist.get(best) };
}

export function scatter(maze, count, seed, avoid) {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const picked = [];
  const banned = new Set(avoid.map((c) => c.y * maze.cols + c.x));
  let guard = 0;
  while (picked.length < count && guard++ < 4000) {
    const c = maze.cells[Math.floor(rand() * maze.cells.length)];
    const k = c.y * maze.cols + c.x;
    if (banned.has(k)) continue;
    banned.add(k);
    picked.push(c);
  }
  return picked;
}
