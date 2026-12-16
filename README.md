# Aces Over the Front

**Air chess over the Western Front, in the browser.** Two flights of World War I fighters take turns, one aircraft per move: you fly one, the enemy answers with one. Every gun lane is on the board, every shot hits, and there are no dice. The fight is won by out-flying the other side.

![Squadron battle: ghost planes show where each move ends, gun lanes and the enemy's reach are drawn on the map](docs/images/air-chess-4v4.jpg)

You never pick a destination hex. You pick a **maneuver** (straight, bank, hard turn, climb, dive, Immelmann...) by tapping the **ghost plane** where it ends. The skill is in choosing _which_ aircraft moves and keeping out of the enemy's guns while it does.

- **One aircraft per move, sides alternate.** Each aircraft flies once per round. A ✓ marks the ones that have flown.
- **Fixed guns that always hit.** After every move, each gun with an enemy in its lane fires: 1 hit, or 2 from behind.
- **Clouds for cover.** Nothing fires into, out of or through a cloud, but an aircraft that ducks in must fly out on its next move.
- **Hints on every ghost.** ✛ you fire, ! you are fired on, ⇄ both, ⚠ safe now but the enemy can reach you next. The orange shade is where enemy guns can reach.
- **Four fighter types with real differences:** the turning Camel, the diving SPAD XIII, the fast Albatros D.V and the tight-turning Fokker Dr.I triplane.
- **Five AI pilots**, from _Easy_ to _Ace_, all deterministic from a seed.

Rules in depth: [`docs/air-chess.md`](docs/air-chess.md).

> **Status:** Air chess (1v1 Duel, 2v2 Patrol, 4v4 Squadron) is the game. The older simultaneous-turn rules still live in `game-core` for the Milestone 2 escort-mission work, but the web game no longer offers them. See [Project status](#project-status).

## Quick start

Requirements: Node.js **20.19+** and **pnpm** (`packageManager` is `pnpm@12.4.2`).

```bash
pnpm install
pnpm dev
```

Open the address Vite prints (usually `http://localhost:5173`).

| Command          | Purpose                                          |
| ---------------- | ------------------------------------------------ |
| `pnpm dev`       | Run the web game                                 |
| `pnpm test`      | Vitest (game rules, AI and presentation helpers) |
| `pnpm typecheck` | `tsc --noEmit` across packages                   |
| `pnpm lint`      | ESLint                                           |
| `pnpm build`     | Production web build (`apps/web`)                |
| `pnpm format`    | Prettier                                         |

### Desktop app (Windows)

`apps/desktop` wraps the web build in Electron. The first run downloads Electron.

| Command (in `apps/desktop`) | Purpose                                                             |
| --------------------------- | ------------------------------------------------------------------- |
| `pnpm start`                | Build the web game and open it in a desktop window (F12: dev tools) |
| `pnpm dist`                 | Installer and portable `.exe` in `apps/desktop/release`             |
| `pnpm dist:dir`             | Unpacked app only (`release/win-unpacked`), quicker for testing     |

The packaged app starts fullscreen (**F11** toggles), has **QUIT** on the title screen and in the battle MENU (with a confirmation mid-battle; a campaign is saved after every sortie), lets the music start without a click, and keeps its saves in the app's own profile. The `.exe` files are not code-signed, so Windows SmartScreen warns on first launch. The icon comes from `scripts/generate-app-icon.py`.

## How to play

<img src="docs/images/menu.jpg" alt="Title screen: dusk dogfight over the front, with New campaign, Quick battle and How to play" width="420" align="right">

1. **Pick an opponent and a battle.** The title screen offers **New campaign** (or **Continue campaign**), **Quick battle**, **Training flight** and **How to play**; new players should start with Training flight, a duel where an instructor explains each step; enemy pilots run from **Easy** to **Ace**. In Quick battle, **Duel** is a 1v1 Camel against an Albatros. **Patrol** is a mixed 2v2 (Camel and SPAD against Albatros and Dr.I). **Squadron** is the full 4v4 (three Camels and a SPAD against three Albatroses and a Dr.I). You fly the allied side from the south.
2. **Choose who flies.** On your move, tap any of your aircraft that has not flown this round.
3. **Tap a ghost.** One ghost per legal maneuver, at its end pose; ▲ / ▼ mark climbs and dives. The picked ghost turns gold and the dock says what it leads to. Tap it again (or **FLY**) to fly it; **CANCEL** takes the pick back.
4. **Watch the answer.** The enemy flies one aircraft back, and so on. When one side has flown everything in a round, the other flies its remaining aircraft in a row.
5. **Win** by shooting down or chasing off every enemy aircraft. **HOW TO PLAY** in the menu has the rules, the hint legend, **How to win** (ten strategy tips: reading the rings, staying out of the orange shade, tail shots, when to trade, altitude, clouds, the Immelmann, board edges, choosing who flies, and each aircraft's strength) and an aircraft guide.

<br clear="right">

| Aircraft      | Side    | Character                                                       | Hits |
| ------------- | ------- | --------------------------------------------------------------- | ---- |
| Sopwith Camel | Allied  | Turn fighter: hard turns both ways, tight right                 | 3    |
| SPAD XIII     | Allied  | Fast diver: full throttle and diving turns, no level turns      | 3    |
| Albatros D.V  | Central | Energy fighter: full throttle and diving turns                  | 3    |
| Fokker Dr.I   | Central | Triplane dogfighter: tight turns both ways, short guns, no dive | 3    |

### Campaign

**New campaign** on the title screen starts five sorties with one squadron of four (three Camels and a SPAD), against the opponent level picked at the start. Before each sortie a briefing shows the enemy flight and lets you choose who flies (two, then three, then all four). Pilots keep their damage between sorties: a pilot who flew gets one hit repaired, a pilot who rested is fully repaired. Each victory goes to the pilot who landed the last hit. Two victories make a **veteran**, who is fully repaired after every sortie; five make an **ace**, who also flies with a fourth heart. A pilot shot down is gone, and a rookie Camel takes the empty seat. Progress is saved in the browser after every sortie (**Continue campaign**), and the last briefing gives the squadron a rating.

### Camera, sound and controls

The **action camera** frames every living aircraft and follows the moves. Zooming or panning (MENU **+ / −**, pinch, wheel, drag) takes manual control, and **FIT** hands it back. Sound starts when you pick a battle; MENU **SOUND ON/OFF** toggles it. MENU also has **RESTART**, **MAIN MENU**, **HOW TO PLAY** and **OPTIONS** (also on the title screen): music and effects volume, and battle speed (Normal, Fast 1.6×, Fastest 2.5×) for moves, shots and the enemy's turns. Options are saved in the browser; **INFO** shows the selected aircraft, both rosters and a log of the last exchange. The bar at the top counts both flights and the round.

Stuck? **HINT** next to CANCEL asks the enemy's own search (at Regular strength) for a move for you: it selects the aircraft and the ghost, and you still decide whether to FLY.

Play is tap-first: no hover, right-click or keyboard needed. Optional desktop shortcuts:

| Key                       | Action                                     |
| ------------------------- | ------------------------------------------ |
| `Enter` / `Space`         | FLY the picked move                        |
| `Backspace` / `Z` / `Esc` | CANCEL the pick                            |
| `T`                       | HINT: suggest a move                       |
| `H` / `?`                 | How to play                                |
| `M`                       | Sound on / off                             |
| `F`                       | Return camera to the automatic action view |

Playtest notes and checklist: [`docs/playtesting.md`](docs/playtesting.md).

### Debug and direct links

| Query         | Effect                                             |
| ------------- | -------------------------------------------------- |
| `?battle=4v4` | Skip the title screen (`1v1`, `2v2` or `4v4`)      |
| `?debug=1`    | Debug overlay (hexes, IDs, seed, AI evaluation...) |
| `?aiDebug=1`  | AI evaluation                                      |

DEBUG is also a button under **MENU**. It is not the player UI.

## The older simultaneous rules (Milestone 1, engine only)

The web game used to resolve both sides' orders at once. Those rules are still in `game-core` (`resolveTurn`) and `game-ai` (`chooseEnemyOrders`), with their tests, because the Milestone 2 escort mission builds on them; the web app no longer offers them.

- **Board:** 28×16 odd-q hexes, flat-top. Direction `0` is North; headings increase clockwise `0–5`. Coordinates are axial `{ q, r }`.
- **Sides:** Sopwith Camel (tighter turning, agility 3, tight turns) vs Albatros D.V (stable general-purpose, agility 2). Stats come from `packages/game-data` by `typeId` — the combat engine never special-cases `"camel"`.
- **Maneuvers:** Straight, gentle/hard turns, climb, dive, diving banks, sideslips, and (Camel) tight turns. Paths have intermediate steps. Climb/dive change altitude and energy; hard turns cost energy; straight level flight regains 1 energy.
- **Altitude** 0–4, **energy** 0–3. One altitude level of difference still allows a worse shot; two levels blocks it.
- **Guns:** Fixed forward guns fire down a **gun lane**: the nose line out to range 3, plus the cone-edge hexes at range 1. No shot on a step where the aircraft pivots in place. Rear flexible guns (R.E.8 observer) use a full rear 120° cone. Shot quality is `snapshot` \| `good` \| `excellent`: tail aspect is rewarded and always at least good, head-on is penalized. Fire discipline per order: `any` or `aimed` (hold snapshots). Ammo is abstract (10 at start).
- **Damage:** Component-based (`engine`, `wings`, `controls`, `pilot`), not a generic HP bar. Damage affects flight. Catastrophic hits can destroy an aircraft outright.
- **Victory:** All enemies destroyed or off the map. Defeat is the same for Camels. A lone remaining Camel can still win.
- **AI:** Heuristic legal-maneuver scoring in `packages/game-ai`, five difficulties. It plays by the same gun rules, avoids pointing itself at the map edge, and switches to aimed fire when low on ammo. No ML or minimax.
- **Determinism:** Same initial `BattleState` + same seed + same orders → same result. Gameplay never uses `Math.random()`.

Combat details: [`docs/combat-rules.md`](docs/combat-rules.md).

## Architecture

```
apps/web/              Phaser 4 + Vite presentation (input, camera, VFX, HUD)
apps/desktop/          Electron shell around the web build (Windows app)
packages/game-core/    Pure TypeScript rules (no Phaser)
packages/game-data/    Aircraft type definitions
packages/game-ai/      Enemy heuristic
packages/shared/       Shared constants
docs/
```

**Hard split:** `game-core` owns hex logic, aircraft, maneuvers, serializable `BattleState`, orders, `resolveTurn`, firing, damage, and seeded RNG. It must be testable without a browser.

Phaser **renders, animates, and takes input**. It plays back `BattleEvent`s (`move`, `fire`, `hit`, `miss`, `damage`, `destroyed`, …). It never decides combat outcomes, never stores sprites or screen coordinates in `BattleState`, and never invents range, ammo, or hit rolls.

Visual map paint, camera, particles, and audio use a separate **visual RNG** (`createVisualRng` / `presentationSeed`) so the terrain does not consume combat entropy.

See [`docs/architecture.md`](docs/architecture.md) and [`docs/PROJECT_RULES.md`](docs/PROJECT_RULES.md).

## Presentation (Milestone 1.5)

The board is a painted Western Front map (`apps/web/src/terrain-painter.ts`): a farmland patchwork with hedgerows and woods, roads and villages that turn to rubble near the line, a cratered no-man's-land with flooded shell holes, zigzag trenches with sandbag parapets, communication trenches and barbed wire. Terrain is cosmetic. Camels spawn south of the front facing north; Albatros spawn north facing south.

Aircraft are original top-down sprites drawn in code by `scripts/generate-aircraft-art.py` (`camel-top.png`, `spad-top.png`, `albatros-top.png`, `fokker-dr1-top.png`); wrecks fall back to vector silhouettes. Higher altitude draws **larger** and drops a longer dashed line to the aircraft's shadow; a bar badge shows each aircraft's altitude (0–4), red on enemies within firing altitude of your selected aircraft and grey on those out of reach. Parked aircraft bob gently so they read as airborne. Drifting cloud shadows and a soft lens vignette add depth to the map.

Combat playback (`apps/web/src/combat-effects.ts`) uses short-lived, self-animating effects: flickering muzzle flash, glowing tracer rounds that fly from shooter to target, sparks and spinning debris on hits, a fireball and shock ring on destruction, plus shot-quality callouts and engine-driven smoke.

Audio (`apps/web/src/audio.ts`) runs on a single Web Audio graph (master bus → compressor, with a small reverb send). Licensed samples are decoded once into buffers: the machine gun plays one of 17 measured burst windows with stereo pan by screen position, and the engine is a seamless loop whose pitch rises during EXECUTE and misfires when damaged. Hits, structural damage, explosions, UI clicks, wind, and distant artillery are synthesized. Synth fallbacks cover everything if a sample fails to load.

Visual direction: [`docs/visual-direction.md`](docs/visual-direction.md).  
Asset sources and licenses: [`docs/assets-and-licenses.md`](docs/assets-and-licenses.md).

Aircraft sprites and the painted terrain are original work in this repo. The fallback terrain tiles are CC0 and the Loos–Hulluch aerial is public domain.

Regenerate the aircraft sprites with `python scripts/generate-aircraft-art.py`, and the other processed runtime files with `python scripts/process-m15-assets.py`. Originals live in `apps/web/asset-sources/` (not served by Vite). Runtime files are under `apps/web/public/assets/`.

## Stack

TypeScript (strict), Phaser 4, Vite, pnpm, Vitest, ESLint, Prettier.

Browser-first. The desktop app is an Electron shell (`apps/desktop`); Capacitor (iOS/Android) remains an option for later.

## Milestone 1 scope

**In:** 1v1 and 2v2 skirmish, maneuver selection, simultaneous resolution, mid-maneuver firing, component damage, seeded RNG, five AI difficulties, touch-friendly landscape UI, DEBUG overlay, Milestone 1.5 presentation pass.

**Out:** Campaign, squadron management, pilot progression, historical calendar, multiplayer, accounts, backend, cloud saves, monetization, Capacitor/Tauri packaging, final graphics, advanced aerodynamics, large aircraft database, mission editor.

Milestone definition: [`docs/milestone-1.md`](docs/milestone-1.md).

## Documentation

| Doc                                                              | Contents                                          |
| ---------------------------------------------------------------- | ------------------------------------------------- |
| [`docs/PROJECT_RULES.md`](docs/PROJECT_RULES.md)                 | Product and engineering rules                     |
| [`docs/architecture.md`](docs/architecture.md)                   | Packages, hex convention, `resolveTurn`           |
| [`docs/combat-rules.md`](docs/combat-rules.md)                   | Maneuvers, firing, damage, victory                |
| [`docs/air-chess.md`](docs/air-chess.md)                         | Air chess: alternating-move duel prototype        |
| [`docs/playtesting.md`](docs/playtesting.md)                     | How to play and what to look for                  |
| [`docs/visual-direction.md`](docs/visual-direction.md)           | Map, aircraft, altitude cues, VFX, camera         |
| [`docs/assets-and-licenses.md`](docs/assets-and-licenses.md)     | Third-party files and attribution                 |
| [`docs/milestone-1.md`](docs/milestone-1.md)                     | Milestone 1 in / out                              |
| [`docs/vertical-slice.md`](docs/vertical-slice.md)               | Milestone 2 checkpoints and status                |
| [`docs/mission-system.md`](docs/mission-system.md)               | Mission framework and objectives                  |
| [`docs/battlefield-territory.md`](docs/battlefield-territory.md) | Operational board, territory regions              |
| [`AGENTS.md`](AGENTS.md)                                         | Short agent-facing summary (hard rules)           |
| [`CLAUDE.md`](CLAUDE.md)                                         | Claude Code entry point (imports the agent rules) |

## Project status

- **Air chess** (1v1, 2v2, 4v4 with four fighter types, clouds, five-sortie campaign): the playable game.
- **Milestone 1 / 1.5** (simultaneous dogfight engine + presentation): the engine and its tests remain in `game-core`; the presentation is shared with air chess.
- **Milestone 2 vertical slice** (RFC Camels escorting an R.E.8, September 1917): checkpoints 1–4 done in `game-core` (missions, territory, R.E.8 + rear gunner, photography). Checkpoint 5 (R.E.8 autopilot) is next. Up-to-date table: [`docs/vertical-slice.md`](docs/vertical-slice.md).

## Development with Claude Code

Development continues with [Claude Code](https://claude.com/claude-code) (the project was started in Cursor; the old `.cursor/rules/` files are kept and imported by `CLAUDE.md`, so the same rules still apply).

- **Rules:** `CLAUDE.md` loads [`AGENTS.md`](AGENTS.md) (hard architecture rules) and the engineering/gameplay/architecture rules. Full product rules: [`docs/PROJECT_RULES.md`](docs/PROJECT_RULES.md).
- **Definition of done** for every task: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` all pass; docs updated where behaviour changed; no scope creep beyond the task.
- **Preview:** `.claude/launch.json` defines a `web` dev server on port **5180** (so it does not clash with a `pnpm dev` already running on 5173). Claude Code's browser preview uses it to play-test changes.
- **Good task size:** one vertical-slice checkpoint, or one focused feel/visual/audio pass, per session. Point Claude at the relevant doc (e.g. "do checkpoint 5 from `docs/vertical-slice.md`").
