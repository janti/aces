# Aces Over the Front

Browser-first, turn-based WW1 aerial combat played as **air chess**. Core loop: inspect, choose which of your aircraft flies, pick its maneuver, FLY; every gun with an enemy in its lane then fires and hits; sides alternate one aircraft at a time, no dice.

The older simultaneous mode (`resolveTurn`) stays in `game-core` for the Milestone 2 mission but is not in the web game.

Full rules: `docs/PROJECT_RULES.md`. Air chess rules: `docs/air-chess.md`.

## Stack

TypeScript (strict), Phaser, Vite, pnpm, Vitest, ESLint, Prettier.

Browser-first. The desktop app (`apps/desktop`) is an **Electron** shell around the web build; it adds no game logic. Capacitor (mobile) later, not yet.

## Layout

```
apps/web/
apps/desktop/
packages/game-core/
packages/game-data/
packages/game-ai/
packages/shared/
docs/
```

## Hard rules

- `game-core` has no Phaser dependency. Pure rules, serializable `BattleState`, seeded RNG. Never `Math.random()` for gameplay.
- Phaser only renders, animates, and takes input. It never decides combat outcomes.
- Players select maneuvers, not destination hexes. Axial hex `{ q, r }`, heading `0–5`.
- Aircraft stats come from data definitions (air chess: the type's `duel` profile), never `if (typeId === "camel")` in the engine.
- Turn order, firing and damage are decided in `game-core` (`applyDuelMove`); the web app only plays back the events.
- After each task: tests, `tsc`, lint, web build. Fix failures. Do not expand scope.
