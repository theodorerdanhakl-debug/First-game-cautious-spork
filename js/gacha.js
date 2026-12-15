/**
 * Banner rolls, pity, luck, and daily free rolls.
 *
 * The roller only reads banner data plus a save slice. Extra banners are new
 * entries in data/banners.js. effectiveRates() is what both the UI and the
 * roll use, so the posted odds stay honest. Luck, a charm, the match meter,
 * a free-roll streak, and soft pity all go in as modifiers.
 */
import { CHARACTERS } from "../data/characters.js";
import { WEAPONS } from "../data/weapons.js";
import { DUPLICATE_SHARDS, RARITY_ORDER } from "../data/banners.js";
import { clamp } from "./math.js";

export const MAX_ITEM_LEVEL = 5;
export const CHARM_COST = 80;
export const CHARM_MS = 10 * 60 * 1000;
const METER_PER_PULL = 8;
const SOFT_STEP = { epic: 6, legendary: 2.4, mythic: 1.2 };
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ROTATION_EPOCH = Date.UTC(2026, 11, 8);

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
  let items = catalog();
  if (banner.includeTypes && banner.includeTypes.length) {
    const types = new Set(banner.includeTypes);
    items = items.filter((item) => types.has(item.type));
  }
  if (banner.includeIds && banner.includeIds.length) {
    const allowed = new Set(banner.includeIds);
    items = items.filter((item) => allowed.has(item.id));
  }
  return items;
}

/** The featured set on a rotating banner, or null. */
export function currentRotation(banner, now = new Date()) {
  const list = banner && banner.rotation;
  if (!list || !list.length) return null;
  const index = Math.floor((now.getTime() - ROTATION_EPOCH) / WEEK_MS);
  const slot = ((index % list.length) + list.length) % list.length;
  const endsAt = ROTATION_EPOCH + (Math.floor((now.getTime() - ROTATION_EPOCH) / WEEK_MS) + 1) * WEEK_MS;
  return { ...list[slot], endsAt };
}

export function emptyPity() {
  return { sinceLegendary: 0, sinceEpic: 0, sinceMythic: 0, total: 0 };
}

export function getPity(save, bannerId) {
  const current = save.pity && save.pity[bannerId];
  if (!current) return emptyPity();
  return {
    sinceLegendary: current.sinceLegendary || 0,
    sinceEpic: current.sinceEpic || 0,
    sinceMythic: current.sinceMythic || 0,
    total: current.total || 0,
  };
}

export function shardsToNext(level) {
  const current = Math.max(1, Math.min(MAX_ITEM_LEVEL, level || 1));
  if (current >= MAX_ITEM_LEVEL) return 0;
  return current * 2;
}

export function itemLevel(save, type, id) {
  const levels = save && save.levels;
  const value = levels && levels[`${type}:${id}`];
  return Math.max(1, Math.min(MAX_ITEM_LEVEL, Math.round(Number(value) || 1)));
}

/** Damage and health multiplier. Level 1 is 1, level 5 is 1.2. */
export function levelScale(level) {
  const current = Math.max(1, Math.min(MAX_ITEM_LEVEL, Math.round(Number(level) || 1)));
  return 1 + (current - 1) * 0.05;
}

export function charmMinutes(save, now = new Date()) {
  const left = (save.charmUntil || 0) - now.getTime();
  if (left <= 0) return 0;
  return Math.ceil(left / 60000);
}

function dayKey(now) {
  return now.toISOString().slice(0, 10);
}

function previousDay(now) {
  return dayKey(new Date(now.getTime() - 24 * 60 * 60 * 1000));
}

/** How many free rolls remain on this banner today. */
export function freeRollsLeft(banner, save, now = new Date()) {
  const allowance = banner.dailyFreeRolls || 0;
  if (allowance <= 0) return 0;
  const record = save.freeRolls && save.freeRolls[banner.id];
  const used = record && record.day === dayKey(now) ? record.used : 0;
  return Math.max(0, allowance - used);
}

/** Streak the next free claim will land on. Already-claimed days keep today's streak. */
export function freeStreak(banner, save, now = new Date()) {
  const record = save.freeRolls && save.freeRolls[banner.id];
  if (!record) return 1;
  const day = dayKey(now);
  if (record.day === day) return record.streak || 1;
  if (record.day === previousDay(now)) return (record.streak || 1) + 1;
  return 1;
}

export function rollCost(banner, save, now = new Date()) {
  const quote = quoteRoll(banner, save, 1, now);
  return { currency: quote.free > 0 ? 0 : banner.cost, free: quote.free > 0, freeLeft: freeRollsLeft(banner, save, now) };
}

/** Price of 1 to 10 rolls, with today's free rolls applied first. */
export function quoteRoll(banner, save, count, now = new Date()) {
  const rolls = Math.max(1, Math.min(10, Math.round(count || 1)));
  const free = Math.min(freeRollsLeft(banner, save, now), rolls);
  const currency = (rolls - free) * (banner.cost || 0);
  if ((save.currency || 0) < currency) {
    return { ok: false, reason: "Not enough Popcoins.", currency, free, rolls };
  }
  return { ok: true, currency, free, rolls };
}

function blankRates(base) {
  const out = {};
  for (const key of RARITY_ORDER) out[key] = (base && base[key]) || 0;
  return out;
}

function rebalance(rates) {
  const out = blankRates(rates);
  let sum = RARITY_ORDER.reduce((total, key) => total + out[key], 0);
  if (sum <= 0) {
    out.common = 100;
    return out;
  }
  if (sum > 100) {
    let extra = sum - 100;
    for (const key of ["common", "rare", "epic", "legendary"]) {
      const take = Math.min(out[key], extra);
      out[key] -= take;
      extra -= take;
      if (extra <= 0.0001) break;
    }
  } else if (sum < 100) {
    out.common += 100 - sum;
  }
  return out;
}

function shiftLuck(base, luckAmount) {
  const rates = blankRates(base);
  const luck = clamp(luckAmount || 0, 0, 1.5);
  if (luck <= 0) return rates;
  const shift = luck * 24;
  const higherKeys = ["rare", "epic", "legendary", "mythic"];
  const higher = higherKeys.reduce((sum, key) => sum + rates[key], 0) || 1;
  const out = { common: Math.max(0, rates.common - shift) };
  for (const key of higherKeys) out[key] = rates[key] + shift * (rates[key] / higher);
  return out;
}

function sinceKey(rarity) {
  if (rarity === "epic") return "sinceEpic";
  if (rarity === "legendary") return "sinceLegendary";
  return "sinceMythic";
}

function hardKey(rarity) {
  return rarity;
}

function softKey(rarity) {
  if (rarity === "epic") return "softEpic";
  if (rarity === "legendary") return "softLegendary";
  return "softMythic";
}

function applySoftPity(rates, banner, pity) {
  const out = blankRates(rates);
  const spec = banner.pity || {};
  for (const rarity of ["epic", "legendary", "mythic"]) {
    const hard = spec[hardKey(rarity)];
    const soft = spec[softKey(rarity)];
    if (!hard || !soft) continue;
    const next = (pity[sinceKey(rarity)] || 0) + 1;
    if (next < soft || next >= hard) continue;
    const steps = next - soft + 1;
    out[rarity] += steps * SOFT_STEP[rarity];
  }
  return rebalance(out);
}

function hardFloor(banner, pity, rareFloor) {
  const spec = banner.pity || {};
  const nextEpic = (pity.sinceEpic || 0) + 1;
  const nextLegendary = (pity.sinceLegendary || 0) + 1;
  const nextMythic = (pity.sinceMythic || 0) + 1;
  let floor = null;
  if (spec.mythic && nextMythic >= spec.mythic) floor = "mythic";
  else if (spec.legendary && nextLegendary >= spec.legendary) floor = "legendary";
  else if (spec.epic && nextEpic >= spec.epic) floor = "epic";
  if (rareFloor && (!floor || RARITY_ORDER.indexOf(floor) < RARITY_ORDER.indexOf("rare"))) floor = "rare";
  return floor;
}

function applyFloor(rates, floor) {
  if (!floor) return rebalance(rates);
  const start = RARITY_ORDER.indexOf(floor);
  const out = {};
  let total = 0;
  for (let i = 0; i < RARITY_ORDER.length; i += 1) {
    const key = RARITY_ORDER[i];
    out[key] = i < start ? 0 : (rates[key] || 0);
    total += out[key];
  }
  if (total <= 0) {
    const forced = {};
    for (const key of RARITY_ORDER) forced[key] = key === floor ? 100 : 0;
    return forced;
  }
  for (const key of RARITY_ORDER) out[key] = (out[key] / total) * 100;
  return out;
}

/**
 * Real odds for one pull. luck 0 and no other modifiers returns the banner rates.
 * Pass pity to include soft pity and a hard-pity guarantee.
 * @param {{ rates: Record<string, number>, pity?: object }} banner
 * @param {{ luck?: number, meter?: number, charm?: boolean, streakLuck?: number, pity?: object, rareFloor?: boolean }} [modifiers]
 */
export function effectiveRates(banner, modifiers = {}) {
  const luck = (modifiers.luck || 0) + (modifiers.meter || 0) * 0.55 + (modifiers.streakLuck || 0);
  let rates = shiftLuck(banner.rates, luck);
  if (modifiers.charm) {
    const take = Math.min(rates.common, 14);
    rates = { ...rates, common: rates.common - take, rare: rates.rare + take };
  }
  rates = rebalance(rates);
  if (modifiers.pity) rates = applySoftPity(rates, banner, modifiers.pity);
  const floor = hardFloor(banner, modifiers.pity || emptyPity(), modifiers.rareFloor);
  if (floor && (modifiers.pity || modifiers.rareFloor)) rates = applyFloor(rates, floor);
  return rates;
}

/** Modifiers for the pull the player is about to make. */
export function nextRollModifiers(save, banner, now = new Date()) {
  const free = freeRollsLeft(banner, save, now) > 0;
  const streak = freeStreak(banner, save, now);
  return {
    luck: (save.modifiers && save.modifiers.luck) || 0,
    meter: Math.max(0, Math.min(100, save.luckMeter || 0)) / 100,
    charm: charmMinutes(save, now) > 0,
    pity: getPity(save, banner.id),
    rareFloor: free && streak >= 7,
    streakLuck: free ? Math.min(0.4, Math.max(0, streak - 1) * 0.08) : 0,
    featured: currentRotation(banner, now),
    now,
    free,
    streak,
  };
}

function shareOf(item, choices, featured) {
  if (!choices.length) return 0;
  const ids = new Set((featured && featured.featuredIds) || []);
  const featuredHere = choices.filter((entry) => ids.has(entry.id));
  const rest = choices.filter((entry) => !ids.has(entry.id));
  const chance = featuredHere.length && featured ? (featured.featuredChance ?? 0.5) : 0;
  if (chance <= 0 || !rest.length) return 1 / choices.length;
  if (ids.has(item.id)) return chance / featuredHere.length;
  return (1 - chance) / rest.length;
}

/** Per-item odds for the next roll, using the same math as pull(). */
export function dropTable(banner, save, now = new Date()) {
  const modifiers = nextRollModifiers(save, banner, now);
  const rates = effectiveRates(banner, modifiers);
  const pool = poolFor(banner);
  const featuredIds = new Set((modifiers.featured && modifiers.featured.featuredIds) || []);
  const rows = pool.map((item) => {
    const choices = pool.filter((entry) => entry.rarity === item.rarity);
    const share = shareOf(item, choices, modifiers.featured);
    return {
      ...item,
      percent: (rates[item.rarity] || 0) * share,
      featured: featuredIds.has(item.id),
    };
  });
  rows.sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) || b.percent - a.percent);
  return { rates, rows, modifiers, featured: modifiers.featured };
}

function pickRarity(rates, rng) {
  let total = 0;
  for (const key of RARITY_ORDER) total += rates[key] || 0;
  if (total <= 0) return RARITY_ORDER[RARITY_ORDER.length - 1];
  let roll = rng() * total;
  for (const key of RARITY_ORDER) {
    const weight = rates[key] || 0;
    if (weight <= 0) continue;
    roll -= weight;
    if (roll <= 0) return key;
  }
  return RARITY_ORDER[RARITY_ORDER.length - 1];
}

function pickFrom(choices, rng, featured) {
  const ids = new Set((featured && featured.featuredIds) || []);
  const featuredHere = choices.filter((entry) => ids.has(entry.id));
  const rest = choices.filter((entry) => !ids.has(entry.id));
  const chance = featuredHere.length && featured ? (featured.featuredChance ?? 0.5) : 0;
  if (chance > 0 && rest.length && rng() < chance) {
    return featuredHere[Math.floor(rng() * featuredHere.length)];
  }
  const bag = chance > 0 && rest.length ? rest : choices;
  return bag[Math.floor(rng() * bag.length)];
}

function pickItem(pool, rarity, rng, featured) {
  let tier = rarity;
  for (let guard = 0; guard < RARITY_ORDER.length; guard += 1) {
    const choices = pool.filter((item) => item.rarity === tier);
    if (choices.length) return pickFrom(choices, rng, featured);
    const index = RARITY_ORDER.indexOf(tier);
    tier = RARITY_ORDER[Math.max(0, index - 1)];
  }
  return pool[0];
}

function ownedKey(item) {
  return `${item.type}:${item.id}`;
}

function rankOf(rarity) {
  return RARITY_ORDER.indexOf(rarity);
}

/**
 * Roll once. Does not touch the save — performRolls() does that.
 */
export function pull(banner, pity, owned, rng = Math.random, modifiers = {}) {
  const featured = modifiers.featured || null;
  const rates = effectiveRates(banner, { ...modifiers, pity, featured });
  const rarity = pickRarity(rates, rng);
  const item = pickItem(poolFor(banner), rarity, rng, featured);
  const duplicate = owned.has(ownedKey(item));
  const nextLegendary = (pity.sinceLegendary || 0) + 1;
  const nextEpic = (pity.sinceEpic || 0) + 1;
  const nextMythic = (pity.sinceMythic || 0) + 1;
  const rank = rankOf(rarity);
  const nextPity = {
    sinceEpic: rank >= rankOf("epic") ? 0 : nextEpic,
    sinceLegendary: rank >= rankOf("legendary") ? 0 : nextLegendary,
    sinceMythic: rarity === "mythic" ? 0 : nextMythic,
    total: (pity.total || 0) + 1,
  };
  return {
    bannerId: banner.id,
    item,
    duplicate,
    coinsGained: 0,
    pity: nextPity,
    rates,
    celebration: rarity,
  };
}

function noteFreeRoll(save, banner, now) {
  if (!save.freeRolls) save.freeRolls = {};
  const day = dayKey(now);
  const record = save.freeRolls[banner.id];
  let streak = 1;
  if (record && record.day === day) streak = record.streak || 1;
  else if (record && record.day === previousDay(now)) streak = (record.streak || 1) + 1;
  const used = record && record.day === day ? record.used : 0;
  save.freeRolls[banner.id] = { day, used: used + 1, streak };
}

function gainShards(save, item, amount) {
  const key = ownedKey(item);
  if (!save.shards) save.shards = {};
  if (!save.levels) save.levels = {};
  let level = save.levels[key] || 1;
  save.shards[key] = (save.shards[key] || 0) + amount;
  let leveled = 0;
  while (level < MAX_ITEM_LEVEL) {
    const cost = shardsToNext(level);
    if (save.shards[key] < cost) break;
    save.shards[key] -= cost;
    level += 1;
    leveled += 1;
  }
  save.levels[key] = level;
  return {
    shardsGained: amount,
    level,
    leveled,
    shardBank: save.shards[key],
    shardCost: shardsToNext(level),
  };
}

function remember(save, banner, result, now) {
  if (!save.history) save.history = [];
  save.history.unshift({
    at: now.toISOString(),
    bannerId: banner.id,
    bannerName: banner.name,
    id: result.item.id,
    type: result.item.type,
    name: result.item.name,
    rarity: result.item.rarity,
    duplicate: result.duplicate,
    shards: result.shardsGained || 0,
    level: result.level || 1,
  });
  if (save.history.length > 40) save.history.length = 40;
}

/**
 * Spend currency (or daily free rolls) and write 1 to 10 results into the save.
 */
export function performRolls(save, banner, count = 1, rng = Math.random, now = new Date()) {
  const quote = quoteRoll(banner, save, count, now);
  if (!quote.ok) return quote;
  const streak = freeStreak(banner, save, now);
  const featured = currentRotation(banner, now);
  save.currency -= quote.currency;
  const owned = new Set([
    ...(save.ownedWeapons || []).map((id) => `weapon:${id}`),
    ...(save.ownedCharacters || []).map((id) => `character:${id}`),
  ]);
  if (!save.pity) save.pity = {};
  if (!save.stats) save.stats = { matches: 0, wins: 0, kills: 0, pulls: 0 };
  if (!save.levels) save.levels = {};
  const pulls = [];
  let freeLeft = quote.free;
  for (let i = 0; i < quote.rolls; i += 1) {
    const free = freeLeft > 0;
    if (free) {
      freeLeft -= 1;
      noteFreeRoll(save, banner, now);
    }
    const modifiers = {
      luck: (save.modifiers && save.modifiers.luck) || 0,
      meter: Math.max(0, Math.min(100, save.luckMeter || 0)) / 100,
      charm: charmMinutes(save, now) > 0,
      streakLuck: free ? Math.min(0.4, Math.max(0, streak - 1) * 0.08) : 0,
      rareFloor: free && streak >= 7,
      featured,
      now,
    };
    const result = pull(banner, getPity(save, banner.id), owned, rng, modifiers);
    result.free = free;
    save.pity[banner.id] = result.pity;
    save.luckMeter = Math.max(0, (save.luckMeter || 0) - METER_PER_PULL);
    save.stats.pulls += 1;
    if (result.duplicate) {
      const shards = DUPLICATE_SHARDS[result.item.rarity] || 1;
      Object.assign(result, gainShards(save, result.item, shards));
    } else {
      if (result.item.type === "weapon") save.ownedWeapons.push(result.item.id);
      else save.ownedCharacters.push(result.item.id);
      owned.add(ownedKey(result.item));
      const key = ownedKey(result.item);
      if (!save.levels[key]) save.levels[key] = 1;
      result.shardsGained = 0;
      result.level = save.levels[key];
      result.leveled = 0;
      result.shardBank = (save.shards && save.shards[key]) || 0;
      result.shardCost = shardsToNext(result.level);
    }
    remember(save, banner, result, now);
    pulls.push(result);
  }
  const best = pulls.reduce((top, entry) => (rankOf(entry.item.rarity) > rankOf(top.item.rarity) ? entry : top), pulls[0]);
  return { ok: true, pulls, best, currency: save.currency, spent: quote.currency, freeUsed: quote.free };
}

/** One roll. Same shape the crate used before 10x existed. */
export function performPull(save, banner, rng = Math.random, now = new Date()) {
  const batch = performRolls(save, banner, 1, rng, now);
  if (!batch.ok) return batch;
  return { ok: true, ...batch.pulls[0], pulls: batch.pulls, currency: batch.currency };
}

export function buyCharm(save, now = new Date()) {
  if ((save.currency || 0) < CHARM_COST) return { ok: false, reason: "Not enough Popcoins." };
  save.currency -= CHARM_COST;
  const start = Math.max(now.getTime(), save.charmUntil || 0);
  save.charmUntil = start + CHARM_MS;
  return { ok: true, until: save.charmUntil, currency: save.currency };
}

/** A finished match pours into the luck meter. Wins and pops fill it faster. */
export function grantMatchLuck(save, reward) {
  const gain = 16 + (reward && reward.place === 1 ? 18 : 0) + Math.min(6, (reward && reward.kills) || 0) * 3;
  save.luckMeter = Math.min(100, Math.max(0, save.luckMeter || 0) + gain);
  return save.luckMeter;
}
