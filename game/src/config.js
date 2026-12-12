// Lantern Labyrinth — level table and palette.
export const LEVELS = [
  { name: "Ember Hollow", cols: 15, rows: 11, gems: 5, oil: 3, par: 45 },
  { name: "Mossdeep Turns", cols: 17, rows: 12, gems: 6, oil: 3, par: 60 },
  { name: "Sapphire Caverns", cols: 19, rows: 13, gems: 7, oil: 4, par: 75 },
  { name: "Crystal Dark", cols: 21, rows: 14, gems: 8, oil: 4, par: 90 },
  { name: "Heart of the Hill", cols: 23, rows: 15, gems: 9, oil: 4, par: 110 },
  { name: "Amber Warrens", cols: 25, rows: 16, gems: 10, oil: 5, par: 130 },
  { name: "Violet Deep", cols: 27, rows: 17, gems: 11, oil: 5, par: 150 },
  { name: "Moonstone Maze", cols: 31, rows: 19, gems: 13, oil: 5, par: 190 },
  { name: "Obsidian Spiral", cols: 35, rows: 21, gems: 15, oil: 6, par: 230 },
  { name: "Lantern Throne", cols: 39, rows: 23, gems: 17, oil: 6, par: 280 },
];
export const PALETTE = {
  ink: "#04121e", panel: "#0a1e30", panelEdge: "#2dd4bf",
  wall: "#0d4048", wallTop: "#2a9d8f", floor: "#b57f38", floorSeen: "#d9a95c",
  trail: "#fbbf24", exit: "#67e8f9", gem: "#38bdf8", oil: "#f59e0b",
  text: "#f8fafc", muted: "#99f6e4",
};
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
