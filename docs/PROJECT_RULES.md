# Aces Over the Front — Project Rules

You are the primary implementation agent for this repository.

We are building a browser-first, turn-based World War I aerial combat strategy game.

The core gameplay is simultaneous maneuver planning on a hex grid.

The player does not select destination hexes. Aircraft select maneuvers representing flight paths.

The core gameplay loop is:

1. Inspect the tactical situation.
2. Select one maneuver for each aircraft.
3. Enemy AI selects its maneuvers.
4. Press EXECUTE.
5. All aircraft execute their maneuvers simultaneously.
6. Firing opportunities occur during movement.
7. Damage is resolved.
8. Begin the next planning phase.

The central gameplay idea is:

"Predict where the enemy will fly and maneuver your aircraft into a firing position."

## Technology

Use:

* TypeScript
* Phaser
* Vite
* pnpm
* Vitest
* ESLint
* Prettier

Use strict TypeScript.

Development is browser-first.

The architecture must allow the same game to later be packaged with:

* Capacitor for iOS/Android
* Tauri for Windows/macOS/Linux

Do NOT implement Capacitor or Tauri during Milestone 1.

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

* hex logic
* aircraft state
* maneuvers
* battle state
* orders
* turn resolution
* firing
* damage
* deterministic RNG

Phaser is only responsible for:

* rendering
* animation
* input
* visual effects
* presentation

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

* id
* side
* typeId
* hex
* heading
* altitude
* energy
* ammo
* damage
* destroyed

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

Aircraft types determine which maneuvers are available.

## Altitude

Use discrete tactical altitude:

0–4.

## Energy

Use discrete energy:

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

## Simultaneous execution

Player and AI orders are selected before execution.

Turn resolution belongs entirely to game-core.

Conceptually:

```ts
resolveTurn(state, playerOrders, aiOrders)
```

returns:

```ts
{
  state,
  events
}
```

Phaser animates the events but never determines their gameplay outcome.

## Battle events

Use serializable events such as:

* move
* fire
* hit
* damage
* destroyed
* turn-started
* turn-ended

Events contain game information, never Phaser-specific information.

## Combat

WW1 fighters primarily fire forward.

Firing opportunities are checked after synchronized movement steps.

Firing can happen during a maneuver even if the target is no longer in the firing arc at the maneuver's final position.

Shot quality for Milestone 1:

* snapshot
* good
* excellent

Do not implement realistic ballistics.

## Damage

Do not use generic 100 HP.

Use component damage:

* engine
* wings
* controls
* pilot

Damage should eventually influence gameplay.

## Initial aircraft

Milestone 1 only needs:

* Sopwith Camel
* Albatros D.V

Camel should favor tighter turning.

Albatros should be a stable/general-purpose fighter.

Do not over-optimize historical stats yet.

## AI

AI belongs in game-ai.

AI must use game-core APIs.

Start with simple heuristic maneuver scoring.

Do not build machine learning or complex minimax unless explicitly requested later.

## Mobile constraints

Every essential interaction must work with touch.

Do not rely on:

* hover
* right click
* keyboard
* tiny controls

Desktop keyboard shortcuts may be optional.

Landscape phone layout is important.

## Scope restrictions

During Milestone 1 DO NOT implement:

* campaign
* squadron management
* pilot progression
* historical calendar
* multiplayer
* accounts
* backend
* cloud saves
* monetization
* final graphics
* advanced aerodynamics
* large aircraft database
* mission editor

The goal is only to prove that the tactical dogfight is fun.

## Engineering style

Prefer:

* small pure functions
* explicit types
* readonly data where practical
* composition
* centralized tuning values
* automated tests for game rules

Avoid:

* giant manager classes
* global mutable state
* unnecessary frameworks
* premature ECS
* premature optimization
* speculative abstractions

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
