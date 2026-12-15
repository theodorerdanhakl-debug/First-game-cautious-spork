/**
 * Every screen and the in-match HUD. Gameplay stays in js/game.js;
 * this file only draws DOM and reports button presses.
 */
import { BANNERS, RARITY_LABEL, RARITY_ORDER, getBanner } from "../data/banners.js";
import { CHARACTERS, characterStats, getCharacter } from "../data/characters.js";
import { WEAPONS, getWeapon, weaponStats } from "../data/weapons.js";
import { ARENAS } from "../data/arenas.js";
import { DIFFICULTIES, MATCH, MODES } from "../data/match.js";
import {
  CHARM_COST,
  buyCharm,
  charmMinutes,
  dropTable,
  freeRollsLeft,
  freeStreak,
  getPity,
  itemLevel,
  performRolls,
  quoteRoll,
  shardsToNext,
} from "./gacha.js";
import { placeLabel } from "./rewards.js";
import { sanitizeName } from "./storage.js";

const RARITY_RANK = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };

export function createUI(deps) {
  const { save, audio, network } = deps;
  const root = document.getElementById("app");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const screens = new Map();
  let gachaTimers = [];
  let resetArmed = false;
  let editingWeapon = "primary";
  let bannerId = "party-crate";
  const killRows = [];

  const toast = el("div", "toast");
  toast.setAttribute("role", "status");
  const screenRoot = el("div", "screen-root");
  const hud = buildHud();
  const pause = buildPause();
  const results = buildResults();
  const gachaShow = buildGachaShow();
  const world = el("div", "world-layer");
  root.append(screenRoot, hud.root, pause.root, results.root, gachaShow.root, world, toast);

  buildLobby();
  buildBots();
  buildPrivate();
  buildBrowser();
  buildRoom();
  buildGacha();
  buildRates();
  buildHistory();
  buildLoadout();
  buildCollection();
  buildSettings();

  function show(name) {
    for (const [id, node] of screens) node.classList.toggle("hidden", id !== name);
    screenRoot.classList.toggle("hidden", !screens.has(name));
    if (name === "gacha") refreshGacha();
    if (name === "gacha-rates") refreshRates();
    if (name === "gacha-history") refreshHistory();
    if (name === "collection") refreshCollection();
    if (name === "loadout") refreshLoadout();
    if (name === "lobby") refreshSetup(screens.get("lobby"));
    if (name === "bots") refreshBots();
    if (name === "settings") refreshSettings();
    if (name === "browser") deps.network && renderBrowser(network.listPublicRooms());
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("show"), 2400);
  }

  function setCurrency(amount) {
    for (const node of root.querySelectorAll("[data-coins]")) {
      node.textContent = String(amount);
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(label, className, onClick) {
    const node = el("button", `btn ${className || ""}`.trim(), label);
    node.type = "button";
    node.addEventListener("click", () => {
      audio.play("ui");
      onClick();
    });
    return node;
  }

  function backButton(target) {
    const node = button("Back", "btn-ghost", () => {
      audio.play("back");
      show(target);
    });
    node.addEventListener("click", () => {}, { once: false });
    return node;
  }

  function panelHeader(title, target) {
    const header = el("div", "panel-head");
    header.append(backButton(target), el("h2", "panel-title", title));
    return header;
  }

  function coinPill() {
    const pill = el("button", "coin-pill");
    pill.type = "button";
    pill.append(el("span", "coin", "P"), el("span", null));
    pill.lastChild.dataset.coins = "1";
    pill.lastChild.textContent = String(save.currency);
    pill.addEventListener("click", () => {
      audio.play("ui");
      show("gacha");
    });
    return pill;
  }

  function buildLobby() {
    const screen = el("section", "screen screen-lobby");
    const bar = el("header", "topbar");
    const brand = el("div", "brand");
    brand.append(el("div", "brand-mark", "P"), (() => {
      const text = el("div");
      text.append(el("div", "brand-name", "Popshot Arena"), el("div", "brand-sub", "Pick a yard, a mode, and how sharp the bots are."));
      return text;
    })());
    const actions = el("div", "top-actions");
    actions.append(
      coinPill(),
      button("Settings", "btn-small btn-ghost", () => show("settings")),
    );
    bar.append(brand, actions);

    const grid = el("div", "mode-grid");
    grid.append(
      modeCard("vs", "Play vs Bots", "A full match, right now. Bots strafe, dodge, and shoot back.", "Jump in", () => show("bots")),
      modeCard("private", "Private Game", "Create a code or join one. Friends are simulated until online play lands.", "Make a room", () => show("private")),
      modeCard("public", "Public Games", "Browse open rooms. Empty slots turn into bots when the match starts.", "Browse", () => show("browser")),
    );

    const side = el("div", "side-grid");
    const crate = el("button", "teaser teaser-crate");
    crate.type = "button";
    crate.append(el("div", "kicker", "Party Crate"), el("div", "teaser-title", "Roll for fighters and blasters"), el("p", null, "Three banners. Pity, charm, and the luck meter are on the table."));
    crate.addEventListener("click", () => {
      audio.play("ui");
      show("gacha");
    });
    const loadout = el("button", "teaser teaser-loadout");
    loadout.type = "button";
    loadout.append(el("div", "kicker", "Loadout"), el("div", "teaser-title", "Fighter and two blasters"), el("p", null, "Equip who you bring into the yard."));
    loadout.addEventListener("click", () => {
      audio.play("ui");
      show("loadout");
    });
    const collection = el("button", "teaser teaser-collection");
    collection.type = "button";
    collection.append(el("div", "kicker", "Locker"), el("div", "teaser-title", "Your collection"), el("p", null, "Rarity, ownership, and the numbers."));
    collection.addEventListener("click", () => {
      audio.play("ui");
      show("collection");
    });
    side.append(crate, loadout, collection);

    const setup = el("div", "panel setup-panel");
    setup.append(el("h3", null, "Match setup"));
    const mapRow = choiceRow("Map", ARENAS.map((arena) => ({ id: arena.id, label: arena.name })), () => {
      if (deps.onArena) deps.onArena(save.settings.arenaId);
    });
    const modeRow = choiceRow("Mode", Object.values(MODES), () => {});
    const diffRow = choiceRow("Difficulty", Object.values(DIFFICULTIES), () => {});
    const blurb = el("p", "hint setup-blurb");
    setup.append(mapRow.row, modeRow.row, diffRow.row, blurb);
    const foot = el("footer", "lobby-foot", "Version 1");
    screen.append(bar, grid, setup, side, foot);
    screen._setup = { mapRow, modeRow, diffRow, blurb, foot };
    screenRoot.append(screen);
    screens.set("lobby", screen);
  }

  function modeCard(kind, title, copy, cta, onClick) {
    const card = el("button", `mode-card mode-${kind}`);
    card.type = "button";
    card.append(el("div", "mode-sticker"), el("h2", null, title), el("p", null, copy), el("span", "mode-cta", cta));
    card.addEventListener("click", () => {
      audio.play("ui");
      onClick();
    });
    return card;
  }

  function buildBots() {
    const screen = el("section", "screen");
    const panel = el("div", "panel");
    panel.append(panelHeader("Play vs Bots", "lobby"));
    const summary = el("div", "loadout-summary");
    const change = button("Change loadout", "", () => show("loadout"));
    const botsLabel = el("label", "slider-label");
    botsLabel.append(el("span", null, "Bots"), el("strong", "bots-count", String(save.settings.bots)));
    const bots = el("input", "slider");
    bots.type = "range";
    bots.min = "1";
    bots.max = "7";
    bots.value = String(save.settings.bots);
    bots.addEventListener("input", () => {
      save.settings.bots = Number(bots.value);
      botsLabel.querySelector("strong").textContent = bots.value;
      deps.persist();
    });
    const mapRow = choiceRow("Map", ARENAS.map((arena) => ({ id: arena.id, label: arena.name })), () => {
      if (deps.onArena) deps.onArena(save.settings.arenaId);
    });
    const modeRow = choiceRow("Mode", Object.values(MODES), () => {});
    const diffRow = choiceRow("Difficulty", Object.values(DIFFICULTIES), () => {});
    const blurb = el("p", "hint setup-blurb");
    const start = button("Start match", "btn-xl", () => {
      deps.onPlayBots({
        characterId: save.settings.characterId,
        weaponId: save.settings.weaponId,
        weaponId2: save.settings.weaponId2,
        bots: save.settings.bots,
        difficulty: save.settings.difficulty,
      });
    });
    panel.append(summary, change, botsLabel, bots, mapRow.row, modeRow.row, diffRow.row, blurb, start);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("bots", screen);
    screen._rows = { summary, mapRow, modeRow, diffRow, blurb };
  }

  function choiceRow(label, entries, after) {
    const row = el("div", "choice-row");
    row.append(el("span", "field-label", label));
    const seg = el("div", "segment");
    const key = label === "Map" ? "arenaId" : label === "Mode" ? "mode" : "difficulty";
    for (const entry of entries) {
      const chip = el("button", "seg", entry.label);
      chip.type = "button";
      chip.dataset.id = entry.id;
      chip.addEventListener("click", () => {
        audio.play("ui");
        save.settings[key] = entry.id;
        deps.persist();
        refreshSetup(screens.get("lobby"));
        refreshBots();
        if (after) after(entry.id);
      });
      seg.append(chip);
    }
    row.append(seg);
    return { row, seg, key };
  }

  function markChoice(choice) {
    if (!choice) return;
    for (const node of choice.seg.children) node.classList.toggle("on", node.dataset.id === save.settings[choice.key]);
  }

  function setupBlurb() {
    const arena = ARENAS.find((entry) => entry.id === save.settings.arenaId) || ARENAS[0];
    const mode = MODES[save.settings.mode] || MODES.ffa;
    const difficulty = DIFFICULTIES[save.settings.difficulty] || DIFFICULTIES.normal;
    return `${arena.name} · ${mode.label} · ${difficulty.label}. ${mode.blurb}`;
  }

  function refreshSetup(screen) {
    if (!screen || !screen._setup) return;
    const { mapRow, modeRow, diffRow, blurb, foot } = screen._setup;
    markChoice(mapRow);
    markChoice(modeRow);
    markChoice(diffRow);
    blurb.textContent = setupBlurb();
    if (foot) {
      const arena = ARENAS.find((entry) => entry.id === save.settings.arenaId) || ARENAS[0];
      foot.textContent = `Version 1  ·  ${arena.name}`;
    }
  }

  function refreshBots() {
    const screen = screens.get("bots");
    const { summary, mapRow, modeRow, diffRow, blurb } = screen._rows;
    const character = getCharacter(save.settings.characterId);
    const primary = getWeapon(save.settings.weaponId);
    const secondId = save.settings.weaponId2;
    const same = !secondId || secondId === primary.id;
    const second = getWeapon(secondId);
    summary.replaceChildren(
      el("h3", null, "Your loadout"),
      el("p", null, `${character.name} · ${character.perk?.name || "Fighter"}`),
      el("p", null, same ? primary.name : `${primary.name}  +  ${second.name}`),
    );
    markChoice(mapRow);
    markChoice(modeRow);
    markChoice(diffRow);
    blurb.textContent = setupBlurb();
  }

  function buildLoadout() {
    const screen = el("section", "screen");
    const panel = el("div", "panel panel-wide");
    panel.append(panelHeader("Loadout", "lobby"));
    panel.append(el("p", "hint", "One fighter, two blasters. In a match, press 1, 2, or Q to swap. Touch uses Swap."));
    const layout = el("div", "loadout-grid");
    const fighters = el("div", "picker");
    fighters.append(el("h3", null, "Fighter"));
    const fighterRow = el("div", "picker-grid");
    fighters.append(fighterRow);
    const weapons = el("div", "picker");
    const slotSeg = el("div", "segment");
    for (const entry of [{ id: "primary", label: "Primary" }, { id: "secondary", label: "Secondary" }]) {
      const chip = el("button", "seg", entry.label);
      chip.type = "button";
      chip.dataset.id = entry.id;
      chip.addEventListener("click", () => {
        audio.play("ui");
        editingWeapon = entry.id;
        refreshLoadout();
      });
      slotSeg.append(chip);
    }
    weapons.append(el("h3", null, "Blasters"), slotSeg);
    const weaponRow = el("div", "picker-grid");
    weapons.append(weaponRow);
    layout.append(fighters, weapons);
    panel.append(layout);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("loadout", screen);
    screen._rows = { fighterRow, weaponRow, slotSeg };
  }

  function refreshLoadout() {
    const screen = screens.get("loadout");
    const { fighterRow, weaponRow, slotSeg } = screen._rows;
    fighterRow.replaceChildren(...CHARACTERS.map((character) => selectCard({
      item: character,
      owned: save.ownedCharacters.includes(character.id),
      selected: save.settings.characterId === character.id,
      kind: "Fighter",
      detail: `${characterStats(character)} · ${levelNote("character", character.id)}`,
      onPick: () => {
        save.settings.characterId = character.id;
        deps.persist();
        refreshLoadout();
      },
    })));
    const activeId = editingWeapon === "secondary" ? save.settings.weaponId2 : save.settings.weaponId;
    weaponRow.replaceChildren(...WEAPONS.map((weapon) => selectCard({
      item: weapon,
      owned: save.ownedWeapons.includes(weapon.id),
      selected: activeId === weapon.id,
      kind: "Blaster",
      detail: `${weaponStats(weapon)} · ${levelNote("weapon", weapon.id)}`,
      onPick: () => assignWeapon(weapon.id),
    })));
    for (const node of slotSeg.children) node.classList.toggle("on", node.dataset.id === editingWeapon);
  }

  function assignWeapon(id) {
    const key = editingWeapon === "secondary" ? "weaponId2" : "weaponId";
    const otherKey = editingWeapon === "secondary" ? "weaponId" : "weaponId2";
    if (save.settings[otherKey] === id) save.settings[otherKey] = save.settings[key];
    save.settings[key] = id;
    if (!save.settings.weaponId2) save.settings.weaponId2 = save.settings.weaponId;
    deps.persist();
    refreshLoadout();
  }

  function selectCard({ item, owned, selected, kind, detail, onPick }) {
    const card = el("button", `pick ${owned ? "" : "locked"} ${selected ? "selected" : ""} rarity-${item.rarity}`.trim());
    card.type = "button";
    card.append(
      el("span", `swatch rarity-${item.rarity}`),
      el("strong", null, item.name),
      el("em", null, RARITY_LABEL[item.rarity]),
      el("small", null, owned ? (detail || item.tagline) : `Find this ${kind.toLowerCase()} in the Party Crate`),
    );
    card.querySelector(".swatch").style.background = item.color || item.colors.body;
    card.addEventListener("click", () => {
      if (!owned) {
        audio.play("deny");
        showToast(`The Party Crate has ${item.name}.`);
        return;
      }
      audio.play("ui");
      onPick();
    });
    return card;
  }

  function buildPrivate() {
    const screen = el("section", "screen");
    const panel = el("div", "panel");
    panel.append(panelHeader("Private Game", "lobby"));
    panel.append(el("p", "offline-note", "Offline practice. Rooms live in this browser until a real server is plugged in."));
    const create = el("div", "stack");
    create.append(el("h3", null, "Create a game"));
    const name = el("input", "field");
    name.maxLength = 28;
    name.placeholder = "Room name";
    name.value = `${save.settings.nickname}'s lobby`;
    const slots = el("select", "field");
    for (const count of [4, 6, 8]) {
      const option = el("option", null, `${count} slots`);
      option.value = String(count);
      if (count === 6) option.selected = true;
      slots.append(option);
    }
    create.append(name, slots, button("Create game", "btn-xl", () => {
      const result = network.createRoom({
        name: name.value,
        isPublic: false,
        maxPlayers: Number(slots.value),
        mode: (MODES[save.settings.mode] || MODES.ffa).label,
      });
      if (!result.ok) showToast(result.message);
      else show("room");
    }));
    const join = el("div", "stack");
    join.append(el("h3", null, "Join with a code"));
    const code = el("input", "field code-field");
    code.maxLength = 4;
    code.placeholder = "CODE";
    code.autocapitalize = "characters";
    code.addEventListener("input", () => {
      code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    });
    join.append(code, button("Join game", "", () => {
      const result = network.joinByCode(code.value);
      if (!result.ok) {
        audio.play("deny");
        showToast(result.message);
        return;
      }
      show("room");
    }));
    const split = el("div", "split");
    split.append(create, join);
    panel.append(split);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("private", screen);
  }

  function buildBrowser() {
    const screen = el("section", "screen");
    const panel = el("div", "panel panel-wide");
    const head = panelHeader("Public Games", "lobby");
    const tools = el("div", "inline-tools");
    tools.append(button("Refresh", "btn-small", () => renderBrowser(network.listPublicRooms())));
    tools.append(button("Host public game", "btn-small", () => {
      const result = network.createRoom({
        name: `${save.settings.nickname}'s public`,
        isPublic: true,
        maxPlayers: 8,
        mode: (MODES[save.settings.mode] || MODES.ffa).label,
      });
      if (result.ok) show("room");
    }));
    head.append(tools);
    panel.append(head);
    panel.append(el("p", "offline-note", "These rooms are simulated on this device. Joining one walks the whole lobby flow."));
    const list = el("ul", "room-list");
    panel.append(list);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("browser", screen);
    screen._list = list;
  }

  function renderBrowser(rooms) {
    const list = screens.get("browser")._list;
    list.replaceChildren();
    if (!rooms.length) {
      list.append(el("li", "empty-row", "No public games right now."));
      return;
    }
    for (const room of rooms) {
      const row = el("li", "room-row");
      const info = el("div");
      info.append(el("strong", null, room.name), el("span", "room-meta", `${room.mode}  ·  code ${room.code}`));
      const count = el("div", "room-count", `${room.players}/${room.maxPlayers}`);
      const full = room.status !== "waiting" || room.players >= room.maxPlayers;
      const join = button(full ? (room.status === "playing" ? "Live" : "Full") : "Join", "btn-small", () => {
        const result = network.joinByCode(room.code);
        if (!result.ok) {
          audio.play("deny");
          showToast(result.message);
          return;
        }
        show("room");
      });
      join.disabled = full;
      row.append(info, count, join);
      list.append(row);
    }
  }

  function buildRoom() {
    const screen = el("section", "screen");
    const panel = el("div", "panel");
    const head = el("div", "panel-head");
    const leave = button("Leave", "btn-ghost", () => {
      network.leaveRoom();
      show("lobby");
    });
    head.append(leave, el("h2", "panel-title room-title", "Waiting room"));
    const codeRow = el("div", "code-banner");
    const codeText = el("div", "code-value", "----");
    const copy = button("Copy code", "btn-small", async () => {
      const code = codeText.textContent;
      try {
        await navigator.clipboard.writeText(code);
        showToast("Code copied.");
      } catch {
        showToast(`Code: ${code}`);
      }
    });
    codeRow.append(el("span", null, "Game code"), codeText, copy);
    const slots = el("ul", "slot-list");
    const note = el("p", "offline-note", "Empty slots become bots when the match starts.");
    const actions = el("div", "row-actions");
    const ready = button("Ready", "", () => {
      const next = ready.dataset.ready !== "1";
      network.setReady(next);
    });
    const start = button("Start match", "btn-xl", () => deps.onHostStart());
    actions.append(ready, start);
    panel.append(head, codeRow, slots, note, actions);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("room", screen);
    screen._bits = { codeText, slots, ready, start, title: head.querySelector(".room-title") };
  }

  function renderRoom(room) {
    if (!room) return;
    const bits = screens.get("room")._bits;
    bits.title.textContent = room.name;
    bits.codeText.textContent = room.code;
    const me = room.players.find((player) => player.isLocal);
    const host = me && me.isHost;
    bits.ready.textContent = me && me.ready ? "Ready!" : "Ready";
    bits.ready.dataset.ready = me && me.ready ? "1" : "0";
    bits.ready.classList.toggle("btn-on", !!(me && me.ready));
    bits.start.classList.toggle("hidden", !host);
    bits.slots.replaceChildren();
    for (let i = 0; i < room.maxPlayers; i += 1) {
      const player = room.players[i];
      const row = el("li", player ? "slot filled" : "slot empty");
      if (!player) {
        row.append(el("span", "slot-name", "Open slot"), el("span", "slot-tag", "Bot at start"));
      } else {
        const tags = [];
        if (player.isHost) tags.push("Host");
        if (player.isLocal) tags.push("You");
        if (player.ready) tags.push("Ready");
        row.append(el("span", "slot-name", player.name), el("span", "slot-tag", tags.join(" · ") || "Waiting"));
      }
      bits.slots.append(row);
    }
  }

  function buildGacha() {
    const screen = el("section", "screen");
    const panel = el("div", "panel panel-wide gacha-panel");
    panel.append(panelHeader("Party Crate", "lobby"));
    const tabs = el("div", "banner-tabs");
    for (const banner of BANNERS) {
      const tab = el("button", "banner-tab", banner.name);
      tab.type = "button";
      tab.dataset.id = banner.id;
      tab.addEventListener("click", () => {
        audio.play("ui");
        bannerId = banner.id;
        refreshGacha();
      });
      tabs.append(tab);
    }
    const layout = el("div", "gacha-layout");
    const stage = el("div", "gacha-stage");
    stage.append(el("div", "crate-art"), el("h3", "banner-name", "Party Crate"), el("p", "banner-blurb", ""));
    const featured = el("p", "featured-line");
    const meter = el("div", "luck-meter");
    const meterTrack = el("div", "luck-track");
    const meterFill = el("div");
    meterTrack.append(meterFill);
    const meterLabel = el("span", "luck-label", "Luck 0 / 100");
    meter.append(meterLabel, meterTrack);
    const charm = el("div", "charm-row");
    const charmText = el("span", null, "No charm");
    const charmBtn = button(`Charm · ${CHARM_COST}`, "btn-small", () => {
      const result = buyCharm(save);
      if (!result.ok) {
        audio.play("deny");
        showToast(result.reason);
        return;
      }
      deps.persist();
      setCurrency(save.currency);
      refreshGacha();
    });
    charm.append(charmText, charmBtn);
    const rolls = el("div", "roll-row");
    const roll = button("Roll 1", "btn-xl roll-btn", () => doRoll(1));
    const rollTen = button("Roll 10", "btn-xl", () => doRoll(10));
    rolls.append(roll, rollTen);
    const balance = el("p", "balance-line");
    const streak = el("p", "streak-line");
    const links = el("div", "roll-row");
    links.append(
      button("Drop rates", "btn-small btn-ghost", () => show("gacha-rates")),
      button("Roll history", "btn-small btn-ghost", () => show("gacha-history")),
    );
    stage.append(featured, meter, charm, rolls, balance, streak, links);
    const side = el("div", "gacha-side");
    side.append(el("h3", null, "Next roll"));
    const rates = el("div", "rate-list");
    const pity = el("div", "pity-line");
    side.append(rates, pity, el("p", "hint", "These are the real odds of the next roll, with pity and boosts."));
    layout.append(stage, side);
    panel.append(tabs, layout);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("gacha", screen);
    screen._bits = {
      tabs,
      roll,
      rollTen,
      balance,
      rates,
      pity,
      streak,
      featured,
      meterFill,
      meterLabel,
      charmText,
      charmBtn,
      blurb: stage.querySelector(".banner-blurb"),
      title: stage.querySelector(".banner-name"),
    };
  }

  function refreshGacha() {
    const banner = getBanner(bannerId);
    const bits = screens.get("gacha")._bits;
    const table = dropTable(banner, save);
    bits.title.textContent = table.featured ? table.featured.name : banner.name;
    bits.blurb.textContent = table.featured ? table.featured.blurb : banner.blurb;
    if (table.featured) {
      const days = Math.max(0, Math.ceil((table.featured.endsAt - Date.now()) / 86400000));
      bits.featured.textContent = days <= 1 ? "Featured set leaves tomorrow." : `Featured set leaves in ${days} days.`;
    } else {
      bits.featured.textContent = banner.kind === "weapon" ? "Weapons only." : "Standard banner.";
    }
    for (const tab of bits.tabs.children) tab.classList.toggle("on", tab.dataset.id === banner.id);
    bits.rates.replaceChildren();
    for (const rarity of RARITY_ORDER) {
      const row = el("div", "rate-row");
      const label = el("span", null, RARITY_LABEL[rarity]);
      const track = el("div", "rate-track");
      const fill = el("div", `rate-fill rarity-${rarity}`);
      fill.style.width = `${Math.min(100, table.rates[rarity] || 0)}%`;
      track.append(fill);
      const num = el("span", null, formatOdds(table.rates[rarity] || 0));
      row.append(label, track, num);
      bits.rates.append(row);
    }
    const pity = getPity(save, banner.id);
    const spec = banner.pity;
    bits.pity.replaceChildren(
      pityChip("Epic", pity.sinceEpic, spec.epic, spec.softEpic),
      pityChip("Legendary", pity.sinceLegendary, spec.legendary, spec.softLegendary),
      pityChip("Mythic", pity.sinceMythic, spec.mythic, spec.softMythic),
    );
    const one = quoteRoll(banner, save, 1);
    const ten = quoteRoll(banner, save, 10);
    bits.roll.textContent = rollLabel(1, one);
    bits.rollTen.textContent = rollLabel(10, ten);
    bits.roll.disabled = !one.ok;
    bits.rollTen.disabled = !ten.ok;
    const free = freeRollsLeft(banner, save);
    const streak = freeStreak(banner, save);
    bits.balance.textContent = free > 0
      ? `${free} free roll today · ${save.currency} Popcoins`
      : `${save.currency} Popcoins`;
    if ((banner.dailyFreeRolls || 0) <= 0) {
      bits.streak.textContent = "No daily free roll on this banner.";
    } else if (streak >= 7 && free > 0) {
      bits.streak.textContent = `Daily streak ${streak}. The free roll is Rare or better.`;
    } else if (streak > 1) {
      bits.streak.textContent = `Daily streak ${streak}. The free roll is a little luckier.`;
    } else {
      bits.streak.textContent = "Daily streak 1. Come back tomorrow to grow it.";
    }
    const meter = Math.round(save.luckMeter || 0);
    bits.meterLabel.textContent = `Luck ${meter} / 100`;
    bits.meterFill.style.width = `${meter}%`;
    const minutes = charmMinutes(save);
    bits.charmText.textContent = minutes > 0 ? `Charm up · ${minutes} min` : "Charm raises Rare odds";
    bits.charmBtn.textContent = minutes > 0 ? "Extend charm" : `Charm · ${CHARM_COST}`;
    bits.charmBtn.disabled = save.currency < CHARM_COST;
  }

  function pityChip(name, since, hard, soft) {
    const next = (since || 0) + 1;
    const rising = soft && hard && next >= soft && next < hard;
    return el("span", null, `${name} ${since || 0}/${hard}${rising ? " · rising" : ""}`);
  }

  function rollLabel(count, quote) {
    if (quote.free > 0 && quote.currency === 0) return count === 1 ? "Free roll" : `Roll ${count} · free`;
    if (!quote.ok) return `Need ${quote.currency}`;
    return `Roll ${count} · ${quote.currency}`;
  }

  function doRoll(count) {
    const banner = getBanner(bannerId);
    const result = performRolls(save, banner, count);
    if (!result.ok) {
      audio.play("deny");
      showToast(result.reason);
      return;
    }
    deps.persist();
    setCurrency(save.currency);
    refreshGacha();
    refreshCollection();
    playReveal(result);
  }

  function buildGachaShow() {
    const rootNode = el("div", "gacha-overlay hidden");
    rootNode.setAttribute("role", "dialog");
    const crate = el("div", "reveal-crate");
    const card = el("div", "reveal-card");
    const rarity = el("div", "reveal-rarity");
    const name = el("div", "reveal-name");
    const kind = el("div", "reveal-kind");
    const extra = el("div", "reveal-extra");
    card.append(rarity, name, kind, extra);
    const strip = el("div", "reveal-strip hidden");
    const skip = button("Skip", "btn-small btn-ghost", () => finishReveal());
    const cont = button("Nice!", "btn-xl hidden", () => closeReveal());
    const confetti = el("div", "confetti");
    rootNode.append(confetti, crate, card, strip, skip, cont);
    return { root: rootNode, crate, card, rarity, name, kind, extra, strip, skip, cont, confetti };
  }

  function playReveal(batch) {
    clearGachaTimers();
    const pulls = batch.pulls || [batch];
    const best = batch.best || pulls[0];
    const overlay = gachaShow.root;
    overlay.className = `gacha-overlay wash-${best.item.rarity} tension-${best.item.rarity}`;
    gachaShow.card.classList.add("hidden");
    gachaShow.cont.classList.add("hidden");
    gachaShow.strip.classList.add("hidden");
    gachaShow.skip.classList.remove("hidden");
    gachaShow.confetti.replaceChildren();
    gachaShow.rarity.textContent = RARITY_LABEL[best.item.rarity];
    gachaShow.name.textContent = best.item.name;
    gachaShow.kind.textContent = pulls.length > 1
      ? `Best of ${pulls.length}`
      : (best.item.type === "weapon" ? "Blaster" : "Fighter");
    gachaShow.extra.textContent = pullExtra(best, pulls);
    gachaShow.card.style.setProperty("--reveal", best.item.color);
    gachaShow.card.dataset.mark = (RARITY_LABEL[best.item.rarity] || "?").slice(0, 1);
    gachaShow._result = { pulls, best, shown: false };
    if (reduceMotion) {
      finishReveal();
      return;
    }
    overlay.classList.add("phase-shake");
    const beats = { common: 4, rare: 5, epic: 7, legendary: 10, mythic: 13 }[best.item.rarity] || 4;
    let at = 140;
    for (let i = 0; i < beats; i += 1) {
      const gap = Math.max(48, 150 - i * 9);
      later(() => audio.play("gachaTick"), at);
      at += gap;
    }
    later(() => {
      overlay.classList.remove("phase-shake");
      overlay.classList.add("phase-burst");
    }, at);
    const hold = best.item.rarity === "mythic" || best.item.rarity === "legendary" ? 420 : 280;
    later(() => finishReveal(), at + hold);
  }

  function pullExtra(pull, pulls) {
    const line = pull.duplicate
      ? `Duplicate · +${pull.shardsGained} shards${pull.leveled ? ` · level ${pull.level}` : ""}`
      : "New!";
    if (!pulls || pulls.length < 2) return line;
    const dupes = pulls.filter((entry) => entry.duplicate).length;
    return `${line} · ${dupes} duplicate${dupes === 1 ? "" : "s"} in the set`;
  }

  function finishReveal() {
    clearGachaTimers();
    const result = gachaShow._result;
    if (!result || result.shown) return;
    result.shown = true;
    const best = result.best;
    gachaShow.root.classList.remove("phase-shake");
    gachaShow.root.classList.add("phase-reveal", `tier-${best.item.rarity}`);
    if (best.item.rarity === "mythic" || best.item.rarity === "legendary") {
      gachaShow.root.classList.add(`celebrate-${best.item.rarity}`);
    }
    gachaShow.card.classList.remove("hidden");
    gachaShow.skip.classList.add("hidden");
    gachaShow.cont.classList.remove("hidden");
    fillStrip(result.pulls);
    const rank = RARITY_RANK[best.item.rarity] || 0;
    const confetti = { 1: 18, 2: 32, 3: 48, 4: 72 }[rank] || 0;
    if (confetti) spawnConfetti(confetti);
    audio.play(RARITY_ORDER.includes(best.item.rarity) ? best.item.rarity : "common");
  }

  function fillStrip(pulls) {
    gachaShow.strip.replaceChildren();
    if (!pulls || pulls.length < 2) {
      gachaShow.strip.classList.add("hidden");
      return;
    }
    gachaShow.strip.classList.remove("hidden");
    for (const pull of pulls) {
      const pip = el("div", `reveal-pip rarity-${pull.item.rarity}`);
      pip.append(el("strong", null, pull.item.name), el("em", null, RARITY_LABEL[pull.item.rarity]));
      gachaShow.strip.append(pip);
    }
  }

  function closeReveal() {
    gachaShow.root.classList.add("hidden");
    gachaShow._result = null;
    setCurrency(save.currency);
    refreshGacha();
  }

  function buildRates() {
    const screen = el("section", "screen");
    const panel = el("div", "panel panel-wide");
    panel.append(panelHeader("Drop rates", "gacha"));
    const note = el("p", "hint");
    const list = el("div", "drop-table");
    panel.append(note, list);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("gacha-rates", screen);
    screen._bits = { note, list };
  }

  function refreshRates() {
    const banner = getBanner(bannerId);
    const table = dropTable(banner, save);
    const bits = screens.get("gacha-rates")._bits;
    const title = table.featured ? `${banner.name} · ${table.featured.name}` : banner.name;
    const boosts = [];
    if (table.modifiers.charm) boosts.push("charm");
    if ((save.luckMeter || 0) > 0) boosts.push("luck meter");
    if (table.modifiers.streakLuck > 0) boosts.push("streak");
    if (table.modifiers.rareFloor) boosts.push("rare guarantee");
    bits.note.textContent = `${title}. Odds for the next roll${boosts.length ? `, including ${boosts.join(", ")}` : ""}. Pity is included.`;
    bits.list.replaceChildren();
    for (const row of table.rows) {
      const line = el("div", `drop-row${row.featured ? " featured" : ""}`);
      const swatch = el("i", `pip rarity-${row.rarity}`);
      swatch.style.background = row.color;
      line.append(
        swatch,
        el("span", null, `${row.name}${row.featured ? " · featured" : ""}`),
        el("b", null, formatOdds(row.percent)),
      );
      bits.list.append(line);
    }
  }

  function buildHistory() {
    const screen = el("section", "screen");
    const panel = el("div", "panel panel-wide");
    panel.append(panelHeader("Roll history", "gacha"));
    const list = el("div", "history-list");
    panel.append(list);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("gacha-history", screen);
    screen._bits = { list };
  }

  function refreshHistory() {
    const list = screens.get("gacha-history")._bits.list;
    const rows = save.history || [];
    list.replaceChildren();
    if (!rows.length) {
      list.append(el("p", "hint", "No rolls yet. The crate remembers the last 40."));
      return;
    }
    for (const entry of rows) {
      const line = el("div", `history-row rarity-${entry.rarity}`);
      const when = entry.at ? entry.at.slice(0, 16).replace("T", " ") : "";
      line.append(
        el("strong", null, entry.name),
        el("span", null, `${RARITY_LABEL[entry.rarity] || entry.rarity} · ${entry.bannerName || "Crate"}`),
        el("em", null, entry.duplicate ? `+${entry.shards} shards` : "New"),
        el("small", null, when),
      );
      list.append(line);
    }
  }

  function spawnConfetti(count) {
    const colors = ["#FFE14A", "#FF5D8F", "#4C9BFF", "#3DDC97", "#C77DFF", "#fff"];
    for (let i = 0; i < count; i += 1) {
      const bit = el("i", "bit");
      bit.style.left = `${Math.random() * 100}%`;
      bit.style.background = colors[i % colors.length];
      bit.style.animationDelay = `${Math.random() * 0.2}s`;
      bit.style.transform = `rotate(${Math.random() * 80}deg)`;
      gachaShow.confetti.append(bit);
    }
  }

  function later(fn, ms) {
    gachaTimers.push(setTimeout(fn, ms));
  }

  function clearGachaTimers() {
    for (const id of gachaTimers) clearTimeout(id);
    gachaTimers = [];
  }

  function levelNote(type, id) {
    const level = itemLevel(save, type, id);
    const bank = (save.shards && save.shards[`${type}:${id}`]) || 0;
    const cost = shardsToNext(level);
    if (!cost) return `Lv ${level} max`;
    return `Lv ${level} · ${bank}/${cost} shards`;
  }

  function buildCollection() {
    const screen = el("section", "screen");
    const panel = el("div", "panel panel-wide");
    panel.append(panelHeader("Collection", "lobby"));
    panel.append(el("p", "hint", "Owned cards are bright. Duplicates become shards and level the card up."));
    const fighters = el("div", "locker");
    const weapons = el("div", "locker");
    panel.append(el("h3", null, "Fighters"), fighters, el("h3", null, "Blasters"), weapons);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("collection", screen);
    screen._bits = { fighters, weapons };
  }

  function refreshCollection() {
    const bits = screens.get("collection")._bits;
    bits.fighters.replaceChildren(...CHARACTERS.map((character) => lockerCard(character, save.ownedCharacters.includes(character.id), "Fighter")));
    bits.weapons.replaceChildren(...WEAPONS.map((weapon) => lockerCard(weapon, save.ownedWeapons.includes(weapon.id), "Blaster")));
  }

  function lockerCard(item, owned, kind) {
    const card = el("article", `locker-card ${owned ? "owned" : "locked"} rarity-${item.rarity}`);
    const swatch = el("div", "swatch");
    swatch.style.background = item.color || item.colors.body;
    const meta = el("div", "card-meta");
    meta.append(el("em", null, RARITY_LABEL[item.rarity]), el("span", owned ? "own-flag" : "own-flag crate", owned ? "Owned" : "In the crate"));
    const stats = kind === "Fighter" ? characterStats(item) : weaponStats(item);
    const type = kind === "Fighter" ? "character" : "weapon";
    const blurb = kind === "Fighter" && item.perk ? item.perk.blurb : item.tagline;
    card.append(
      swatch,
      el("strong", null, item.name),
      meta,
      el("p", null, owned ? blurb : `${kind} · ${blurb}`),
      el("small", null, owned ? `${stats} · ${levelNote(type, item.id)}` : stats),
    );
    return card;
  }

  function buildSettings() {
    const screen = el("section", "screen");
    const panel = el("div", "panel");
    panel.append(panelHeader("Settings", "lobby"));
    const form = el("div", "settings-form");
    const name = labeled("Nickname", inputField("nickname"));
    const sens = labeled("Look sensitivity", slider("sensitivity", 0.4, 2.2, 0.05));
    const sfx = labeled("Sound", slider("sfx", 0, 1, 0.05));
    const shake = labeled("Screen shake", slider("shake", 0, 1.4, 0.05));
    const quality = choice("Graphics", "quality", [
      { id: "low", label: "Low" },
      { id: "medium", label: "Medium" },
      { id: "high", label: "High" },
    ]);
    const invert = check("Invert look up / down", "invertY");
    const numbers = check("Damage numbers", "damageNumbers");
    const reset = button("Reset collection", "btn-ghost", () => {
      if (!resetArmed) {
        resetArmed = true;
        reset.textContent = "Click again to reset";
        setTimeout(() => {
          resetArmed = false;
          reset.textContent = "Reset collection";
        }, 2500);
        return;
      }
      resetArmed = false;
      deps.onReset();
      show("lobby");
    });
    form.append(name, sens, sfx, shake, quality, invert, numbers, reset);
    panel.append(form, el("p", "hint", "Collection, Popcoins, pity, and these settings stay in local storage on this device."));
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("settings", screen);
    screen._fields = {
      name: name.querySelector("input"),
      sens: sens.querySelector("input"),
      sfx: sfx.querySelector("input"),
      shake: shake.querySelector("input"),
      quality: quality.querySelector(".choice"),
      invert: invert.querySelector("input"),
      numbers: numbers.querySelector("input"),
    };
  }

  function choice(text, key, options) {
    const wrap = el("div", "set-row");
    const group = el("div", "choice");
    for (const option of options) {
      const pick = button(option.label, "btn-small btn-ghost", () => {
        save.settings[key] = option.id;
        deps.persist();
        deps.onSettings();
        refreshSettings();
      });
      pick.dataset.id = option.id;
      group.append(pick);
    }
    wrap.append(el("span", null, text), group);
    return wrap;
  }

  function labeled(text, field) {
    const wrap = el("label", "set-row");
    wrap.append(el("span", null, text), field);
    return wrap;
  }

  function inputField(key) {
    const field = el("input", "field");
    field.maxLength = 16;
    field.addEventListener("change", () => {
      save.settings[key] = sanitizeName(field.value, "You");
      field.value = save.settings[key];
      deps.persist();
      deps.onSettings();
    });
    return field;
  }

  function slider(key, min, max, step) {
    const field = el("input", "slider");
    field.type = "range";
    field.min = String(min);
    field.max = String(max);
    field.step = String(step);
    field.addEventListener("input", () => {
      save.settings[key] = Number(field.value);
      deps.persist();
      deps.onSettings();
    });
    return field;
  }

  function check(text, key) {
    const wrap = el("label", "check");
    const field = el("input");
    field.type = "checkbox";
    field.addEventListener("change", () => {
      save.settings[key] = field.checked;
      deps.persist();
      deps.onSettings();
    });
    wrap.append(field, el("span", null, text));
    return wrap;
  }

  function refreshSettings() {
    const fields = screens.get("settings")._fields;
    fields.name.value = save.settings.nickname;
    fields.sens.value = String(save.settings.sensitivity);
    fields.sfx.value = String(save.settings.sfx);
    fields.shake.value = String(save.settings.shake);
    for (const pick of fields.quality.children) {
      pick.classList.toggle("on", pick.dataset.id === save.settings.quality);
    }
    fields.invert.checked = !!save.settings.invertY;
    fields.numbers.checked = !!save.settings.damageNumbers;
  }

  function buildHud() {
    const rootNode = el("div", "hud hidden");
    const top = el("div", "hud-top");
    const health = el("div", "health-card");
    const face = el("div", "health-face", "P");
    const track = el("div", "health-track");
    const fill = el("div", "health-fill");
    track.append(fill);
    const hp = el("div", "health-num", "100");
    health.append(face, track, hp);
    const match = el("div", "match-card");
    const timer = el("div", "timer", "3:00");
    const objective = el("div", "objective", `First to ${MATCH.killLimit}`);
    match.append(timer, objective);
    const pauseBtn = button("Pause", "btn-small pause-btn", () => deps.onPause());
    top.append(health, match, pauseBtn);
    const score = el("ol", "scoreboard");
    const feed = el("ol", "killfeed");
    const cross = el("div", "crosshair");
    cross.append(el("span"));
    const marker = el("div", "hitmarker");
    const weapon = el("div", "weapon-card");
    const slots = el("div", "weapon-slots");
    const slotBtns = [0, 1].map((index) => {
      const chip = el("button", "slot-chip", "");
      chip.type = "button";
      chip.addEventListener("click", (event) => {
        event.preventDefault();
        if (deps.onSlot) deps.onSlot(index);
      });
      slots.append(chip);
      return chip;
    });
    const weaponName = el("div", "weapon-name", "Pop Pistol");
    const ammo = el("div", "ammo", "12 / 12");
    const reload = el("div", "meter");
    const reloadFill = el("div");
    reload.append(reloadFill);
    const dash = el("div", "dash-meter");
    const dashFill = el("div");
    const dashLabel = el("span", "dash-label", "DASH");
    dash.append(dashLabel, dashFill);
    weapon.append(slots, weaponName, ammo, reload, dash);
    const countdown = el("div", "countdown-banner hidden");
    const streak = el("div", "streak-banner hidden");
    const respawn = el("div", "respawn-banner hidden");
    const aim = el("button", "aim-prompt hidden", "Click to aim");
    aim.type = "button";
    aim.addEventListener("click", () => deps.onAim());
    const look = el("div", "look-zone");
    const touch = el("div", "touch-controls");
    const stick = el("div", "joystick");
    const knob = el("div", "knob");
    stick.append(knob);
    const fire = el("button", "touch-btn fire-btn", "Fire");
    fire.type = "button";
    const dashBtn = el("button", "touch-btn dash-btn", "Dash");
    dashBtn.type = "button";
    const reloadBtn = el("button", "touch-btn reload-btn", "Reload");
    reloadBtn.type = "button";
    const swapBtn = el("button", "touch-btn swap-btn", "Swap");
    swapBtn.type = "button";
    touch.append(stick, fire, dashBtn, reloadBtn, swapBtn);
    rootNode.append(top, score, feed, cross, marker, weapon, countdown, streak, respawn, aim, look, touch);
    return {
      root: rootNode,
      fill,
      hp,
      face,
      health,
      timer,
      objective,
      score,
      feed,
      cross,
      marker,
      weaponName,
      slotBtns,
      ammo,
      reload,
      reloadFill,
      dash,
      dashFill,
      dashLabel,
      countdown,
      streak,
      respawn,
      aim,
      look,
      stick,
      knob,
      fire,
      dashBtn,
      reloadBtn,
      swapBtn,
    };
  }

  function buildPause() {
    const rootNode = el("div", "overlay hidden");
    const card = el("div", "panel pause-card");
    card.append(el("h2", null, "Paused"));
    card.append(el("p", null, "WASD move · mouse aim · click shoot · Shift or right click dash · R reload · 1 2 or Q swap blasters"));
    card.append(button("Resume", "btn-xl", () => deps.onResume()));
    card.append(button("Quit to lobby", "btn-ghost", () => deps.onQuit()));
    rootNode.append(card);
    return { root: rootNode };
  }

  function buildResults() {
    const rootNode = el("div", "overlay hidden");
    const card = el("div", "panel results-card");
    const place = el("div", "place", "1st");
    const team = el("p", "results-team");
    const summary = el("p", "results-summary");
    const stats = el("div", "results-stats");
    const coins = el("div", "results-coins");
    const luck = el("p", "results-luck");
    const board = el("ol", "results-board");
    const actions = el("div", "row-actions");
    actions.append(
      button("Run it back", "btn-xl", () => deps.onRematch()),
      button("Party Crate", "", () => {
        deps.onQuit();
        show("gacha");
      }),
      button("Lobby", "btn-ghost", () => deps.onQuit()),
    );
    card.append(place, team, summary, stats, coins, luck, board, actions);
    rootNode.append(card);
    return { root: rootNode, place, team, summary, stats, coins, luck, board };
  }

  function syncHud(state) {
    const local = state.players.find((player) => player.isLocal);
    if (!local) return;
    const weapon = getWeapon(local.weaponId);
    const pct = Math.max(0, local.health / local.maxHealth);
    hud.fill.style.width = `${pct * 100}%`;
    hud.hp.textContent = String(Math.max(0, Math.ceil(local.health)));
    hud.health.classList.toggle("low", local.alive && pct <= 0.3);
    hud.face.textContent = local.alive ? "P" : "x";
    const seconds = Math.max(0, Math.ceil(state.timeLeft));
    hud.timer.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    if (state.phase === "ended") hud.objective.textContent = "Match over";
    else if (state.teams) {
      const pink = state.players.reduce((sum, player) => sum + (player.team === 0 ? player.kills : 0), 0);
      const blue = state.players.reduce((sum, player) => sum + (player.team === 1 ? player.kills : 0), 0);
      hud.objective.textContent = `Pink ${pink} · Blue ${blue} · first to ${state.killLimit}`;
    } else if (state.mode === "race") hud.objective.textContent = `Race to ${state.killLimit}`;
    else hud.objective.textContent = `First to ${state.killLimit}`;
    hud.slotBtns.forEach((chip, index) => {
      const slot = local.slots && local.slots[index];
      chip.hidden = !slot;
      if (!slot) return;
      chip.textContent = `${index + 1}  ${getWeapon(slot.weaponId).name}`;
      chip.classList.toggle("on", local.slot === index);
    });
    hud.weaponName.textContent = weapon.name;
    hud.reload.classList.remove("on", "heat", "charge");
    if (local.overheatIn > 0) {
      hud.ammo.textContent = "Overheated";
      hud.reload.classList.add("on", "heat");
      hud.reloadFill.style.width = `${(1 - local.overheatIn / (local.overheatMax || weapon.overheatTime || 1)) * 100}%`;
    } else if (weapon.overheat) {
      hud.ammo.textContent = `Heat ${Math.round(local.heat || 0)}`;
      if ((local.heat || 0) > 1) hud.reload.classList.add("on", "heat");
      hud.reloadFill.style.width = `${((local.heat || 0) / (weapon.heatMax || 100)) * 100}%`;
    } else if ((local.charge || 0) > 0.03) {
      hud.ammo.textContent = "Charging";
      hud.reload.classList.add("on", "charge");
      hud.reloadFill.style.width = `${(local.charge / (weapon.chargeTime || 1)) * 100}%`;
    } else if (local.reloadIn > 0) {
      hud.ammo.textContent = "Reloading";
      hud.reload.classList.add("on");
      hud.reloadFill.style.width = `${(1 - local.reloadIn / (local.reloadMax || weapon.reload || 1)) * 100}%`;
    } else {
      hud.ammo.textContent = `${local.ammo} / ${weapon.magazine}`;
      hud.reloadFill.style.width = "0%";
    }
    const character = getCharacter(local.characterId);
    const dashName = character.dash?.label || "DASH";
    const multi = (local.dashChargesMax || 1) > 1;
    const dashReady = multi
      ? local.alive && local.dashCharges > 0 && (local.dashLock || 0) <= 0 && local.dashing <= 0
      : local.alive && local.dashCd <= 0 && local.dashing <= 0;
    let dashPct = 1;
    if (multi && local.dashCharges <= 0) dashPct = 1 - local.dashCd / (local.dashMax || character.dashCooldown || 2.4);
    else if (multi) dashPct = local.dashCharges / local.dashChargesMax;
    else if (local.dashCd > 0) dashPct = 1 - local.dashCd / (local.dashMax || character.dashCooldown || 2.4);
    hud.dashFill.style.width = `${Math.max(0, dashPct) * 100}%`;
    hud.dash.classList.toggle("ready", dashReady);
    hud.dash.classList.toggle("active", local.dashing > 0);
    hud.dashLabel.textContent = local.dashing > 0 ? "ZIP" : dashReady ? (multi ? `${dashName} ${local.dashCharges}` : dashName) : local.dashCd.toFixed(1);
    const spread = (weapon.spread || 0) + (local.bloom || 0);
    hud.cross.style.setProperty("--spread", `${22 + spread * 460}px`);
    hud.cross.classList.toggle("hidden", !local.alive || state.phase !== "playing");

    if (state.phase === "countdown") {
      hud.countdown.classList.remove("hidden");
      hud.countdown.textContent = String(Math.max(1, Math.ceil(state.countdown)));
    } else if (state.events.some((event) => event.type === "go")) {
      hud.countdown.classList.remove("hidden");
      hud.countdown.textContent = "GO!";
      clearTimeout(syncHud.goTimer);
      syncHud.goTimer = setTimeout(() => hud.countdown.classList.add("hidden"), 450);
    } else if (state.phase === "playing") {
      /* GO timer hides it */
    }

    if (!local.alive && state.phase === "playing") {
      hud.respawn.classList.remove("hidden", "shield");
      const who = local.lastAttackerName ? `Popped by ${local.lastAttackerName}` : "Popped!";
      hud.respawn.replaceChildren(
        el("strong", null, who),
        el("span", null, `Back in ${Math.max(0, local.respawnIn).toFixed(1)}s`),
      );
    } else if (local.alive && local.invuln > 0.05 && state.phase === "playing" && local.dashing <= 0) {
      hud.respawn.classList.remove("hidden");
      hud.respawn.classList.add("shield");
      hud.respawn.replaceChildren(el("strong", null, "Spawn shield"));
    } else {
      hud.respawn.classList.add("hidden");
      hud.respawn.classList.remove("shield");
    }

    const ranked = [...state.players].sort((a, b) => {
      if (state.teams && a.team !== b.team) return a.team - b.team;
      return b.kills - a.kills || b.damage - a.damage;
    });
    hud.score.replaceChildren();
    for (const player of ranked) {
      const row = el("li", `${player.isLocal ? "me" : ""} ${state.teams ? `team-${player.team}` : ""}`.trim());
      row.append(el("span", null, player.name), el("b", null, String(player.kills)));
      hud.score.append(row);
    }
  }

  function updateNameplates(list) {
    const seen = new Set();
    for (const plate of list) {
      seen.add(plate.id);
      let node = world.querySelector(`[data-plate="${plate.id}"]`);
      if (!node) {
        node = el("div", "nameplate");
        node.dataset.plate = plate.id;
        node.append(el("span", "np-name"), el("div", "np-bar"));
        node.querySelector(".np-bar").append(el("div"));
        world.append(node);
      }
      node.classList.toggle("hidden", !plate.visible || !plate.alive);
      node.classList.toggle("me", plate.isLocal);
      node.classList.toggle("team-0", plate.team === 0);
      node.classList.toggle("team-1", plate.team === 1);
      node.style.transform = `translate(${plate.x}px, ${plate.y}px)`;
      node.querySelector(".np-name").textContent = plate.name;
      node.querySelector(".np-bar div").style.width = `${Math.max(0, plate.health / plate.maxHealth) * 100}%`;
    }
    for (const node of world.querySelectorAll(".nameplate")) {
      if (!seen.has(node.dataset.plate)) node.remove();
    }
  }

  function spawnDamage(x, y, amount, headshot, hurt) {
    const node = el("div", `floater ${headshot ? "head" : ""} ${hurt ? "hurt" : ""}`.trim(), headshot ? `${amount}!` : String(amount));
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    world.append(node);
    setTimeout(() => node.remove(), 700);
  }

  function flashHit(kind) {
    hud.marker.className = "hitmarker";
    void hud.marker.offsetWidth;
    hud.marker.className = `hitmarker show ${kind}`;
    clearTimeout(flashHit.timer);
    flashHit.timer = setTimeout(() => {
      hud.marker.className = "hitmarker";
    }, kind === "kill" ? 280 : 180);
  }

  function punchCross(kind) {
    hud.cross.classList.remove("firing", "hit", "kill");
    void hud.cross.offsetWidth;
    hud.cross.classList.add(kind);
    clearTimeout(punchCross.timer);
    punchCross.timer = setTimeout(() => hud.cross.classList.remove(kind), kind === "kill" ? 420 : 140);
  }

  function showStreak(count, mine) {
    const labels = { 2: "Double Pop!", 3: "Triple Pop!", 4: "Party Streak!", 5: "Unstoppable!" };
    const text = count >= 6 ? "Popstar!" : labels[count];
    if (!text) return;
    hud.streak.textContent = text;
    hud.streak.classList.remove("hidden", "pop", "mine");
    hud.streak.classList.toggle("mine", !!mine);
    void hud.streak.offsetWidth;
    hud.streak.classList.add("pop");
    clearTimeout(showStreak.timer);
    showStreak.timer = setTimeout(() => hud.streak.classList.add("hidden"), 1400);
  }

  function pushKill(event) {
    const row = el("li", event.localKill ? "mine" : "");
    row.append(
      el("b", null, event.killerName || "Arena"),
      document.createTextNode(" popped "),
      el("span", null, event.victimName || "someone"),
    );
    if (event.streak >= 2) row.append(el("em", null, ` ×${event.streak}`));
    hud.feed.prepend(row);
    killRows.push(row);
    while (hud.feed.children.length > 5) hud.feed.lastChild.remove();
    setTimeout(() => row.remove(), 4600);
  }

  let resultsFrame = 0;

  function showResults(reward) {
    cancelAnimationFrame(resultsFrame);
    const mode = MODES[reward.mode] || MODES.ffa;
    results.place.textContent = placeLabel(reward.place);
    if (reward.teams) {
      const score = `${reward.myTeamScore}–${reward.enemyScore}`;
      results.team.textContent = reward.teamWon
        ? `Your team won ${score}`
        : reward.teamTied
          ? `Teams tied ${score}`
          : `The other team won ${reward.enemyScore}–${reward.myTeamScore}`;
    } else {
      results.team.textContent = `${mode.label} · ${mode.blurb}`;
    }
    results.summary.textContent = reward.bestStreak > 1 ? `Best streak ${reward.bestStreak}` : "Clean round";
    const figures = [
      ["Pops", reward.kills],
      ["Falls", reward.deaths],
      ["Damage", reward.damage],
    ];
    results.stats.replaceChildren();
    const valueNodes = figures.map(([label]) => {
      const cell = el("div", "results-stat");
      const value = el("b", null, "0");
      cell.append(value, el("span", null, label));
      results.stats.append(cell);
      return value;
    });
    results.luck.textContent = `Luck meter ${Math.round(save.luckMeter || 0)} / 100`;
    results.board.replaceChildren();
    reward.ranked.forEach((player, index) => {
      const row = el("li", `${player.isLocal ? "me" : ""} ${reward.teams ? `team-${player.team}` : ""}`.trim());
      const tag = reward.teams ? (player.team === 0 ? "Pink" : "Blue") : "";
      row.append(
        el("span", null, `${index + 1}. ${player.name}${tag ? ` · ${tag}` : ""}`),
        el("b", null, `${player.kills} / ${player.deaths}`),
      );
      results.board.append(row);
    });
    results.root.classList.remove("hidden");
    results.root.classList.toggle("victory", reward.place === 1 || reward.teamWon);
    hud.aim.classList.add("hidden");
    const paint = (t) => {
      valueNodes.forEach((node, index) => {
        node.textContent = String(Math.round(figures[index][1] * t));
      });
      results.coins.textContent = `+${Math.round(reward.coins * t)} Popcoins`;
      results.coins.classList.toggle("popping", t > 0 && t < 1);
    };
    if (reduceMotion) {
      paint(1);
      return;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 900);
      const eased = 1 - (1 - t) ** 3;
      paint(eased);
      if (t < 1) resultsFrame = requestAnimationFrame(step);
      else results.coins.classList.remove("popping");
    };
    resultsFrame = requestAnimationFrame(step);
  }

  function hideResults() {
    cancelAnimationFrame(resultsFrame);
    results.coins.classList.remove("popping");
    results.root.classList.add("hidden");
  }

  function showPause() {
    pause.root.classList.remove("hidden");
  }

  function hidePause() {
    pause.root.classList.add("hidden");
  }

  function showHud() {
    screenRoot.classList.add("hidden");
    hud.root.classList.remove("hidden");
    for (const node of screens.values()) node.classList.add("hidden");
  }

  function hideHud() {
    hud.root.classList.add("hidden");
    hud.feed.replaceChildren();
    hud.streak.classList.add("hidden");
    world.replaceChildren();
    hidePause();
    hideResults();
    gachaShow.root.classList.add("hidden");
  }

  function setAimPrompt(visible) {
    hud.aim.classList.toggle("hidden", !visible);
  }

  setCurrency(save.currency);

  return {
    show,
    toast: showToast,
    setCurrency,
    renderBrowser,
    renderRoom,
    syncHud,
    updateNameplates,
    spawnDamage,
    flashHit,
    punchCross,
    showStreak,
    pushKill,
    showResults,
    hideResults,
    showPause,
    hidePause,
    showHud,
    hideHud,
    setAimPrompt,
    nodes: {
      joystick: hud.stick,
      knob: hud.knob,
      look: hud.look,
      fire: hud.fire,
      dash: hud.dashBtn,
      reload: hud.reloadBtn,
      swap: hud.swapBtn,
    },
  };
}

function trimRate(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatOdds(value) {
  if (value >= 10) return `${trimRate(value)}%`;
  if (value >= 1) return `${value.toFixed(1)}%`;
  return `${value.toFixed(2)}%`;
}
