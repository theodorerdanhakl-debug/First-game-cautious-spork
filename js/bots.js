/**
 * Bot brains. Each bot remembers a little aim noise, a strafe direction,
 * and who it is currently dueling. The match applies the returned command
 * the same way it applies the local player's input.
 */
import { getWeapon } from "../data/weapons.js";
import {
  angleDelta,
  approach,
  clamp,
  rayObstacles,
  segmentBlocked,
  turnToward,
  wishDirection,
} from "./math.js";

export function createBrain(rng) {
  return {
    strafe: rng() < 0.5 ? -1 : 1,
    strafeTimer: 0.35 + rng() * 0.8,
    retarget: 0,
    targetId: null,
    aimYaw: 0,
    aimPitch: 0,
    noiseYaw: 0,
    noisePitch: 0,
    noiseTimer: 0.2,
    think: rng() * 0.3,
    los: false,
    dodgeCd: 0.4,
  };
}

function dist2(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

function hasLos(player, target, obstacles) {
  return !segmentBlocked(
    { x: player.x, y: 1.35, z: player.z },
    { x: target.x, y: 1.15, z: target.z },
    obstacles,
  );
}

function preferredRange(weapon) {
  if ((weapon.pellets || 1) > 1 && weapon.kind === "hitscan") return 6.5;
  if (weapon.kind === "boomerang") return 9;
  if (weapon.fireMode === "charge") return 14;
  if ((weapon.range || 40) >= 60) return 18;
  if (weapon.overheat) return 8;
  if (weapon.kind === "projectile" && (weapon.splashRadius || 0) > 4) return 13;
  if (weapon.kind === "projectile") return 11;
  if (weapon.fireMode === "auto" || weapon.fireMode === "burst") return 12;
  return 10;
}

function pathBlocked(x, z, dx, dz, distance, arena) {
  const hit = rayObstacles(
    { x, y: 0.7, z },
    { x: dx, y: 0, z: dz },
    arena.obstacles,
    distance,
  );
  if (hit) return true;
  const nx = x + dx * distance;
  const nz = z + dz * distance;
  return Math.hypot(nx, nz) > arena.radius - 1.35;
}

function projectileThreat(player, state) {
  for (const projectile of state.projectiles) {
    if (projectile.ownerId === player.id) continue;
    const dx = player.x - projectile.x;
    const dz = player.z - projectile.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 6.5) continue;
    const closing = (projectile.vx * dx + projectile.vz * dz) / (dist || 1);
    if (closing > 1.5) return true;
  }
  return false;
}

function pickTarget(brain, player, state, arena, dt) {
  const living = state.players.filter((other) => other.alive && other.id !== player.id);
  if (!living.length) {
    brain.targetId = null;
    return null;
  }
  brain.retarget -= dt;
  const current = living.find((other) => other.id === brain.targetId);
  if (current && brain.retarget > 0) return current;
  living.sort((a, b) => dist2(a, player) - dist2(b, player));
  let pick = living[0];
  for (const candidate of living.slice(0, 3)) {
    if (hasLos(player, candidate, arena.obstacles)) {
      pick = candidate;
      break;
    }
  }
  brain.targetId = pick.id;
  brain.retarget = 1.5;
  return pick;
}

function steer(command, player, arena) {
  const wish = wishDirection(player.yaw, command.moveX, command.moveZ);
  const length = Math.hypot(wish.x, wish.z);
  if (length < 0.08) return command;
  if (pathBlocked(player.x, player.z, wish.x / length, wish.z / length, 1.7, arena)) {
    command.moveZ *= 0.15;
    command.moveX = command.moveX === 0 ? 1 : Math.sign(command.moveX) * 1;
  }
  return command;
}

/**
 * @returns {{ moveX: number, moveZ: number, shootEdge: boolean, shootHeld: boolean, dashEdge: boolean, reloadEdge: boolean, yaw: number, pitch: number }}
 */
export function thinkBot(brain, player, state, arena, dt, difficulty, rng) {
  brain.strafeTimer -= dt;
  brain.noiseTimer -= dt;
  brain.think -= dt;
  brain.dodgeCd = Math.max(0, brain.dodgeCd - dt);

  const command = {
    moveX: 0,
    moveZ: 0,
    shootEdge: false,
    shootHeld: false,
    dashEdge: false,
    reloadEdge: false,
    swapEdge: false,
    slot: -1,
    yaw: player.yaw,
    pitch: player.pitch,
  };
  if (!player.alive) return command;

  if (brain.strafeTimer <= 0) {
    brain.strafe *= -1;
    brain.strafeTimer = 0.55 + rng() * 1.15;
  }
  if (brain.noiseTimer <= 0) {
    brain.noiseYaw = (rng() - 0.5) * 2 * difficulty.aim;
    brain.noisePitch = (rng() - 0.5) * difficulty.aim * 0.65;
    brain.noiseTimer = 0.28 + rng() * 0.4;
  }

  const weapon = getWeapon(player.weaponId);
  const target = pickTarget(brain, player, state, arena, dt);
  if (!target) {
    command.moveZ = 0.35;
    command.moveX = brain.strafe * 0.45;
    return steer(command, player, arena);
  }

  const dx = target.x - player.x;
  const dz = target.z - player.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  let aimX = dx;
  let aimZ = dz;
  let aimPitch = Math.atan2(1.15 - 1.45, dist);
  if (weapon.kind === "projectile") {
    const speed = weapon.projectileSpeed || 18;
    const flight = clamp(dist / speed, 0.05, 1.6);
    aimX = target.x + (target.vx || 0) * flight * 0.85 - player.x;
    aimZ = target.z + (target.vz || 0) * flight * 0.85 - player.z;
    const drop = 0.5 * (weapon.gravity || 0) * flight * flight;
    aimPitch = Math.atan2(1.15 + drop - 1.45, Math.hypot(aimX, aimZ) || 0.001);
  }
  const trueYaw = Math.atan2(-aimX, -aimZ);

  if (brain.think <= 0) {
    brain.aimYaw = trueYaw + brain.noiseYaw;
    brain.aimPitch = clamp(aimPitch + brain.noisePitch, -0.55, 0.7);
    brain.los = hasLos(player, target, arena.obstacles);
    brain.think = difficulty.reaction * (0.65 + rng() * 0.7);
  }

  command.yaw = brain.aimYaw;
  command.pitch = brain.aimPitch;

  const prefer = preferredRange(weapon);
  if (player.health < player.maxHealth * 0.28) {
    command.moveZ = -1;
    command.moveX = brain.strafe;
  } else if (dist > prefer + 2.4) {
    command.moveZ = 1;
    command.moveX = brain.strafe * 0.85 * difficulty.strafe;
  } else if (dist < prefer - 2) {
    command.moveZ = -0.85;
    command.moveX = brain.strafe * difficulty.strafe;
  } else {
    command.moveX = brain.strafe * difficulty.strafe;
    command.moveZ = 0.05;
  }

  const aimError = Math.hypot(angleDelta(player.yaw, trueYaw), player.pitch - aimPitch);
  const shotgun = (weapon.pellets || 1) > 1;
  const tolerance = shotgun ? 0.34 : 0.16 + difficulty.aim;
  let allowRange = dist < (weapon.range || 40);
  if (shotgun && dist > 13.5) allowRange = false;
  if (weapon.id === "party-popper" && dist < 6.2) allowRange = false;
  const linedUp = brain.los && aimError < tolerance && allowRange;

  const otherIndex = player.slot === 0 ? 1 : 0;
  const holster = player.slots && player.slots[otherIndex];
  if (
    holster
    && (player.reloadIn > 0.3 || player.overheatIn > 0.3)
    && holster.ammo > 0
    && holster.reloadIn <= 0
    && (holster.overheatIn || 0) <= 0
  ) {
    command.swapEdge = true;
  }
  if (!weapon.overheat && player.ammo <= 0 && player.reloadIn <= 0) command.reloadEdge = true;
  const cooling = player.reloadIn > 0 || player.overheatIn > 0;
  if (linedUp && !cooling && (weapon.overheat || player.ammo > 0)) {
    if (weapon.fireMode === "charge") {
      const goal = (weapon.chargeTime || 0.8) * 0.92;
      if ((player.charge || 0) < goal) command.shootHeld = true;
    } else if (weapon.fireMode === "auto") command.shootHeld = true;
    else command.shootEdge = true;
  }

  const recentlyHit = state.elapsed - (player.lastHurt ?? -10) < 0.4;
  const threat = projectileThreat(player, state);
  const canDash = (player.dashChargesMax || 1) > 1
    ? player.dashCharges > 0 && (player.dashLock || 0) <= 0
    : player.dashCd <= 0;
  if (canDash && brain.dodgeCd <= 0 && (recentlyHit || threat) && rng() < difficulty.dodge) {
    command.dashEdge = true;
    command.moveX = brain.strafe || 1;
    command.moveZ = threat ? -0.25 : 0.15;
    brain.dodgeCd = 0.85;
  }

  return steer(command, player, arena);
}

export function applyBotAim(player, command, difficulty, dt) {
  const rate = (difficulty.turn || 7) * dt;
  player.yaw = turnToward(player.yaw, command.yaw, rate);
  player.pitch = approach(player.pitch, command.pitch, rate);
}
