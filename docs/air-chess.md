# Air chess (duel mode prototype)

A second way to play, next to the classic simultaneous dogfight: **alternating moves, full information, no dice.** The aim is chess-like strategy in an approachable form. Pick **Air chess** (1v1) or **Air chess 3v3** in the battle picker.

![Air chess: gun lanes are always drawn; ghost planes show each move's result](images/air-chess.jpg)

Status: 1v1 and 3v3 prototype for playtesting. The classic 1v1 / 2v2 mode is unchanged.

![Air chess 3v3: three Camels ready, pick one, then a ghost](images/air-chess-3v3.jpg)

## Rules

**Board.** 1v1 uses 16×12 hexes (`DUEL_BOARD`), 3v3 uses 20×14 (`DUEL3_BOARD`). Camels start south facing north, Albatroses north facing south (`spawnForces`, seeded; 3v3 flights start in line abreast).

**Turn order.** The sides **strictly alternate** like chess, allied first. On its turn a side **picks any of its aircraft that has not flown yet this round** and flies one maneuver with it. A round ends when every living aircraft has flown once. If one side runs out of unflown aircraft first (for example after losing one), the other side flies its remaining ones in a row (`duelMovesInARow`; the dock says so when it happens), and the next round starts with the side that did not move last. Being outnumbered therefore costs moves, and so does losing an aircraft. Position never changes the order; the reward for getting behind an enemy is the double-damage tail shot.

**Rejected: whole-side turns.** We also tried letting a side fly _all_ its aircraft, then the other side all of its. In 3v3 AI-vs-AI simulation it broke the type balance: the Albatros won 1–8 (level 3) and 1–11 (level 5), and 11–0 when the Albatroses flew on the allied side, while same-type mirrors stayed even. With three enemy moves before any answer, speed decides; the Camel's turning only pays when it can answer every move. Giving the Camel 4 hit points or a tight left, or taking full throttle from the Albatros, did not fix it. One-aircraft alternation keeps each type's strengths answerable, which matters as more types arrive.

Choosing _who_ moves is where the strategy is: fly the Camel that can take a shot, hold back the one that is safe, or move the one in danger out of a lane before the enemy gets to it. In 1v1 there is only ever one choice, so it plays as plain alternation.

Why the reply hint exists: in AI-vs-AI simulation a careless player (search depth 1, wide random tolerance) lost every game against the level 2 and 3 AIs, in 1v1 and 3v3. The same player that also sees the enemy's possible reply went 7–8 against level 2 and 6–12 against level 3 in 1v1. Narrowing the gun lanes did not help: the careless player still lost every game, only more slowly, and equal players stopped finishing games. Nose-line-only guns (aim straight at the enemy's hex) cut hits about fourfold (1v1: first hit around move 47 instead of 14) and left most games unresolved after 240 moves (1v1 level 3 mirror 9/16, 3v3 8/10), because the defender can almost always step off a one-hex-wide line before the attacker turns onto it.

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
| Gun lane   | 3 / 2                                                                                        | 3 / 2                                                                                           |

**Immelmann**: one hex forward, reverse heading, one level higher. Not possible at the top altitude. It is the way out of a box at the board edge and the classic answer to someone on your tail.

## Controls

- In 3v3, **tap any Camel that has not flown yet** this round to pick it; Camels that have flown show a ✓. The dock says how many are ready.
- The selected Camel shows **ghost planes**: one per legal move, at its end pose. Rings tell you what the move leads to: **green ✛** you will fire, **red !** you will be fired on, **half and half ⇄** both, **amber ⚠** safe now but the enemy can fire on this aircraft the next time it moves, **green and amber ✛** you fire and the enemy can answer (`duelNextReplyTargets`). "Next time" covers every enemy aircraft that may fly then: a run of enemy moves when it outnumbers you, or its whole flight in the new round when it has already flown everything this round. Each enemy move is checked on its own from the current picture.
- On your turn a faint **orange shade** marks every hex the enemy could put a gun lane on with its next move (`duelReachHexes`; altitude ignored). Ending a move outside it is safe until your next move.
- Tap a ghost, then **EXECUTE** (or `Enter`). **UNDO** takes the pick back.
- The dock shows hit points (♥) and the round.
- The AI then answers until it is your move again.

## AI

`chooseDuelMove` in `game-ai` is a small minimax search with alpha-beta pruning; a move is a choice of aircraft **and** maneuver. Difficulty (`duelAiSettings`) sets search depth (1–4 plies) and how far below the best score it may pick at random (seeded). In 3v3 every ply offers about 3 × 9 moves, so `effectiveDuelDepth` cuts the depth back until branching^depth fits `DUEL_AI_NODE_BUDGET` (25 000): level 5 searches 4 plies in 1v1 and 3 in 3v3. Children are ordered by a quick static look first so the pruning bites. The evaluation weighs hit points, enemies in its lanes, tail position, closing distance (one-sided so both pilots engage), height, and open air ahead.

AI-vs-AI simulation at the time of writing (seeded; 20 games for 1v1, 12 for 3v3): equal levels split roughly evenly between the types (1v1 regular 10–8, ace 8–11; 3v3 regular 7–4, ace 5–6), with one unresolved game per pairing. A level-5 AI move takes about 30 ms on average and under 0.4 s at worst on a desktop, in both 1v1 and 3v3.

## Code

| Piece           | Where                                                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules           | `packages/game-core/src/duel.ts` (`createDuel`, `applyDuelMove`, `duelMoveOptions`, `duelShots`, `duelMovableAircraft`, `duelSideToMove`, `duelGunLaneHexes`) |
| New maneuvers   | `FULL_THROTTLE`, `IMMELMANN` in `maneuvers.ts`                                                                                                                |
| Aircraft traits | `duel` on `SOPWITH_CAMEL` / `ALBATROS_DV`, `getDuelProfile`                                                                                                   |
| AI              | `packages/game-ai/src/duel-ai.ts`                                                                                                                             |
| Presentation    | `BattleScene` duel branch (scenarios `"duel"`, `"duel3"`), lane drawing, ghost hints in `maneuver-ghosts.ts`                                                  |

`applyDuelMove` returns ordinary `BattleEvent`s (`move`, `fire`, `hit`, `destroyed`, `disengaged`), so playback, VFX and audio are shared with the classic mode.
