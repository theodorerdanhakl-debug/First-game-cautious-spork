/**
 * Arenas are plain data: a play radius, cover pieces, and spawn pads.
 * Box obstacles use center x/z, width (x), depth (z), and height.
 * Cylinders use center x/z, radius, and height. Everything sits on the floor.
 */
export const ARENAS = [
  {
    id: "candy-yard",
    name: "Candy Yard",
    radius: 22,
    sky: "#9AD8FF",
    floor: "#6EF0A4",
    floorDot: "#57D98E",
    accent: "#FFE14A",
    obstacles: [
      { type: "cylinder", x: 0, z: 0, radius: 2.35, h: 1.7, color: "#FF8FB8" },
      { type: "box", x: -8.2, z: -5.4, w: 3.4, d: 3.4, h: 2.15, color: "#FFE14A" },
      { type: "box", x: 8.2, z: 5.6, w: 3.4, d: 3.4, h: 2.15, color: "#7CFFB2" },
      { type: "box", x: -9.4, z: 7.6, w: 5.2, d: 1.35, h: 2.35, color: "#8FD3FF" },
      { type: "box", x: 9.2, z: -7.4, w: 5.2, d: 1.35, h: 2.35, color: "#C9A6FF" },
      { type: "cylinder", x: 12.2, z: 1.4, radius: 1.25, h: 3.1, color: "#FF9A4A" },
      { type: "cylinder", x: -12.2, z: -1.2, radius: 1.25, h: 3.1, color: "#5CE1E6" },
      { type: "box", x: 0.4, z: 11.6, w: 2.8, d: 2.8, h: 1.45, color: "#FFD0E0" },
      { type: "box", x: -0.6, z: -11.8, w: 2.8, d: 2.8, h: 1.45, color: "#D6FF8A" },
    ],
    spawns: [
      { x: 15.2, z: 0 },
      { x: -15.2, z: 0 },
      { x: 0, z: 15.2 },
      { x: 0, z: -15.2 },
      { x: 10.8, z: 10.8 },
      { x: -10.8, z: 10.8 },
      { x: 10.8, z: -10.8 },
      { x: -10.8, z: -10.8 },
    ],
  },
];

const BY_ID = new Map(ARENAS.map((arena) => [arena.id, arena]));

/** @param {string} [id] */
export function getArena(id) {
  return BY_ID.get(id) || ARENAS[0];
}
