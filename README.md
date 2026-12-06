# Aces Over the Front

Browser-first, turn-based World War I aerial combat. You do not pick destination hexes. Each aircraft chooses a **maneuver** (a relative flight path with intermediate steps). After **EXECUTE**, every plane moves on the same timeline, and guns can fire **during** that movement — including mid-maneuver.

The design idea: **predict where the enemy will fly, and put yourself in a firing position.**

Milestone 1 is a playable 1v1 / 2v2 dogfight for gameplay evaluation. Milestone 1.5 adds presentation (Western Front map, top-down aircraft art, audio, camera, and HUD) without changing combat rules. Milestone 2 (a September 1917 reconnaissance escort vertical slice) is in progress — see [Project status](#project-status).

## Requirements

- Node.js **20.19+**
- **pnpm** (this repo is a pnpm workspace; `packageManager` is `pnpm@12.4.2`)

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts the Vite app (usually `http://localhost:5173`). If that port is taken, Vite picks the next free one.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Run the web game |
| `pnpm test` | Vitest (game rules and presentation helpers) |
| `pnpm typecheck` | `tsc --noEmit` across packages |
| `pnpm lint` | ESLint |
| `pnpm build` | Production web build (`apps/web`) |
| `pnpm format` | Prettier |

After implementation work, run **tests, typecheck, lint, and the web build**, and fix failures.

## How to play

1. Choose **1v1** (Camel vs Albatros) or **2v2**, and an AI difficulty **1 Easy** through **5 Ace**.
2. Inspect the board. Callsigns are **C1/C2** (Camels, south) and **A1/A2** (Albatros, north).
3. The first Camel is already selected with its maneuver ring open. Tap a maneuver **around the aircraft** (radial menu). Do not tap a destination hex.
4. A Camel queues several maneuvers per turn (shown as `0/3`). After each pick the ring stays open and moves to the **end of the planned path**, so the next slot is one tap away. When the queue is full, the next unordered Camel is selected automatically. **UNDO** removes the last queued maneuver.
5. When every living Camel has its orders, tap **EXECUTE**.
6. Aircraft fly together in one continuous motion. Forward guns may fire after each synchronized step. Then the next planning phase begins with the ring open again.

A gold ring is the selected Camel. A quieter green ring plus **✓** means that Camel already has an order. EXECUTE stays disabled until all surviving Camels are ordered.

**Camera.** By default an action camera frames all living aircraft, zooming in as they close and following them smoothly during EXECUTE. Zooming or panning yourself (MENU **+ / −**, pinch, wheel, drag) takes manual control; **FIT** hands it back to the action camera. Pan stops at the hex rim, with the south edge cleared of the planning dock. **INFO** and **MENU** collapse like briefing cards.

**Sound.** Audio starts when you pick a battle. MENU **SOUND ON/OFF** toggles it (remembered between sessions).

Play is tap-first: no hover, right-click, or keyboard required. Optional desktop shortcuts:

| Key | Action |
| --- | --- |
| `Enter` / `Space` | EXECUTE |
| `Backspace` / `Z` | UNDO last maneuver |
| `M` | Sound on / off |
| `F` | Return camera to the automatic action view |

Full playtest notes and checklist: [`docs/playtesting.md`](docs/playtesting.md).

### Debug and presentation layouts

| Query | Effect |
| --- | --- |
| `?debug=1` | Debug overlay (hexes, IDs, seed, paths, arcs, AI scores, …) |
| `?aiDebug=1` | AI scores |
| `?altDemo=1` | Presentation layout of altitude 0–4 |
| `?combatDemo=1` | Presentation layout for combat feel |

DEBUG is also a button under **MENU**. It is not the player UI.

## Gameplay (Milestone 1)

- **Board:** 28×16 odd-q hexes, flat-top. Direction `0` is North; headings increase clockwise `0–5`. Coordinates are axial `{ q, r }`.
- **Sides:** Sopwith Camel (tighter turning, agility 3, tight turns) vs Albatros D.V (stable general-purpose, agility 2). Stats come from `packages/game-data` by `typeId` — the combat engine never special-cases `"camel"`.
- **Maneuvers:** Straight, gentle/hard turns, climb, dive, diving banks, sideslips, and (Camel) tight turns. Paths have intermediate steps. Climb/dive change altitude and energy; hard turns cost energy.
- **Altitude** 0–4, **energy** 0–3. One altitude level of difference still allows a worse shot; two levels blocks it.
- **Guns:** Primarily forward, 120° hex cone, range 3. Shot quality is `snapshot` \| `good` \| `excellent`. No realistic ballistics. Ammo is abstract (10 at start).
- **Damage:** Component-based (`engine`, `wings`, `controls`, `pilot`), not a generic HP bar. Damage affects flight. Catastrophic hits can destroy an aircraft outright.
- **Victory:** All enemies destroyed or off the map. Defeat is the same for Camels. A lone remaining Camel can still win.
- **AI:** Heuristic legal-maneuver scoring in `packages/game-ai`, five difficulties. No ML or minimax.
- **Determinism:** Same initial `BattleState` + same seed + same orders → same result. Gameplay never uses `Math.random()`.

Combat details: [`docs/combat-rules.md`](docs/combat-rules.md).

## Architecture

```
apps/web/              Phaser 4 + Vite presentation (input, camera, VFX, HUD)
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

The board is a muted Western Front map: tiled grass/dirt, winding trench belts, no-man's-land with a Loos–Hulluch aerial wash, craters, wire, villages, and supply roads. Terrain is cosmetic. Camels spawn south of the front facing north; Albatros spawn north facing south.

Aircraft use cropped Wikimedia plan-views (`camel-top.png`, `albatros-top.png`); wrecks fall back to vector silhouettes. Higher altitude draws **smaller**, and parked aircraft bob gently so they read as airborne. Drifting cloud shadows and a soft lens vignette add depth to the map.

Combat playback (`apps/web/src/combat-effects.ts`) uses short-lived, self-animating effects: flickering muzzle flash, glowing tracer rounds that fly from shooter to target, sparks and spinning debris on hits, a fireball and shock ring on destruction, plus shot-quality callouts and engine-driven smoke.

Audio (`apps/web/src/audio.ts`) runs on a single Web Audio graph (master bus → compressor, with a small reverb send). Licensed samples are decoded once into buffers: the machine gun plays one of 17 measured burst windows with stereo pan by screen position, and the engine is a seamless loop whose pitch rises during EXECUTE and misfires when damaged. Hits, structural damage, explosions, UI clicks, wind, and distant artillery are synthesized. Synth fallbacks cover everything if a sample fails to load.

Visual direction: [`docs/visual-direction.md`](docs/visual-direction.md).  
Asset sources and licenses: [`docs/assets-and-licenses.md`](docs/assets-and-licenses.md).

Aircraft sprites are **CC BY-SA** (adapted 3-views). Terrain tiles are CC0; the Loos–Hulluch aerial is public domain. In-game INFO credits: “Aircraft: NiD.29 (CC BY-SA 4.0) · Serge Desmet (CC BY-SA 3.0).”

Regenerate processed runtime files with `python scripts/process-m15-assets.py`. Originals live in `apps/web/asset-sources/` (not served by Vite). Runtime files are under `apps/web/public/assets/`.

## Stack

TypeScript (strict), Phaser 4, Vite, pnpm, Vitest, ESLint, Prettier.

Browser-first. Capacitor (iOS/Android) and Tauri (desktop) are architectural options later — **not** in Milestone 1.

## Milestone 1 scope

**In:** 1v1 and 2v2 skirmish, maneuver selection, simultaneous resolution, mid-maneuver firing, component damage, seeded RNG, five AI difficulties, touch-friendly landscape UI, DEBUG overlay, Milestone 1.5 presentation pass.

**Out:** Campaign, squadron management, pilot progression, historical calendar, multiplayer, accounts, backend, cloud saves, monetization, Capacitor/Tauri packaging, final graphics, advanced aerodynamics, large aircraft database, mission editor.

Milestone definition: [`docs/milestone-1.md`](docs/milestone-1.md).

## Documentation

| Doc | Contents |
| --- | --- |
| [`docs/PROJECT_RULES.md`](docs/PROJECT_RULES.md) | Product and engineering rules |
| [`docs/architecture.md`](docs/architecture.md) | Packages, hex convention, `resolveTurn` |
| [`docs/combat-rules.md`](docs/combat-rules.md) | Maneuvers, firing, damage, victory |
| [`docs/playtesting.md`](docs/playtesting.md) | How to play and what to look for |
| [`docs/visual-direction.md`](docs/visual-direction.md) | Map, aircraft, altitude cues, VFX, camera |
| [`docs/assets-and-licenses.md`](docs/assets-and-licenses.md) | Third-party files and attribution |
| [`docs/milestone-1.md`](docs/milestone-1.md) | Milestone 1 in / out |
| [`docs/vertical-slice.md`](docs/vertical-slice.md) | Milestone 2 checkpoints and status |
| [`docs/mission-system.md`](docs/mission-system.md) | Mission framework and objectives |
| [`docs/battlefield-territory.md`](docs/battlefield-territory.md) | Operational board, territory regions |
| [`AGENTS.md`](AGENTS.md) | Short agent-facing summary (hard rules) |
| [`CLAUDE.md`](CLAUDE.md) | Claude Code entry point (imports the agent rules) |

## Project status

- **Milestone 1 / 1.5** (tactical dogfight + presentation): playable. This is the baseline and its tests must keep passing.
- **Milestone 2 vertical slice** (RFC Camels escorting an R.E.8, September 1917): checkpoints 1–4 done in `game-core` (missions, territory, R.E.8 + rear gunner, photography). Checkpoint 5 (R.E.8 autopilot) is next. Up-to-date table: [`docs/vertical-slice.md`](docs/vertical-slice.md).

## Development with Claude Code

Development continues with [Claude Code](https://claude.com/claude-code) (the project was started in Cursor; the old `.cursor/rules/` files are kept and imported by `CLAUDE.md`, so the same rules still apply).

- **Rules:** `CLAUDE.md` loads [`AGENTS.md`](AGENTS.md) (hard architecture rules) and the engineering/gameplay/architecture rules. Full product rules: [`docs/PROJECT_RULES.md`](docs/PROJECT_RULES.md).
- **Definition of done** for every task: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` all pass; docs updated where behaviour changed; no scope creep beyond the task.
- **Preview:** `.claude/launch.json` defines a `web` dev server on port **5180** (so it does not clash with a `pnpm dev` already running on 5173). Claude Code's browser preview uses it to play-test changes.
- **Good task size:** one vertical-slice checkpoint, or one focused feel/visual/audio pass, per session. Point Claude at the relevant doc (e.g. "do checkpoint 5 from `docs/vertical-slice.md`").
