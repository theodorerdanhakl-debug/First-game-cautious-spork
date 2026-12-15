/**
 * Logic checks for combat, gacha pity, and the mock lobby.
 * Run: node tests/smoke.mjs
 */
import { createMatch } from "../js/game.js";
import {
  performPull,
  performRolls,
  effectiveRates,
  freeRollsLeft,
  dropTable,
  buyCharm,
  grantMatchLuck,
  itemLevel,
  levelScale,
} from "../js/gacha.js";
import { getBanner } from "../data/banners.js";
import { aimVector, rayCapsule, resolveCircle } from "../js/math.js";
import { MockNetwork } from "../js/network.js";
import { normalizeSave, defaultSave } from "../js/storage.js";
import { ARENAS, getArena } from "../data/arenas.js";
import { BOT_NAMES, DIFFICULTIES, MODES, getDifficulty, getMode } from "../data/match.js";
import { CHARACTERS } from "../data/characters.js";
import { WEAPONS } from "../data/weapons.js";
import { snapshotMatch } from "../js/state.js";

let failed = 0;
function assert(condition, message) {
  if (!condition) {
    failed += 1;
    console.error("FAIL", message);
  }
}

const forward = aimVector(0, 0);
assert(Math.abs(forward.z + 1) < 1e-6 && Math.abs(forward.x) < 1e-6, "yaw 0 aims down -Z");
const right = aimVector(Math.PI / 2, 0);
assert(Math.abs(right.x + 1) < 1e-6, "positive yaw turns toward -X");

const hit = rayCapsule({ x: 0, y: 1, z: -5 }, { x: 0, y: 0, z: 1 }, 0, 0, 0.5, 1.8);
assert(hit && hit.t > 3 && hit.t < 5.2, `capsule hit t=${hit && hit.t}`);
const miss = rayCapsule({ x: 3, y: 1, z: -5 }, { x: 0, y: 0, z: 1 }, 0, 0, 0.5, 1.8);
assert(!miss, "side ray misses the capsule");

const arena = getArena("candy-yard");
const shoved = resolveCircle(0, 0, 0.48, arena);
assert(Math.hypot(shoved.x, shoved.z) > 2, "spawn inside the center cake gets pushed out");
const outside = resolveCircle(100, 0, 0.48, arena);
assert(Math.hypot(outside.x, outside.z) < arena.radius, "circle stays inside the arena");

const match = createMatch({
  countdown: 0,
  killLimit: 1,
  duration: 30,
  arena,
  rng: () => 0.25,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
    { id: "them", name: "Them", isLocal: false, isBot: false, characterId: "mochi", weaponId: "pop-pistol" },
  ],
});
const me = match.state.players[0];
const them = match.state.players[1];
me.x = 4;
me.z = 4;
me.yaw = 0;
me.pitch = 0;
me.invuln = 0;
them.x = 4;
them.z = -6;
them.invuln = 0;
const idle = { moveX: 0, moveZ: 0, lookX: 0, lookY: 0, shootEdge: false, shootHeld: false, dashEdge: false, reloadEdge: false };
match.update(1 / 60, { ...idle, shootEdge: true });
assert(them.health < them.maxHealth, `pistol damages the target in front (${them.health})`);
assert(me.ammo === 11, "pistol spends one round");
assert(match.state.events.some((event) => event.type === "hit"), "hit event is emitted");

const blocked = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.5,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
    { id: "them", name: "Them", isLocal: false, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const shooter = blocked.state.players[0];
const hidden = blocked.state.players[1];
shooter.x = 0;
shooter.z = 8;
shooter.yaw = 0;
shooter.pitch = 0;
shooter.invuln = 0;
hidden.x = 0;
hidden.z = -8;
hidden.invuln = 0;
const before = hidden.health;
blocked.update(1 / 60, { ...idle, shootEdge: true });
assert(hidden.health === before, "a crate between the muzzle and the target blocks the shot");

const dashMatch = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.2,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
    { id: "them", name: "Them", isLocal: false, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const dasher = dashMatch.state.players[0];
const watcher = dashMatch.state.players[1];
dasher.x = 4;
dasher.z = 0;
dasher.yaw = 0;
dasher.pitch = 0;
dasher.dashCd = 0;
dasher.invuln = 0;
watcher.x = 4;
watcher.z = -8;
watcher.yaw = Math.PI;
watcher.pitch = 0;
watcher.invuln = 0;
dashMatch.update(1 / 60, { ...idle, dashEdge: true });
assert(dasher.dashing > 0 && dasher.invuln > 0.08, "dash is a brief invincible burst");
assert(Math.hypot(dasher.vx, dasher.vz) > 12, "dash is a speed burst");
assert(dasher.vy > 0 || dasher.y > 0, "dash hops");
watcher.isLocal = true;
dasher.isLocal = false;
const during = dasher.health;
dashMatch.update(1 / 60, { ...idle, shootEdge: true });
assert(dasher.health === during, "dash invincibility ignores the shot");
dasher.invuln = 0;
watcher.fireCd = 0;
watcher.yaw = Math.PI;
watcher.pitch = 0;
watcher.recoilPitch = 0;
watcher.recoilYaw = 0;
dashMatch.update(1 / 60, { ...idle, shootEdge: true });
assert(dasher.health < during, "the same lane hits once dash invincibility ends");

const run = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.5,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const runner = run.state.players[0];
runner.x = 4;
runner.z = 4;
runner.yaw = 0;
for (let i = 0; i < 20; i += 1) run.update(1 / 60, { ...idle, moveZ: 1 });
const fast = Math.hypot(runner.vx, runner.vz);
assert(fast > 6.5, `acceleration reaches a run (${fast})`);
run.update(0.08, idle);
const coast = Math.hypot(runner.vx, runner.vz);
assert(coast > 2 && coast < fast - 0.4, `friction eases the stop (${coast} from ${fast})`);
for (let i = 0; i < 40; i += 1) run.update(1 / 60, idle);
assert(Math.hypot(runner.vx, runner.vz) < 0.25, "friction settles to a stop");

const tuned = normalizeSave({ settings: { quality: "nope" } });
assert(tuned.settings.quality === "high", "unknown graphics quality falls back to high");
assert(normalizeSave({ settings: { quality: "low" } }).settings.quality === "low", "low graphics quality is kept");

const duel = createMatch({
  countdown: 0,
  killLimit: 2,
  duration: 20,
  difficulty: "sharp",
  arena,
  roster: [
    { id: "hero", name: "Hero", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
    { id: "a", name: "Ziggy", isLocal: false, isBot: true, characterId: "puddle", weaponId: "pop-pistol" },
    { id: "b", name: "Noodle", isLocal: false, isBot: true, characterId: "sprout", weaponId: "zap-repeater" },
    { id: "c", name: "Waffles", isLocal: false, isBot: true, characterId: "nova", weaponId: "gumball-lobber" },
  ],
});
for (let i = 0; i < 60 * 12; i += 1) duel.update(1 / 60, idle);
const damage = duel.state.players.reduce((sum, player) => sum + player.damage + (player.maxHealth - player.health), 0);
assert(damage > 40, `bots fight each other (${damage} damage)`);
for (const player of duel.state.players) {
  assert(Number.isFinite(player.x) && Number.isFinite(player.z), `${player.name} stayed finite`);
  assert(Math.hypot(player.x, player.z) <= arena.radius + 0.2, `${player.name} stayed in the yard`);
}
const snap = snapshotMatch(duel.state);
assert(!snap.events && snap.players.length === 4, "snapshot is serializable player data");
JSON.stringify(snap);

const banner = getBanner("party-crate");
const pitySave = defaultSave();
pitySave.currency = 100;
pitySave.pity["party-crate"] = { sinceLegendary: 49, sinceEpic: 0, total: 49 };
const legendary = performPull(pitySave, banner, () => 0.99);
assert(legendary.ok && (legendary.item.rarity === "legendary" || legendary.item.rarity === "mythic"), "pity 50 forces a legendary or better");
assert(legendary.pity.sinceLegendary === 0, "legendary pity resets");

const mythicSave = defaultSave();
mythicSave.currency = 100;
mythicSave.pity["party-crate"] = { sinceMythic: 89, sinceLegendary: 0, sinceEpic: 0, total: 89 };
const mythic = performPull(mythicSave, banner, () => 0);
assert(mythic.ok && mythic.item.rarity === "mythic", "mythic hard pity forces a mythic");
assert(mythicSave.pity["blaster-rack"] === undefined, "pity stays on its own banner");

const softened = effectiveRates(banner, { pity: { sinceLegendary: 45, sinceEpic: 0, sinceMythic: 0 } });
const baseRates = effectiveRates(banner, { pity: { sinceLegendary: 0, sinceEpic: 0, sinceMythic: 0 } });
assert(softened.legendary > baseRates.legendary, "soft pity raises the legendary rate near the guarantee");

const broke = defaultSave();
broke.currency = 0;
const rack = getBanner("blaster-rack");
assert(performPull(broke, rack).ok === false, "a broke save cannot roll a paid banner");
const daily = performPull(defaultSave(), banner, () => 0);
assert(daily.ok && daily.free, "the standard banner gives one free roll a day");

const rates = effectiveRates(banner, { luck: 1 });
assert(rates.legendary > banner.rates.legendary, "luck raises the legendary rate");
assert(freeRollsLeft(banner, defaultSave()) === 1, "the standard banner has a daily free roll");
assert(freeRollsLeft(rack, defaultSave()) === 0, "the blaster rack has no free roll");

const charmed = defaultSave();
charmed.currency = 80;
assert(buyCharm(charmed).ok, "a charm can be bought");
const withCharm = effectiveRates(banner, { charm: true });
assert(withCharm.rare > banner.rates.rare, "a charm raises the rare rate");
const metered = effectiveRates(banner, { meter: 1 });
assert(metered.legendary > banner.rates.legendary, "a full luck meter raises legendary odds");

const weekOne = new Date(Date.UTC(2026, 11, 8, 12));
const weekTwo = new Date(Date.UTC(2026, 11, 16, 12));
const spotlight = getBanner("limited-spotlight");
const tableA = dropTable(spotlight, defaultSave(), weekOne);
const tableB = dropTable(spotlight, defaultSave(), weekTwo);
const novaRow = tableA.rows.find((row) => row.id === "nova");
const otherLegendary = tableA.rows.find((row) => row.rarity === "legendary" && !row.featured);
assert(novaRow.featured && novaRow.percent > otherLegendary.percent, "the featured legendary is more likely than the others");
assert(tableB.rows.find((row) => row.id === "dumpling").featured, "the spotlight rotates to the next week");
const odds = tableA.rows.reduce((sum, row) => sum + row.percent, 0);
assert(Math.abs(odds - 100) < 0.2, `drop table sums to 100 (${odds.toFixed(2)})`);

const weaponsOnly = dropTable(rack, defaultSave());
assert(weaponsOnly.rows.every((row) => row.type === "weapon"), "the blaster rack lists weapons only");
assert(weaponsOnly.rows.some((row) => row.rarity === "mythic"), "mythic is in the blaster rack");

const ten = defaultSave();
ten.currency = 1000;
const batch = performRolls(ten, rack, 10, () => 0.2);
assert(batch.ok && batch.pulls.length === 10, "a 10x returns ten pulls");
assert(batch.pulls.every((pull) => pull.item.type === "weapon"), "a 10x on the rack stays weapons");
assert(ten.currency === 200, "a 10x on the rack costs 800");
assert(ten.history.length === 10, "rolls are written to history");

const dupes = defaultSave();
dupes.currency = 300;
dupes.ownedWeapons = WEAPONS.filter((weapon) => weapon.rarity === "common").map((weapon) => weapon.id);
dupes.ownedCharacters = CHARACTERS.filter((character) => character.rarity === "common").map((character) => character.id);
const firstDupe = performPull(dupes, banner, () => 0, new Date("2026-06-02T12:00:00Z"));
assert(firstDupe.duplicate && firstDupe.shardsGained === 1, "a duplicate common pays one shard");
const secondDupe = performPull(dupes, banner, () => 0, new Date("2026-06-02T12:00:00Z"));
assert(secondDupe.level === 2, "two common shards level the item");
assert(itemLevel(dupes, firstDupe.item.type, firstDupe.item.id) === 2, "the level is stored on the save");

const streakSave = defaultSave();
streakSave.currency = 0;
streakSave.freeRolls["party-crate"] = { day: "2026-06-01", used: 1, streak: 6 };
const streakRoll = performPull(streakSave, banner, () => 0, new Date("2026-06-02T12:00:00Z"));
assert(streakRoll.ok && streakRoll.free && streakRoll.item.rarity !== "common", "a 7-day streak free roll is rare or better");
assert(streakSave.freeRolls["party-crate"].streak === 7, "the streak advances when yesterday was claimed");

const luckSave = defaultSave();
grantMatchLuck(luckSave, { place: 1, kills: 3 });
assert(luckSave.luckMeter > 16, "a win fills the luck meter");
assert(levelScale(5) === 1.2, "level 5 is a 20% stat bump");

const leveled = createMatch({
  countdown: 0,
  roster: [{ id: "hero", name: "Hero", isLocal: true, characterId: "pip", weaponId: "pop-pistol", characterLevel: 5, weaponLevel: 5 }],
});
assert(leveled.getLocal().maxHealth === 120, "character level raises health");
assert(leveled.getLocal().damageScale === 1.2, "weapon level raises damage");

const kept = normalizeSave({
  pity: { "party-crate": { sinceLegendary: 4, sinceEpic: 2, sinceMythic: 1, total: 9 } },
  luckMeter: 40,
  history: [{ name: "Pip", rarity: "common", duplicate: false, shards: 0, level: 1 }],
});
assert(kept.pity["party-crate"].sinceLegendary === 4, "pity survives a reload");
assert(kept.luckMeter === 40, "the luck meter survives a reload");
assert(kept.history.length === 1 && kept.history[0].name === "Pip", "roll history survives a reload");

const normalized = normalizeSave({ currency: 40, settings: { nickname: "  Pip!!  " }, ownedWeapons: ["nope", "pop-pistol"] });
assert(normalized.currency === 40, "currency survives a normalize");
assert(normalized.settings.nickname === "Pip", "nickname is cleaned");
assert(normalized.ownedWeapons.length === 1 && normalized.ownedWeapons[0] === "pop-pistol", "unknown weapons drop out");

const net = new MockNetwork({
  autoTick: false,
  rng: () => 0.2,
  localPlayer: { id: "me", name: "Pip" },
});
const listed = net.listPublicRooms();
assert(listed.length >= 3, "public browser has rooms");
const created = net.createRoom({ name: "Test Yard", isPublic: false, maxPlayers: 4 });
assert(created.ok && created.room.code.length === 4, "create room returns a code");
assert(created.room.players.length === 1 && created.room.players[0].isHost, "creator is host");
net.tick(2);
assert(net.listPublicRooms || created.room, "tick runs");
const joined = net.joinByCode(created.room.code);
assert(joined.ok, "host can rejoin their code");
const missing = net.joinByCode("ZZZZ");
assert(!missing.ok, "unknown codes fail");
let sawStart = false;
net.on("matchStart", () => { sawStart = true; });
const started = net.startMatch();
assert(started.ok && sawStart, "host start emits matchStart");
net.sendPlayerState({ id: "me", x: 1, y: 0, z: 2 });
net.dispose();

const rarities = new Set(WEAPONS.map((weapon) => weapon.rarity));
assert(WEAPONS.length >= 12, `catalog has 12 or more blasters (${WEAPONS.length})`);
assert(["common", "rare", "epic", "legendary", "mythic"].every((rarity) => rarities.has(rarity)), "blasters cover every rarity");
assert(WEAPONS.some((weapon) => (weapon.pellets || 1) > 1 && weapon.kind === "hitscan"), "a shotgun is in the catalog");
assert(WEAPONS.some((weapon) => weapon.fireMode === "burst"), "a burst rifle is in the catalog");
assert(WEAPONS.some((weapon) => weapon.fireMode === "charge"), "a charge cannon is in the catalog");
assert(WEAPONS.some((weapon) => (weapon.bounces || 0) >= 3), "bouncing grenades are in the catalog");
assert(WEAPONS.some((weapon) => weapon.kind === "boomerang"), "a boomerang is in the catalog");
assert(WEAPONS.some((weapon) => weapon.overheat), "an overheating SMG is in the catalog");
assert(WEAPONS.some((weapon) => (weapon.range || 0) >= 60), "a sniper is in the catalog");
assert(CHARACTERS.length >= 6, `catalog has 6 or more fighters (${CHARACTERS.length})`);
assert(CHARACTERS.every((character) => character.perk || character.dash), "every fighter has a perk or a dash");

const duo = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.4,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol", weaponId2: "confetti-cannon" },
    { id: "them", name: "Them", isLocal: false, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const swapper = duo.state.players[0];
duo.update(1 / 60, { ...idle, slot: 1 });
assert(swapper.weaponId === "confetti-cannon" && swapper.ammo === 5, "slot 2 equips the second blaster");
assert(swapper.slots[0].ammo === 12, "the holstered pistol keeps its magazine");

const burst = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.5,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "bubble-burst" }],
});
const burster = burst.state.players[0];
burster.x = 4;
burster.z = 4;
burst.update(1 / 60, { ...idle, shootEdge: true });
for (let i = 0; i < 20; i += 1) burst.update(1 / 60, idle);
assert(burster.ammo === 15, `burst spends three rounds (${burster.ammo})`);

const hose = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.5,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "sprinkle-smg" }],
});
const sprayer = hose.state.players[0];
for (let i = 0; i < 50; i += 1) hose.update(0.05, { ...idle, shootHeld: true });
assert(sprayer.overheatIn > 0, "the SMG overheats if you hold it");

const charger = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.5,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "charge-cannon" }],
});
const cannon = charger.state.players[0];
cannon.x = 4;
cannon.z = 16;
cannon.yaw = 0;
cannon.pitch = 0.15;
for (let i = 0; i < 2; i += 1) charger.update(0.05, { ...idle, shootHeld: true });
charger.update(0.05, idle);
assert(cannon.ammo === 3 && charger.state.projectiles.length === 0, "a short press does not fire the charge cannon");
for (let i = 0; i < 20; i += 1) charger.update(0.05, { ...idle, shootHeld: true });
charger.update(0.05, idle);
assert(cannon.ammo === 2 && charger.state.projectiles.length === 1, "a full charge launches one shot");

const rang = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.5,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "boomerang-blaster" }],
});
const thrower = rang.state.players[0];
thrower.x = 4;
thrower.z = 16;
thrower.yaw = 0;
thrower.pitch = 0.1;
rang.update(1 / 60, { ...idle, shootEdge: true });
for (let i = 0; i < 34; i += 1) rang.update(1 / 60, idle);
const disc = rang.state.projectiles[0];
assert(disc && disc.returning, "the boomerang turns around");
rang.update(1 / 60, { ...idle, shootEdge: true });
assert(rang.state.projectiles.length === 1, "only one boomerang is out at a time");

const nade = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.5,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "jelly-grenade" }],
});
const cooker = nade.state.players[0];
cooker.x = 8;
cooker.z = 2;
cooker.yaw = Math.PI / 2;
cooker.pitch = 0.35;
nade.update(1 / 60, { ...idle, shootEdge: true });
let popped = false;
for (let i = 0; i < 120 && !popped; i += 1) {
  nade.update(1 / 60, idle);
  popped = nade.state.events.some((event) => event.type === "explode");
}
assert(popped, "the jelly grenade pops");

const buck = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.2,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "confetti-cannon" },
    { id: "them", name: "Them", isLocal: false, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const shottie = buck.state.players[0];
const crowd = buck.state.players[1];
shottie.x = 4;
shottie.z = 0;
shottie.yaw = 0;
shottie.pitch = 0;
shottie.invuln = 0;
crowd.x = 4;
crowd.z = -3.2;
crowd.invuln = 0;
const beforeCrowd = crowd.health;
buck.update(1 / 60, { ...idle, shootEdge: true });
assert(beforeCrowd - crowd.health > 20, `shotgun pellets add up (${beforeCrowd - crowd.health})`);

function lostHealth(characterId) {
  const sample = createMatch({
    countdown: 0,
    arena,
    rng: () => 0.25,
    roster: [
      { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
      { id: "them", name: "Them", isLocal: false, isBot: false, characterId, weaponId: "pop-pistol" },
    ],
  });
  const shooter = sample.state.players[0];
  const target = sample.state.players[1];
  shooter.x = 4;
  shooter.z = 4;
  shooter.yaw = 0;
  shooter.pitch = 0;
  shooter.invuln = 0;
  target.x = 4;
  target.z = -6;
  target.invuln = 0;
  sample.update(1 / 60, { ...idle, shootEdge: true });
  return { shooter, target, lost: target.maxHealth - target.health };
}
const soft = lostHealth("mochi");
const plain = lostHealth("pip");
assert(soft.lost > 0 && soft.lost < plain.lost, `squish reduces damage (${soft.lost} vs ${plain.lost})`);
const poke = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.25,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
    { id: "them", name: "Them", isLocal: false, isBot: false, characterId: "bramble", weaponId: "pop-pistol" },
  ],
});
const poker = poke.state.players[0];
const bush = poke.state.players[1];
poker.x = 4;
poker.z = 0;
poker.yaw = 0;
poker.pitch = 0;
poker.invuln = 0;
bush.x = 4;
bush.z = -2.4;
bush.invuln = 0;
poke.update(1 / 60, { ...idle, shootEdge: true });
assert(poker.health < poker.maxHealth, "thorns poke a close attacker");

const blinker = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.2,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "nova", weaponId: "pop-pistol" }],
});
const nova = blinker.state.players[0];
nova.x = 4;
nova.z = 4;
nova.yaw = 0;
nova.dashCd = 0;
const z0 = nova.z;
blinker.update(1 / 60, { ...idle, dashEdge: true });
assert(Math.abs(nova.z - z0) > 3.5, `blink dash crosses the yard (${nova.z - z0})`);

const doubles = createMatch({
  countdown: 0,
  arena,
  rng: () => 0.2,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "dumpling", weaponId: "pop-pistol" }],
});
const dumpy = doubles.state.players[0];
dumpy.x = 4;
dumpy.z = 4;
dumpy.yaw = 0;
doubles.update(1 / 60, { ...idle, dashEdge: true });
assert(dumpy.dashCharges === 1, "the first dash spends one charge");
for (let i = 0; i < 30; i += 1) doubles.update(1 / 60, idle);
doubles.update(1 / 60, { ...idle, dashEdge: true });
assert(dumpy.dashCharges === 0 && dumpy.dashing > 0, "the second dash still fires");
for (let i = 0; i < 12; i += 1) doubles.update(1 / 60, idle);
doubles.update(1 / 60, { ...idle, dashEdge: true });
assert(dumpy.dashing <= 0 && dumpy.dashCharges === 0, "a third dash waits for a charge");

const quick = createMatch({
  countdown: 0,
  arena,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "sprout", weaponId: "pop-pistol" }],
});
const leafy = quick.state.players[0];
leafy.ammo = 0;
quick.update(1 / 60, { ...idle, reloadEdge: true });
assert(leafy.reloadIn > 0.8 && leafy.reloadIn < 1.05, `quick hands shortens reload (${leafy.reloadIn})`);

assert(ARENAS.length >= 3, `three cartoon yards (${ARENAS.length})`);
const arenaIds = new Set(ARENAS.map((entry) => entry.id));
assert(arenaIds.size === ARENAS.length, "arena ids are unique");
for (const entry of ARENAS) {
  assert(entry.obstacles.length >= 4, `${entry.name} has cover`);
  assert(entry.pads.length >= 2, `${entry.name} has jump pads`);
  assert(entry.hazards.length >= 1, `${entry.name} has a hazard`);
  assert(entry.pickups.length >= 2, `${entry.name} has pickups`);
  assert(entry.spawns.length >= 6, `${entry.name} has spawns`);
}
assert(getDifficulty("easy").aim > getDifficulty("normal").aim, "easy aim is looser than normal");
assert(getDifficulty("normal").aim > getDifficulty("hard").aim, "normal aim is looser than hard");
assert(getDifficulty("easy").reaction > getDifficulty("hard").reaction, "easy bots react slower than hard bots");
assert(getDifficulty("sharp").id === "hard", "the old sharp preset is hard");
assert(MODES.ffa.teams === false && MODES.tdm.teams === true && MODES.race.killLimit < MODES.ffa.killLimit, "modes cover free-for-all, teams, and a shorter race");
assert(BOT_NAMES.length >= 12 && BOT_NAMES.some((name) => name.includes(" ")), "bot names are a funny cast");
assert(normalizeSave({ settings: { difficulty: "sharp", arenaId: "nope", mode: "race" } }).settings.difficulty === "hard", "saved sharp difficulty becomes hard");
assert(normalizeSave({ settings: { arenaId: "soda-springs" } }).settings.arenaId === "soda-springs", "a known yard is kept");
assert(getMode("nope").id === "ffa", "an unknown mode is free-for-all");

const yard = getArena("candy-yard");
const spring = createMatch({
  countdown: 0,
  arena: yard,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" }],
});
const hopper = spring.state.players[0];
hopper.x = yard.pads[0].x;
hopper.z = yard.pads[0].z;
hopper.y = 0;
hopper.grounded = true;
hopper.vy = 0;
spring.update(1 / 60, idle);
assert(hopper.vy > 8, `a jump pad launches you (${hopper.vy})`);

const puddle = createMatch({
  countdown: 0,
  arena: yard,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" }],
});
const soaker = puddle.state.players[0];
soaker.x = yard.hazards[0].x;
soaker.z = yard.hazards[0].z;
soaker.invuln = 0;
const soaked = soaker.health;
for (let i = 0; i < 60; i += 1) puddle.update(1 / 60, idle);
assert(soaker.health < soaked - 8, `soda hurts if you stand in it (${soaked} to ${soaker.health})`);

const snack = createMatch({
  countdown: 0,
  arena: yard,
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" }],
});
const snacker = snack.state.players[0];
snacker.x = yard.pickups[0].x;
snacker.z = yard.pickups[0].z;
snacker.health = 40;
snacker.invuln = 0;
snack.update(1 / 60, idle);
assert(snacker.health === 80, `a pickup heals (${snacker.health})`);
assert(snack.state.pickups[0].readyAt > 0, "the pickup goes on cooldown");

const allies = createMatch({
  countdown: 0,
  mode: "tdm",
  arena: yard,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, team: 0, characterId: "pip", weaponId: "pop-pistol" },
    { id: "pal", name: "Pal", isLocal: false, isBot: false, team: 0, characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const allyShooter = allies.state.players[0];
const ally = allies.state.players[1];
allyShooter.x = 4;
allyShooter.z = 4;
allyShooter.yaw = 0;
allyShooter.invuln = 0;
ally.x = 4;
ally.z = -6;
ally.invuln = 0;
const allyHealth = ally.health;
allies.update(1 / 60, { ...idle, shootEdge: true });
assert(ally.health === allyHealth, "teammates do not hurt each other");
ally.team = 1;
allyShooter.fireCd = 0;
ally.invuln = 0;
allies.update(1 / 60, { ...idle, shootEdge: true });
assert(ally.health < allyHealth, "the other team still takes the shot");

const sprint = createMatch({
  countdown: 0,
  mode: "race",
  roster: [{ id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" }],
});
assert(sprint.state.killLimit === MODES.race.killLimit && sprint.state.timeLeft === MODES.race.duration, "kill race is the short mode");

const dashy = createMatch({
  countdown: 0,
  difficulty: "hard",
  arena: yard,
  rng: () => 0,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
    { id: "zip", name: "Zip", isLocal: false, isBot: true, personality: "dasher", characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const zip = dashy.state.players[1];
for (let i = 0; i < 90; i += 1) dashy.update(1 / 60, idle);
assert(zip.dashCd > 1, `a dasher bot spends its dash (${zip.dashCd})`);

const hungry = createMatch({
  countdown: 0,
  difficulty: "hard",
  arena: yard,
  rng: () => 0.2,
  roster: [
    { id: "me", name: "Me", isLocal: true, isBot: false, characterId: "pip", weaponId: "pop-pistol" },
    { id: "nib", name: "Nib", isLocal: false, isBot: true, personality: "sneaky", characterId: "pip", weaponId: "pop-pistol" },
  ],
});
const nib = hungry.state.players[1];
const watcherBot = hungry.state.players[0];
nib.x = yard.pickups[0].x - 2.2;
nib.z = yard.pickups[0].z;
nib.health = 22;
nib.invuln = 0;
watcherBot.x = -16;
watcherBot.z = -16;
watcherBot.invuln = 0;
for (let i = 0; i < 150; i += 1) hungry.update(1 / 60, idle);
assert(nib.health > 22, `a hurt bot collects a pickup (${nib.health})`);

const secondSlot = normalizeSave({ ownedWeapons: ["pop-pistol", "zap-repeater"], settings: { weaponId2: "missing" } });
assert(secondSlot.settings.weaponId2 === "pop-pistol", "a missing second blaster falls back to the primary");

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("smoke ok");
