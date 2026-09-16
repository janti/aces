# Aces Over the Front

Browser-first, turn-based WW1 aerial combat. Core loop: inspect, pick one maneuver per aircraft, EXECUTE, simultaneous resolution, firing during movement.

Full rules: `docs/PROJECT_RULES.md`

## Stack

TypeScript (strict), Phaser, Vite, pnpm, Vitest, ESLint, Prettier.

Browser-first. Capacitor/Tauri later — not in Milestone 1.

## Layout

```
apps/web/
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
- Aircraft stats come from data definitions, never `if (typeId === "camel")` in the engine.
- After each task: tests, `tsc`, lint, web build. Fix failures. Do not expand scope.
