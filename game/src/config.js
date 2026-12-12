// Lantern Labyrinth — level table and palette.
export const LEVELS = [
  { name: "Ember Hollow", cols: 15, rows: 11, gems: 5, oil: 3, par: 45 },
  { name: "Mossdeep Turns", cols: 19, rows: 13, gems: 7, oil: 3, par: 70 },
  { name: "The Sunken Stair", cols: 23, rows: 15, gems: 9, oil: 4, par: 100 },
  { name: "Crystal Dark", cols: 27, rows: 17, gems: 11, oil: 4, par: 140 },
  { name: "Heart of the Hill", cols: 31, rows: 19, gems: 13, oil: 5, par: 190 },
];
export const PALETTE = {
  ink: "#0b1026", panel: "#141b3d", panelEdge: "#2b3670",
  wall: "#3d4a9e", wallTop: "#6f7fe0", floor: "#1a2150", floorSeen: "#232c66",
  trail: "#ffd166", exit: "#2ee6a8", gem: "#ff5d8f", oil: "#ffb703",
  text: "#f4f6ff", muted: "#aab4e8",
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
