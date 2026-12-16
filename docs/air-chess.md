# Air chess

The game: **alternating moves, full information, no dice.** The aim is chess-like strategy in an approachable form. The title screen's Quick battle offers **Duel** (1v1), **Patrol** (2v2) and **Squadron** (4v4); the older simultaneous-turn mode is no longer in the web game (its rules remain in `game-core`, see the README).

![Squadron: four allied fighters against four, ghost planes for the selected Camel](images/air-chess-4v4.jpg)

## Rules

**Board and forces.** Scenarios live in `apps/web/src/prototype-battle.ts` (`SCENARIOS`): Duel is a Camel against an Albatros on 16×12 hexes; Patrol is Camel + SPAD XIII against Albatros + Fokker Dr.I on 18×13; Squadron is three Camels + a SPAD against three Albatroses + a Dr.I on 22×15. The allied side starts south facing north, the central side north facing south (`spawnForces`, seeded), in two-ship flights.

**Turn order.** The sides **strictly alternate** like chess, allied first. On its turn a side **picks any of its aircraft that has not flown yet this round** and flies one maneuver with it. A round ends when every living aircraft has flown once. If one side runs out of unflown aircraft first (for example after losing one), the other side flies its remaining ones in a row (`duelMovesInARow`; the dock says so when it happens), and the next round starts with the side that did not move last. Being outnumbered therefore costs moves, and so does losing an aircraft. Position never changes the order; the reward for getting behind an enemy is the double-damage tail shot.

**Rejected: whole-side turns.** We also tried letting a side fly _all_ its aircraft, then the other side all of its. In 3v3 AI-vs-AI simulation (Camels against Albatroses) it broke the type balance: the Albatros won 1–8 (level 3) and 1–11 (level 5), and 11–0 when the Albatroses flew on the allied side, while same-type mirrors stayed even. With three enemy moves before any answer, speed decides; the Camel's turning only pays when it can answer every move. Giving the Camel 4 hit points or a tight left, or taking full throttle from the Albatros, did not fix it. One-aircraft alternation keeps each type's strengths answerable, which matters as more types arrive.

Choosing _who_ moves is where the strategy is: fly the Camel that can take a shot, hold back the one that is safe, or move the one in danger out of a lane before the enemy gets to it. In 1v1 there is only ever one choice, so it plays as plain alternation.

Why the reply hint exists: in AI-vs-AI simulation a careless player (search depth 1, wide random tolerance) lost every game against the level 2 and 3 AIs, in 1v1 and 3v3. The same player that also sees the enemy's possible reply went 7–8 against level 2 and 6–12 against level 3 in 1v1. Narrowing the gun lanes did not help: the careless player still lost every game, only more slowly, and equal players stopped finishing games. Nose-line-only guns (aim straight at the enemy's hex) cut hits about fourfold (1v1: first hit around move 47 instead of 14) and left most games unresolved after 240 moves (1v1 level 3 mirror 9/16, 3v3 8/10), because the defender can almost always step off a one-hex-wide line before the attacker turns onto it.

An earlier version ordered each round by initiative (behind or above the enemy moved last, ties alternating by round). That created double moves at round boundaries, and when the advantage changed hands the double move went to the side that had just _lost_ it.

**Gun lanes.** Every aircraft's lane is always drawn on the board: gold for yours, red for the enemy. A lane is the nose line out to `gunRange`, plus the hexes beside the nose within `gunEdgeRange` (3 / 2 for the current fighters, so 9 hexes: the whole forward cone out to 2, plus the nose line to 3). The wider edge keeps strict alternation decisive: with an edge of 1 the defender could almost always slip out of the lane on its reply, and half of AI-vs-AI games went 80 moves without a result.

**Firing.** After **every** move, every gun that has an enemy in its lane (and no more than one altitude level apart) fires, and **always hits**. All shots come from the same post-move picture, so a head-on pass hurts both. Damage is 1, or **2 from behind** (tail aspect).

**Clouds.** Each battle has a few small cloud banks (one to three hexes, `generateDuelClouds`, seeded, clear of the starting aircraft; about one per 50 board hexes). A cloud covers every altitude. Nothing fires into a cloud, out of one, or through one: a shot needs a straight hex line between the two aircraft that stays clear of cloud (`isDuelLineClear`; where the line runs along a hex edge, one clear side is enough). Lanes are drawn with the hidden hexes cut out. A move that starts in a cloud must end outside it, unless no such move exists, so cover lasts one move and nobody can hide all battle. Flying through a cloud during a move is allowed.

In AI-vs-AI simulation (level 3, 12 games per pairing and side order, same seeds with and without clouds) clouds did not stall the game: 18 of 72 1v1s went unresolved with clouds, 19 without, and games ran about five moves longer. The turning types gained a little from cover (Camel against Albatros 11–5 with clouds, 7–10 without; Camel against Dr.I 11–9, 9–8 without; SPAD against Albatros 9–9, 11–8 without); with samples this small that is within noise. Patrol went 5–3 (4 open) for the allies, Squadron 3–1 (2 open) in 6.

**Hit points.** Every current type has 3. At 0 the aircraft is shot down.

**Board edge.** A move may not leave the board unless the aircraft has no other legal move; then leaving takes it out of the fight. A move may not end on a hex occupied at the same altitude.

**Victory.** Shoot down the enemy or force it off the board.

There is no energy, ammo, or component damage in this mode.

## Campaign

`apps/web/src/campaign.ts` (pure, tested; the scene only renders it and saves it to `localStorage` under `aces-campaign-v1`).

- **Squadron.** Four named pilots (`CAMPAIGN_TUNING.startingSquadron`: three Camels and a SPAD). Pilot names are seeded from the campaign seed.
- **Sorties** (`CAMPAIGN_SORTIES`): Dawn patrol (2 against two Albatroses), Line patrol (2 against Albatros + Dr.I), Jasta at noon (3 against two Albatroses + Dr.I), Triplane trouble (3 against Albatros + two Dr.Is), The big show (4 against three Albatroses + Dr.I). The board grows with the bigger flight (`boardForFlightSize`), and every sortie has clouds.
- **Choosing the flight.** The briefing suggests the healthiest pilots (`defaultFlyers`); tapping a pilot swaps them in.
- **Carried damage.** A pilot starts a sortie with the hit points left from the last one (`createSortieDuel`). After a sortie, those who flew repair one hit and those who rested repair fully (`recordSortie`).
- **Victories** go to the last shooter to hit each aircraft that went down (`creditVictories`).
- **Ranks** (`pilotRank`, `CAMPAIGN_TUNING`): two victories make a **veteran**, repaired fully after every sortie, flown or not; five make an **ace**, who also flies with one extra hit point (`pilotMaxHits`; only the campaign sets it, `game-core` just carries `hits`). A promotion counts from the sortie it is earned in, and the end-of-sortie card names it (`promotions`). The briefing shows the badge, with the perk as its tooltip.
- **Losses.** A pilot whose aircraft was shot down is lost; one that left the board comes home. Rookie Camels are enlisted until the next sortie can be flown.
- **End.** After five sorties the summary rates the squadron by sorties won, with the best pilot named. A lost sortie does not end the campaign.

In an AI-against-AI run (level 3 on both sides, 6 campaigns) the allied squadron won 2 or 3 sorties of 5, scored 9–12 victories and lost 7–11 pilots per campaign; the most successful pilot scored 2–3. Against the same level, a careful player should do better than the AI does against itself.

## Training flight

`apps/web/src/training.ts` (pure, tested). **Training flight** on the main menu is the Duel on a fixed layout (`TRAINING_SEED`) against the easiest AI (`TRAINING_AI_LEVEL`, whatever level the menu shows). A paper note from the instructor follows the player (`coachNote`): the ghosts and their rings, what the picked ghost means, the alternating turns, then one rule per move (gun lanes, tail shots, clouds), then advice from the score, and the result. FLY AGAIN repeats the same layout.

## Aircraft

Traits are data on the aircraft type (`AircraftTypeDefinition.duel` in `game-data`), turned into a `DuelProfile` by `getDuelProfile`. The engine never branches on type ids.

| Type          | Side    | Character           | Moves                                                                                           | Hits | Gun lane  |
| ------------- | ------- | ------------------- | ----------------------------------------------------------------------------------------------- | ---- | --------- |
| Sopwith Camel | Allied  | Turn fighter        | Straight, gentle L/R, hard L/R, **tight right only** (rotary torque), climb, dive, Immelmann    | 3    | 3 / 2     |
| SPAD XIII     | Allied  | Fast diver          | Straight, **full throttle**, climb, dive, **diving banks** L/R, Immelmann; **no level turns**   | 3    | 3 / 2     |
| Albatros D.V  | Central | Energy fighter      | Straight, **full throttle** (3 hexes), gentle L/R, climb, dive, **diving banks** L/R, Immelmann | 3    | 3 / 2     |
| Fokker Dr.I   | Central | Triplane dogfighter | Straight, gentle L/R, hard L/R, **tight L/R**, climb, Immelmann; **no dive**                    | 3    | **2** / 2 |

Each side has one turner and one fast type: the Camel and the Dr.I turn, the SPAD and the Albatros run and dive. Each type also has a weakness the other side can work on: the SPAD cannot turn without losing height, the Dr.I cannot dive away and must get closer to shoot.

**Tuning the new types.** Both were tuned in AI-vs-AI 1v1s at level 3, 12 games per pairing with each type on each side (the side that moves first matters a little). The first SPAD (4 hits, no Immelmann, no hard turns) won 4 of 24 against the Albatros: without a way to reverse it could not get back into a fight. With the Immelmann and 4 hits it won 16–7, so it lost the extra hit and its level turns instead. The first Dr.I (every turn plus the Immelmann, 3-hex guns) beat the Camel 12–7; without the Immelmann it lost 5–12. Shorter guns (2 hexes down the nose) brought it level. Narrowing the cone to 1 hex for either type made matches against the other stall: 10 of 12 unresolved.

**Immelmann**: one hex forward, reverse heading, one level higher. Not possible at the top altitude. It is the way out of a box at the board edge and the classic answer to someone on your tail.

## Controls

- With more than one aircraft, **tap any of yours that has not flown yet** this round to pick it; aircraft that have flown (either side) show a ✓. The dock says how many are ready.
- The selected aircraft shows **ghost planes**: one per legal move, at its end pose. Rings tell you what the move leads to: **green ✛** you will fire, **red !** you will be fired on, **half and half ⇄** both, **amber ⚠** safe now but the enemy can fire on this aircraft the next time it moves, **green and amber ✛** you fire and the enemy can answer (`duelNextReplyTargets`). "Next time" covers every enemy aircraft that may fly then: a run of enemy moves when it outnumbers you, or its whole flight in the new round when it has already flown everything this round. Each enemy move is checked on its own from the current picture.
- **HINT** (key `T`) runs `chooseDuelMove` for the player's side at level 3 (Regular) and pre-selects that aircraft and ghost. It decides nothing: the player still flies or picks another move.
- On your turn a faint **orange shade** marks every hex the enemy could put a gun lane on with its next move (`duelReachHexes`; altitude ignored). Ending a move outside it is safe until your next move.
- Tap a ghost to pick it: it turns gold, its path is drawn, and the dock spells out the hint ("✛ your guns fire", "⚠ safe now, the enemy can hit you next"). Tap it again, or **FLY** (`Enter`), to fly it. **CANCEL** (`Esc`) takes the pick back; tapping another of your aircraft drops it too.
- The dock shows hit points (♥) and whose move it is; a short banner announces your move and runs of enemy moves. **INFO** lists both sides and logs the last exchange (moves, hits, losses).
- The AI then answers until it is your move again. When the battle ends a banner offers **FLY AGAIN** or **MAIN MENU**.

## AI

`chooseDuelMove` in `game-ai` is a small minimax search with alpha-beta pruning; a move is a choice of aircraft **and** maneuver. Difficulty (`duelAiSettings`) sets search depth (1–4 plies) and how far below the best score it may pick at random (seeded). With several aircraft every ply offers aircraft × maneuvers (about 4 × 8 in 4v4), so `effectiveDuelDepth` cuts the depth back until branching^depth fits `DUEL_AI_NODE_BUDGET` (25 000): level 5 searches 4 plies in 1v1 and fewer in the bigger battles. Children are ordered by a quick static look first so the pruning bites. The evaluation weighs hit points, enemies in its lanes, tail position, closing distance (one-sided so both pilots engage), height, and open air ahead.

AI-vs-AI simulation with the current types (seeded, level 3; 1v1 totals over 12 games with each type on each side): SPAD 11 – Albatros 8 (5 unresolved), Camel 9 – Dr.I 8 (7 unresolved), Camel 7 – Albatros 10 (7 unresolved). Patrol (2v2) went allied 3 – central 5 (4 unresolved) in 12 games, Squadron (4v4) allied 6 – central 2 in 8. Earlier Camel-against-Albatros runs at 1v1 and 3v3 split close to evenly at levels 3 and 5. A level-5 AI move in the 4v4 opening takes 20–420 ms on a desktop; in 1v1 about 30 ms on average.

## Code

| Piece           | Where                                                                                                                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules           | `packages/game-core/src/duel.ts` (`createDuel`, `applyDuelMove`, `duelMoveOptions`, `duelShots`, `duelMovableAircraft`, `duelSideToMove`, `duelGunLaneHexes`; clouds: `generateDuelClouds`, `isDuelLineClear`) |
| New maneuvers   | `FULL_THROTTLE`, `IMMELMANN` in `maneuvers.ts`                                                                                                                                                                 |
| Aircraft traits | `duel` on `SOPWITH_CAMEL`, `SPAD_XIII`, `ALBATROS_DV`, `FOKKER_DR1`; `getDuelProfile`                                                                                                                          |
| AI              | `packages/game-ai/src/duel-ai.ts`                                                                                                                                                                              |
| Campaign        | `apps/web/src/campaign.ts` (`CAMPAIGN_SORTIES`, `createSortieDuel`, `recordSortie`, `creditVictories`, `parseCampaign`)                                                                                        |
| Scenarios       | `apps/web/src/prototype-battle.ts` (`SCENARIOS`: `1v1`, `2v2`, `4v4`; `createScenarioDuel` adds the clouds)                                                                                                    |
| Presentation    | `BattleScene` (lanes, reach shade, ghost hints via `maneuver-ghosts.ts`, clouds via `duel-clouds-view.ts`, menus, help, end banner)                                                                            |

`applyDuelMove` returns ordinary `BattleEvent`s (`move`, `fire`, `hit`, `destroyed`, `disengaged`), so playback, VFX and audio are the same code the simultaneous mode used.
