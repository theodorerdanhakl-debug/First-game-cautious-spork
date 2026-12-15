/** Match rules, bot skill presets, and the name pool for bots and mock players. */

export const MATCH = {
  duration: 180,
  killLimit: 12,
  respawn: 2.6,
  spawnInvuln: 1.2,
  dashInvuln: 0.14,
  countdown: 3,
  defaultBots: 5,
  minBots: 1,
  maxBots: 7,
  hitstop: 0.07,
};

/** Free-for-all, team deathmatch, and a short kill race. Numbers are the defaults. */
export const MODES = {
  ffa: {
    id: "ffa",
    label: "Free-for-All",
    blurb: "Everyone for themselves. First to the pops.",
    killLimit: 12,
    duration: 180,
    teams: false,
  },
  tdm: {
    id: "tdm",
    label: "Team Deathmatch",
    blurb: "Pink versus blue. Pop the other team.",
    killLimit: 16,
    duration: 180,
    teams: true,
  },
  race: {
    id: "race",
    label: "Kill Race",
    blurb: "A short sprint. First to the pops wins.",
    killLimit: 6,
    duration: 90,
    teams: false,
  },
};

export const PLAYER = {
  radius: 0.48,
  height: 1.82,
  eye: 1.45,
};

/**
 * aim: radians of aim noise.
 * reaction: seconds between aim updates.
 * strafe / dodge: how committed the bot is to those moves (0..1+).
 * turn: radians per second the bot can swivel.
 */
export const DIFFICULTIES = {
  easy: { id: "easy", label: "Easy", aim: 0.28, reaction: 0.55, strafe: 0.62, dodge: 0.2, turn: 3.6 },
  normal: { id: "normal", label: "Normal", aim: 0.09, reaction: 0.22, strafe: 1, dodge: 0.72, turn: 7.2 },
  hard: { id: "hard", label: "Hard", aim: 0.028, reaction: 0.08, strafe: 1.15, dodge: 1, turn: 10.5 },
};

export const PERSONALITIES = [
  { id: "aggressive", label: "Aggressive" },
  { id: "sneaky", label: "Sneaky" },
  { id: "dasher", label: "Dasher" },
];

export const BOT_NAMES = [
  "Sir Sprinkles",
  "Captain Gumdrop",
  "Noodle Knight",
  "Baron Waffle",
  "Pudding Pop",
  "Taffy Tornado",
  "Pickle Pete",
  "Bubbles McGee",
  "Crumb Cake",
  "Jellybean Joe",
  "Scooter Biscuit",
  "Dottie Donut",
  "Gizmo Gumball",
  "Marble Mouth",
  "Sprocket Sam",
  "Doodlebug",
  "Waffles Jr.",
  "Bingo Bop",
  "Ziggy Zap",
  "Mochi Missile",
];

export function getDifficulty(id) {
  if (id === "sharp") return DIFFICULTIES.hard;
  return DIFFICULTIES[id] || DIFFICULTIES.normal;
}

export function getMode(id) {
  return MODES[id] || MODES.ffa;
}

export function getPersonality(id) {
  return PERSONALITIES.find((entry) => entry.id === id) || PERSONALITIES[0];
}
