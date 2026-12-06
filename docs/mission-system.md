# Mission system (Milestone 2 — Checkpoint 1–4)

Reusable, pure TypeScript mission framework in `packages/game-core`. Phaser and HTML UI only **display** objective status; they must not decide completion or failure.

## Status

**Implemented (Checkpoint 1):**

- `MissionDefinition` / `MissionState` (JSON-serializable)
- Objective kinds: `reach_area`, `survive`, `return_to_area`
- Statuses: `inactive` → `active` → `completed` | `failed`
- Mission outcomes: `ongoing` | `success` | `failure`
- `evaluateMission(definition, mission, battle, context?)` against live `BattleState`
- Area membership via explicit hex lists (`MissionAreaDefinition`), not pixels

**Checkpoint 2:** Operational battlefield territory lives in `packages/game-core/src/territory.ts` (`TerritoryBand`, `TacticalTerritory`, `OperationalMapDefinition`, default 20×30 map). Presentation paint bands call `territoryBandAt` — gameplay territory is never sampled from pixels.

**Checkpoint 3:** R.E.8 (`re8`) in `game-data` with forward + rear weapon mounts; observer crew damage; rear-arc firing in `resolveTurn`. Vector two-seater art in presentation.

**Checkpoint 4:** `photograph_area` objective — accumulate successful photography turns over a target. Maneuver legality for photos uses **tags** (`photo-stable` on Straight), never hardcoded maneuver ids in mission code. Completing photos does **not** end the mission; destroy before return still fails via `survive` / `return_to_area`.

**Not yet (later checkpoints):** autopilot, clouds, contacts, AA, briefing/debrief UI, full mission wiring into `BattleScene`.

## Core types

| Type | Role |
|------|------|
| `MissionDefinition` | Static mission data: areas, objectives, success/failure id lists |
| `MissionState` | Runtime: `missionId`, `outcome`, per-objective `ObjectiveState` |
| `MissionAreaDefinition` | `{ id, hexes[] }` — authoritative tactical region |
| `ObjectiveDefinition` | Discriminated union by `type` |
| `MissionEvaluationContext` | Optional per-turn inputs (`maneuversThisTurn`) not stored on `BattleState` |

### Objective kinds

| Type | Completes when | Fails when |
|------|----------------|------------|
| `reach_area` | Named aircraft is **active** and on a hex in `areaId` | Aircraft missing / inactive (destroyed or disengaged) |
| `return_to_area` | Same spatial rule as `reach_area` | Same failure rule |
| `survive` | Every id in `untilObjectiveIds` is `completed` and aircraft still active | Aircraft becomes inactive earlier |
| `photograph_area` | `progress >= requiredTurns` after qualifying photo turns | Aircraft becomes inactive while objective is active |

### Photography turns

A turn counts toward `photograph_area` when **all** of the following hold (see `qualifiesPhotographyTurn` / `PHOTOGRAPHY_TUNING`):

1. Aircraft is in `areaId`.
2. Altitude is within `minAltitude`…`maxAltitude` (defaults 2–3).
3. `context.maneuversThisTurn[aircraftId]` is non-empty and **every** maneuver carries `requiredManeuverTag` (default `photo-stable`).

Only Straight is tagged `photo-stable` in the prototype catalog. Hard turns, climbs, dives, etc. do not count. Call `evaluateMission` once per resolved turn with that aircraft's queued maneuver ids; omit context to advance other objectives without changing photo progress.

`ObjectiveState.progress` stores successful photo turns. `missionObjectiveLabel` yields HUD lines such as `PHOTOGRAPHY 0/2`, `PHOTOGRAPHY 1/2`, `PHOTOGRAPHY COMPLETE`.

### Activation

- `activatesWhen` omitted or `[]` → objective starts `active`.
- Otherwise stays `inactive` until every listed objective is `completed`.
- One `evaluateMission` pass can unlock chains (e.g. reach → photograph → return).

### Mission outcome

1. If any id in `failureObjectiveIds` (default: all objectives) is `failed` → `failure`.
2. Else if every `successObjectiveIds` entry is `completed` → `success`.
3. Else → `ongoing`.
4. Once `success` or `failure`, further evaluation leaves the state unchanged.

Photography completion alone must leave the mission `ongoing` until return (and survive) succeed.

## API

```ts
createMissionState(definition) → MissionState
evaluateMission(definition, mission, battle, context?) → MissionState
serializeMissionState / deserializeMissionState
isHexInMissionArea(definition, areaId, hex)
axialRectangle(minQ, maxQ, minR, maxR)
missionObjectiveLabel(definition, state)
qualifiesPhotographyTurn(...)
```

## Integration rules

- Keep mission evaluation in `game-core`. Call it after turn resolution with `maneuversThisTurn` when photography is active; do not embed mission rules in Phaser scenes.
- Do not put Phaser objects, screen coordinates, or UI flags into `MissionState`.
- Aircraft identity is by `aircraftId` string. Photography stability is maneuver **tags**, not `if (typeId === "re8")` or `if (maneuverId === "straight")` in the mission module.
- Determinism: evaluation is a pure function of definition + mission + battle + context. No RNG here.

## Example (test shape)

Outbound reach → photograph 2 stable turns over target → return home gated on photos → survive until photos+return. Success requires all completed; destroying the recon aircraft after photos but before return yields `failure`.

See `packages/game-core/src/mission.test.ts`.
