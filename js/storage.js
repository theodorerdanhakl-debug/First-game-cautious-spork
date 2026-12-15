/** localStorage save for collection, currency, pity, and settings. */

import { ARENAS } from "../data/arenas.js";
import { getCharacter } from "../data/characters.js";
import { getDifficulty, getMode } from "../data/match.js";
import { getWeapon } from "../data/weapons.js";

export const SAVE_KEY = "popshot-arena-save-v1";

export function defaultSave() {
  return {
    version: 1,
    profileId: `you-${Math.random().toString(36).slice(2, 8)}`,
    currency: 100,
    ownedWeapons: ["pop-pistol"],
    ownedCharacters: ["pip"],
    pity: {},
    freeRolls: {},
    shards: {},
    levels: {},
    history: [],
    luckMeter: 0,
    charmUntil: 0,
    modifiers: { luck: 0 },
    stats: { matches: 0, wins: 0, kills: 0, pulls: 0 },
    settings: {
      nickname: "You",
      sensitivity: 1,
      invertY: false,
      sfx: 0.75,
      shake: 1,
      damageNumbers: true,
      quality: "high",
      characterId: "pip",
      weaponId: "pop-pistol",
      weaponId2: "pop-pistol",
      bots: 5,
      difficulty: "normal",
      arenaId: "candy-yard",
      mode: "ffa",
    },
  };
}

function merge(base, extra) {
  const out = { ...base };
  if (!extra || typeof extra !== "object") return out;
  for (const key of Object.keys(base)) {
    if (extra[key] === undefined) continue;
    if (base[key] && typeof base[key] === "object" && !Array.isArray(base[key])) {
      out[key] = merge(base[key], extra[key]);
    } else {
      out[key] = extra[key];
    }
  }
  return out;
}

export function normalizeSave(raw) {
  const save = merge(defaultSave(), raw || {});
  save.version = 1;
  save.currency = Math.max(0, Math.floor(Number(save.currency) || 0));
  save.ownedWeapons = uniqueOwned(save.ownedWeapons, "pop-pistol", getWeapon);
  save.ownedCharacters = uniqueOwned(save.ownedCharacters, "pip", getCharacter);
  if (!save.ownedWeapons.includes(save.settings.weaponId)) {
    save.settings.weaponId = save.ownedWeapons[0];
  }
  if (!save.ownedWeapons.includes(save.settings.weaponId2)) {
    save.settings.weaponId2 = save.settings.weaponId;
  }
  if (!save.ownedCharacters.includes(save.settings.characterId)) {
    save.settings.characterId = save.ownedCharacters[0];
  }
  save.settings.nickname = sanitizeName(save.settings.nickname, "You");
  save.settings.sensitivity = clampSetting(save.settings.sensitivity, 0.4, 2.2, 1);
  save.settings.sfx = clampSetting(save.settings.sfx, 0, 1, 0.75);
  save.settings.shake = clampSetting(save.settings.shake, 0, 1.4, 1);
  if (!["low", "medium", "high"].includes(save.settings.quality)) save.settings.quality = "high";
  save.settings.bots = Math.round(clampSetting(save.settings.bots, 1, 7, 5));
  save.settings.difficulty = getDifficulty(save.settings.difficulty).id;
  save.settings.mode = getMode(save.settings.mode).id;
  if (!ARENAS.some((arena) => arena.id === save.settings.arenaId)) save.settings.arenaId = ARENAS[0].id;
  save.modifiers = { luck: clampSetting(save.modifiers && save.modifiers.luck, 0, 1, 0) };
  save.luckMeter = Math.round(clampSetting(raw && raw.luckMeter, 0, 100, 0));
  save.charmUntil = Math.max(0, Math.floor(Number(raw && raw.charmUntil) || 0));
  save.pity = cleanPity(raw && raw.pity);
  save.freeRolls = cleanFreeRolls(raw && raw.freeRolls);
  save.shards = cleanNumberMap(raw && raw.shards);
  save.levels = cleanLevels(raw && raw.levels);
  save.history = cleanHistory(raw && raw.history);
  return save;
}

function cleanPity(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    out[id] = {
      sinceEpic: Math.max(0, Math.floor(Number(value.sinceEpic) || 0)),
      sinceLegendary: Math.max(0, Math.floor(Number(value.sinceLegendary) || 0)),
      sinceMythic: Math.max(0, Math.floor(Number(value.sinceMythic) || 0)),
      total: Math.max(0, Math.floor(Number(value.total) || 0)),
    };
  }
  return out;
}

function cleanFreeRolls(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const day = typeof value.day === "string" ? value.day.slice(0, 10) : "";
    out[id] = {
      day,
      used: Math.max(0, Math.floor(Number(value.used) || 0)),
      streak: Math.max(1, Math.floor(Number(value.streak) || 1)),
    };
  }
  return out;
}

function cleanNumberMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw)) {
    const number = Math.floor(Number(value) || 0);
    if (number > 0) out[id] = number;
  }
  return out;
}

function cleanLevels(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw)) {
    const number = Math.floor(Number(value) || 1);
    out[id] = Math.max(1, Math.min(5, number));
  }
  return out;
}

function cleanHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || typeof entry.name !== "string") continue;
    out.push({
      at: typeof entry.at === "string" ? entry.at : "",
      bannerId: entry.bannerId || "",
      bannerName: entry.bannerName || "",
      id: entry.id || "",
      type: entry.type === "character" ? "character" : "weapon",
      name: entry.name,
      rarity: entry.rarity || "common",
      duplicate: !!entry.duplicate,
      shards: Math.max(0, Math.floor(Number(entry.shards) || 0)),
      level: Math.max(1, Math.min(5, Math.floor(Number(entry.level) || 1))),
    });
    if (out.length >= 40) break;
  }
  return out;
}

function uniqueOwned(list, fallback, lookup) {
  const out = [];
  const source = Array.isArray(list) ? list : [];
  for (const id of source) {
    if (typeof id !== "string" || out.includes(id)) continue;
    const item = lookup(id);
    if (item && item.id === id) out.push(id);
  }
  if (!out.length) out.push(fallback);
  return out;
}

function clampSetting(value, min, max, fallback) {
  const number = Number(value);
  if (Number.isNaN(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

export function sanitizeName(value, fallback) {
  const clean = String(value || "")
    .replace(/[^\w \-'.]/g, "")
    .trim()
    .slice(0, 16);
  return clean || fallback;
}

export function loadSave() {
  try {
    if (typeof localStorage === "undefined") return defaultSave();
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return normalizeSave(JSON.parse(raw));
  } catch {
    return defaultSave();
  }
}

export function writeSave(save) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    /* Private mode can refuse storage. The session still plays. */
  }
}

export function resetSave() {
  const fresh = defaultSave();
  fresh.profileId = `you-${Math.random().toString(36).slice(2, 8)}`;
  writeSave(fresh);
  return fresh;
}
