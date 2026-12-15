/**
 * Boots Popshot Arena: menus, a match, and the mock lobby.
 * The simulation (js/game.js) never learns about DOM or Three.js.
 */
import { CHARACTERS } from "../data/characters.js";
import { WEAPONS } from "../data/weapons.js";
import { getArena } from "../data/arenas.js";
import { BOT_NAMES, PERSONALITIES } from "../data/match.js";
import { createAudio } from "./audio.js";
import { createMatch } from "./game.js";
import { createInput } from "./input.js";
import { MockNetwork } from "./network.js";
import { createRenderer } from "./renderer.js";
import { matchRewards } from "./rewards.js";
import { snapshotPlayer } from "./state.js";
import { loadSave, resetSave, writeSave } from "./storage.js";
import { grantMatchLuck, itemLevel } from "./gacha.js";
import { createUI } from "./ui.js";

const canvas = document.getElementById("game-canvas");
const touch = window.matchMedia("(pointer: coarse)").matches;
document.body.classList.toggle("is-touch", touch);

const save = loadSave();
const audio = createAudio();
audio.setVolume(save.settings.sfx);

const network = new MockNetwork({
  localPlayer: { id: save.profileId, name: save.settings.nickname },
});
const input = createInput(canvas);
const renderer = createRenderer(canvas);
renderer.setQuality(save.settings.quality);
renderer.loadArena(getArena(save.settings.arenaId));

let match = null;
let paused = false;
let finished = false;
let lastConfig = null;
let networked = false;
let netSend = 0;
let pendingLookX = 0;
let pendingLookY = 0;
let lastTime = performance.now();

const ui = createUI({
  save,
  audio,
  network,
  persist() {
    writeSave(save);
  },
  onSettings() {
    audio.setVolume(save.settings.sfx);
    renderer.setShake(save.settings.shake);
    renderer.setQuality(save.settings.quality);
    network.setLocalPlayer({ id: save.profileId, name: save.settings.nickname });
  },
  onPlayBots(setup) {
    startMatch(buildBotRoster(setup), setup.difficulty, false);
  },
  onArena(id) {
    if (!match) renderer.loadArena(getArena(id));
  },
  onHostStart() {
    const result = network.startMatch();
    if (!result.ok) ui.toast(result.message);
  },
  onPause() {
    if (match && match.state.phase !== "ended") pauseMatch();
  },
  onResume() {
    resumeMatch();
  },
  onQuit() {
    quitToLobby();
  },
  onRematch() {
    if (!lastConfig) return;
    save.settings.arenaId = lastConfig.arenaId || save.settings.arenaId;
    save.settings.mode = lastConfig.mode || save.settings.mode;
    startMatch(lastConfig.roster, lastConfig.difficulty, lastConfig.networked);
  },
  onAim() {
    if (!touch) input.requestLock();
  },
  onSlot(index) {
    input.pressSlot(index);
  },
  onReset() {
    const fresh = resetSave();
    for (const key of Object.keys(save)) delete save[key];
    Object.assign(save, fresh);
    audio.setVolume(save.settings.sfx);
    ui.setCurrency(save.currency);
    ui.toast("Collection reset. Pip and the Pop Pistol stayed.");
  },
});

network.on("rooms", (rooms) => ui.renderBrowser(rooms));
network.on("room", (room) => {
  if (room) ui.renderRoom(room);
});
network.on("matchStart", ({ room }) => {
  startMatch(rosterFromRoom(room), save.settings.difficulty, true);
});

input.bindJoystick(ui.nodes.joystick, ui.nodes.knob);
input.bindLook(ui.nodes.look);
input.bindHold(ui.nodes.fire, (held) => {
  if (held) input.pressShoot();
  else input.releaseShoot();
});
ui.nodes.dash.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  input.pressDash();
});
ui.nodes.reload.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  input.pressReload();
});
ui.nodes.swap.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  input.pressSwap();
});

window.addEventListener("pointerdown", () => audio.unlock(), { once: true });
window.addEventListener("resize", () => renderer.resize());
document.addEventListener("pointerlockchange", () => {
  if (!match || paused || match.state.phase === "ended") return;
  ui.setAimPrompt(!touch && document.pointerLockElement !== canvas);
});
window.addEventListener("keydown", (event) => {
  if (event.code !== "Escape" || !match || match.state.phase === "ended") return;
  if (paused) resumeMatch();
  else pauseMatch();
});

ui.setCurrency(save.currency);
ui.renderBrowser(network.listPublicRooms());
ui.show("lobby");
requestAnimationFrame(frame);

function frame(now) {
  try {
    stepFrame(now);
  } catch (error) {
    if (window.popshotReport) window.popshotReport(error);
  }
  requestAnimationFrame(frame);
}

function stepFrame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0);
  lastTime = now;

  if (!document.hidden && match && !paused && !finished) {
    const raw = input.consume();
    const sens = 0.00175 * save.settings.sensitivity;
    const invert = save.settings.invertY ? -1 : 1;
    const look = smoothLook(raw.lookX * sens, -raw.lookY * sens * invert, dt);
    match.update(dt, {
      moveX: raw.moveX,
      moveZ: raw.moveZ,
      lookX: look.x,
      lookY: look.y,
      shootEdge: raw.shootEdge,
      shootHeld: raw.shootHeld,
      dashEdge: raw.dashEdge,
      reloadEdge: raw.reloadEdge,
      swapEdge: raw.swapEdge,
      slot: raw.slot,
    });
    renderer.syncMatch(match.state, dt, save.settings);
    present(match.state);
    if (match.state.phase === "ended") finishMatch();
    if (networked) {
      netSend += dt;
      if (netSend > 0.1) {
        netSend = 0;
        const local = match.getLocal();
        if (local) network.sendPlayerState(snapshotPlayer(local));
      }
    }
  } else if (match) {
    input.consume();
    pendingLookX = 0;
    pendingLookY = 0;
    renderer.syncMatch(match.state, 0, save.settings);
  } else {
    renderer.renderMenu(dt);
  }

  renderer.render();
}

function smoothLook(x, y, dt) {
  pendingLookX += x;
  pendingLookY += y;
  const blend = 1 - Math.exp(-22 * dt);
  const appliedX = pendingLookX * blend;
  const appliedY = pendingLookY * blend;
  pendingLookX -= appliedX;
  pendingLookY -= appliedY;
  return { x: appliedX, y: appliedY };
}

function present(state) {
  ui.syncHud(state);
  const local = match.getLocal();
  ui.updateNameplates(state.players.map((player) => {
    const point = renderer.project(player.x, 2.15, player.z);
    return {
      id: player.id,
      name: player.name,
      isLocal: player.isLocal,
      team: state.teams ? player.team : -1,
      alive: player.alive && state.phase === "playing",
      health: player.health,
      maxHealth: player.maxHealth,
      x: point.x,
      y: point.y,
      visible: point.visible && player.alive,
    };
  }));
  for (const event of state.events) {
    if (event.type === "fire") {
      const scale = event.local ? 1 : hearScale(event, local);
      audio.weapon(event.weaponId, scale);
      if (event.local) ui.punchCross("firing");
    } else if (event.type === "hit") {
      const mine = event.attackerId === local?.id;
      const hurt = event.targetId === local?.id;
      if (mine || hurt) {
        renderer.addTrauma(event.headshot ? 0.34 : 0.18);
        ui.flashHit(event.headshot ? "head" : hurt ? "hurt" : "hit");
      }
      if (mine) {
        audio.play(event.headshot ? "headshot" : "hit");
        ui.punchCross("hit");
      }
      if (hurt) audio.play("hurt");
      if (save.settings.damageNumbers && (mine || hurt)) {
        const point = renderer.project(event.x, event.y, event.z);
        if (point.visible) ui.spawnDamage(point.x, point.y, event.amount, event.headshot, hurt);
      }
    } else if (event.type === "kill") {
      ui.pushKill(event);
      if (event.streak >= 2) ui.showStreak(event.streak, event.localKill);
      if (event.killerId === local?.id) {
        audio.play(event.streak >= 2 ? "streak" : "kill");
        renderer.addTrauma(0.5);
        ui.punchCross("kill");
        ui.flashHit("kill");
      }
      if (event.victimId === local?.id) audio.play("down");
    } else if (event.type === "respawn") {
      if (event.local) audio.play("reloaded");
    } else if (event.type === "explode") {
      audio.play("explode", event.ownerId === local?.id ? 1 : 0.45);
      if (local && Math.hypot(event.x - local.x, event.z - local.z) < 8) renderer.addTrauma(0.22);
    } else if (event.type === "dash" && event.playerId === local?.id) {
      audio.play("dash");
    } else if (event.type === "reload" && event.local) {
      audio.play("reload");
    } else if (event.type === "swap" && event.local) {
      audio.play("ui");
    } else if (event.type === "reloaded" && event.local) {
      audio.play("reloaded");
    } else if (event.type === "countdown") {
      audio.play("tick");
    } else if (event.type === "go") {
      audio.play("go");
    }
  }
}

function hearScale(event, local) {
  if (!local) return 0.3;
  const distance = Math.hypot((event.x || 0) - local.x, (event.z || 0) - local.z);
  return Math.max(0.08, Math.min(0.45, 1 - distance / 34));
}

function startMatch(roster, difficulty, isNet) {
  finished = false;
  paused = false;
  networked = isNet;
  netSend = 0;
  const yard = getArena(save.settings.arenaId);
  lastConfig = {
    roster: roster.map((entry) => ({ ...entry })),
    difficulty,
    networked: isNet,
    arenaId: yard.id,
    mode: save.settings.mode,
  };
  pendingLookX = 0;
  pendingLookY = 0;
  renderer.clearActors();
  renderer.loadArena(yard);
  match = createMatch({
    roster,
    difficulty,
    arena: yard,
    arenaId: yard.id,
    mode: save.settings.mode,
  });
  input.setEnabled(true);
  ui.hideResults();
  ui.hidePause();
  ui.showHud();
  ui.setAimPrompt(!touch);
}

function pauseMatch() {
  if (!match || finished) return;
  paused = true;
  input.setEnabled(false);
  input.releaseLock();
  ui.showPause();
  ui.setAimPrompt(false);
}

function resumeMatch() {
  if (!match || finished) return;
  paused = false;
  input.setEnabled(true);
  ui.hidePause();
  ui.setAimPrompt(!touch && document.pointerLockElement !== canvas);
  lastTime = performance.now();
}

function finishMatch() {
  if (finished) return;
  finished = true;
  input.setEnabled(false);
  input.releaseLock();
  ui.setAimPrompt(false);
  const local = match.getLocal();
  const reward = matchRewards(match.state, local ? local.id : save.profileId);
  save.currency += reward.coins;
  save.stats.matches += 1;
  save.stats.kills += reward.kills;
  if (reward.place === 1) save.stats.wins += 1;
  grantMatchLuck(save, reward);
  writeSave(save);
  ui.setCurrency(save.currency);
  ui.showResults(reward);
  audio.play(reward.place === 1 ? "win" : "end");
}

function quitToLobby() {
  match = null;
  paused = false;
  finished = false;
  input.setEnabled(false);
  input.releaseLock();
  renderer.clearActors();
  if (networked) network.leaveRoom();
  networked = false;
  ui.hideHud();
  ui.show("lobby");
}

function buildBotRoster(setup) {
  const roster = [{
    id: save.profileId,
    name: save.settings.nickname,
    isLocal: true,
    isBot: false,
    characterId: setup.characterId,
    weaponId: setup.weaponId,
    weaponId2: setup.weaponId2,
    characterLevel: itemLevel(save, "character", setup.characterId),
    weaponLevel: itemLevel(save, "weapon", setup.weaponId),
    weaponLevel2: itemLevel(save, "weapon", setup.weaponId2),
  }];
  for (let i = 0; i < setup.bots; i += 1) {
    const primary = WEAPONS[(i + 1) % WEAPONS.length];
    const second = WEAPONS[(i + 4) % WEAPONS.length];
    roster.push({
      id: `bot-${i}`,
      name: BOT_NAMES[i % BOT_NAMES.length],
      isLocal: false,
      isBot: true,
      characterId: CHARACTERS[(i + 1) % CHARACTERS.length].id,
      weaponId: primary.id,
      weaponId2: second.id === primary.id ? undefined : second.id,
      personality: PERSONALITIES[i % PERSONALITIES.length].id,
    });
  }
  return roster;
}

function rosterFromRoom(room) {
  const used = new Set(room.players.map((player) => player.name));
  const roster = room.players.map((player, index) => ({
    id: player.id,
    name: player.name,
    isLocal: player.isLocal,
    isBot: !player.isLocal,
    characterId: player.isLocal
      ? save.settings.characterId
      : CHARACTERS[index % CHARACTERS.length].id,
    weaponId: player.isLocal
      ? save.settings.weaponId
      : WEAPONS[index % WEAPONS.length].id,
    weaponId2: player.isLocal ? save.settings.weaponId2 : WEAPONS[(index + 3) % WEAPONS.length].id,
    characterLevel: player.isLocal ? itemLevel(save, "character", save.settings.characterId) : 1,
    weaponLevel: player.isLocal ? itemLevel(save, "weapon", save.settings.weaponId) : 1,
    weaponLevel2: player.isLocal ? itemLevel(save, "weapon", save.settings.weaponId2) : 1,
  }));
  let n = 0;
  while (roster.length < room.maxPlayers && n < 12) {
    let name = BOT_NAMES[n % BOT_NAMES.length];
    if (used.has(name)) name = `${name} ${n + 1}`;
    used.add(name);
    roster.push({
      id: `fill-${n}`,
      name,
      isLocal: false,
      isBot: true,
      characterId: CHARACTERS[n % CHARACTERS.length].id,
      weaponId: WEAPONS[(n + 2) % WEAPONS.length].id,
      personality: PERSONALITIES[n % PERSONALITIES.length].id,
    });
    n += 1;
  }
  return roster;
}

