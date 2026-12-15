/**
 * Fighters. Add an object to this list to add a character.
 * Speed and health are used by the match. Colors and proportions are visual.
 *
 * perk: passive. resist is damage taken removed (0.14 = 14% softer).
 *   headshot multiplies your headshot damage. reload multiplies reload time.
 *   thorns pokes a nearby attacker. spawnShield adds seconds to spawn protection.
 * dash.style: "slide" (default) or "blink".
 * dash.hop: upward kick. dash.invuln: extra invincibility on top of the match rule.
 * dash.charges: dashes stored before the long cooldown. dash.gap: lock between them.
 * dash.label: HUD word while the dash is ready.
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
    perk: {
      name: "Party Favor",
      blurb: "Spawn shield lingers a little longer.",
      spawnShield: 0.45,
    },
    dash: { style: "slide", label: "Hop", hop: 6.2 },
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
    perk: {
      name: "Squish",
      blurb: "Hits land softer.",
      resist: 0.14,
    },
    dash: { style: "slide", label: "Wobble", hop: 3.2, invuln: 0.06 },
  },
  {
    id: "puddle",
    name: "Puddle",
    rarity: "rare",
    tagline: "Slides through gaps like spilled soda.",
    speed: 7.7,
    health: 100,
    dashSpeed: 23,
    dashTime: 0.26,
    dashCooldown: 2.15,
    proportions: { width: 0.96, height: 1.02 },
    colors: { body: "#4C9BFF", belly: "#D6ECFF", accent: "#7CFFB2" },
    perk: {
      name: "Soda Slide",
      blurb: "A long, low glide with a little extra shield.",
    },
    dash: { style: "slide", label: "Slide", hop: 1.15, invuln: 0.08 },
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
    perk: {
      name: "Quick Hands",
      blurb: "Reloads finish sooner.",
      reload: 0.82,
    },
    dash: { style: "slide", label: "Zip", hop: 5.6 },
  },
  {
    id: "nova",
    name: "Nova",
    rarity: "legendary",
    tagline: "Shows up glowing. Leaves the same way.",
    speed: 7.55,
    health: 112,
    dashSpeed: 28,
    dashTime: 0.2,
    dashCooldown: 2.15,
    proportions: { width: 1.02, height: 1.04 },
    colors: { body: "#B388FF", belly: "#F3E4FF", accent: "#FFE14A" },
    perk: {
      name: "Star Step",
      blurb: "Dash blinks across the yard.",
    },
    dash: { style: "blink", label: "Blink", hop: 0, invuln: 0.06 },
  },
  {
    id: "bramble",
    name: "Bramble",
    rarity: "rare",
    tagline: "Hugs back, pointy side out.",
    speed: 7.05,
    health: 108,
    dashSpeed: 18,
    dashTime: 0.15,
    dashCooldown: 2.4,
    proportions: { width: 1.08, height: 0.96 },
    colors: { body: "#2F9E44", belly: "#D8F5C6", accent: "#C77DFF" },
    perk: {
      name: "Thorns",
      blurb: "A close attacker gets poked.",
      thorns: 8,
      thornsRange: 3.6,
    },
    dash: { style: "slide", label: "Bramble", hop: 4.2 },
  },
  {
    id: "glint",
    name: "Glint",
    rarity: "epic",
    tagline: "Sees the shiny part of a head.",
    speed: 7.9,
    health: 96,
    dashSpeed: 21,
    dashTime: 0.12,
    dashCooldown: 1.95,
    proportions: { width: 0.88, height: 1.12 },
    colors: { body: "#FFE14A", belly: "#FFF6D0", accent: "#FF5D8F" },
    perk: {
      name: "Sharp Eye",
      blurb: "Headshots pop harder.",
      headshot: 1.18,
    },
    dash: { style: "slide", label: "Sidestep", hop: 2.4 },
  },
  {
    id: "dumpling",
    name: "Dumpling",
    rarity: "legendary",
    tagline: "Two hops, then a nap.",
    speed: 6.9,
    health: 118,
    dashSpeed: 18.5,
    dashTime: 0.15,
    dashCooldown: 2.55,
    proportions: { width: 1.2, height: 0.88 },
    colors: { body: "#F2E2C4", belly: "#FFFDF8", accent: "#E07A3D" },
    perk: {
      name: "Second Wind",
      blurb: "Two dashes before the long wait.",
    },
    dash: { style: "slide", label: "Double", hop: 5, charges: 2, gap: 0.34 },
  },
  {
    id: "cosmo",
    name: "Cosmo",
    rarity: "mythic",
    tagline: "Blinks twice and shrugs off the first sparkle.",
    speed: 7.4,
    health: 110,
    dashSpeed: 26,
    dashTime: 0.16,
    dashCooldown: 2.4,
    proportions: { width: 1, height: 1.06 },
    colors: { body: "#FF7AD9", belly: "#FFF6C8", accent: "#7AF0FF" },
    perk: {
      name: "Starlight",
      blurb: "A longer spawn shield, and hits land a little softer.",
      spawnShield: 0.35,
      resist: 0.08,
    },
    dash: { style: "blink", label: "Twin Blink", hop: 0, invuln: 0.08, charges: 2, gap: 0.4 },
  },
];

const BY_ID = new Map(CHARACTERS.map((character) => [character.id, character]));

/** @param {string} id */
export function getCharacter(id) {
  return BY_ID.get(id) || CHARACTERS[0];
}

/** Short stat line for the collection and loadout cards. */
export function characterStats(character) {
  const item = character && character.id ? character : getCharacter(character);
  const perk = item.perk || {};
  const dash = item.dash || {};
  const charges = dash.charges > 1 ? ` x${dash.charges}` : "";
  return `${item.health} hp · speed ${item.speed.toFixed(1)} · ${dash.label || "Dash"}${charges} · ${perk.name || "No perk"}`;
}
