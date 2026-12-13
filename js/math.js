/** Pure math for the simulation. No rendering and no DOM. */

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapAngle(angle) {
  const tau = Math.PI * 2;
  let a = angle % tau;
  if (a <= -Math.PI) a += tau;
  else if (a > Math.PI) a -= tau;
  return a;
}

export function angleDelta(from, to) {
  return wrapAngle(to - from);
}

export function approach(current, target, maxDelta) {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
}

export function turnToward(current, target, maxDelta) {
  const delta = angleDelta(current, target);
  if (Math.abs(delta) <= maxDelta) return wrapAngle(target);
  return wrapAngle(current + Math.sign(delta) * maxDelta);
}

export function norm(x, y, z) {
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

/** Yaw 0 looks down -Z. Positive yaw turns right. Positive pitch looks up. */
export function aimVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

export function flatBasis(yaw) {
  return {
    forwardX: -Math.sin(yaw),
    forwardZ: -Math.cos(yaw),
    rightX: Math.cos(yaw),
    rightZ: -Math.sin(yaw),
  };
}

/** moveX: strafe right. moveZ: forward. Diagonal input is normalized. */
export function wishDirection(yaw, moveX, moveZ) {
  const mag = Math.hypot(moveX, moveZ);
  let x = moveX;
  let z = moveZ;
  if (mag > 1) {
    x /= mag;
    z /= mag;
  }
  const basis = flatBasis(yaw);
  return {
    x: basis.forwardX * z + basis.rightX * x,
    z: basis.forwardZ * z + basis.rightZ * x,
  };
}

/**
 * Over-the-shoulder camera. `dir` is the crosshair ray: from the camera
 * through a point ahead of the fighter, so pitch 0 lands near chest height.
 */
export function cameraPose(player, arena, options = {}) {
  const dist = options.dist ?? 5.45;
  const height = options.height ?? 2.12;
  const shoulder = options.shoulder ?? 0.78;
  const lookAhead = 12;
  const lookHeight = 1.3;
  const basis = flatBasis(player.yaw);
  const pitch = player.pitch;
  const flatLook = lookAhead * Math.cos(pitch);
  const look = {
    x: player.x + basis.forwardX * flatLook,
    y: player.y + lookHeight + Math.sin(pitch) * lookAhead,
    z: player.z + basis.forwardZ * flatLook,
  };
  const anchor = {
    x: player.x + basis.rightX * 0.28,
    y: player.y + 1.4,
    z: player.z + basis.rightZ * 0.28,
  };
  let x = player.x - basis.forwardX * dist + basis.rightX * shoulder;
  let y = player.y + height + pitch * 0.12;
  let z = player.z - basis.forwardZ * dist + basis.rightZ * shoulder;

  const dx = x - anchor.x;
  const dy = y - anchor.y;
  const dz = z - anchor.z;
  const length = Math.hypot(dx, dy, dz) || 1;
  const direction = { x: dx / length, y: dy / length, z: dz / length };
  const hit = rayObstacles(anchor, direction, arena.obstacles, length);
  if (hit && hit.t < length - 0.25) {
    const t = Math.max(0.45, hit.t - 0.32);
    x = anchor.x + direction.x * t;
    y = anchor.y + direction.y * t;
    z = anchor.z + direction.z * t;
  }

  const radial = Math.hypot(x, z);
  const limit = arena.radius - 0.35;
  if (radial > limit) {
    const scale = limit / radial;
    x *= scale;
    z *= scale;
  }

  const dir = norm(look.x - x, look.y - y, look.z - z);
  return { x, y, z, dir, look };
}

export function deviate(direction, spread, rng) {
  if (spread <= 0) return direction;
  const angle = rng() * Math.PI * 2;
  const radius = Math.sqrt(rng()) * spread;
  const helper = Math.abs(direction.y) < 0.92 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  let rx = direction.y * helper.z - direction.z * helper.y;
  let ry = direction.z * helper.x - direction.x * helper.z;
  let rz = direction.x * helper.y - direction.y * helper.x;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  const ux = direction.y * rz - direction.z * ry;
  const uy = direction.z * rx - direction.x * rz;
  const uz = direction.x * ry - direction.y * rx;
  const ca = Math.cos(angle) * radius;
  const sa = Math.sin(angle) * radius;
  return norm(
    direction.x + rx * ca + ux * sa,
    direction.y + ry * ca + uy * sa,
    direction.z + rz * ca + uz * sa,
  );
}

/** Ray against a Y-upright capsule standing on y = 0. */
export function rayCapsule(origin, dir, cx, cz, radius, height) {
  const yBottom = radius;
  const yTop = Math.max(radius, height - radius);
  let best = null;

  const consider = (t, head) => {
    if (t === null || t < 0 || Number.isNaN(t)) return;
    if (best && t >= best.t) return;
    best = {
      t,
      head: !!head,
      x: origin.x + dir.x * t,
      y: origin.y + dir.y * t,
      z: origin.z + dir.z * t,
    };
  };

  const ox = origin.x - cx;
  const oz = origin.z - cz;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a > 1e-8) {
    const b = 2 * (ox * dir.x + oz * dir.z);
    const c = ox * ox + oz * oz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      for (const t of [(-b - s) / (2 * a), (-b + s) / (2 * a)]) {
        const y = origin.y + dir.y * t;
        if (y >= yBottom - 0.001 && y <= yTop + 0.001) consider(t, y >= height * 0.72);
      }
    }
  }

  const sphere = (cy, head) => {
    const ocx = origin.x - cx;
    const ocy = origin.y - cy;
    const ocz = origin.z - cz;
    const b = 2 * (ocx * dir.x + ocy * dir.y + ocz * dir.z);
    const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
    const disc = b * b - 4 * c;
    if (disc < 0) return;
    const s = Math.sqrt(disc);
    consider((-b - s) / 2, head);
  };

  sphere(yBottom, false);
  sphere(yTop, true);
  return best;
}

export function distToCapsule(px, py, pz, cx, cz, radius, height) {
  const y0 = radius;
  const y1 = Math.max(radius, height - radius);
  const y = clamp(py, y0, y1);
  return Math.hypot(px - cx, py - y, pz - cz);
}

export function rayAABB(origin, dir, box) {
  const bounds = [
    [origin.x, dir.x, box.x - box.w / 2, box.x + box.w / 2],
    [origin.y, dir.y, 0, box.h],
    [origin.z, dir.z, box.z - box.d / 2, box.z + box.d / 2],
  ];
  let tmin = 0;
  let tmax = Infinity;
  for (const [o, d, min, max] of bounds) {
    if (Math.abs(d) < 1e-8) {
      if (o < min || o > max) return null;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    if (t1 > t2) {
      const swap = t1;
      t1 = t2;
      t2 = swap;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmax < tmin) return null;
  }
  const t = tmin >= 0 ? tmin : tmax;
  return t >= 0 ? t : null;
}

export function rayCylinder(origin, dir, cyl) {
  const ox = origin.x - cyl.x;
  const oz = origin.z - cyl.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  const radius = cyl.radius;
  if (a < 1e-8) return null;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc >= 0) {
    const s = Math.sqrt(disc);
    for (const t of [(-b - s) / (2 * a), (-b + s) / (2 * a)]) {
      if (t < 0) continue;
      const y = origin.y + dir.y * t;
      if (y >= 0 && y <= cyl.h) return t;
    }
  }
  if (Math.abs(dir.y) > 1e-8) {
    const t = (cyl.h - origin.y) / dir.y;
    if (t >= 0) {
      const x = origin.x + dir.x * t - cyl.x;
      const z = origin.z + dir.z * t - cyl.z;
      if (x * x + z * z <= radius * radius) return t;
    }
  }
  return null;
}

export function rayObstacles(origin, dir, obstacles, maxDist = Infinity) {
  let best = null;
  for (const obstacle of obstacles) {
    const t = obstacle.type === "cylinder"
      ? rayCylinder(origin, dir, obstacle)
      : rayAABB(origin, dir, obstacle);
    if (t === null || t > maxDist) continue;
    if (!best || t < best.t) best = { t, obstacle };
  }
  return best;
}

/** Vertical cylinder wall, used for the arena boundary. Returns the exit t. */
export function rayCircleWall(origin, dir, radius, height, maxDist) {
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-8) return null;
  const b = 2 * (origin.x * dir.x + origin.z * dir.z);
  const c = origin.x * origin.x + origin.z * origin.z - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b + Math.sqrt(disc)) / (2 * a);
  if (t < 0 || t > maxDist) return null;
  const y = origin.y + dir.y * t;
  if (y < 0 || y > height) return null;
  return t;
}

export function rayGround(origin, dir, maxDist) {
  if (dir.y >= -1e-5) return null;
  const t = -origin.y / dir.y;
  if (t < 0 || t > maxDist) return null;
  return t;
}

export function segmentBlocked(a, b, obstacles) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dy, dz);
  if (length < 1e-4) return false;
  const dir = { x: dx / length, y: dy / length, z: dz / length };
  const hit = rayObstacles(a, dir, obstacles, length);
  return !!(hit && hit.t < length - 0.12);
}

/** Push a circle out of cover and back inside the arena. */
export function resolveCircle(x, z, radius, arena) {
  for (let pass = 0; pass < 2; pass += 1) {
    for (const obstacle of arena.obstacles) {
      if (obstacle.type === "cylinder") {
        let dx = x - obstacle.x;
        let dz = z - obstacle.z;
        let dist = Math.hypot(dx, dz);
        const min = obstacle.radius + radius;
        if (dist < min) {
          if (dist < 1e-6) {
            dx = 1;
            dz = 0;
            dist = 1;
          }
          const push = (min - dist) / dist;
          x += dx * push;
          z += dz * push;
        }
      } else {
        const minX = obstacle.x - obstacle.w / 2 - radius;
        const maxX = obstacle.x + obstacle.w / 2 + radius;
        const minZ = obstacle.z - obstacle.d / 2 - radius;
        const maxZ = obstacle.z + obstacle.d / 2 + radius;
        if (x > minX && x < maxX && z > minZ && z < maxZ) {
          const left = x - minX;
          const right = maxX - x;
          const top = z - minZ;
          const bottom = maxZ - z;
          const min = Math.min(left, right, top, bottom);
          if (min === left) x = minX;
          else if (min === right) x = maxX;
          else if (min === top) z = minZ;
          else z = maxZ;
        }
      }
    }
  }
  const max = arena.radius - radius;
  const dist = Math.hypot(x, z);
  if (dist > max) {
    const scale = max / (dist || 1);
    x *= scale;
    z *= scale;
  }
  return { x, z };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
