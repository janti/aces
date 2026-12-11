# Aces Over the Front

**Turn-based World War I dogfighting in the browser.** Plan your Sopwith Camel's maneuvers, hit **EXECUTE**, and watch every aircraft fly the same timeline at once, with guns firing _during_ the movement.

![A 2v2 battle over the Western Front: ghost planes show where each maneuver ends](docs/images/battle-2v2.jpg)

You never pick a destination hex. You pick a **maneuver** (straight, bank, hard turn, climb, dive, sideslip...) and the game shows where it ends. The skill is **predicting where the enemy will fly** and getting there first, ideally on their tail.

- **Simultaneous turns.** You and the AI commit blind; then both resolve step by step.
- **Fixed guns.** Like the real thing, the guns point where the aircraft points. No turret shooting.
- **Get on their tail.** A tail shot is always at least _good_; head-on passes are mostly _snapshots_.
- **Real damage.** Engine, wings, controls and pilot take hits separately and change how you can fly.
- **Five AI pilots**, from _Easy_ to _Ace_, all deterministic from a seed.

### New: Air chess (prototype)

![Air chess: every gun lane is drawn, ghost rings show who would fire](docs/images/air-chess.jpg)

A second mode in the battle picker: **alternating moves, no dice, everything visible.** One aircraft moves at a time and the sides strictly alternate, like chess: you move, the enemy replies. In **Air chess 3v3** you choose which of your three Camels flies each move, and each one flies once per round. Every gun lane is drawn on the board, and after each move every gun with an enemy in its lane fires and hits (double damage from behind). Ghost planes are ringed green if the move lets you fire and red if it puts you in the enemy's guns. Rules: [`docs/air-chess.md`](docs/air-chess.md).

> **Status:** Milestone 1 / 1.5 (1v1 and 2v2 skirmish with full presentation) is playable. Milestone 2, a September 1917 reconnaissance escort mission, is in progress. See [Project status](#project-status).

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

## How to play

<img src="docs/images/menu.jpg" alt="Battle picker: opponent difficulty 1-5 and 1v1 / 2v2" width="420" align="right">

1. **Pick a battle.** Choose **1v1** (Camel vs Albatros), **2v2**, or the **Air chess** duel prototype, and an opponent from **1 Easy** to **5 Ace**. You fly the Camels (C1/C2, south); the AI flies the Albatros (A1/A2, north).
2. **Choose maneuvers by their result.** The selected Camel is surrounded by **ghost planes**: one per legal maneuver, sitting where it would end and facing its final heading. ▲ / ▼ mark climbs and dives. Tap a ghost to queue it.
3. **Chain the turn.** A Camel flies **three maneuvers** per turn (the Albatros flies two). After each pick the ghosts fan out from the end of your path. **UNDO** drops the last one. When the queue is full, the next Camel is selected.
4. **Set fire discipline.** **FIRE ALL** shoots at every chance. **FIRE AIMED** holds snapshots and only fires good or excellent shots, which saves ammo (you have 10 bursts).
5. **EXECUTE.** Everyone flies at once. Guns fire after each synchronized step. Shot quality, HIT/MISS and damage callouts play out, then the next turn begins.

<br clear="right">

| Planning: tap a ghost plane                                                | Queue built, fire set to AIMED                                                            |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ![Ghost planes around the selected Camel](docs/images/planning-ghosts.jpg) | ![Three Straight maneuvers queued with FIRE AIMED](docs/images/fire-discipline-aimed.jpg) |

![The action camera closes in as the two aircraft pass](docs/images/action-camera.jpg)

### Flying tips

- **Point the nose.** Fixed guns cover the nose line out to 3 hexes, plus the hexes beside the nose only at point-blank range.
- **Pivots don't shoot.** A step where the aircraft rotates in place (the start of a hard turn) gives no shot.
- **Speed matters.** Hard turns and climbs cost energy; level flight and dives win it back. At zero energy your options shrink fast.
- **Altitude.** One level of difference still allows a worse shot; two levels blocks it.
- **Don't fly off the map.** Leaving the board takes you out of the fight.

### Camera, sound and controls

The **action camera** frames every living aircraft and follows them during EXECUTE. Zooming or panning (MENU **+ / −**, pinch, wheel, drag) takes manual control, and **FIT** hands it back. Sound starts when you pick a battle; MENU **SOUND ON/OFF** toggles it.

Play is tap-first: no hover, right-click or keyboard needed. Optional desktop shortcuts:

| Key               | Action                                         |
| ----------------- | ---------------------------------------------- |
| `Enter` / `Space` | EXECUTE                                        |
| `Backspace` / `Z` | UNDO last maneuver                             |
| `A`               | Toggle FIRE ALL / AIMED for the selected Camel |
| `M`               | Sound on / off                                 |
| `F`               | Return camera to the automatic action view     |

Playtest notes and checklist: [`docs/playtesting.md`](docs/playtesting.md).

### Debug and presentation layouts

| Query           | Effect                                                      |
| --------------- | ----------------------------------------------------------- |
| `?debug=1`      | Debug overlay (hexes, IDs, seed, paths, arcs, AI scores...) |
| `?aiDebug=1`    | AI scores                                                   |
| `?altDemo=1`    | Presentation layout of altitude 0-4                         |
| `?combatDemo=1` | Head-on layout for testing combat feel                      |

DEBUG is also a button under **MENU**. It is not the player UI.

## Gameplay (Milestone 1)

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

Aircraft are original top-down sprites drawn in code by `scripts/generate-aircraft-art.py` (`camel-top.png`, `albatros-top.png`); wrecks fall back to vector silhouettes. Higher altitude draws **smaller**, and parked aircraft bob gently so they read as airborne. Drifting cloud shadows and a soft lens vignette add depth to the map.

Combat playback (`apps/web/src/combat-effects.ts`) uses short-lived, self-animating effects: flickering muzzle flash, glowing tracer rounds that fly from shooter to target, sparks and spinning debris on hits, a fireball and shock ring on destruction, plus shot-quality callouts and engine-driven smoke.

Audio (`apps/web/src/audio.ts`) runs on a single Web Audio graph (master bus → compressor, with a small reverb send). Licensed samples are decoded once into buffers: the machine gun plays one of 17 measured burst windows with stereo pan by screen position, and the engine is a seamless loop whose pitch rises during EXECUTE and misfires when damaged. Hits, structural damage, explosions, UI clicks, wind, and distant artillery are synthesized. Synth fallbacks cover everything if a sample fails to load.

Visual direction: [`docs/visual-direction.md`](docs/visual-direction.md).  
Asset sources and licenses: [`docs/assets-and-licenses.md`](docs/assets-and-licenses.md).

Aircraft sprites and the painted terrain are original work in this repo. The fallback terrain tiles are CC0 and the Loos–Hulluch aerial is public domain.

Regenerate the aircraft sprites with `python scripts/generate-aircraft-art.py`, and the other processed runtime files with `python scripts/process-m15-assets.py`. Originals live in `apps/web/asset-sources/` (not served by Vite). Runtime files are under `apps/web/public/assets/`.

## Stack

TypeScript (strict), Phaser 4, Vite, pnpm, Vitest, ESLint, Prettier.

Browser-first. Capacitor (iOS/Android) and Tauri (desktop) are architectural options later — **not** in Milestone 1.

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

- **Milestone 1 / 1.5** (tactical dogfight + presentation): playable. This is the baseline and its tests must keep passing.
- **Milestone 2 vertical slice** (RFC Camels escorting an R.E.8, September 1917): checkpoints 1–4 done in `game-core` (missions, territory, R.E.8 + rear gunner, photography). Checkpoint 5 (R.E.8 autopilot) is next. Up-to-date table: [`docs/vertical-slice.md`](docs/vertical-slice.md).

## Development with Claude Code

Development continues with [Claude Code](https://claude.com/claude-code) (the project was started in Cursor; the old `.cursor/rules/` files are kept and imported by `CLAUDE.md`, so the same rules still apply).

- **Rules:** `CLAUDE.md` loads [`AGENTS.md`](AGENTS.md) (hard architecture rules) and the engineering/gameplay/architecture rules. Full product rules: [`docs/PROJECT_RULES.md`](docs/PROJECT_RULES.md).
- **Definition of done** for every task: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` all pass; docs updated where behaviour changed; no scope creep beyond the task.
- **Preview:** `.claude/launch.json` defines a `web` dev server on port **5180** (so it does not clash with a `pnpm dev` already running on 5173). Claude Code's browser preview uses it to play-test changes.
- **Good task size:** one vertical-slice checkpoint, or one focused feel/visual/audio pass, per session. Point Claude at the relevant doc (e.g. "do checkpoint 5 from `docs/vertical-slice.md`").
