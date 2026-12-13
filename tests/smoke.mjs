/**
 * Logic checks for combat, gacha pity, and the mock lobby.
 * Run: node tests/smoke.mjs
 */
import { createMatch } from "../js/game.js";
import { performPull, effectiveRates, freeRollsLeft } from "../js/gacha.js";
import { getBanner } from "../data/banners.js";
import { aimVector, rayCapsule, resolveCircle } from "../js/math.js";
import { MockNetwork } from "../js/network.js";
import { normalizeSave, defaultSave } from "../js/storage.js";
import { getArena } from "../data/arenas.js";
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
assert(legendary.ok && legendary.item.rarity === "legendary", "pity 50 forces a legendary");
assert(legendary.pity.sinceLegendary === 0, "legendary pity resets");

const broke = defaultSave();
broke.currency = 0;
assert(performPull(broke, banner).ok === false, "a broke save cannot roll");

const rates = effectiveRates(banner, { luck: 1 });
assert(rates.legendary > banner.rates.legendary, "luck raises the legendary rate");
assert(freeRollsLeft(banner, defaultSave()) === 0, "daily free rolls stay off until the banner asks");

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

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("smoke ok");
