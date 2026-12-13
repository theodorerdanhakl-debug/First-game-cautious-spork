/**
 * Fighters. Add an object to this list to add a character.
 * Speed and health are used by the match. Colors and proportions are visual.
 */
export const CHARACTERS = [
  {
    id: "pip",
    name: "Pip",
    rarity: "common",
    tagline: "Round, rosy, and first in line.",
    speed: 7.35,
    health: 100,
    dashSpeed: 19,
    dashTime: 0.16,
    dashCooldown: 2.35,
    proportions: { width: 1, height: 1 },
    colors: { body: "#FF5D8F", belly: "#FFD0E0", accent: "#FFE14A" },
  },
  {
    id: "mochi",
    name: "Mochi",
    rarity: "common",
    tagline: "Soft landing, stubborn health.",
    speed: 6.7,
    health: 125,
    dashSpeed: 17.5,
    dashTime: 0.16,
    dashCooldown: 2.55,
    proportions: { width: 1.16, height: 0.92 },
    colors: { body: "#FFB25B", belly: "#FFE7C2", accent: "#FF5D8F" },
  },
  {
    id: "puddle",
    name: "Puddle",
    rarity: "rare",
    tagline: "Slides through gaps like spilled soda.",
    speed: 7.7,
    health: 100,
    dashSpeed: 21,
    dashTime: 0.18,
    dashCooldown: 2.05,
    proportions: { width: 0.96, height: 1.02 },
    colors: { body: "#4C9BFF", belly: "#D6ECFF", accent: "#7CFFB2" },
  },
  {
    id: "sprout",
    name: "Sprout",
    rarity: "epic",
    tagline: "Quick feet and a leafy grin.",
    speed: 8.25,
    health: 92,
    dashSpeed: 22,
    dashTime: 0.15,
    dashCooldown: 1.85,
    proportions: { width: 0.9, height: 1.1 },
    colors: { body: "#3DDC97", belly: "#E4FFC8", accent: "#FFE14A" },
  },
  {
    id: "nova",
    name: "Nova",
    rarity: "legendary",
    tagline: "Shows up glowing. Leaves the same way.",
    speed: 7.55,
    health: 112,
    dashSpeed: 20.5,
    dashTime: 0.17,
    dashCooldown: 2,
    proportions: { width: 1.02, height: 1.04 },
    colors: { body: "#B388FF", belly: "#F3E4FF", accent: "#FFE14A" },
  },
];

const BY_ID = new Map(CHARACTERS.map((character) => [character.id, character]));

/** @param {string} id */
export function getCharacter(id) {
  return BY_ID.get(id) || CHARACTERS[0];
}
