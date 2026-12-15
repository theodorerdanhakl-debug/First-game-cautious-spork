/** localStorage save for collection, currency, pity, and settings. */

import { getCharacter } from "../data/characters.js";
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
  save.modifiers = { luck: clampSetting(save.modifiers && save.modifiers.luck, 0, 1, 0) };
  if (!save.pity || typeof save.pity !== "object") save.pity = {};
  if (!save.freeRolls || typeof save.freeRolls !== "object") save.freeRolls = {};
  return save;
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
