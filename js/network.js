/**
 * Networking boundary.
 *
 * Game code talks to this surface and nothing lower:
 *   createRoom, joinByCode, listPublicRooms, leaveRoom,
 *   setReady, startMatch, sendPlayerState, on / off
 *
 * Events:
 *   "room"        current room snapshot, or null after leaving
 *   "rooms"       public room summaries
 *   "matchStart"  { room } when the lobby releases everyone into a match
 *
 * A later WebSocket adapter should extend NetworkClient and emit the same
 * events. Match state itself is plain JSON from js/state.js (snapshotMatch),
 * which sendPlayerState already accepts.
 *
 * MockNetwork keeps every room in memory and invents players so the lobby
 * can be clicked through with no server.
 */
import { BOT_NAMES, MODES } from "../data/match.js";

export class NetworkClient {
  createRoom() { throw new Error("NetworkClient.createRoom is not implemented"); }
  joinByCode() { throw new Error("NetworkClient.joinByCode is not implemented"); }
  listPublicRooms() { throw new Error("NetworkClient.listPublicRooms is not implemented"); }
  leaveRoom() { throw new Error("NetworkClient.leaveRoom is not implemented"); }
  setReady() { throw new Error("NetworkClient.setReady is not implemented"); }
  startMatch() { throw new Error("NetworkClient.startMatch is not implemented"); }
  sendPlayerState() { throw new Error("NetworkClient.sendPlayerState is not implemented"); }
  on() { throw new Error("NetworkClient.on is not implemented"); }
  off() { throw new Error("NetworkClient.off is not implemented"); }
  dispose() {}
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_TITLES = [
  "Candy Clash",
  "Noodle Night",
  "Bounce House",
  "Sprinkle Cup",
  "Waffle War",
  "Gumdrop Pit",
  "Marble Mixer",
  "Taffy Trouble",
];
const MODE_LABELS = Object.values(MODES).map((mode) => mode.label);

function makeCode(rng) {
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return code;
}

function cloneRoom(room) {
  if (!room) return null;
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    isPublic: room.isPublic,
    maxPlayers: room.maxPlayers,
    status: room.status,
    mode: room.mode || MODE_LABELS[0],
    hostId: room.hostId,
    players: room.players.map((player) => ({ ...player })),
  };
}

function summarize(room) {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    players: room.players.length,
    maxPlayers: room.maxPlayers,
    status: room.status,
    mode: room.mode || MODE_LABELS[0],
  };
}

export class MockNetwork extends NetworkClient {
  /**
   * @param {{ localPlayer?: { id: string, name: string }, rng?: () => number, autoTick?: boolean }} [options]
   */
  constructor(options = {}) {
    super();
    this.rng = options.rng || Math.random;
    this.listeners = new Map();
    this.rooms = new Map();
    this.publicRooms = [];
    this.room = null;
    this.playerStates = new Map();
    this.elapsed = 0;
    this.nextShift = 8;
    this.local = {
      id: options.localPlayer?.id || "local-player",
      name: options.localPlayer?.name || "You",
    };
    this._seq = 1;
    this._seedPublicRooms();
    this._timer = null;
    if (options.autoTick !== false && typeof setInterval === "function") {
      this._timer = setInterval(() => this.tick(0.25), 250);
    }
  }

  setLocalPlayer({ id, name }) {
    if (id) this.local.id = id;
    if (name) this.local.name = name;
    if (this.room) {
      const me = this.room.players.find((player) => player.isLocal);
      if (me && name) me.name = name;
      this.emit("room", cloneRoom(this.room));
    }
  }

  /** Advance simulated joins, readies, and the public list. `dt` is seconds. */
  tick(dt) {
    this.elapsed += dt;
    if (this.room && this.room.status === "waiting") {
      this._maybeSimJoin(this.room, dt);
      this._readySimPlayers(this.room);
      const localIsHost = this.room.hostId === this.local.id;
      const humansReady = this.room.players.every((player) => player.ready || player.isHost);
      if (!localIsHost && humansReady && this.room.players.length >= 2) {
        this.room.startIn = (this.room.startIn ?? 1.6) - dt;
        if (this.room.startIn <= 0) this.startMatch();
      }
    }
    if (this.elapsed >= this.nextShift) {
      this._shiftPublic();
      this.nextShift = this.elapsed + 7 + this.rng() * 5;
      this.emit("rooms", this.listPublicRooms());
    }
  }

  createRoom({ name, isPublic = false, maxPlayers = 6, mode } = {}) {
    if (this.room) this.leaveRoom();
    const slots = Math.max(2, Math.min(8, maxPlayers | 0));
    const room = this._makeRoom({
      name: String(name || `${this.local.name}'s lobby`).slice(0, 28),
      isPublic,
      maxPlayers: slots,
      mode,
    });
    const host = this._localMember(true);
    host.ready = false;
    room.players.push(host);
    room.hostId = host.id;
    this.rooms.set(room.code, room);
    if (isPublic) this.publicRooms.unshift(room);
    this.room = room;
    const snapshot = cloneRoom(room);
    this.emit("room", snapshot);
    this.emit("rooms", this.listPublicRooms());
    return { ok: true, room: snapshot };
  }

  joinByCode(code) {
    const key = String(code || "").trim().toUpperCase();
    const room = this.rooms.get(key);
    if (!room) return { ok: false, message: "No game found for that code." };
    if (room.status !== "waiting") return { ok: false, message: "That game has already started." };
    if (room.players.some((player) => player.id === this.local.id)) {
      this.room = room;
      const snapshot = cloneRoom(room);
      this.emit("room", snapshot);
      return { ok: true, room: snapshot };
    }
    if (room.players.length >= room.maxPlayers) return { ok: false, message: "That game is full." };
    if (this.room) this.leaveRoom();
    room.players.push(this._localMember(false));
    this.room = room;
    const snapshot = cloneRoom(room);
    this.emit("room", snapshot);
    this.emit("rooms", this.listPublicRooms());
    return { ok: true, room: snapshot };
  }

  listPublicRooms() {
    return this.publicRooms.map(summarize);
  }

  leaveRoom() {
    if (!this.room) {
      this.emit("room", null);
      return { ok: true, room: null };
    }
    const room = this.room;
    room.players = room.players.filter((player) => player.id !== this.local.id);
    const hostLeft = room.hostId === this.local.id;
    if (hostLeft || room.players.length === 0) {
      this.rooms.delete(room.code);
      this.publicRooms = this.publicRooms.filter((entry) => entry !== room);
    } else if (hostLeft) {
      room.hostId = room.players[0].id;
      room.players[0].isHost = true;
    }
    this.room = null;
    this.emit("room", null);
    this.emit("rooms", this.listPublicRooms());
    return { ok: true, room: null };
  }

  setReady(ready) {
    if (!this.room) return { ok: false, message: "You are not in a game." };
    const me = this.room.players.find((player) => player.isLocal);
    if (!me) return { ok: false, message: "You are not in a game." };
    me.ready = !!ready;
    const snapshot = cloneRoom(this.room);
    this.emit("room", snapshot);
    return { ok: true, room: snapshot };
  }

  startMatch() {
    if (!this.room) return { ok: false, message: "You are not in a game." };
    if (this.room.status !== "waiting") return { ok: false, message: "The match has already started." };
    const localIsHost = this.room.hostId === this.local.id;
    if (!localIsHost) return { ok: false, message: "Only the host can start." };
    this.room.status = "playing";
    const snapshot = cloneRoom(this.room);
    this.emit("matchStart", { room: snapshot });
    this.emit("room", snapshot);
    this.emit("rooms", this.listPublicRooms());
    return { ok: true, room: snapshot };
  }

  /** Store a serializable player snapshot. A real adapter would send this. */
  sendPlayerState(snapshot) {
    if (!snapshot || !snapshot.id) return;
    this.playerStates.set(snapshot.id, snapshot);
  }

  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this.listeners.get(event);
    if (set) set.delete(handler);
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of [...set]) handler(payload);
  }

  dispose() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    this.listeners.clear();
  }

  _localMember(isHost) {
    return {
      id: this.local.id,
      name: this.local.name,
      ready: false,
      isHost,
      isLocal: true,
      isSimulated: false,
    };
  }

  _uniqueCode() {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const code = makeCode(this.rng);
      if (!this.rooms.has(code)) return code;
    }
    for (let attempt = 0; attempt < 4096; attempt += 1) {
      let value = this._seq + this.rooms.size + attempt + 1;
      let code = "";
      for (let i = 0; i < 4; i += 1) {
        code += CODE_ALPHABET[value % CODE_ALPHABET.length];
        value = Math.floor(value / CODE_ALPHABET.length);
      }
      if (!this.rooms.has(code)) return code;
    }
    return `Q${this._seq}`.slice(0, 4).padEnd(4, "X");
  }

  _simMember(isHost = false) {
    this._seq += 1;
    const used = new Set();
    if (this.room) {
      for (const player of this.room.players) used.add(player.name);
    }
    let name = BOT_NAMES[Math.floor(this.rng() * BOT_NAMES.length)];
    for (let i = 0; i < BOT_NAMES.length && used.has(name); i += 1) {
      name = BOT_NAMES[(BOT_NAMES.indexOf(name) + 1) % BOT_NAMES.length];
    }
    return {
      id: `sim-${this._seq}`,
      name,
      ready: false,
      isHost,
      isLocal: false,
      isSimulated: true,
    };
  }

  _makeRoom({ name, isPublic, maxPlayers, mode }) {
    const code = this._uniqueCode();
    this._seq += 1;
    return {
      id: `room-${this._seq}`,
      code,
      name,
      isPublic,
      maxPlayers,
      mode: mode || MODE_LABELS[this._seq % MODE_LABELS.length],
      status: "waiting",
      hostId: null,
      players: [],
      joinIn: 1.2,
      startIn: null,
    };
  }

  _seedPublicRooms() {
    const count = 4;
    for (let i = 0; i < count; i += 1) {
      const maxPlayers = 6 + (i % 2) * 2;
      const room = this._makeRoom({
        name: ROOM_TITLES[i % ROOM_TITLES.length],
        isPublic: true,
        maxPlayers,
      });
      const population = 2 + (i % 3);
      for (let n = 0; n < population; n += 1) {
        const member = this._simMember(n === 0);
        member.ready = n === 0 || this.rng() > 0.45;
        room.players.push(member);
      }
      room.hostId = room.players[0].id;
      this.rooms.set(room.code, room);
      this.publicRooms.push(room);
    }
  }

  _maybeSimJoin(room, dt) {
    const cap = Math.min(room.maxPlayers - 1, 4);
    if (room.players.length >= cap) return;
    room.joinIn = (room.joinIn ?? 1.4) - dt;
    if (room.joinIn > 0) return;
    room.players.push(this._simMember(false));
    room.joinIn = 1.5 + this.rng();
    this.emit("room", cloneRoom(room));
    this.emit("rooms", this.listPublicRooms());
  }

  _readySimPlayers(room) {
    let changed = false;
    for (const player of room.players) {
      if (!player.isSimulated || player.ready) continue;
      if (this.rng() < 0.35) {
        player.ready = true;
        changed = true;
      }
    }
    if (changed) this.emit("room", cloneRoom(room));
  }

  _shiftPublic() {
    if (this.rng() < 0.55 && this.publicRooms.length < 6) {
      const room = this._makeRoom({
        name: ROOM_TITLES[Math.floor(this.rng() * ROOM_TITLES.length)],
        isPublic: true,
        maxPlayers: this.rng() < 0.5 ? 6 : 8,
      });
      const host = this._simMember(true);
      host.ready = true;
      room.players.push(host);
      room.hostId = host.id;
      const extra = 1 + Math.floor(this.rng() * 3);
      for (let i = 0; i < extra; i += 1) {
        const member = this._simMember(false);
        member.ready = this.rng() > 0.4;
        room.players.push(member);
      }
      this.rooms.set(room.code, room);
      this.publicRooms.unshift(room);
    } else if (this.publicRooms.length > 3) {
      const index = 1 + Math.floor(this.rng() * (this.publicRooms.length - 1));
      const room = this.publicRooms[index];
      if (room && room !== this.room) {
        this.publicRooms.splice(index, 1);
        this.rooms.delete(room.code);
      }
    }
  }
}
