/**
 * Banner rolls, pity, luck, and daily free rolls.
 *
 * The roller only reads banner data plus a save slice. Extra banners are new
 * entries in data/banners.js. Luck is `modifiers.luck` (0..1) on the save —
 * effectiveRates() is what both the UI and the roll use, so the posted odds
 * stay honest. dailyFreeRolls on a banner turns on the free-roll path.
 */
import { CHARACTERS } from "../data/characters.js";
import { WEAPONS } from "../data/weapons.js";
import { DUPLICATE_COINS, RARITY_ORDER } from "../data/banners.js";
import { clamp } from "./math.js";

export function catalog() {
  const items = [];
  for (const weapon of WEAPONS) {
    items.push({
      type: "weapon",
      id: weapon.id,
      name: weapon.name,
      rarity: weapon.rarity,
      tagline: weapon.tagline,
      color: weapon.color,
    });
  }
  for (const character of CHARACTERS) {
    items.push({
      type: "character",
      id: character.id,
      name: character.name,
      rarity: character.rarity,
      tagline: character.tagline,
      color: character.colors.body,
    });
  }
  return items;
}

export function poolFor(banner) {
  const items = catalog();
  if (!banner.includeIds || banner.includeIds.length === 0) return items;
  const allowed = new Set(banner.includeIds);
  return items.filter((item) => allowed.has(item.id));
}

export function emptyPity() {
  return { sinceLegendary: 0, sinceEpic: 0, total: 0 };
}

export function getPity(save, bannerId) {
  const current = save.pity && save.pity[bannerId];
  if (!current) return emptyPity();
  return {
    sinceLegendary: current.sinceLegendary || 0,
    sinceEpic: current.sinceEpic || 0,
    total: current.total || 0,
  };
}

/**
 * Shift odds upward as luck rises. luck 0 returns the banner's posted rates.
 * @param {{ rates: Record<string, number> }} banner
 * @param {{ luck?: number }} [modifiers]
 */
export function effectiveRates(banner, modifiers = {}) {
  const luck = clamp(modifiers.luck || 0, 0, 1);
  const base = banner.rates;
  if (luck <= 0) return { ...base };
  const shift = luck * 24;
  const higher = base.rare + base.epic + base.legendary || 1;
  return {
    common: Math.max(0, base.common - shift),
    rare: base.rare + shift * (base.rare / higher),
    epic: base.epic + shift * (base.epic / higher),
    legendary: base.legendary + shift * (base.legendary / higher),
  };
}

function dayKey(now) {
  return now.toISOString().slice(0, 10);
}

/** How many free rolls remain on this banner today. */
export function freeRollsLeft(banner, save, now = new Date()) {
  const allowance = banner.dailyFreeRolls || 0;
  if (allowance <= 0) return 0;
  const record = save.freeRolls && save.freeRolls[banner.id];
  const used = record && record.day === dayKey(now) ? record.used : 0;
  return Math.max(0, allowance - used);
}

export function rollCost(banner, save, now = new Date()) {
  const freeLeft = freeRollsLeft(banner, save, now);
  if (freeLeft > 0) return { currency: 0, free: true, freeLeft };
  return { currency: banner.cost, free: false, freeLeft: 0 };
}

function pickRarity(rates, rng, floor) {
  const start = floor ? RARITY_ORDER.indexOf(floor) : 0;
  let total = 0;
  for (let i = Math.max(0, start); i < RARITY_ORDER.length; i += 1) {
    total += rates[RARITY_ORDER[i]] || 0;
  }
  if (total <= 0) return RARITY_ORDER[RARITY_ORDER.length - 1];
  let roll = rng() * total;
  for (let i = Math.max(0, start); i < RARITY_ORDER.length; i += 1) {
    roll -= rates[RARITY_ORDER[i]] || 0;
    if (roll <= 0) return RARITY_ORDER[i];
  }
  return RARITY_ORDER[RARITY_ORDER.length - 1];
}

function pickItem(pool, rarity, rng) {
  let tier = rarity;
  for (let guard = 0; guard < RARITY_ORDER.length; guard += 1) {
    const choices = pool.filter((item) => item.rarity === tier);
    if (choices.length) return choices[Math.floor(rng() * choices.length)];
    const index = RARITY_ORDER.indexOf(tier);
    tier = RARITY_ORDER[Math.max(0, index - 1)];
  }
  return pool[0];
}

function ownedKey(item) {
  return `${item.type}:${item.id}`;
}

/**
 * Roll once. Does not touch the save — performPull() does that.
 * @param {object} banner
 * @param {{ sinceLegendary: number, sinceEpic: number, total: number }} pity
 * @param {Set<string>} owned keys like "weapon:pop-pistol"
 */
export function pull(banner, pity, owned, rng = Math.random, modifiers = {}) {
  const rates = effectiveRates(banner, modifiers);
  const nextLegendary = (pity.sinceLegendary || 0) + 1;
  const nextEpic = (pity.sinceEpic || 0) + 1;
  let floor = null;
  if (nextLegendary >= banner.pity.legendary) floor = "legendary";
  else if (nextEpic >= banner.pity.epic) floor = "epic";

  const rarity = pickRarity(rates, rng, floor);
  const item = pickItem(poolFor(banner), rarity, rng);
  const duplicate = owned.has(ownedKey(item));
  const coinsGained = duplicate ? DUPLICATE_COINS[item.rarity] || 0 : 0;
  const nextPity = {
    sinceLegendary: rarity === "legendary" ? 0 : nextLegendary,
    sinceEpic: rarity === "epic" || rarity === "legendary" ? 0 : nextEpic,
    total: (pity.total || 0) + 1,
  };
  return {
    bannerId: banner.id,
    item,
    duplicate,
    coinsGained,
    pity: nextPity,
    rates,
    celebration: rarity,
  };
}

function noteFreeRoll(save, banner, now) {
  if (!save.freeRolls) save.freeRolls = {};
  const day = dayKey(now);
  const record = save.freeRolls[banner.id];
  const used = record && record.day === day ? record.used : 0;
  save.freeRolls[banner.id] = { day, used: used + 1 };
}

/**
 * Spend currency (or a daily free roll) and write the result into the save.
 * Returns `{ ok: false, reason }` when the player can't pay.
 */
export function performPull(save, banner, rng = Math.random, now = new Date()) {
  const cost = rollCost(banner, save, now);
  if (!cost.free && save.currency < cost.currency) {
    return { ok: false, reason: "Not enough Popcoins." };
  }
  const owned = new Set([
    ...save.ownedWeapons.map((id) => `weapon:${id}`),
    ...save.ownedCharacters.map((id) => `character:${id}`),
  ]);
  const result = pull(banner, getPity(save, banner.id), owned, rng, save.modifiers);
  if (cost.free) noteFreeRoll(save, banner, now);
  else save.currency -= banner.cost;
  if (!save.pity) save.pity = {};
  save.pity[banner.id] = result.pity;
  save.currency += result.coinsGained;
  if (!save.stats) save.stats = { matches: 0, wins: 0, kills: 0, pulls: 0 };
  save.stats.pulls += 1;
  if (!result.duplicate) {
    if (result.item.type === "weapon") save.ownedWeapons.push(result.item.id);
    else save.ownedCharacters.push(result.item.id);
  }
  return { ok: true, ...result, free: cost.free, currency: save.currency };
}
