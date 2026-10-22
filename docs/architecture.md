# Architecture

Monorepo layout:

```
apps/web                 Phaser + Vite presentation
packages/game-core       Pure TypeScript game rules (no Phaser)
packages/game-data       Aircraft type definitions
packages/game-ai         Enemy heuristic (legal-maneuver scoring)
packages/shared          Shared constants
```

`game-core` is runnable and testable without a browser. Phaser renders, animates, and takes input. It never stores game rules or decides combat outcomes.

`BattleState` is serializable plain objects. Gameplay RNG is seeded (`createRng`); do not use `Math.random()` for gameplay.

`game-core` owns `resolveTurn` and starting placement (`spawnForces` / `SPAWN_TUNING`). Phaser may only play back returned `BattleEvent`s and then display the resulting `BattleState`. It must not decide where aircraft end up. `game-data` supplies type capabilities by `typeId`. Enemy orders live in `game-ai` (`chooseEnemyOrders`): a seeded legal-maneuver heuristic with five difficulty levels. It is not machine learning or minimax.

Presentation layouts live in `apps/web` (`phone-landscape`, `tablet`, `desktop`). Camera pan/zoom, terrain paint, aircraft sprites, shadows, particles, audio, and the DEBUG overlay are presentation-only; they must not move into `game-core`. Visual RNG (`createVisualRng` / `presentationSeed`) is separate from gameplay `createRng`. Open DEBUG or `?debug=1` for seed, presentation seed, IDs, axial hexes, front paths, terrain regions, particle counts, paths, arcs, execution step, altitude visual scale, and AI scores. `?aiDebug=1` still turns on AI scores. `?altDemo=1` / `?combatDemo=1` are presentation test layouts.

See `docs/visual-direction.md` for Milestone 1.5 altitude cues, combat effects, and presentation tuning. External and original assets are listed in `docs/assets-and-licenses.md`.

## Hex convention

Orientation: **flat-top**.

Coordinates: axial `{ q, r }`. Cube `s = -q - r`.

Direction is `0 | 1 | 2 | 3 | 4 | 5`. Direction 0 is **North**. Indices increase **clockwise**:

| Direction | Compass     | Axial offset |
|-----------|-------------|--------------|
| 0         | North       | `{ q:  0, r: -1 }` |
| 1         | Northeast   | `{ q:  1, r: -1 }` |
| 2         | Southeast   | `{ q:  1, r:  0 }` |
| 3         | South       | `{ q:  0, r:  1 }` |
| 4         | Southwest   | `{ q: -1, r:  1 }` |
| 5         | Northwest   | `{ q: -1, r:  0 }` |

`rotateDirection(dir, steps)` uses the same numbering: positive steps turn clockwise (right).

Screen/pixel conversion belongs in `apps/web`, not `game-core`.

The Milestone 1 battlefield is a **28×16 odd-q** rectangle (odd columns shoved down) stored as axial hexes. Pixel conversion lives in `apps/web/src/hex-layout.ts`.

Aircraft stats live in `packages/game-data` and are looked up by `typeId`. `BattleState` / `AircraftState` are plain JSON-serializable objects in `game-core`. Phaser must not store sprites or screen coordinates in that state.

Maneuver geometry, legality, simultaneous turn resolution, firing, hits, and component damage live in `game-core` (`calculateManeuverPath`, `resolveTurn`, `evaluateFiringOpportunity`, `resolveShot`). After each synchronized movement step, `resolveTurn` emits `FireEvent`s and then `hit`/`miss`/`damage`/`destroyed` from the seeded RNG. Phaser may draw the **player** aircraft's firing arc from `firingArcHexes` and play tracers plus HIT/MISS feedback; it must not invent range, ammo, hit rolls, or damage. Selecting an enemy does not reveal its firing sector. Aircraft types only supply `maneuverIds` and `agility`. The player picks a maneuver, not a destination hex. Presentation stores player orders outside `BattleState` until EXECUTE.
