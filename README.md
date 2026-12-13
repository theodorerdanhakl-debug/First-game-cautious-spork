# Popshot Arena

A cartoony third-person arena shooter with a gacha locker. Version 1 is a single-player game against bots, plus a full lobby for private codes and a public game list. Those rooms run on a mock network so the menus can be played through end to end. Real online play can replace that layer later without rewriting the match.

Open it with any static file server. ES modules do not load from `file://`.

```bash
python3 -m http.server 8080
```

Then visit `http://127.0.0.1:8080`.

There is no npm install and no build step.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys | Left joystick |
| Aim | Mouse (click the arena to capture) | Drag the right side |
| Shoot | Left click | Fire button |
| Dash | Shift or right click | Dash button |
| Reload | R | Reload button |
| Pause | Esc or the Pause button | Pause button |

Dash is a short hop with a ghost trail, speed lines, a camera kick, and a brief moment of invincibility. The weapon card shows DASH when it is ready and the remaining cooldown while it refills.

Matches are free-for-all on Candy Yard: first to 12 pops, or highest score when the 3 minute timer ends. Empty lobby slots are filled with bots. You start with Pip and the Pop Pistol, plus 100 Popcoins.

## Weapons

| Blaster | Feel |
| --- | --- |
| Pop Pistol | Crisp semi-auto hitscan |
| Confetti Cannon | Close-range pellet blast |
| Gumball Lobber | Arcing blob that bounces once and splashes |
| Zap Repeater | Hold to spray; the crosshair blooms |
| Party Popper | Straight-ish rocket with a big splash |

Headshots count on hitscan weapons. The crosshair picks the target, and a wall between the muzzle and that point still blocks the shot. Each blaster has its own recoil kick. The crosshair spreads when you fire and pops when you hit or pop someone.

The lobby Settings screen saves look sensitivity, sound volume, screen shake, and graphics quality (Low, Medium, High) in `localStorage`.

## Gacha

The Party Crate costs 100 Popcoins. Rates are posted on the banner: Common 70, Rare 22, Epic 7, Legendary 1. Epic pity is 10 pulls and legendary pity is 50. Duplicates refund Popcoins. Wins, kills, and simply finishing a match pay out more coins. Collection, pity, currency, and settings are stored in `localStorage` under `popshot-arena-save-v1`.

## Project layout

```
index.html          page shell
style.css           cartoon menus and HUD
js/main.js          boot, match flow, rewards
js/game.js          simulation (no rendering, no DOM)
js/bots.js          strafe, dodge, and shoot
js/renderer.js      Three.js view
js/ui.js            lobby, HUD, gacha animation
js/gacha.js         banners, pity, luck, daily free rolls
js/network.js       NetworkClient + MockNetwork
js/audio.js         procedural sound effects
js/input.js         keyboard, mouse, touch
js/storage.js       localStorage save
js/state.js         serializable snapshots
data/               weapons, fighters, banners, arena, match rules
assets/             local Three.js build, fonts, favicon
```

Three.js r187 is vendored as `assets/three.module.js` and `assets/three.core.js` (MIT). Lilita One and Nunito are under `assets/fonts/` (SIL Open Font License). `wrangler.jsonc` points Cloudflare Workers Builds at this folder so the static site can deploy with no build step.

## Adding content

- Weapon: add an object to `data/weapons.js`. `fireMode` is `"semi"` or `"auto"`. `kind` is `"hitscan"` or `"projectile"`.
- Fighter: add an object to `data/characters.js`. Speed, health, and dash numbers are read by the match. Colors are visual.
- Banner: add an object to `data/banners.js`. The roller already supports `includeIds` (a subset of the catalog), `dailyFreeRolls` (set above 0 to enable a daily free roll), and `save.modifiers.luck` (0 to 1, shifts posted odds upward through `effectiveRates`, which the banner screen uses too).

## Swapping in a real network

`js/network.js` defines `NetworkClient`. The game only calls:

- `createRoom({ name, isPublic, maxPlayers })`
- `joinByCode(code)`
- `listPublicRooms()`
- `leaveRoom()`
- `setReady(ready)`
- `startMatch()`
- `sendPlayerState(snapshot)`
- `on(event, handler)` / `off(event, handler)`

Events are `"room"`, `"rooms"`, and `"matchStart"`. A WebSocket implementation should extend `NetworkClient` and emit those same events. Player and match snapshots from `js/state.js` are plain JSON (`snapshotPlayer`, `snapshotMatch`) with no functions or mesh references, so they can be sent as-is. `MockNetwork` is what the lobby uses today: fake public rooms, simulated players joining the waiting room, and bots filling leftover slots when the match starts.
