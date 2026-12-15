/**
 * Three.js view. It reads match state and never decides gameplay.
 * Characters, weapons, the arena, tracers, and particles are all built here.
 */
import * as THREE from "three";
import { getCharacter } from "../data/characters.js";
import { getWeapon } from "../data/weapons.js";
import { cameraPose, clamp, lerp } from "./math.js";

const INK = 0x1b1230;

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0x9ad8ff, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9ad8ff, 30, 78);
  const camera = new THREE.PerspectiveCamera(66, 1, 0.08, 200);

  const gradient = makeGradient();
  const outlineMaterial = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

  scene.add(new THREE.HemisphereLight(0xfff6df, 0x67c98a, 0.95));
  const sun = new THREE.DirectionalLight(0xffffff, 1.45);
  sun.position.set(7, 16, 8);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc7e4ff, 0.35);
  fill.position.set(-8, 6, -4);
  scene.add(fill);

  const arenaGroup = new THREE.Group();
  const actorGroup = new THREE.Group();
  const fxGroup = new THREE.Group();
  scene.add(arenaGroup, actorGroup, fxGroup);

  let arena = null;
  const fighters = new Map();
  const pickupMeshes = new Map();
  const shots = new Map();
  const particles = [];
  const ghosts = [];
  const tracers = [];
  const flashes = [];
  const rings = [];
  const speedLines = [];
  let trauma = 0;
  let shakeScale = 1;
  let fovKick = 0;
  let quality = "high";
  let time = 0;
  let menuAngle = 0.4;

  const toonCache = new Map();
  function toon(color) {
    const key = String(color).toLowerCase();
    if (!toonCache.has(key)) {
      toonCache.set(key, new THREE.MeshToonMaterial({ color, gradientMap: gradient }));
    }
    return toonCache.get(key).clone();
  }

  function outlined(geometry, material, scale = 1.07) {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(geometry, outlineMaterial);
    shell.scale.setScalar(scale);
    const mesh = new THREE.Mesh(geometry, material);
    group.add(shell);
    group.add(mesh);
    group.userData.mesh = mesh;
    return group;
  }

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    if (width < 1 || height < 1) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function clearGroup(group) {
    while (group.children.length) {
      const child = group.children[0];
      group.remove(child);
    }
  }

  function loadArena(next) {
    arena = next;
    clearGroup(arenaGroup);
    fighters.clear();
    shots.clear();
    for (const mesh of pickupMeshes.values()) actorGroup.remove(mesh);
    pickupMeshes.clear();
    clearGroup(actorGroup);
    clearGroup(fxGroup);
    renderer.setClearColor(next.sky || 0x9ad8ff, 1);
    scene.fog.color.set(next.sky || 0x9ad8ff);
    scene.fog.near = next.radius > 22 ? next.radius * 0.95 : 30;
    scene.fog.far = next.radius > 22 ? next.radius * 3.3 : 78;

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(next.radius, 64),
      new THREE.MeshToonMaterial({ map: polka(next.floor, next.floorDot, next.accent), gradientMap: gradient }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    arenaGroup.add(floor);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(next.radius + 0.15, next.radius + 1.1, 2.5, 64, 1, true),
      toon(next.accent || "#FFE14A"),
    );
    rim.position.y = 1.15;
    const rimInk = new THREE.Mesh(
      new THREE.CylinderGeometry(next.radius + 0.45, next.radius + 1.45, 2.55, 64, 1, true),
      outlineMaterial,
    );
    rimInk.position.y = 1.12;
    arenaGroup.add(rimInk, rim);

    for (const obstacle of next.obstacles) {
      arenaGroup.add(buildObstacle(obstacle));
    }
    for (const pad of next.pads || []) arenaGroup.add(buildPad(pad));
    for (const hazard of next.hazards || []) arenaGroup.add(buildHazard(hazard));

    const decor = [
      { x: next.radius + 3.2, z: 4, color: "#FF5D8F", candy: "#FFE14A" },
      { x: -(next.radius + 2.6), z: -5, color: "#4C9BFF", candy: "#FF8FB8" },
      { x: 6, z: next.radius + 3, color: "#3DDC97", candy: "#FFE14A" },
      { x: -7, z: -(next.radius + 2.4), color: "#C77DFF", candy: "#fff" },
    ];
    for (const item of decor) arenaGroup.add(lollipop(item.x, item.z, item.color, item.candy));

    for (let i = 0; i < 5; i += 1) {
      const cloud = new THREE.Mesh(
        new THREE.SphereGeometry(1.4 + (i % 3) * 0.35, 12, 8),
        new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient }),
      );
      cloud.position.set(Math.cos(i) * 16, 9 + (i % 2), Math.sin(i * 1.7) * 16);
      cloud.scale.set(1.8, 0.7, 1);
      arenaGroup.add(cloud);
    }
    resize();
  }

  function buildPad(pad) {
    const group = new THREE.Group();
    const disc = outlined(new THREE.CylinderGeometry(pad.radius || 1.35, (pad.radius || 1.35) * 1.02, 0.18, 20), toon("#FFE14A"), 1.08);
    disc.position.y = 0.1;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 10), toon("#FF5D8F"));
    arrow.position.y = 0.62;
    group.add(disc, arrow);
    group.position.set(pad.x, 0, pad.z);
    return group;
  }

  function buildHazard(hazard) {
    const radius = hazard.radius || 1.6;
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 24),
      new THREE.MeshToonMaterial({ color: hazard.color || "#FF9A4A", gradientMap: gradient }),
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(hazard.x, 0.04, hazard.z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.72, radius * 0.86, 24),
      toon("#fffaf0"),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(hazard.x, 0.05, hazard.z);
    const group = new THREE.Group();
    group.add(puddle, ring);
    return group;
  }

  function buildPickupMesh() {
    const group = new THREE.Group();
    group.add(outlined(new THREE.SphereGeometry(0.34, 14, 12), toon("#3DDC97"), 1.12));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.12), toon("#fffaf0"));
    band.position.y = 0.34;
    group.add(band);
    return group;
  }

  function syncPickups(state, dt) {
    const live = new Set();
    for (const pickup of state.pickups || []) {
      live.add(pickup.id);
      let mesh = pickupMeshes.get(pickup.id);
      if (!mesh) {
        mesh = buildPickupMesh();
        pickupMeshes.set(pickup.id, mesh);
        actorGroup.add(mesh);
      }
      const ready = (pickup.readyAt || 0) <= (state.elapsed || 0);
      mesh.visible = ready;
      mesh.position.set(pickup.x, 0.55 + Math.sin(time * 3 + pickup.x) * 0.08, pickup.z);
      mesh.rotation.y += dt * 1.6;
    }
    for (const [id, mesh] of pickupMeshes) {
      if (live.has(id)) continue;
      actorGroup.remove(mesh);
      pickupMeshes.delete(id);
    }
  }

  function buildObstacle(obstacle) {
    const group = new THREE.Group();
    if (obstacle.type === "cylinder") {
      const geo = new THREE.CylinderGeometry(obstacle.radius, obstacle.radius * 1.04, obstacle.h, 18);
      group.add(outlined(geo, toon(obstacle.color), 1.06));
      group.position.set(obstacle.x, obstacle.h / 2, obstacle.z);
    } else {
      const geo = new THREE.BoxGeometry(obstacle.w, obstacle.h, obstacle.d);
      const body = outlined(geo, toon(obstacle.color), 1.05);
      body.position.y = obstacle.h / 2;
      group.add(body);
      group.position.set(obstacle.x, 0, obstacle.z);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(obstacle.w * 1.02, obstacle.h * 0.16, obstacle.d * 1.02),
        toon("#fffaf0"),
      );
      stripe.position.y = obstacle.h * 0.62;
      group.add(stripe);
    }
    return group;
  }

  function lollipop(x, z, stickColor, candyColor) {
    const group = new THREE.Group();
    const stick = outlined(new THREE.CylinderGeometry(0.12, 0.14, 2.4, 8), toon(stickColor), 1.2);
    stick.position.y = 1.2;
    const candy = outlined(new THREE.SphereGeometry(0.55, 14, 12), toon(candyColor), 1.08);
    candy.position.y = 2.55;
    group.add(stick, candy);
    group.position.set(x, 0, z);
    return group;
  }

  function buildFighter(player) {
    const def = getCharacter(player.characterId);
    const proportions = def.proportions || { width: 1, height: 1 };
    const root = new THREE.Group();
    const bob = new THREE.Group();
    root.add(bob);
    const mats = [];
    const watch = (group) => {
      group.traverse((child) => {
        if (child.userData && child.userData.mesh) mats.push(child.userData.mesh.material);
      });
    };

    const body = outlined(
      new THREE.CapsuleGeometry(0.4 * proportions.width, 0.48 * proportions.height, 4, 12),
      toon(def.colors.body),
    );
    body.position.y = 0.78 * proportions.height;
    watch(body);
    bob.add(body);

    const belly = new THREE.Mesh(
      new THREE.SphereGeometry(0.26 * proportions.width, 12, 10),
      toon(def.colors.belly),
    );
    belly.scale.set(1, 0.82, 0.55);
    belly.position.set(0, 0.7 * proportions.height, 0.26 * proportions.width);
    bob.add(belly);

    const head = outlined(
      new THREE.SphereGeometry(0.36 * proportions.width, 16, 14),
      toon(def.colors.body),
      1.08,
    );
    head.position.y = 1.5 * proportions.height;
    watch(head);
    bob.add(head);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfffdf8 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: INK });
    const pupils = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), eyeMat);
      eye.position.set(side * 0.12 * proportions.width, 1.54 * proportions.height, 0.28 * proportions.width);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), pupilMat);
      pupil.position.set(0, 0, 0.07);
      eye.add(pupil);
      pupils.push(pupil);
      bob.add(eye);
    }

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.028, 6, 10, Math.PI),
      new THREE.MeshBasicMaterial({ color: INK }),
    );
    smile.position.set(0, 1.36 * proportions.height, 0.3 * proportions.width);
    smile.rotation.z = Math.PI;
    smile.rotation.x = 0.2;
    bob.add(smile);

    const cheekMat = toon(def.colors.accent);
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), cheekMat);
      cheek.position.set(side * 0.22 * proportions.width, 1.4 * proportions.height, 0.22 * proportions.width);
      cheek.scale.set(1, 0.7, 0.5);
      bob.add(cheek);
    }

    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(
        new THREE.SphereGeometry(0.16 * proportions.width, 10, 8),
        toon(shade(def.colors.body, 0.72)),
      );
      foot.scale.set(1.1, 0.55, 1.35);
      foot.position.set(side * 0.18 * proportions.width, 0.12, 0.06);
      bob.add(foot);
    }

    addAccessory(bob, def, proportions);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.48 * proportions.width, 16),
      new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    root.add(shadow);

    const hand = new THREE.Group();
    hand.position.set(0.58 * proportions.width, 0.98 * proportions.height, 0.28);
    hand.scale.setScalar(1.7);
    bob.add(hand);

    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(0.78 * proportions.width, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xb8f4ff, transparent: true, opacity: 0.32, depthWrite: false }),
    );
    shield.position.y = 0.95 * proportions.height;
    shield.visible = false;
    bob.add(shield);

    const marker = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.045, 6, 18),
      new THREE.MeshBasicMaterial({ color: def.colors.accent }),
    );
    marker.rotation.x = Math.PI / 2;
    marker.position.y = 0.05;
    marker.visible = player.isLocal;
    root.add(marker);

    root.userData = {
      bob,
      hand,
      pupils,
      mats,
      shadow,
      marker,
      shield,
      handHome: hand.position.clone(),
      weaponId: null,
      flash: 0,
      kick: 0,
      squash: 1,
      trail: 0,
      characterId: def.id,
    };
    return root;
  }

  function addAccessory(bob, def, proportions) {
    if (def.id === "sprout") {
      const leafMat = toon("#1fa866");
      for (const side of [-0.4, 0.45]) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 7), leafMat);
        leaf.position.set(side * 0.16, 1.92 * proportions.height, 0);
        leaf.rotation.z = side;
        bob.add(leaf);
      }
    } else if (def.id === "nova") {
      const star = outlined(new THREE.OctahedronGeometry(0.16, 0), toon("#FFE14A"), 1.12);
      star.position.y = 1.98 * proportions.height;
      bob.add(star);
    } else if (def.id === "puddle") {
      const drip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), toon("#8ec8ff"));
      drip.position.set(0.16, 1.2, 0.22);
      drip.scale.set(0.7, 1.2, 0.7);
      bob.add(drip);
    } else if (def.id === "mochi") {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 6, 10), toon("#FF5D8F"));
      bow.position.set(0, 1.86 * proportions.height, 0);
      bow.rotation.y = Math.PI / 2;
      bob.add(bow);
    }
  }

  function buildWeapon(id) {
    const def = getWeapon(id);
    const group = new THREE.Group();
    const color = def.color;
    const add = (geometry, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
      const piece = outlined(geometry, mat, 1.08);
      piece.position.set(x, y, z);
      piece.scale.set(sx, sy, sz);
      group.add(piece);
      return piece;
    };
    const aimBarrel = (piece) => {
      piece.rotation.x = Math.PI / 2;
      return piece;
    };
    const model = def.model || "pistol";
    if (model === "cannon" || model === "charge") {
      add(new THREE.BoxGeometry(0.18, 0.16, 0.72), toon(color), 0, 0, 0.16);
      add(new THREE.BoxGeometry(0.28, 0.12, 0.18), toon("#fffaf0"), 0, 0.02, 0.5);
    } else if (model === "lobber" || model === "mortar" || model === "grenade") {
      aimBarrel(add(new THREE.CylinderGeometry(0.09, 0.11, 0.48, 8), toon("#1b1230"), 0, 0, 0.12));
      add(new THREE.SphereGeometry(model === "grenade" ? 0.16 : 0.2, 12, 10), toon(color), 0, 0.16, -0.05);
    } else if (model === "repeater" || model === "smg" || model === "burst") {
      add(new THREE.BoxGeometry(0.12, 0.14, model === "smg" ? 0.48 : 0.62), toon(color), 0, 0, 0.12);
      add(new THREE.BoxGeometry(0.08, 0.08, 0.34), toon("#fffaf0"), 0.1, 0.08, 0.2);
    } else if (model === "sniper") {
      add(new THREE.BoxGeometry(0.08, 0.08, 0.92), toon(color), 0, 0.04, 0.28);
      add(new THREE.BoxGeometry(0.1, 0.12, 0.22), toon("#1b1230"), 0, -0.02, -0.05);
    } else if (model === "rocket") {
      aimBarrel(add(new THREE.CylinderGeometry(0.08, 0.12, 0.58, 8), toon(color), 0, 0, 0.12));
      aimBarrel(add(new THREE.ConeGeometry(0.16, 0.24, 8), toon("#FFE14A"), 0, 0, 0.48));
    } else if (model === "disc") {
      const disc = add(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12), toon(color), 0, 0, 0.2);
      disc.rotation.x = Math.PI / 2;
    } else if (model === "fan") {
      add(new THREE.BoxGeometry(0.34, 0.08, 0.16), toon(color), 0, 0, 0.22);
      add(new THREE.BoxGeometry(0.1, 0.14, 0.28), toon("#1b1230"), 0, 0, 0.02);
    } else {
      add(new THREE.BoxGeometry(0.12, 0.16, 0.42), toon(color), 0, 0, 0.08);
      add(new THREE.BoxGeometry(0.07, 0.07, 0.28), toon("#1b1230"), 0, 0.08, 0.28);
    }
    return group;
  }

  function ensureFighter(player) {
    let view = fighters.get(player.id);
    if (view && view.userData.characterId !== player.characterId) {
      actorGroup.remove(view);
      fighters.delete(player.id);
      view = null;
    }
    if (!view) {
      view = buildFighter(player);
      fighters.set(player.id, view);
      actorGroup.add(view);
    }
    if (view.userData.weaponId !== player.weaponId) {
      const { hand } = view.userData;
      while (hand.children.length) hand.remove(hand.children[0]);
      hand.add(buildWeapon(player.weaponId));
      view.userData.weaponId = player.weaponId;
    }
    return view;
  }

  function syncMatch(state, dt, settings = {}) {
    if (!arena) return;
    time += dt;
    shakeScale = settings.shake === undefined ? 1 : settings.shake;
    const seen = new Set();
    syncPickups(state, dt);
    for (const player of state.players) {
      seen.add(player.id);
      const view = ensureFighter(player);
      const data = view.userData;
      view.position.set(player.x, player.y || 0, player.z);
      view.rotation.y = player.yaw + Math.PI;
      const moving = Math.hypot(player.vx, player.vz);
      const bob = Math.sin(time * 11 + player.x * 2) * 0.055 * clamp(moving / 7, 0, 1);
      data.bob.position.y = bob;
      const stretching = player.dashing > 0 ? 1.28 : 1;
      data.squash = lerp(data.squash, 1, 1 - Math.pow(0.02, dt || 0.016));
      const squash = data.squash;
      data.bob.scale.set((stretching > 1 ? 0.82 : 1) / squash, stretching * squash, 1);
      data.kick = Math.max(0, data.kick - dt * 9);
      data.hand.position.z = data.handHome.z - data.kick * 0.28;
      data.hand.rotation.x = -player.pitch - data.kick * 0.4;
      data.shadow.position.y = 0.03 - (player.y || 0);
      for (const pupil of data.pupils) pupil.position.y = player.pitch * 0.04;
      const shielded = player.alive && player.invuln > 0 && player.dashing <= 0;
      const blink = player.alive && (!shielded || Math.sin(time * 22) > 0);
      view.visible = blink;
      data.shield.visible = shielded && blink;
      if (data.shield.visible) {
        const pulse = 1 + Math.sin(time * 16) * 0.06;
        data.shield.scale.setScalar(pulse);
      }
      data.marker.visible = player.isLocal && player.alive;
      data.flash = Math.max(0, data.flash - dt * 3.2);
      for (const material of data.mats) {
        if (!material.emissive) continue;
        material.emissive.set("#ffffff");
        material.emissiveIntensity = data.flash > 0 ? data.flash : 0;
      }
      if (player.alive && player.dashing > 0) {
        data.trail -= dt;
        const gap = quality === "low" ? 0.07 : 0.028;
        if (data.trail <= 0) {
          data.trail = gap;
          spawnGhost(player.x, (player.y || 0) + 0.85, player.z, getCharacter(player.characterId).colors.body, player.vx, player.vz);
          if (player.isLocal) spawnSpeedLines(player);
        }
      }
    }
    for (const [id, view] of fighters) {
      if (!seen.has(id)) {
        actorGroup.remove(view);
        fighters.delete(id);
      }
    }

    const liveShots = new Set();
    for (const projectile of state.projectiles) {
      liveShots.add(projectile.id);
      let mesh = shots.get(projectile.id);
      if (!mesh) {
        const style = projectile.style || "blob";
        let geo;
        if (style === "rocket") geo = new THREE.ConeGeometry(0.18, 0.42, 8);
        else if (style === "disc") geo = new THREE.CylinderGeometry(projectile.radius || 0.3, projectile.radius || 0.3, 0.08, 12);
        else if (style === "bolt") geo = new THREE.BoxGeometry(0.12, 0.12, 0.42);
        else geo = new THREE.SphereGeometry(projectile.radius || 0.26, 12, 10);
        mesh = outlined(geo, toon(projectile.color || "#fff"), 1.12);
        mesh.userData.style = style;
        if (style === "rocket") mesh.rotation.x = Math.PI / 2;
        shots.set(projectile.id, mesh);
        actorGroup.add(mesh);
      }
      mesh.position.set(projectile.x, projectile.y, projectile.z);
      const style = mesh.userData.style;
      if (style === "rocket" || style === "bolt") {
        mesh.lookAt(projectile.x + projectile.vx, projectile.y + projectile.vy, projectile.z + projectile.vz);
      } else if (style === "disc") {
        mesh.rotation.x = Math.PI / 2;
        mesh.rotation.y += dt * 14;
      } else {
        mesh.rotation.x += dt * 6;
        mesh.rotation.y += dt * 4;
      }
    }
    for (const [id, mesh] of shots) {
      if (!liveShots.has(id)) {
        actorGroup.remove(mesh);
        shots.delete(id);
      }
    }

    for (const event of state.events) {
      if (event.type === "hit") {
        const view = fighters.get(event.targetId);
        if (view) view.userData.flash = 1;
        if (view) view.userData.squash = 0.68;
        burst(event.x, event.y, event.z, event.headshot ? "#FFE14A" : "#ffffff", event.headshot ? 14 : 9, 5.2, 0.09, 0.38);
        spawnRing(event.x, event.y, event.z, event.headshot ? "#FFE14A" : "#ffffff");
      } else if (event.type === "spark") {
        paintSpark(event);
      } else if (event.type === "explode") {
        burst(event.x, event.y, event.z, event.color || "#C77DFF", 22, 7.5, 0.14, 0.55);
        burst(event.x, event.y + 0.2, event.z, "#FFE14A", 12, 5.5, 0.1, 0.42);
        spawnRing(event.x, event.y, event.z, event.color || "#C77DFF");
      } else if (event.type === "tracer") {
        spawnTracer(event);
      } else if (event.type === "dash") {
        spawnGhost(event.x, event.y, event.z, event.color, 0, 0);
        burst(event.x, 0.4, event.z, event.color, 10, 4, 0.08, 0.32);
        if (event.local) fovKick = Math.max(fovKick, 16);
      } else if (event.type === "fire") {
        const view = fighters.get(event.playerId);
        if (view) {
          view.userData.flash = Math.max(view.userData.flash, 0.55);
          view.userData.kick = 1;
          view.userData.hand.position.z = view.userData.handHome.z - 0.28;
          const world = new THREE.Vector3();
          view.userData.hand.getWorldPosition(world);
          spawnFlash(world.x, world.y, world.z, event.color || "#fff6c2");
        }
      } else if (event.type === "kill") {
        const view = fighters.get(event.victimId);
        if (view) {
          burst(view.position.x, 1.1, view.position.z, "#FFE14A", 18, 6.5, 0.12, 0.5);
          burst(view.position.x, 1.3, view.position.z, "#FF5D8F", 8, 4, 0.1, 0.4);
        }
      }
    }

    stepFx(dt);
    placeCamera(state, dt);
  }

  function placeCamera(state, dt) {
    const local = state.players.find((player) => player.isLocal);
    if (!local) return;
    const dead = !local.alive;
    const pose = cameraPose(local, arena, dead ? { dist: 7.6, height: 3.7 } : {});
    const mag = trauma * trauma * shakeScale;
    trauma = Math.max(0, trauma - dt * 1.7);
    const ox = (Math.random() - 0.5) * 0.55 * mag;
    const oy = (Math.random() - 0.5) * 0.4 * mag;
    const oz = (Math.random() - 0.5) * 0.55 * mag;
    camera.position.set(pose.x + ox, pose.y + oy, pose.z + oz);
    camera.lookAt(pose.x + pose.dir.x * 10, pose.y + pose.dir.y * 10, pose.z + pose.dir.z * 10);
    if (dead) fovKick = lerp(fovKick, 0, 1 - Math.exp(-dt * 6));
    else if (local.dashing > 0) fovKick = lerp(Math.max(fovKick, 15), 10, 1 - Math.exp(-dt * 14));
    else fovKick = lerp(fovKick, 0, 1 - Math.exp(-dt * 8));
    const nextFov = 66 + fovKick;
    if (Math.abs(camera.fov - nextFov) > 0.02) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }

  function renderMenu(dt) {
    time += dt;
    menuAngle += dt * 0.18;
    if (!arena) return;
    const radius = Math.max(12, arena.radius * 0.85);
    camera.position.set(Math.sin(menuAngle) * radius, 8.5, Math.cos(menuAngle) * radius);
    camera.lookAt(0, 1.1, 0);
    if (Math.abs(camera.fov - 66) > 0.1) {
      camera.fov = 66;
      camera.updateProjectionMatrix();
    }
    stepFx(dt);
  }

  function render() {
    renderer.render(scene, camera);
  }

  function project(x, y, z) {
    const vector = new THREE.Vector3(x, y, z);
    vector.project(camera);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    return {
      x: (vector.x * 0.5 + 0.5) * width,
      y: (-vector.y * 0.5 + 0.5) * height,
      visible: vector.z < 1 && vector.z > -1,
    };
  }

  function fxCount(count) {
    const scale = quality === "low" ? 0.4 : quality === "medium" ? 0.7 : 1;
    return Math.max(1, Math.round(count * scale));
  }

  function paintSpark(event) {
    const fx = event.fx || "spark";
    if (fx === "confetti") {
      burst(event.x, event.y, event.z, event.color || "#FF5D8F", 12, 4.4, 0.08, 0.4);
      burst(event.x, event.y, event.z, "#FFE14A", 8, 3.2, 0.06, 0.34);
    } else if (fx === "goo") {
      burst(event.x, event.y, event.z, event.color || "#3DDC97", 8, 2.6, 0.12, 0.46);
    } else if (fx === "zap") {
      burst(event.x, event.y, event.z, "#E7F8FF", 7, 6.2, 0.05, 0.22);
    } else if (fx === "star") {
      burst(event.x, event.y, event.z, "#FFE14A", 10, 5, 0.07, 0.34);
    } else if (fx === "boom") {
      burst(event.x, event.y, event.z, event.color || "#C77DFF", 14, 5.5, 0.1, 0.4);
    } else {
      burst(event.x, event.y, event.z, event.color || "#FFE14A", event.hit ? 10 : 7, 3.6, 0.07, 0.32);
    }
    spawnRing(event.x, event.y, event.z, event.hit ? "#fff6c8" : event.color || "#ffe1a8");
  }

  function burst(x, y, z, color, count, speed, size, life) {
    const total = fxCount(count);
    for (let i = 0; i < total; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(size, size, size),
        new THREE.MeshBasicMaterial({ color }),
      );
      mesh.position.set(x, y, z);
      fxGroup.add(mesh);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize();
      particles.push({
        mesh,
        life,
        max: life,
        vx: dir.x * speed,
        vy: dir.y * speed + 1,
        vz: dir.z * speed,
      });
    }
  }

  function spawnGhost(x, y, z, color, vx = 0, vz = 0) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 10, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    mesh.position.set(x, y, z);
    const stretch = 1 + Math.min(0.8, Math.hypot(vx, vz) / 24);
    mesh.scale.set(0.72, 0.9, stretch);
    if (Math.hypot(vx, vz) > 0.2) mesh.lookAt(x + vx, y, z + vz);
    fxGroup.add(mesh);
    ghosts.push({ mesh, life: 0.38, max: 0.38 });
  }

  function spawnFlash(x, y, z, color) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 6),
      new THREE.MeshBasicMaterial({ color: color || "#fff6c2" }),
    );
    mesh.position.set(x, y, z);
    fxGroup.add(mesh);
    flashes.push({ mesh, life: 0.06, max: 0.06 });
  }

  function spawnRing(x, y, z, color) {
    if (quality === "low") return;
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.04, 6, 14),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(camera.position);
    fxGroup.add(mesh);
    rings.push({ mesh, life: 0.24, max: 0.24 });
  }

  function spawnSpeedLines(player) {
    if (quality === "low") return;
    const count = quality === "medium" ? 1 : 2;
    if (speedLines.length > 28) return;
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.045, 0.045, 1.5),
        new THREE.MeshBasicMaterial({ color: 0xfff6e4, transparent: true, opacity: 0.85, depthWrite: false }),
      );
      const side = (Math.random() - 0.5) * 2.6;
      const up = 0.45 + Math.random() * 1.8;
      mesh.position.set(
        player.x - player.dashX * (0.4 + Math.random()) + player.dashZ * side,
        (player.y || 0) + up,
        player.z - player.dashZ * (0.4 + Math.random()) - player.dashX * side,
      );
      mesh.lookAt(mesh.position.x + player.dashX, mesh.position.y, mesh.position.z + player.dashZ);
      fxGroup.add(mesh);
      speedLines.push({
        mesh,
        life: 0.16,
        max: 0.16,
        vx: player.dashX * 10,
        vz: player.dashZ * 10,
      });
    }
  }

  function spawnTracer(event) {
    const dx = event.x2 - event.x1;
    const dy = event.y2 - event.y1;
    const dz = event.z2 - event.z1;
    const length = Math.hypot(dx, dy, dz);
    if (length < 0.05) return;
    const midX = (event.x1 + event.x2) / 2;
    const midY = (event.y1 + event.y2) / 2;
    const midZ = (event.z1 + event.z2) / 2;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 1),
      new THREE.MeshBasicMaterial({ color: event.color || "#fff", transparent: true, opacity: 0.9 }),
    );
    mesh.scale.set(1, 1, length);
    mesh.position.set(midX, midY, midZ);
    mesh.lookAt(event.x2, event.y2, event.z2);
    fxGroup.add(mesh);
    tracers.push({ mesh, life: 0.12 });
    if (quality === "high") {
      const core = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.035, 1),
        new THREE.MeshBasicMaterial({ color: "#ffffff" }),
      );
      core.scale.set(1, 1, length);
      core.position.copy(mesh.position);
      core.quaternion.copy(mesh.quaternion);
      fxGroup.add(core);
      tracers.push({ mesh: core, life: 0.08 });
    }
  }

  function stepFx(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const particle = particles[i];
      particle.life -= dt;
      particle.vy -= 9 * dt;
      particle.mesh.position.x += particle.vx * dt;
      particle.mesh.position.y += particle.vy * dt;
      particle.mesh.position.z += particle.vz * dt;
      const scale = Math.max(0.05, particle.life / particle.max);
      particle.mesh.scale.setScalar(scale);
      if (particle.life <= 0) {
        fxGroup.remove(particle.mesh);
        particles.splice(i, 1);
      }
    }
    for (let i = ghosts.length - 1; i >= 0; i -= 1) {
      const ghost = ghosts[i];
      ghost.life -= dt;
      ghost.mesh.material.opacity = Math.max(0, ghost.life / ghost.max) * 0.5;
      ghost.mesh.scale.setScalar(0.8 + (1 - ghost.life / ghost.max) * 0.6);
      if (ghost.life <= 0) {
        fxGroup.remove(ghost.mesh);
        ghosts.splice(i, 1);
      }
    }
    for (let i = tracers.length - 1; i >= 0; i -= 1) {
      const tracer = tracers[i];
      tracer.life -= dt;
      if (tracer.life <= 0) {
        fxGroup.remove(tracer.mesh);
        tracers.splice(i, 1);
      }
    }
    for (let i = flashes.length - 1; i >= 0; i -= 1) {
      const flash = flashes[i];
      flash.life -= dt;
      const scale = Math.max(0.2, (flash.life / flash.max) * 1.6);
      flash.mesh.scale.setScalar(scale);
      if (flash.life <= 0) {
        fxGroup.remove(flash.mesh);
        flashes.splice(i, 1);
      }
    }
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const ring = rings[i];
      ring.life -= dt;
      const grow = 1 + (1 - ring.life / ring.max) * 2.4;
      ring.mesh.scale.setScalar(grow);
      ring.mesh.material.opacity = Math.max(0, ring.life / ring.max);
      if (ring.life <= 0) {
        fxGroup.remove(ring.mesh);
        rings.splice(i, 1);
      }
    }
    for (let i = speedLines.length - 1; i >= 0; i -= 1) {
      const line = speedLines[i];
      line.life -= dt;
      line.mesh.position.x += line.vx * dt;
      line.mesh.position.z += line.vz * dt;
      line.mesh.material.opacity = Math.max(0, line.life / line.max) * 0.85;
      if (line.life <= 0) {
        fxGroup.remove(line.mesh);
        speedLines.splice(i, 1);
      }
    }
  }

  function addTrauma(amount) {
    trauma = clamp(trauma + amount, 0, 1);
  }

  function clearFxList(list) {
    for (const item of list) fxGroup.remove(item.mesh);
    list.length = 0;
  }

  function clearActors() {
    for (const view of fighters.values()) actorGroup.remove(view);
    fighters.clear();
    for (const mesh of shots.values()) actorGroup.remove(mesh);
    shots.clear();
    clearFxList(particles);
    clearFxList(ghosts);
    clearFxList(tracers);
    clearFxList(flashes);
    clearFxList(rings);
    clearFxList(speedLines);
    trauma = 0;
    fovKick = 0;
  }

  resize();

  return {
    loadArena,
    resize,
    syncMatch,
    renderMenu,
    render,
    project,
    addTrauma,
    clearActors,
    setShake(value) {
      shakeScale = value;
    },
    setQuality(next) {
      quality = next === "low" || next === "medium" ? next : "high";
      const cap = quality === "low" ? 1 : quality === "medium" ? 1.25 : 1.75;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
      resize();
    },
  };
}

function makeGradient() {
  const data = new Uint8Array([78, 150, 210, 255]);
  const texture = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function polka(floor, dot, accent) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = floor || "#6EF0A4";
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = dot || "#57D98E";
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      if ((x + y) % 2 === 0) continue;
      ctx.beginPath();
      ctx.arc(32 + x * 64, 32 + y * 64, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = accent || "#FFE14A";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(256, 256, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#1b1230";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(256, 256, 92, 0, Math.PI * 2);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function shade(hex, amount) {
  const color = new THREE.Color(hex);
  color.multiplyScalar(amount);
  return `#${color.getHexString()}`;
}
