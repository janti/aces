# Aces Over the Front — Project Rules

You are the primary implementation agent for this repository.

We are building a browser-first, turn-based World War I aerial combat strategy game.

The core gameplay is **air chess**: alternating maneuvers on a hex grid, with full information and no dice.

The player does not select destination hexes. Aircraft select maneuvers representing flight paths.

The core gameplay loop is:

1. Inspect the tactical situation. Every gun lane is visible.
2. On your move, choose which of your aircraft flies (one that has not flown this round).
3. Select one maneuver for it.
4. FLY: the aircraft flies its maneuver.
5. After the move, every gun with an enemy in its lane fires and hits.
6. The enemy AI answers with one aircraft of its own.
7. Sides keep alternating. Each aircraft flies once per round; a side with aircraft left over flies them in a row at the end of the round.

The central gameplay idea is:

"Choose who moves, and maneuver into a firing position without leaving yourself in the enemy's guns."

Full mode rules: `docs/air-chess.md`.

## Technology

Use:

- TypeScript
- Phaser
- Vite
- pnpm
- Vitest
- ESLint
- Prettier

Use strict TypeScript.

Development is browser-first.

The desktop app is **Electron** (`apps/desktop`): a thin shell that serves the web build (`apps/web/dist`) from a private `app://game` origin, with no menu bar, F11 fullscreen, and a preload bridge (`window.acesDesktop`) that only exposes quitting. Game logic, rendering and saves stay in the web app; the shell must not grow game features. Desktop-only UI (QUIT) is shown only when the bridge exists, so the browser build is unchanged.

The architecture must also allow the same game to later be packaged with Capacitor for iOS/Android. Do NOT implement Capacitor yet.

## Repository architecture

Prefer:

```
apps/
  web/

packages/
  game-core/
  game-data/
  game-ai/
  shared/

docs/
```

## Critical architecture rule

`game-core` MUST NOT depend on Phaser.

game-core contains pure TypeScript game rules:

- hex logic
- aircraft state
- maneuvers
- battle state
- orders
- turn order and move resolution
- firing
- damage
- deterministic RNG

Phaser is only responsible for:

- rendering
- animation
- input
- visual effects
- presentation

Never store Phaser objects, sprites, scenes, screen coordinates, input state or animation state inside game-core.

Game-core should be runnable and testable without a browser.

## Determinism

Never use Math.random() for gameplay.

Use seeded deterministic RNG.

Same initial state + same seed + same orders must produce the same result.

## State

BattleState must remain serializable.

Prefer plain serializable objects over class instances containing hidden state.

Do not put derived visual state into BattleState.

## Hex grid

Use axial coordinates:

```ts
interface Hex {
  q: number;
  r: number;
}
```

Directions:

```ts
type Direction = 0 | 1 | 2 | 3 | 4 | 5;
```

Choose either pointy-top or flat-top hexes and use the convention consistently.

Screen-coordinate conversion belongs to the presentation layer, not game-core.

## Aircraft

Aircraft have at minimum:

- id
- side
- typeId
- hex
- heading
- altitude
- energy
- ammo
- damage
- destroyed

In air chess, hit points live in the duel state (`DuelState.hits`); energy, ammo and component damage are not used.

Aircraft characteristics must come from data definitions.

Never scatter logic such as:

```ts
if (aircraft.typeId === "camel")
```

through the combat engine.

## Maneuvers

Aircraft do not select destination hexes.

They select maneuvers.

Maneuvers define relative flight paths consisting of intermediate steps.

Intermediate steps are important because firing occurs DURING movement.

Aircraft types determine which maneuvers are available. In air chess this comes from the type's duel profile (`duel` on the aircraft definition).

## Altitude

Use discrete tactical altitude:

0–4.

## Energy

Air chess has no energy economy. The simultaneous engine (below) uses discrete energy:

0–3.

Examples:

Dive:
altitude -1
energy +1

Climb:
altitude +1
energy -1

Hard Turn:
energy -1

Keep all important numbers easy to tune.

## Turn structure

Move resolution belongs entirely to game-core.

Conceptually:

```ts
applyDuelMove(state, aircraftId, maneuverId, getProfile);
```

returns:

```ts
{
  (state, events);
}
```

The side to move, which aircraft may fly, and when a round ends are game-core decisions (`duelSideToMove`, `duelMovableAircraft`). Phaser animates the events but never determines their gameplay outcome.

### Simultaneous engine (not in the web game)

The earlier mode, where player and AI orders are chosen first and resolved together by `resolveTurn(state, playerOrders, aiOrders)`, stays in game-core with its tests because the Milestone 2 escort mission builds on it. The web game does not offer it. Do not delete it without asking.

## Battle events

Use serializable events such as:

- move
- fire
- hit
- damage
- destroyed
- turn-started
- turn-ended

Events contain game information, never Phaser-specific information.

## Combat

WW1 fighters primarily fire forward.

In air chess, after every move each gun with an enemy in its gun lane (within one altitude level) fires and always hits: 1 damage, 2 from behind. Lane size comes from the type's duel profile.

In the simultaneous engine, firing opportunities are checked after synchronized movement steps, can happen mid-maneuver, and have shot quality (snapshot / good / excellent).

Do not implement realistic ballistics.

## Damage

Do not use generic 100 HP.

Air chess uses a few hit points per aircraft (3 for every current type), set per type in data.

The simultaneous engine uses component damage:

- engine
- wings
- controls
- pilot

Damage should eventually influence gameplay.

## Aircraft roster

Current fighters, each with a distinct role:

- Sopwith Camel (allied): turn fighter
- SPAD XIII (allied): fast diver, no level turns
- Albatros D.V (central): energy fighter, full throttle and diving turns
- Fokker Dr.I (central): tight turns both ways, short guns, no dive

The R.E.8 two-seater exists for the Milestone 2 mission and has no duel profile.

New types are data: add a definition with a `duel` profile in game-data and a sprite in the presentation registry. Check balance with AI-vs-AI simulation before shipping a type. Do not over-optimize historical stats.

## AI

AI belongs in game-ai.

AI must use game-core APIs.

The air chess AI is a small alpha-beta minimax over (aircraft, maneuver) moves with a node budget, so the strongest level stays responsive. The simultaneous engine keeps its heuristic maneuver scoring.

Do not build machine learning.

## Mobile constraints

Every essential interaction must work with touch.

Do not rely on:

- hover
- right click
- keyboard
- tiny controls

Desktop keyboard shortcuts may be optional.

Landscape phone layout is important.

## Scope restrictions

Until explicitly requested, DO NOT implement:

- campaign
- squadron management
- pilot progression
- historical calendar
- multiplayer
- accounts
- backend
- cloud saves
- monetization
- final graphics
- advanced aerodynamics
- large aircraft database
- mission editor

The goal is to prove that the tactical dogfight is fun.

## Engineering style

Prefer:

- small pure functions
- explicit types
- readonly data where practical
- composition
- centralized tuning values
- automated tests for game rules

Avoid:

- giant manager classes
- global mutable state
- unnecessary frameworks
- premature ECS
- premature optimization
- speculative abstractions

Do not refactor working code unless there is a concrete reason.

## Workflow

Before each task:

1. Inspect the repository.
2. Understand existing architecture.
3. Preserve working functionality.

After implementation:

1. Run tests.
2. Run TypeScript checks.
3. Run lint if configured.
4. Build the web application.
5. Fix failures.
6. Update documentation where relevant.

Do not merely tell me what code to write.

Implement changes directly in the repository.

Do not ask about minor implementation details. Make sensible decisions.

When gameplay details are ambiguous, implement the simplest testable version and put tunable values in centralized configuration.

Never silently expand the requested scope.

When a prompt says STOP, stop after completing that scope.
