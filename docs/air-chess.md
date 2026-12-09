# Air chess (duel mode prototype)

A second way to play, next to the classic simultaneous dogfight: **alternating moves, full information, no dice.** The aim is chess-like strategy in an approachable form. Pick **Air chess** in the battle picker.

![Air chess: gun lanes are always drawn; ghost planes show each move's result](images/air-chess.jpg)

Status: 1v1 prototype for playtesting. The classic 1v1 / 2v2 mode is unchanged.

## Rules

**Board.** 16×12 hexes (`DUEL_BOARD`). The Camel starts south facing north, the Albatros north facing south (`spawnForces`, seeded).

**Turn order.** Aircraft move **one at a time, one maneuver per move**, and the sides **strictly alternate** like chess: Camel, Albatros, Camel, Albatros… (allied moves first; with several aircraft per side they interleave in id order). A round gives every living aircraft one move. Position never changes the order, so nobody ever gets two moves in a row; the reward for getting behind an enemy is the double-damage tail shot.

An earlier version ordered each round by initiative (behind or above the enemy moved last, ties alternating by round). That created double moves at round boundaries, and when the advantage changed hands the double move went to the side that had just _lost_ it.

**Gun lanes.** Every aircraft's lane is always drawn on the board: gold for yours, red for the enemy. A lane is the nose line out to `gunRange`, plus the hexes beside the nose within `gunEdgeRange` (3 / 2 for the current fighters, so 9 hexes: the whole forward cone out to 2, plus the nose line to 3). The wider edge keeps strict alternation decisive: with an edge of 1 the defender could almost always slip out of the lane on its reply, and half of AI-vs-AI games went 80 moves without a result.

**Firing.** After **every** move, every gun that has an enemy in its lane (and no more than one altitude level apart) fires, and **always hits**. All shots come from the same post-move picture, so a head-on pass hurts both. Damage is 1, or **2 from behind** (tail aspect).

**Hit points.** Camel and Albatros each have 3. At 0 the aircraft is shot down.

**Board edge.** A move may not leave the board unless the aircraft has no other legal move; then leaving takes it out of the fight. A move may not end on a hex occupied at the same altitude.

**Victory.** Shoot down the enemy or force it off the board.

There is no energy, ammo, or component damage in this mode.

## Aircraft

Traits are data on the aircraft type (`AircraftTypeDefinition.duel` in `game-data`), turned into a `DuelProfile` by `getDuelProfile`. The engine never branches on type ids.

|            | Sopwith Camel                                                                                | Albatros D.V                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Character  | Turn fighter                                                                                 | Energy fighter                                                                                  |
| Moves      | Straight, gentle L/R, hard L/R, **tight right only** (rotary torque), climb, dive, Immelmann | Straight, **full throttle** (3 hexes), gentle L/R, climb, dive, **diving banks** L/R, Immelmann |
| Hit points | 3                                                                                            | 3                                                                                               |
| Gun lane   | 3 / 1                                                                                        | 3 / 1                                                                                           |

**Immelmann**: one hex forward, reverse heading, one level higher. Not possible at the top altitude. It is the way out of a box at the board edge and the classic answer to someone on your tail.

## Controls

- Your Camel shows **ghost planes**: one per legal move, at its end pose. Rings tell you what the move leads to: **green ✛** you will fire, **red !** you will be fired on, **half and half ⇄** both.
- Tap a ghost, then **EXECUTE** (or `Enter`). **UNDO** takes the pick back.
- The dock shows hit points (♥) and why you move first or last this round.
- The AI then answers until it is your move again.

## AI

`chooseDuelMove` in `game-ai` is a small minimax search over the alternating moves. Difficulty (`duelAiSettings`) sets search depth (1–4 plies) and how far below the best score it may pick at random (seeded). The evaluation weighs hit points, enemies in its lanes, tail position, closing distance (one-sided so both pilots engage), height, and open air ahead.

AI-vs-AI simulation (30 seeded games per pairing) at the time of writing: equal levels split roughly evenly between the types, a regular-vs-regular duel lasts about 8 rounds, and board exits are rare.

## Code

| Piece           | Where                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules           | `packages/game-core/src/duel.ts` (`createDuel`, `applyDuelMove`, `duelMoveOptions`, `duelShots`, `duelActivationOrder`, `duelGunLaneHexes`) |
| New maneuvers   | `FULL_THROTTLE`, `IMMELMANN` in `maneuvers.ts`                                                                                              |
| Aircraft traits | `duel` on `SOPWITH_CAMEL` / `ALBATROS_DV`, `getDuelProfile`                                                                                 |
| AI              | `packages/game-ai/src/duel-ai.ts`                                                                                                           |
| Presentation    | `BattleScene` duel branch (scenario `"duel"`), lane drawing, ghost hints in `maneuver-ghosts.ts`                                            |

`applyDuelMove` returns ordinary `BattleEvent`s (`move`, `fire`, `hit`, `destroyed`, `disengaged`), so playback, VFX and audio are shared with the classic mode.
