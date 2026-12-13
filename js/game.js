/**
 * Match simulation. Reads input (or bot commands) and writes plain state.
 * Rendering, sound, and menus listen to `state.events` after each update.
 * Nothing in here imports Three.js or touches the DOM.
 */
import { getCharacter } from "../data/characters.js";
import { getArena } from "../data/arenas.js";
import { getWeapon } from "../data/weapons.js";
import { MATCH, PLAYER, getDifficulty } from "../data/match.js";
import { applyBotAim, createBrain, thinkBot } from "./bots.js";
import {
  aimVector,
  cameraPose,
  clamp,
  deviate,
  distToCapsule,
  flatBasis,
  norm,
  rayCapsule,
  rayCircleWall,
  rayGround,
  rayObstacles,
  resolveCircle,
  segmentBlocked,
  wishDirection,
  wrapAngle,
} from "./math.js";

const EMPTY_INPUT = {
  moveX: 0,
  moveZ: 0,
  lookX: 0,
  lookY: 0,
  shootEdge: false,
  shootHeld: false,
  dashEdge: false,
  reloadEdge: false,
};

let idSerial = 1;
function nextId(prefix) {
  idSerial += 1;
  return `${prefix}${idSerial.toString(36)}`;
}

function falloff(distance, weapon) {
  const start = weapon.falloffStart ?? 0;
  const end = weapon.falloffEnd ?? weapon.range ?? 40;
  if (distance <= start) return 1;
  if (distance >= end) return 0.42;
  const t = (distance - start) / (end - start || 1);
  return 1 - t * 0.58;
}

function farthestSpawn(arena, players, selfId) {
  let best = arena.spawns[0];
  let bestScore = -1;
  for (const spawn of arena.spawns) {
    let score = Infinity;
    for (const player of players) {
      if (!player.alive || player.id === selfId) continue;
      score = Math.min(score, Math.hypot(player.x - spawn.x, player.z - spawn.z));
    }
    if (score === Infinity) score = 999;
    if (score > bestScore) {
      bestScore = score;
      best = spawn;
    }
  }
  return best;
}

function yawTowardOrigin(x, z) {
  return Math.atan2(x, z);
}

/**
 * @param {{ arena?: object, arenaId?: string, roster: Array<object>, duration?: number, killLimit?: number, countdown?: number, difficulty?: string, rng?: () => number }} options
 */
export function createMatch(options) {
  const arena = options.arena || getArena(options.arenaId);
  const rng = options.rng || Math.random;
  const difficulty = getDifficulty(options.difficulty || "normal");
  const countdown = options.countdown === undefined ? MATCH.countdown : options.countdown;

  const state = {
    phase: countdown <= 0 ? "playing" : "countdown",
    countdown: countdown <= 0 ? 0 : countdown,
    countStarted: countdown <= 0,
    timeLeft: options.duration ?? MATCH.duration,
    killLimit: options.killLimit ?? MATCH.killLimit,
    arenaId: arena.id,
    players: [],
    projectiles: [],
    events: [],
    winnerId: null,
    tick: 0,
    elapsed: 0,
    hitstop: 0,
  };

  const brains = new Map();
  const takenSpawns = [];

  options.roster.forEach((entry, index) => {
    const character = getCharacter(entry.characterId);
    const weapon = getWeapon(entry.weaponId);
    const spawn = arena.spawns[index % arena.spawns.length];
    const nudged = {
      x: spawn.x + (takenSpawns.filter((s) => s.x === spawn.x && s.z === spawn.z).length) * 0.4,
      z: spawn.z,
    };
    takenSpawns.push(spawn);
    const placed = resolveCircle(nudged.x, nudged.z, PLAYER.radius, arena);
    const player = {
      id: entry.id || nextId("p"),
      name: entry.name || "Fighter",
      isBot: !!entry.isBot,
      isLocal: !!entry.isLocal,
      characterId: character.id,
      weaponId: weapon.id,
      x: placed.x,
      y: 0,
      z: placed.z,
      yaw: yawTowardOrigin(placed.x, placed.z),
      pitch: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      grounded: true,
      health: character.health,
      maxHealth: character.health,
      alive: true,
      respawnIn: 0,
      invuln: countdown <= 0 ? 0 : 0,
      dashCd: 0.4,
      dashMax: character.dashCooldown,
      dashing: 0,
      dashX: 0,
      dashZ: 0,
      ammo: weapon.magazine,
      reloadIn: 0,
      reloadMax: weapon.reload,
      fireCd: 0,
      bloom: 0,
      kills: 0,
      streak: 0,
      deaths: 0,
      damage: 0,
      lastHurt: -10,
      lastAttackerId: null,
      lastAttackerName: null,
      recoilPitch: 0,
      recoilYaw: 0,
    };
    if (countdown <= 0) player.invuln = 0;
    state.players.push(player);
    if (player.isBot) brains.set(player.id, createBrain(rng));
  });

  function endMatch() {
    if (state.phase === "ended") return;
    state.phase = "ended";
    const ranked = [...state.players].sort((a, b) => b.kills - a.kills || b.damage - a.damage);
    state.winnerId = ranked.length ? ranked[0].id : null;
    state.events.push({ type: "end", winnerId: state.winnerId });
  }

  function hurt(target, amount, attacker, meta) {
    if (!target || !target.alive || target.invuln > 0) return 0;
    if (amount < 0.5) return 0;
    const dealt = Math.max(1, Math.round(amount));
    target.health -= dealt;
    target.lastHurt = state.elapsed;
    target.lastAttackerId = attacker ? attacker.id : null;
    target.lastAttackerName = attacker ? attacker.name : null;
    if (attacker && attacker.id !== target.id) attacker.damage += dealt;
    state.events.push({
      type: "hit",
      x: target.x,
      y: meta.head ? 1.72 : 1.25,
      z: target.z,
      amount: dealt,
      headshot: !!meta.head,
      targetId: target.id,
      attackerId: attacker ? attacker.id : null,
      color: meta.color || "#ffffff",
    });
    if (target.health <= 0) {
      target.health = 0;
      kill(target, attacker);
    }
    return dealt;
  }

  function kill(victim, attacker) {
    if (!victim.alive) return;
    victim.alive = false;
    victim.deaths += 1;
    victim.respawnIn = MATCH.respawn;
    victim.vx = 0;
    victim.vy = 0;
    victim.vz = 0;
    victim.y = 0;
    victim.grounded = true;
    victim.dashing = 0;
    victim.streak = 0;
    let streak = 0;
    if (attacker && attacker.id !== victim.id) {
      attacker.kills += 1;
      attacker.streak = (attacker.streak || 0) + 1;
      streak = attacker.streak;
      if (attacker.isLocal) state.hitstop = MATCH.hitstop;
      if (attacker.kills >= state.killLimit && state.phase === "playing") endMatch();
    }
    state.events.push({
      type: "kill",
      killerId: attacker ? attacker.id : null,
      killerName: attacker ? attacker.name : "Arena",
      victimId: victim.id,
      victimName: victim.name,
      streak,
      localKill: !!(attacker && attacker.isLocal && attacker.id !== victim.id),
    });
  }

  function firstImpact(origin, dir, maxDist, ignoreId) {
    let bestT = maxDist;
    let kind = "sky";
    let player = null;
    let head = false;
    const consider = (t, nextKind, nextPlayer = null, nextHead = false) => {
      if (t === null || Number.isNaN(t) || t < 0.04 || t >= bestT) return;
      bestT = t;
      kind = nextKind;
      player = nextPlayer;
      head = nextHead;
    };
    consider(rayGround(origin, dir, maxDist), "world");
    consider(rayCircleWall(origin, dir, arena.radius, 3.3, maxDist), "world");
    const obstacle = rayObstacles(origin, dir, arena.obstacles, maxDist);
    if (obstacle) consider(obstacle.t, "world");
    for (const other of state.players) {
      if (other.id === ignoreId || !other.alive) continue;
      const lifted = { x: origin.x, y: origin.y - (other.y || 0), z: origin.z };
      const inside = distToCapsule(lifted.x, lifted.y, lifted.z, other.x, other.z, PLAYER.radius, PLAYER.height);
      if (inside <= PLAYER.radius + 0.08) {
        consider(0.041, "player", other, lifted.y >= PLAYER.height * 0.72);
        continue;
      }
      const hit = rayCapsule(lifted, dir, other.x, other.z, PLAYER.radius, PLAYER.height);
      if (hit) consider(hit.t, "player", other, hit.head);
    }
    return {
      t: bestT,
      kind,
      player,
      head,
      point: {
        x: origin.x + dir.x * bestT,
        y: Math.max(0, origin.y + dir.y * bestT),
        z: origin.z + dir.z * bestT,
      },
    };
  }

  function aimRay(player) {
    if (player.isLocal) {
      const pose = cameraPose(player, arena);
      return { origin: { x: pose.x, y: pose.y, z: pose.z }, dir: pose.dir };
    }
    return {
      origin: { x: player.x, y: PLAYER.eye, z: player.z },
      dir: aimVector(player.yaw, player.pitch),
    };
  }

  function muzzleOf(player) {
    const basis = flatBasis(player.yaw);
    const dir = aimVector(player.yaw, player.pitch);
    return {
      x: player.x + dir.x * 0.82 + basis.rightX * 0.22,
      y: 1.12 + dir.y * 0.35,
      z: player.z + dir.z * 0.82 + basis.rightZ * 0.22,
    };
  }

  function beginReload(player, weapon) {
    if (player.reloadIn > 0 || player.ammo >= weapon.magazine) return;
    player.reloadIn = weapon.reload;
    player.reloadMax = weapon.reload;
    state.events.push({
      type: "reload",
      playerId: player.id,
      weaponId: weapon.id,
      local: player.isLocal,
    });
  }

  function explode(projectile) {
    if (projectile.dead) return;
    projectile.dead = true;
    const attacker = state.players.find((player) => player.id === projectile.ownerId) || null;
    state.events.push({
      type: "explode",
      x: projectile.x,
      y: projectile.y,
      z: projectile.z,
      color: projectile.color,
      radius: projectile.splashRadius,
      ownerId: projectile.ownerId,
    });
    for (const player of state.players) {
      if (!player.alive) continue;
      const dx = player.x - projectile.x;
      const dy = 1 - projectile.y;
      const dz = player.z - projectile.z;
      const dist = Math.hypot(dx, dy, dz);
      const reach = projectile.splashRadius + PLAYER.radius;
      if (dist > reach) continue;
      if (rayObstacles(
        { x: projectile.x, y: projectile.y, z: projectile.z },
        norm(dx, dy, dz),
        arena.obstacles,
        dist,
      )) continue;
      const fall = 1 - clamp(dist / reach, 0, 1);
      let amount = projectile.splash * (0.35 + 0.65 * fall);
      if (player.id === projectile.ownerId) amount *= projectile.selfSplash;
      else if (dist < PLAYER.radius + projectile.radius + 0.25) amount = Math.max(amount, projectile.damage);
      hurt(player, amount, attacker, { head: false, color: projectile.color });
    }
  }

  function spawnProjectile(player, weapon, dir) {
    const muzzle = muzzleOf(player);
    const speed = weapon.projectileSpeed || 18;
    state.projectiles.push({
      id: nextId("b"),
      weaponId: weapon.id,
      ownerId: player.id,
      x: muzzle.x + dir.x * 0.15,
      y: muzzle.y + dir.y * 0.15,
      z: muzzle.z + dir.z * 0.15,
      vx: dir.x * speed,
      vy: dir.y * speed,
      vz: dir.z * speed,
      radius: weapon.projectileRadius || 0.25,
      damage: weapon.damage,
      splash: weapon.splash || weapon.damage,
      splashRadius: weapon.splashRadius || 2.5,
      selfSplash: weapon.selfSplash ?? 0.35,
      gravity: weapon.gravity || 0,
      bounces: weapon.bounces || 0,
      color: weapon.color,
      age: 0,
      arm: 0.12,
      life: 3.4,
      dead: false,
    });
  }

  function tryFire(player, command) {
    const weapon = getWeapon(player.weaponId);
    const wants = weapon.fireMode === "auto" ? command.shootHeld : command.shootEdge;
    if (!wants || !player.alive || state.phase !== "playing") return;
    if (player.reloadIn > 0 || player.fireCd > 0) return;
    if (player.ammo <= 0) {
      beginReload(player, weapon);
      return;
    }
    player.ammo -= 1;
    player.fireCd = 1 / weapon.roundsPerSecond;
    const spread = (weapon.spread || 0) + (player.bloom || 0);
    player.bloom = Math.min(weapon.bloomMax ?? spread, (player.bloom || 0) + (weapon.bloom || 0));

    const ray = aimRay(player);
    state.events.push({
      type: "fire",
      playerId: player.id,
      weaponId: weapon.id,
      local: player.isLocal,
      x: player.x,
      y: 1.1,
      z: player.z,
      color: weapon.color,
    });

    if (weapon.kind === "projectile") {
      const look = deviate(ray.dir, spread, rng);
      const seen = firstImpact(ray.origin, look, weapon.range || 48, player.id);
      const muzzle = muzzleOf(player);
      const dir = norm(seen.point.x - muzzle.x, seen.point.y - muzzle.y, seen.point.z - muzzle.z);
      spawnProjectile(player, weapon, dir);
    } else {
      const pellets = weapon.pellets || 1;
      const hits = new Map();
      for (let i = 0; i < pellets; i += 1) {
        const look = deviate(ray.dir, spread, rng);
        const confirmed = resolveShot(player, look, weapon.range || 48);
        state.events.push({
          type: "tracer",
          x1: confirmed.muzzle.x,
          y1: confirmed.muzzle.y,
          z1: confirmed.muzzle.z,
          x2: confirmed.point.x,
          y2: confirmed.point.y,
          z2: confirmed.point.z,
          color: weapon.tracer || weapon.color,
        });
        state.events.push({
          type: "spark",
          x: confirmed.point.x,
          y: confirmed.point.y,
          z: confirmed.point.z,
          color: confirmed.kind === "player" ? "#fff6c8" : "#ffe1a8",
          hit: confirmed.kind === "player",
          head: !!confirmed.head,
        });
        if (confirmed.kind === "player" && confirmed.player) {
          const distance = Math.hypot(confirmed.player.x - player.x, confirmed.player.z - player.z);
          let amount = weapon.damage * falloff(distance, weapon);
          if (confirmed.head) amount *= weapon.headshot || 1;
          const prev = hits.get(confirmed.player.id) || { amount: 0, head: false };
          prev.amount += amount;
          prev.head = prev.head || confirmed.head;
          hits.set(confirmed.player.id, prev);
        }
      }
      for (const [id, info] of hits) {
        const target = state.players.find((entry) => entry.id === id);
        if (target) hurt(target, info.amount, player, { head: info.head, color: weapon.color });
      }
    }

    if (player.ammo <= 0) beginReload(player, weapon);
    kickRecoil(player, weapon);
  }

  /**
   * The crosshair ray decides what you aimed at. The muzzle only confirms
   * that a wall does not sit between the gun and that point, so a shoulder
   * offset cannot turn a centered shot into a miss or a shot through cover.
   */
  function resolveShot(player, look, range) {
    const ray = aimRay(player);
    const seen = firstImpact(ray.origin, look, range, player.id);
    const muzzle = muzzleOf(player);
    const dx = seen.point.x - muzzle.x;
    const dy = seen.point.y - muzzle.y;
    const dz = seen.point.z - muzzle.z;
    const gap = Math.hypot(dx, dy, dz);
    const dir = gap > 1e-4 ? norm(dx, dy, dz) : look;
    if (seen.kind === "player" && seen.player && !segmentBlocked(muzzle, seen.point, arena.obstacles)) {
      return { ...seen, muzzle, dir };
    }
    const confirmed = firstImpact(muzzle, dir, Math.min(gap + 0.4, range), player.id);
    return { ...confirmed, muzzle, dir };
  }

  function kickRecoil(player, weapon) {
    if (!player.isLocal) return;
    const pitch = weapon.recoil || 0.016;
    const yaw = (rng() - 0.5) * (weapon.recoilYaw || pitch * 0.4);
    player.pitch = clamp(player.pitch + pitch, -0.62, 0.86);
    player.yaw = wrapAngle(player.yaw + yaw);
    player.recoilPitch += pitch;
    player.recoilYaw += yaw;
  }

  function recoverRecoil(player, weapon, dt) {
    if (!player.recoilPitch && !player.recoilYaw) return;
    const rate = (weapon.recoilRecover || 10) * dt;
    const dp = clamp(player.recoilPitch, -rate, rate);
    const dy = clamp(player.recoilYaw, -rate, rate);
    player.pitch = clamp(player.pitch - dp, -0.62, 0.86);
    player.yaw = wrapAngle(player.yaw - dy);
    player.recoilPitch -= dp;
    player.recoilYaw -= dy;
  }

  function bounceProjectile(projectile, normal) {
    const dot = projectile.vx * normal.x + projectile.vy * normal.y + projectile.vz * normal.z;
    if (dot >= 0) return;
    projectile.vx = (projectile.vx - 2 * dot * normal.x) * 0.72;
    projectile.vy = (projectile.vy - 2 * dot * normal.y) * 0.72;
    projectile.vz = (projectile.vz - 2 * dot * normal.z) * 0.72;
    projectile.bounces -= 1;
  }

  function moveProjectile(projectile, dt) {
    if (projectile.dead) return;
    projectile.age += dt;
    projectile.life -= dt;
    projectile.vy -= projectile.gravity * dt;
    const steps = 2;
    const step = dt / steps;
    for (let i = 0; i < steps; i += 1) {
      if (projectile.dead) return;
      projectile.x += projectile.vx * step;
      projectile.y += projectile.vy * step;
      projectile.z += projectile.vz * step;

      if (projectile.y <= projectile.radius) {
        if (projectile.bounces > 0) {
          projectile.y = projectile.radius;
          bounceProjectile(projectile, { x: 0, y: 1, z: 0 });
        } else {
          explode(projectile);
          return;
        }
      }

      for (const obstacle of arena.obstacles) {
        if (obstacle.type === "cylinder") {
          const dx = projectile.x - obstacle.x;
          const dz = projectile.z - obstacle.z;
          const dist = Math.hypot(dx, dz);
          const min = obstacle.radius + projectile.radius;
          if (dist < min && projectile.y < obstacle.h + projectile.radius && projectile.y > -0.2) {
            if (projectile.bounces > 0) {
              const nx = dx / (dist || 1);
              const nz = dz / (dist || 1);
              projectile.x = obstacle.x + nx * min;
              projectile.z = obstacle.z + nz * min;
              bounceProjectile(projectile, { x: nx, y: 0, z: nz });
            } else {
              explode(projectile);
              return;
            }
          }
        } else if (
          projectile.y <= obstacle.h + projectile.radius
          && Math.abs(projectile.x - obstacle.x) < obstacle.w / 2 + projectile.radius
          && Math.abs(projectile.z - obstacle.z) < obstacle.d / 2 + projectile.radius
        ) {
          if (projectile.bounces > 0) {
            const px = (obstacle.w / 2 + projectile.radius) - Math.abs(projectile.x - obstacle.x);
            const pz = (obstacle.d / 2 + projectile.radius) - Math.abs(projectile.z - obstacle.z);
            if (px < pz) {
              const sign = Math.sign(projectile.x - obstacle.x) || 1;
              projectile.x = obstacle.x + sign * (obstacle.w / 2 + projectile.radius);
              bounceProjectile(projectile, { x: sign, y: 0, z: 0 });
            } else {
              const sign = Math.sign(projectile.z - obstacle.z) || 1;
              projectile.z = obstacle.z + sign * (obstacle.d / 2 + projectile.radius);
              bounceProjectile(projectile, { x: 0, y: 0, z: sign });
            }
          } else {
            explode(projectile);
            return;
          }
        }
      }

      const radial = Math.hypot(projectile.x, projectile.z);
      if (radial > arena.radius - projectile.radius) {
        if (projectile.bounces > 0) {
          const nx = projectile.x / (radial || 1);
          const nz = projectile.z / (radial || 1);
          const limit = arena.radius - projectile.radius - 0.05;
          projectile.x = nx * limit;
          projectile.z = nz * limit;
          bounceProjectile(projectile, { x: -nx, y: 0, z: -nz });
        } else {
          explode(projectile);
          return;
        }
      }

      if (projectile.age >= projectile.arm) {
        for (const player of state.players) {
          if (!player.alive || player.id === projectile.ownerId) continue;
          const gap = distToCapsule(
            projectile.x,
            projectile.y - (player.y || 0),
            projectile.z,
            player.x,
            player.z,
            PLAYER.radius,
            PLAYER.height,
          );
          if (gap <= PLAYER.radius + projectile.radius) {
            explode(projectile);
            return;
          }
        }
      }

      if (projectile.life <= 0 || projectile.y > 18) {
        explode(projectile);
        return;
      }
    }
  }

  function commandFor(player, input, dt) {
    if (player.isLocal) {
      player.yaw = wrapAngle(player.yaw + input.lookX);
      player.pitch = clamp(player.pitch + input.lookY, -0.62, 0.86);
      return {
        moveX: input.moveX,
        moveZ: input.moveZ,
        shootEdge: input.shootEdge,
        shootHeld: input.shootHeld,
        dashEdge: input.dashEdge,
        reloadEdge: input.reloadEdge,
      };
    }
    const brain = brains.get(player.id);
    if (!brain) {
      return { moveX: 0, moveZ: 0, shootEdge: false, shootHeld: false, dashEdge: false, reloadEdge: false };
    }
    const command = thinkBot(brain, player, state, arena, dt, difficulty, rng);
    applyBotAim(player, command, difficulty, dt);
    return command;
  }

  function updatePlayer(player, input, dt) {
    const weapon = getWeapon(player.weaponId);
    const character = getCharacter(player.characterId);
    player.fireCd = Math.max(0, player.fireCd - dt);
    player.dashCd = Math.max(0, player.dashCd - dt);
    player.invuln = Math.max(0, player.invuln - dt);
    player.bloom = Math.max(0, (player.bloom || 0) - (weapon.bloomRecovery || 0.08) * dt);
    if (player.reloadIn > 0) {
      player.reloadIn -= dt;
      if (player.reloadIn <= 0) {
        player.reloadIn = 0;
        player.ammo = weapon.magazine;
        state.events.push({ type: "reloaded", playerId: player.id, local: player.isLocal });
      }
    }

    if (!player.alive) {
      player.respawnIn -= dt;
      player.vx = 0;
      player.vy = 0;
      player.vz = 0;
      player.y = 0;
      if (player.isLocal) {
        player.yaw = wrapAngle(player.yaw + input.lookX);
        player.pitch = clamp(player.pitch + input.lookY, -0.35, 0.55);
      }
      if (player.respawnIn <= 0 && state.phase === "playing") {
        const spot = farthestSpawn(arena, state.players, player.id);
        const placed = resolveCircle(spot.x, spot.z, PLAYER.radius, arena);
        player.x = placed.x;
        player.z = placed.z;
        player.y = 0;
        player.vy = 0;
        player.grounded = true;
        player.health = player.maxHealth;
        player.alive = true;
        player.invuln = MATCH.spawnInvuln;
        player.ammo = weapon.magazine;
        player.reloadIn = 0;
        player.bloom = 0;
        player.recoilPitch = 0;
        player.recoilYaw = 0;
        player.yaw = yawTowardOrigin(placed.x, placed.z);
        player.pitch = 0;
        state.events.push({ type: "respawn", playerId: player.id, local: player.isLocal });
      }
      return;
    }

    const command = commandFor(player, input, dt);
    recoverRecoil(player, weapon, dt);
    const wish = wishDirection(player.yaw, command.moveX, command.moveZ);
    if (player.dashing <= 0 && command.dashEdge && player.dashCd <= 0) {
      const length = Math.hypot(wish.x, wish.z);
      const basis = flatBasis(player.yaw);
      player.dashX = length > 0.15 ? wish.x / length : basis.forwardX;
      player.dashZ = length > 0.15 ? wish.z / length : basis.forwardZ;
      player.dashing = character.dashTime;
      player.dashCd = character.dashCooldown;
      player.dashMax = character.dashCooldown;
      player.vx = player.dashX * character.dashSpeed;
      player.vz = player.dashZ * character.dashSpeed;
      player.vy = Math.max(player.vy, MOVE.dashHop);
      player.grounded = false;
      player.invuln = Math.max(player.invuln, MATCH.dashInvuln);
      state.events.push({
        type: "dash",
        playerId: player.id,
        x: player.x,
        y: player.y + 0.7,
        z: player.z,
        color: character.colors.body,
        local: player.isLocal,
      });
    }
    stepMotion(player, character, wish, dt);
    return command;
  }

  function separatePlayers() {
    for (let i = 0; i < state.players.length; i += 1) {
      const a = state.players[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < state.players.length; j += 1) {
        const b = state.players[j];
        if (!b.alive) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let dist = Math.hypot(dx, dz);
        const min = PLAYER.radius * 2;
        if (dist >= min) continue;
        if (dist < 1e-5) {
          dx = 1;
          dz = 0;
          dist = 1;
        }
        const push = (min - dist) / dist * 0.5;
        a.x -= dx * push;
        a.z -= dz * push;
        b.x += dx * push;
        b.z += dz * push;
      }
    }
    for (const player of state.players) {
      if (!player.alive) continue;
      const placed = resolveCircle(player.x, player.z, PLAYER.radius, arena);
      player.x = placed.x;
      player.z = placed.z;
    }
  }

  function update(dt, input = EMPTY_INPUT) {
    state.events.length = 0;
    if (state.phase === "ended") return;
    const step = clamp(dt, 0, 0.05);
    if (state.hitstop > 0) {
      state.hitstop = Math.max(0, state.hitstop - step);
      return;
    }
    state.elapsed += step;
    state.tick += 1;

    if (state.phase === "countdown") {
      if (!state.countStarted) {
        state.countStarted = true;
        state.events.push({ type: "countdown", n: Math.ceil(state.countdown) });
      }
      const before = state.countdown;
      state.countdown -= step;
      if (before > 2 && state.countdown <= 2) state.events.push({ type: "countdown", n: 2 });
      if (before > 1 && state.countdown <= 1) state.events.push({ type: "countdown", n: 1 });
      if (state.countdown <= 0) {
        state.countdown = 0;
        state.phase = "playing";
        for (const player of state.players) player.invuln = Math.max(player.invuln, 0.45);
        state.events.push({ type: "go" });
      }
      for (const player of state.players) {
        if (player.isLocal) commandFor(player, input, step);
        player.vx *= 0.4;
        player.vz *= 0.4;
      }
      return;
    }

    state.timeLeft -= step;
    const commands = new Map();
    for (const player of state.players) {
      const command = updatePlayer(player, player.isLocal ? input : EMPTY_INPUT, step);
      if (command) commands.set(player.id, command);
    }
    separatePlayers();
    for (const player of state.players) {
      const command = commands.get(player.id);
      if (!command || !player.alive || state.phase !== "playing") continue;
      const weapon = getWeapon(player.weaponId);
      if (command.reloadEdge) beginReload(player, weapon);
      tryFire(player, command);
    }
    for (const projectile of state.projectiles) moveProjectile(projectile, step);
    state.projectiles = state.projectiles.filter((projectile) => !projectile.dead);
    if (state.phase === "playing" && state.timeLeft <= 0) {
      state.timeLeft = 0;
      endMatch();
    }
  }

  return {
    state,
    arena,
    difficulty,
    update,
    getLocal() {
      return state.players.find((player) => player.isLocal) || null;
    },
  };
}

const MOVE = {
  groundAccel: 120,
  groundFriction: 28,
  airAccel: 36,
  dashHop: 5.4,
  gravity: 34,
};

function stepMotion(player, character, wish, dt) {
  const speed = character.speed;
  if (player.dashing > 0) {
    player.dashing -= dt;
    const tx = player.dashX * character.dashSpeed + wish.x * speed * 0.35;
    const tz = player.dashZ * character.dashSpeed + wish.z * speed * 0.35;
    accelerate(player, tx, tz, MOVE.airAccel, dt);
  } else if (player.grounded) {
    const mag = Math.hypot(wish.x, wish.z);
    if (mag < 0.08) applyFriction(player, MOVE.groundFriction, dt);
    else accelerate(player, wish.x * speed, wish.z * speed, MOVE.groundAccel, dt);
  } else {
    accelerate(player, wish.x * speed, wish.z * speed, MOVE.airAccel, dt);
  }

  player.x += player.vx * dt;
  player.z += player.vz * dt;
  if (!player.grounded || player.vy > 0) {
    player.vy -= MOVE.gravity * dt;
    player.y += player.vy * dt;
    if (player.y <= 0) {
      player.y = 0;
      player.vy = 0;
      player.grounded = true;
    } else {
      player.grounded = false;
    }
  }
}

function accelerate(player, tx, tz, accel, dt) {
  const target = Math.hypot(tx, tz);
  if (target < 1e-4) return;
  const dirX = tx / target;
  const dirZ = tz / target;
  const current = player.vx * dirX + player.vz * dirZ;
  const add = target - current;
  if (add <= 0) return;
  const gain = Math.min(add, accel * dt);
  player.vx += dirX * gain;
  player.vz += dirZ * gain;
}

function applyFriction(player, friction, dt) {
  const speed = Math.hypot(player.vx, player.vz);
  if (speed < 0.08) {
    player.vx = 0;
    player.vz = 0;
    return;
  }
  const rate = speed > 9 ? friction * 1.7 : friction;
  const drop = Math.min(speed, rate * dt);
  const scale = (speed - drop) / speed;
  player.vx *= scale;
  player.vz *= scale;
}
