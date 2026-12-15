/**
 * Every screen and the in-match HUD. Gameplay stays in js/game.js;
 * this file only draws DOM and reports button presses.
 */
import { BANNERS, RARITY_LABEL, getBanner } from "../data/banners.js";
import { CHARACTERS, characterStats, getCharacter } from "../data/characters.js";
import { WEAPONS, getWeapon, weaponStats } from "../data/weapons.js";
import { DIFFICULTIES, MATCH } from "../data/match.js";
import { performPull, freeRollsLeft, effectiveRates, getPity, catalog } from "./gacha.js";
import { placeLabel } from "./rewards.js";
import { sanitizeName } from "./storage.js";

const RARITY_RANK = { common: 0, rare: 1, epic: 2, legendary: 3 };

export function createUI(deps) {
  const { save, audio, network } = deps;
  const root = document.getElementById("app");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const screens = new Map();
  let gachaTimers = [];
  let resetArmed = false;
  let editingWeapon = "primary";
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
  buildLoadout();
  buildCollection();
  buildSettings();

  function show(name) {
    for (const [id, node] of screens) node.classList.toggle("hidden", id !== name);
    screenRoot.classList.toggle("hidden", !screens.has(name));
    if (name === "gacha") refreshGacha();
    if (name === "collection") refreshCollection();
    if (name === "loadout") refreshLoadout();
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
      text.append(el("div", "brand-name", "Popshot Arena"), el("div", "brand-sub", "Free-for-all. Extra bouncy."));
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
    crate.append(el("div", "kicker", "Party Crate"), el("div", "teaser-title", "Roll for fighters and blasters"), el("p", null, "100 Popcoins a pull. Pity is posted on the banner."));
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

    const foot = el("footer", "lobby-foot", "Version 1  ·  Candy Yard");
    screen.append(bar, grid, side, foot);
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
    const diffLabel = el("span", "field-label", "Bot mood");
    const diff = el("div", "segment");
    for (const entry of Object.values(DIFFICULTIES)) {
      const chip = el("button", "seg", entry.label);
      chip.type = "button";
      chip.dataset.id = entry.id;
      chip.addEventListener("click", () => {
        audio.play("ui");
        save.settings.difficulty = entry.id;
        for (const node of diff.children) node.classList.toggle("on", node === chip);
        deps.persist();
      });
      diff.append(chip);
    }
    const start = button("Start match", "btn-xl", () => {
      deps.onPlayBots({
        characterId: save.settings.characterId,
        weaponId: save.settings.weaponId,
        weaponId2: save.settings.weaponId2,
        bots: save.settings.bots,
        difficulty: save.settings.difficulty,
      });
    });
    panel.append(summary, change, botsLabel, bots, diffLabel, diff, start);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("bots", screen);
    screen._rows = { summary, diff };
  }

  function refreshBots() {
    const screen = screens.get("bots");
    const { summary, diff } = screen._rows;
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
    for (const node of diff.children) node.classList.toggle("on", node.dataset.id === save.settings.difficulty);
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
      detail: characterStats(character),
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
      detail: weaponStats(weapon),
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
    const layout = el("div", "gacha-layout");
    const stage = el("div", "gacha-stage");
    stage.append(el("div", "crate-art"), el("h3", "banner-name", "Party Crate"), el("p", "banner-blurb", ""));
    const roll = button("Roll · 100", "btn-xl roll-btn", () => doRoll());
    const balance = el("p", "balance-line");
    stage.append(roll, balance);
    const side = el("div", "gacha-side");
    side.append(el("h3", null, "Drop rates"));
    const rates = el("div", "rate-list");
    const pity = el("div", "pity-line");
    const pool = el("div", "pool-list");
    side.append(rates, pity, el("h3", null, "In the crate"), pool);
    layout.append(stage, side);
    panel.append(layout);
    screen.append(panel);
    screenRoot.append(screen);
    screens.set("gacha", screen);
    screen._bits = { roll, balance, rates, pity, pool, blurb: stage.querySelector(".banner-blurb") };
  }

  function refreshGacha() {
    const banner = getBanner("party-crate");
    const bits = screens.get("gacha")._bits;
    bits.blurb.textContent = banner.blurb;
    const rates = effectiveRates(banner, save.modifiers);
    bits.rates.replaceChildren();
    for (const rarity of ["common", "rare", "epic", "legendary"]) {
      const row = el("div", "rate-row");
      const label = el("span", null, RARITY_LABEL[rarity]);
      const track = el("div", "rate-track");
      const fill = el("div", `rate-fill rarity-${rarity}`);
      fill.style.width = `${rates[rarity]}%`;
      track.append(fill);
      const num = el("span", null, `${trimRate(rates[rarity])}%`);
      row.append(label, track, num);
      bits.rates.append(row);
    }
    const pity = getPity(save, banner.id);
    bits.pity.replaceChildren(
      el("span", null, `Epic pity ${pity.sinceEpic}/${banner.pity.epic}`),
      el("span", null, `Legendary pity ${pity.sinceLegendary}/${banner.pity.legendary}`),
    );
    const free = freeRollsLeft(banner, save);
    if (free > 0) bits.roll.textContent = "Free roll";
    else if (save.currency < banner.cost) bits.roll.textContent = `Need ${banner.cost}`;
    else bits.roll.textContent = `Roll · ${banner.cost}`;
    bits.roll.disabled = free <= 0 && save.currency < banner.cost;
    bits.balance.textContent = free > 0
      ? `${free} free roll${free === 1 ? "" : "s"} today · ${save.currency} Popcoins`
      : `${save.currency} Popcoins`;
    const groups = { common: [], rare: [], epic: [], legendary: [] };
    for (const item of catalog()) groups[item.rarity].push(item);
    bits.pool.replaceChildren();
    for (const rarity of ["legendary", "epic", "rare", "common"]) {
      const line = el("p", "pool-line");
      line.append(el("strong", null, `${RARITY_LABEL[rarity]}: `));
      line.append(document.createTextNode(groups[rarity].map((item) => item.name).join(", ")));
      bits.pool.append(line);
    }
  }

  function doRoll() {
    const banner = BANNERS[0];
    const result = performPull(save, banner);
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
    const skip = button("Skip", "btn-small btn-ghost", () => finishReveal());
    const cont = button("Nice!", "btn-xl hidden", () => closeReveal());
    const confetti = el("div", "confetti");
    rootNode.append(confetti, crate, card, skip, cont);
    return { root: rootNode, crate, card, rarity, name, kind, extra, skip, cont, confetti };
  }

  function playReveal(result) {
    clearGachaTimers();
    const overlay = gachaShow.root;
    overlay.className = "gacha-overlay";
    gachaShow.card.classList.add("hidden");
    gachaShow.cont.classList.add("hidden");
    gachaShow.skip.classList.remove("hidden");
    gachaShow.confetti.replaceChildren();
    gachaShow.rarity.textContent = RARITY_LABEL[result.item.rarity];
    gachaShow.name.textContent = result.item.name;
    gachaShow.kind.textContent = result.item.type === "weapon" ? "Blaster" : "Fighter";
    gachaShow.extra.textContent = result.duplicate
      ? `Duplicate · +${result.coinsGained} Popcoins`
      : "New!";
    gachaShow.card.style.setProperty("--reveal", result.item.color);
    overlay.classList.add(`tier-${result.item.rarity}`);
    gachaShow._result = result;
    if (reduceMotion) {
      finishReveal();
      return;
    }
    overlay.classList.add("phase-shake");
    const beats = result.item.rarity === "legendary" ? 8 : result.item.rarity === "epic" ? 6 : 4;
    for (let i = 0; i < beats; i += 1) {
      later(() => audio.play("gachaTick"), 140 + i * (result.celebration === "legendary" ? 150 : 110));
    }
    later(() => {
      overlay.classList.remove("phase-shake");
      overlay.classList.add("phase-burst");
    }, 180 + beats * 120);
    later(() => finishReveal(), 520 + beats * 120);
  }

  function finishReveal() {
    clearGachaTimers();
    const result = gachaShow._result;
    if (!result) return;
    gachaShow.root.classList.remove("phase-shake");
    gachaShow.root.classList.add("phase-reveal");
    gachaShow.card.classList.remove("hidden");
    gachaShow.skip.classList.add("hidden");
    gachaShow.cont.classList.remove("hidden");
    const rank = RARITY_RANK[result.item.rarity];
    if (rank >= 1) spawnConfetti(rank >= 3 ? 48 : rank === 2 ? 32 : 18);
    sting(result.item.rarity);
    gachaShow._result = null;
  }

  function sting(rarity) {
    audio.play(rarity === "legendary" || rarity === "epic" || rarity === "rare" || rarity === "common" ? rarity : "common");
  }

  function closeReveal() {
    gachaShow.root.classList.add("hidden");
    setCurrency(save.currency);
    refreshGacha();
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

  function buildCollection() {
    const screen = el("section", "screen");
    const panel = el("div", "panel panel-wide");
    panel.append(panelHeader("Collection", "lobby"));
    panel.append(el("p", "hint", "Owned cards are bright. Crate cards stay tinted by rarity and say In the crate."));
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
    const blurb = kind === "Fighter" && item.perk ? item.perk.blurb : item.tagline;
    card.append(
      swatch,
      el("strong", null, item.name),
      meta,
      el("p", null, owned ? blurb : `${kind} · ${blurb}`),
      el("small", null, stats),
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
    const summary = el("p", "results-summary");
    const coins = el("div", "results-coins");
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
    card.append(place, summary, coins, board, actions);
    rootNode.append(card);
    return { root: rootNode, place, summary, coins, board };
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
    hud.objective.textContent = state.phase === "ended" ? "Match over" : `First to ${state.killLimit}`;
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

    const ranked = [...state.players].sort((a, b) => b.kills - a.kills || b.damage - a.damage);
    hud.score.replaceChildren();
    for (const player of ranked) {
      const row = el("li", player.isLocal ? "me" : "");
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

  function showResults(reward) {
    results.place.textContent = placeLabel(reward.place);
    results.summary.textContent = `${reward.kills} pops · ${reward.deaths} falls · ${reward.damage} damage`;
    results.coins.textContent = `+${reward.coins} Popcoins`;
    results.board.replaceChildren();
    reward.ranked.forEach((player, index) => {
      const row = el("li", player.isLocal ? "me" : "");
      row.append(
        el("span", null, `${index + 1}. ${player.name}`),
        el("b", null, `${player.kills} / ${player.deaths}`),
      );
      results.board.append(row);
    });
    results.root.classList.remove("hidden");
    results.root.classList.toggle("victory", reward.place === 1);
    hud.aim.classList.add("hidden");
  }

  function hideResults() {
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
