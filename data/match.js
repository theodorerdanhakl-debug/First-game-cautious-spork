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
  easy: { id: "easy", label: "Chill", aim: 0.22, reaction: 0.45, strafe: 0.7, dodge: 0.22, turn: 4.2 },
  normal: { id: "normal", label: "Lively", aim: 0.085, reaction: 0.22, strafe: 1, dodge: 0.75, turn: 7.2 },
  sharp: { id: "sharp", label: "Sharp", aim: 0.032, reaction: 0.1, strafe: 1.12, dodge: 0.95, turn: 10 },
};

export const BOT_NAMES = [
  "Ziggy",
  "Noodle",
  "Waffles",
  "Dottie",
  "Gizmo",
  "Buttons",
  "Jelly",
  "Crumb",
  "Pickle",
  "Taffy",
  "Bingo",
  "Marble",
  "Scoot",
  "Bubbles",
  "Nib",
  "Pudding",
  "Sprocket",
  "Doodle",
];

export function getDifficulty(id) {
  return DIFFICULTIES[id] || DIFFICULTIES.normal;
}
