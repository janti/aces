# Combat rules

Aircraft types (Sopwith Camel, Albatros D.V, R.E.8) are data in `game-data`. The engine looks them up by `typeId` and must not special-case those ids.

Players select a **maneuver**, never a destination hex. A maneuver is a relative path from the aircraft's current hex, heading, altitude, and energy. `calculateManeuverPath` returns every intermediate step.

## Prototype maneuvers

| Maneuver     | Path                                      | Altitude | Energy                         |
| ------------ | ----------------------------------------- | -------- | ------------------------------ |
| Straight     | forward, forward                          | 0        | +1 (level flight regains speed) |
| Gentle Left  | forward, rotate −1, forward               | 0        | 0                              |
| Gentle Right | forward, rotate +1, forward               | 0        | 0                              |
| Hard Left    | rotate −1, forward, rotate −1             | 0        | −1 if agility ≥ 3, else −2     |
| Hard Right   | rotate +1, forward, rotate +1             | 0        | −1 if agility ≥ 3, else −2     |
| Climb          | forward                                   | +1       | −1                             |
| Dive           | forward, forward                          | −1       | +1                             |
| Diving Left    | rotate −1 + forward, forward              | −1       | +1                             |
| Diving Right   | rotate +1 + forward, forward              | −1       | +1                             |
| Sideslip Left  | rotate −1 + forward, rotate +1 + forward  | 0        | 0                              |
| Sideslip Right | rotate +1 + forward, rotate −1 + forward  | 0        | 0                              |
| Tight Left     | rotate −2 + forward, forward              | 0        | −1 (requires agility ≥ 3)      |
| Tight Right    | rotate +2 + forward, forward              | 0        | −1 (requires agility ≥ 3)      |

Rotate is in 60° heading steps. Positive is clockwise (right). Values live in `MANEUVER_TUNING`.

## Limits

- Altitude 0–4. Climb is illegal at 4. Dive is illegal at 0.
- Energy 0–3. Climb requires energy. Hard turns require enough energy for their cost.
- Dive at energy 3 is legal; energy stays at 3.
- Invalid maneuvers are not offered.

Camel agility 3: cheaper hard turns; its `maneuverIds` include tight turns. Albatros agility 2: hard turns cost 2 energy; it has no tight turns in data. Both share slips and diving banks. R.E.8 agility 1 / stability 3: two-seater recon set without tight turns; forward Vickers + rear Lewis mounts. The engine never branches on `"sopwith-camel"` / `"albatros-dv"` / `"re8"`.

## Weapon mounts

Mounts are data on the aircraft type (`weaponMounts`):

| Kind | Arc | Ammo pool | Notes |
|------|-----|-----------|--------|
| `forward_fixed` | forward gun lane (see below) | `ammo` | Default fighter guns; silent on rotate-in-place steps |
| `rear_flexible` | rear 120° cone (heading + 3) | `rearAmmo` | Requires conscious observer |

Each living mount may fire once per synchronized movement step (best target per mount). `FireEvent` includes `weaponMountId` and `arc`. Observer damage ≥ 2 (`OBSERVER_INCAPACITATE_LEVEL`) silences rear mounts; the aircraft is not destroyed by observer hits alone. Fighters omit `observer` from `damageComponents` so random hits never land on a missing crew station.

## Starting positions

`spawnForces` in `game-core` places aircraft with a seeded RNG (`SPAWN_TUNING`). Allied start south of the front (`frontLineRows`) facing north or a north diagonal (0 / 1 / 5). Central start north of the front facing south or a south diagonal (2 / 3 / 4). Layouts: `scatter` (free hex on that side), `adjacent` (successive members exactly one hex apart), and `pair` (a flight: shared heading, one empty hex between members, offset to the side). 1v1 uses `scatter`. 2v2 places each side as a `pair`. Neither side spawns in the outer `edgeMargin` (2) rows; extra board width beyond `baseColumns` (12) stays empty flank (`spawnColumnMargin`). Same seed repeats the same layout.

## Orders and simultaneous resolution

Each living aircraft queues **full maneuvers** for the turn — not destination hexes and not micro-steps. `AircraftOrder` is `{ aircraftId, maneuverIds: string[] }`. Length must equal the type's `maneuversPerTurn` from `game-data` (Camel **3**, Albatros D.V **2**, R.E.8 **2**). EXECUTE stays disabled until every surviving player aircraft has a complete queue. Previewing a path does not mutate `BattleState`.

Legality is **chained**: maneuver *n* must be legal at the pose after maneuvers `0..n-1` (energy, altitude, damage). `calculateManeuverQueuePath` concatenates each segment's steps into one path; firing still runs after every synchronized step.

`resolveTurn(state, playerOrders, enemyOrders, rng, getCapabilities)` is the authority: it clones input state and returns `{ state, events }`. All living aircraft share one synchronized step timeline. A destroyed or disengaged aircraft stops moving and firing.

Maneuver paths are resolved in synchronized intermediate steps. If aircraft A has a longer concatenated queue than aircraft B, shorter paths hold their final pose while longer ones finish remaining steps.

Events are serializable game-space records (`turn-started`, `move`, `fire`, `hit`, `miss`, `damage`, `destroyed`, `disengaged`, `collision`, `turn-ended`). Move events include from/to hexes, heading, altitude, and energy. They must not include pixels or Phaser objects.

## Firing during movement

After **every** synchronized movement step, `resolveTurn` updates poses, then evaluates `evaluateFiringOpportunity` and emits `FireEvent`s. A target that only crosses the arc mid-maneuver still generates a shot, even if it is outside the arc at the final pose.

WW1 fighter guns are fixed and fire along the nose. After rotating the target offset so the shooter faces North, the outer **120° hex cone** is `r <= 0` and `q + r <= 0`. Fixed forward guns (`forward_fixed`) only use a **gun lane** inside it (`isInGunLane`):

- the nose line (`q === 0`) out to `FIRING_TUNING.maxRange` (3), plus
- the two cone-edge hexes at range `fixedGunEdgeRange` (1).

That is 3 + 2 = 5 hexes. A target two or three hexes away off the nose line is not a shot: you have to point the aircraft at it. Flexible rear guns (`rear_flexible`) keep the full rear 120° cone. Same hex is never a shot.

**No firing while pivoting.** A synchronized step where the aircraft rotates in place (same hex before and after, e.g. the first step of a hard turn) gives fixed forward guns no opportunity (`FiringContext.pivoting`). Rear flexible guns may still fire.

Altitude: same altitude is normal; difference 1 is allowed with a quality penalty; difference greater than 1 is not a shot.

Shot quality is `snapshot` | `good` | `excellent` from range, whether the target is on the heading line (`center`) or on the cone edge (`edge`), target aspect (`tail` / `side` / `nose`), and altitude penalty. No ballistics.

Score = `(maxRange − range)` + center bonus 1 + aspect (tail +2, side +1, **nose −1**) − altitude penalty 1. Score ≤ 1 is a snapshot, ≤ 3 good, otherwise excellent. **A tail shot is always at least `good`**, and a head-on pass is usually only a snapshot: getting behind the enemy is what the game rewards.

**Fire discipline.** `AircraftOrder.fireDiscipline` is `"any"` (default, fire at every opportunity) or `"aimed"` (hold fire on snapshots, only fire good/excellent shots). A held snapshot emits no `FireEvent` and spends no ammo (`disciplineAllows`). The player toggles it per aircraft with the **FIRE ALL / AIMED** button; the AI switches to `"aimed"` at `AI_CONSERVE_AMMO_AT` (4) ammo or less.

Ammo is abstract. Milestone 1 fighters start with `maxAmmo` 10. Each shot consumes `FIRING_TUNING.ammoPerShot`. Insufficient ammo means no shot. Individual bullets are not modeled.

`FireEvent` fields: `shooterId`, `targetId`, `quality`, `range`, `stepIndex`. After each `fire`, `resolveTurn` consumes ammo and rolls hit/miss with the seeded RNG. A miss is a `MissEvent`. A hit is a `HitEvent`, then either catastrophic destruction or a `DamageEvent` on one component.

Each living shooter fires at most once per step (best quality, then closest range, then target id). Shots for the step are collected from living aircraft, then resolved in shooter-id order. A target destroyed by an earlier shot in that order still receives a `FireEvent` if the shooter already committed, but takes no further hit. Destroyed aircraft do not move or fire on later steps.

If a living aircraft's hex is off the 28×16 odd-q board after a step, it **disengages**. A `DisengagedEvent` is emitted and it no longer moves or fires.

## Victory and defeat

`evaluateBattle` uses living aircraft (`!destroyed && !disengaged`):

- **Victory:** enemy gone (destroyed or disengaged), player still active
- **Defeat:** player gone, enemy still active
- **Draw:** neither side still active

`resolveTurn` sets `phase` to `finished` when the match is over and does not increment the turn number.

## Hits

`DAMAGE_TUNING` in `game-core` owns the numbers. Gameplay never calls `Math.random()`. Same initial `BattleState`, seed, and orders produce the same state and event sequence.

| Quality    | Hit chance | Damage amount | Catastrophic chance |
| ---------- | ---------- | ------------- | ------------------- |
| snapshot   | 0.35       | 1             | 0                   |
| good       | 0.65       | 1             | 0.05                |
| excellent  | 0.85       | 2             | 0.15                |

The player HUD shows shot quality, HIT/MISS, and component names. It does not show these raw probabilities.

RNG sequence per committed shot: hit roll, then catastrophic roll, then `nextInt(4)` to pick engine / wings / controls / pilot.

## Component damage

There is no generic HP. Each aircraft has four components, each 0–2.

| Component | 1 | 2 |
| --------- | - | - |
| Engine | Energy-spending maneuvers cost 1 extra energy | Climb is illegal |
| Wings | Effective agility −1 (hard turns cost more; Camel loses tight turns) | Hard and tight turns are illegal |
| Controls | Sideslips and tight turns are illegal | Any maneuver that changes heading is illegal (straight / climb / dive remain) |
| Pilot | Injured | Aircraft is destroyed / incapacitated |

A rare catastrophic result from a strong hit destroys the aircraft immediately (`DestroyedEvent` reason `catastrophic`). Pilot damage reaching 2 also destroys it (`reason: "pilot"`).

Damage is applied after the current synchronized step. It affects the next planning phase through `isManeuverLegal` / `calculateManeuverPath`.

## Collision (prototype)

After each synchronized step, if two or more living aircraft would occupy the same hex at the same altitude, the lexicographically smallest aircraft id keeps that hex. Others revert to the hex they occupied at the start of that step. Heading, altitude, and energy still follow the attempted step. This is not physics; it is a deterministic occupancy tie-break. Occupancy is checked once per step (no cascade).

## Enemy

Enemy orders live in `game-ai`. Difficulty is 1–5 (`tuningForDifficulty`). Level 3 is the baseline `AI_TUNING`. Level 1 still tries to shoot but prefers simple paths and barely dodges return fire. Level 5 guards its own aircraft and hunts aggressively. 2 and 4 interpolate. When only one Camel remains and two enemies still fly, both pile onto that Camel (`gangUp`) instead of splitting.

For each living enemy aircraft the heuristic:

1. lists legal maneuvers from game-core and greedily fills a `maneuversPerTurn` queue (best first, then best from the simulated pose, …)
2. simulates each path (`calculateManeuverPath`)
3. scores mid-path firing (`evaluateFiringOpportunity`, honouring the gun lane and no-fire-while-pivoting rule), getting behind, range, altitude, energy, incoming shots, path style, and board-edge risk — including a heading look-ahead (`edgeHeading`, `edgeLookahead`) that penalises ending a queue pointed at a nearby map edge
4. uses `evaluateBattle` on the resulting pose (leaving the map is a loss for that aircraft, even if a teammate remains)
5. picks among scores within `scoreTolerance` using a seeded RNG (`state.seed + turn`)

Same seed, state, and difficulty always choose the same queue. Near-equal alternatives can differ across seeds. In 2v2 with two living Camels, later aircraft prefer an unclaimed foe unless piling on is clearly better. Weights live in `packages/game-ai/src/tuning.ts`. Presentation DEBUG overlay (`apps/web`) can show AI scores; it is off for play.
