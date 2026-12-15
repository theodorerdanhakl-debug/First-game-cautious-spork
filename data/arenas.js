/**
 * Arenas are plain data: a play radius, cover, spawns, jump pads, hazards, and pickups.
 * Box obstacles use center x/z, width (x), depth (z), and height.
 * Cylinders use center x/z, radius, and height. Everything sits on the floor.
 * pads launch a grounded fighter. hazards deal damage over time. pickups heal.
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
    pads: [
      { x: 16.2, z: 7.2, radius: 1.35, power: 12 },
      { x: -15.6, z: -8.4, radius: 1.35, power: 12 },
    ],
    hazards: [
      { x: 15.8, z: -7.6, radius: 1.7, dps: 14, color: "#FF9A4A" },
      { x: -15.2, z: 8.2, radius: 1.7, dps: 14, color: "#FF5D8F" },
    ],
    pickups: [
      { id: "candy-pop-a", x: 13.4, z: 8.6, heal: 40 },
      { id: "candy-pop-b", x: -13.2, z: -8.8, heal: 40 },
    ],
  },
  {
    id: "soda-springs",
    name: "Soda Springs",
    radius: 18,
    sky: "#B7F0FF",
    floor: "#7AD7FF",
    floorDot: "#FFF6E4",
    accent: "#FF5D8F",
    obstacles: [
      { type: "cylinder", x: -8.2, z: 7.2, radius: 1.15, h: 2.6, color: "#FF5D8F" },
      { type: "cylinder", x: -8.2, z: -7.2, radius: 1.15, h: 2.6, color: "#FFE14A" },
      { type: "cylinder", x: 8.2, z: 7.2, radius: 1.15, h: 2.6, color: "#3DDC97" },
      { type: "cylinder", x: 8.2, z: -7.2, radius: 1.15, h: 2.6, color: "#C77DFF" },
      { type: "box", x: -11.2, z: 0.2, w: 2.2, d: 4.4, h: 1.7, color: "#FF8FB8" },
      { type: "box", x: 11.2, z: -0.2, w: 2.2, d: 4.4, h: 1.7, color: "#8FD3FF" },
      { type: "box", x: -3.4, z: 11.4, w: 4.6, d: 1.3, h: 1.5, color: "#FFE14A" },
      { type: "box", x: 3.4, z: -11.4, w: 4.6, d: 1.3, h: 1.5, color: "#D6FF8A" },
    ],
    spawns: [
      { x: 0, z: 14.2 },
      { x: 0, z: -14.2 },
      { x: 12.4, z: 8.2 },
      { x: -12.4, z: 8.2 },
      { x: 12.4, z: -8.2 },
      { x: -12.4, z: -8.2 },
      { x: 14.4, z: 0 },
      { x: -14.4, z: 0 },
    ],
    pads: [
      { x: -5.2, z: 4.4, radius: 1.35, power: 11, pushX: 0, pushZ: -9 },
      { x: 5.2, z: -4.4, radius: 1.35, power: 11, pushX: 0, pushZ: 9 },
    ],
    hazards: [
      { x: -6.2, z: 0, radius: 2.05, dps: 16, color: "#FF5D8F" },
      { x: 0, z: 0, radius: 2.15, dps: 16, color: "#FF8FB8" },
      { x: 6.2, z: 0, radius: 2.05, dps: 16, color: "#FF5D8F" },
    ],
    pickups: [
      { id: "soda-pop-a", x: 10.2, z: 6.4, heal: 40 },
      { id: "soda-pop-b", x: -10.2, z: -6.4, heal: 40 },
      { id: "soda-pop-c", x: 0, z: 12.2, heal: 40 },
    ],
  },
  {
    id: "gumball-gallery",
    name: "Gumball Gallery",
    radius: 24,
    sky: "#FFE1F2",
    floor: "#FFD0E0",
    floorDot: "#FFF6E4",
    accent: "#C77DFF",
    obstacles: [
      { type: "cylinder", x: 10, z: 0, radius: 1.2, h: 2.8, color: "#FF5D8F" },
      { type: "cylinder", x: -10, z: 0, radius: 1.2, h: 2.8, color: "#4C9BFF" },
      { type: "cylinder", x: 5, z: 8.6, radius: 1.2, h: 2.8, color: "#FFE14A" },
      { type: "cylinder", x: -5, z: 8.6, radius: 1.2, h: 2.8, color: "#3DDC97" },
      { type: "cylinder", x: 5, z: -8.6, radius: 1.2, h: 2.8, color: "#FF9A4A" },
      { type: "cylinder", x: -5, z: -8.6, radius: 1.2, h: 2.8, color: "#C77DFF" },
      { type: "box", x: 8.4, z: 8.4, w: 3.2, d: 3.2, h: 1.55, color: "#FFD0E0" },
      { type: "box", x: -8.4, z: -8.4, w: 3.2, d: 3.2, h: 1.55, color: "#D6FF8A" },
      { type: "box", x: 14.5, z: -4.2, w: 4.8, d: 1.3, h: 2.1, color: "#8FD3FF" },
      { type: "box", x: -14.5, z: 4.2, w: 4.8, d: 1.3, h: 2.1, color: "#FFE14A" },
    ],
    spawns: [
      { x: 18, z: 0 },
      { x: -18, z: 0 },
      { x: 0, z: 18 },
      { x: 0, z: -18 },
      { x: 13, z: 13 },
      { x: -13, z: 13 },
      { x: 13, z: -13 },
      { x: -13, z: -13 },
    ],
    pads: [
      { x: 16.2, z: 16.2, radius: 1.4, power: 12, pushX: -8, pushZ: -8 },
      { x: 16.2, z: -16.2, radius: 1.4, power: 12, pushX: -8, pushZ: 8 },
      { x: -16.2, z: 16.2, radius: 1.4, power: 12, pushX: 8, pushZ: -8 },
      { x: -16.2, z: -16.2, radius: 1.4, power: 12, pushX: 8, pushZ: 8 },
    ],
    hazards: [
      { x: 0, z: 0, radius: 3.1, dps: 18, color: "#C77DFF" },
    ],
    pickups: [
      { id: "gum-pop-a", x: 10.5, z: 4.2, heal: 45 },
      { id: "gum-pop-b", x: -10.5, z: -4.2, heal: 45 },
      { id: "gum-pop-c", x: 0, z: 14.5, heal: 45 },
      { id: "gum-pop-d", x: 0, z: -14.5, heal: 45 },
    ],
  },
];

const BY_ID = new Map(ARENAS.map((arena) => [arena.id, arena]));

/** @param {string} [id] */
export function getArena(id) {
  return BY_ID.get(id) || ARENAS[0];
}
