/**
 * Serializable match shapes.
 * snapshotMatch() is what a future server would send. Frame events
 * (muzzle flashes, hit markers) stay local and are stripped here.
 */

export function snapshotPlayer(player) {
  return {
    id: player.id,
    name: player.name,
    isBot: player.isBot,
    isLocal: !!player.isLocal,
    characterId: player.characterId,
    weaponId: player.weaponId,
    x: player.x,
    y: player.y,
    z: player.z,
    yaw: player.yaw,
    pitch: player.pitch,
    vx: player.vx,
    vy: player.vy || 0,
    vz: player.vz,
    health: player.health,
    maxHealth: player.maxHealth,
    alive: player.alive,
    dashing: player.dashing,
    kills: player.kills,
    streak: player.streak || 0,
    deaths: player.deaths,
    damage: player.damage,
    ammo: player.ammo,
  };
}

export function snapshotMatch(state) {
  return {
    phase: state.phase,
    timeLeft: state.timeLeft,
    killLimit: state.killLimit,
    arenaId: state.arenaId,
    tick: state.tick,
    winnerId: state.winnerId,
    players: state.players.map(snapshotPlayer),
    projectiles: state.projectiles.map((projectile) => ({
      id: projectile.id,
      weaponId: projectile.weaponId,
      ownerId: projectile.ownerId,
      x: projectile.x,
      y: projectile.y,
      z: projectile.z,
      vx: projectile.vx,
      vy: projectile.vy,
      vz: projectile.vz,
    })),
  };
}
