# Visual direction (Milestone 1.5)

Presentation-only pass over the existing tactical prototype. Game rules stay in `game-core`.

## Battlefield

The 28×16 hex board is painted as a muted Western Front map. Countryside continues beyond the hex rim so FIT letterboxing is still terrain, not empty backdrop. Low-alpha tiled grass/dirt sit under the hexes; mud and a tinted 1917 Loos–Hulluch aerial **tile along the front** as a bombardment wash. The wash is strongest in no-man's-land and fades **irregularly behind both trench belts**—shells do not stop at the fire trench. Fields, forests, and roads are irregular patches that cross hexes. Two winding brown trench polylines (with communication scars) run left-to-right; clustered craters and barbed-wire hints sit between the belts and a short way to the rear. Rear countryside is healthier; villages nearer the front look ruined. Half-hexes fill the rim so the map silhouette is a rectangle. Hex outlines stay faint in normal play and strengthen in DEBUG. Terrain is generated from `BattleState.seed` with a **visual RNG** (`createVisualRng`) so the map does not reshuffle mid-match. Forests, roads, villages, wire, and the front have no gameplay effect.

## Aircraft

The four fighters use original 512px top-down sprites drawn in code by `scripts/generate-aircraft-art.py` (`camel-top.png`, `spad-top.png`, `albatros-top.png`, `fokker-dr1-top.png`), looked up by `typeId` in `aircraft-visual-registry.ts`, which also gives each type its callsign letter (C, S, A, D). The Camel is PC10 khaki with roundels, cowling and twin Vickers; the SPAD has camouflaged square wings, a metal-panelled nose and French cocardes; the Albatros has camouflaged wings, a varnished plywood fuselage and crosses; the Dr.I shows its three staggered wings in streaked olive. Edit the script and rerun it to change them. Wrecks and unknown types fall back to original vector art in `aircraft-art.ts`. Sprites are oversized vs the ground for readability. Heading is the sprite rotation (nose on +X in the texture). Selection is a non-rotating ring. Aircraft that have flown this round (either side) use a quieter green ring plus a map-level **✓**; the picked move's maneuver icon shows there until it flies.

## Altitude

Altitude remains discrete 0–4 in game-core. Presentation stacks several cues:

| Cue                | Where                                                                                                                                                                                                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sprite scale       | ALT 0=0.84, 1=0.92, 2=1.00, 3=1.09, 4=1.18 (`PRESENTATION.altitudeScale`), then `aircraftBaseScale`. Higher altitude draws **larger** (closer to the top-down camera), agreeing with the shadow.                                                                           |
| Ground shadow      | farther / softer / less opaque at height; slides continuously through a climb or dive                                                                                                                                                                                      |
| Drop line          | dashed cream line from the aircraft to its shadow, with a small ground ring; its length is the altitude                                                                                                                                                                    |
| Altitude badge     | four rising bars at the aircraft's bottom-left, one filled per level (ALT 0 = none). With a player aircraft selected, enemy badges turn **red** within one level (both can fire) and **grey** two or more levels away (no shot either way; `DUEL_TUNING.maxAltitudeDelta`) |
| Smooth scale tween | climb grows, dive shrinks during a move                                                                                                                                                                                                                                    |
| Relative labels    | `↑ +1` / `SAME` / `↓ -1` on nearby aircraft when one is selected, tinted like the badge on enemies                                                                                                                                                                         |
| Exact `ALT n`      | selected aircraft panel                                                                                                                                                                                                                                                    |
| Ghost scale        | maneuver preview uses the **final** altitude scale                                                                                                                                                                                                                         |

Touch hit radius is a **screen-space** minimum (44px), so high-altitude aircraft stay tappable.

## Maneuver selection

Tap one of your aircraft that has not flown this round. Ghost planes appear at the end pose of every legal maneuver, ringed with hints (✛ / ! / ⇄ / ⚠). Tapping one turns it gold and draws its path; tapping it again (or **FLY**) flies it, **CANCEL** drops it. Aircraft that have flown this round, on either side, get a map-level **✓**; the picked move's maneuver icon shows on the aircraft until it flies. Callsigns (`C1`, `S1`, `A1`, `D1`) stay screen-upright. Every gun lane is drawn (gold yours, red the enemy's), and an orange shade marks where enemy guns can reach next. At FIT, an optional heading-relative swipe picks a turn or straight. Phone landscape keeps the same ghosts + dock.

## Combat effects

`FireEvent` first swings the shooter's nose onto the target (the guns are fixed forward; at most `aimYawMax`, about 65°, in `aimInMs`), then plays a muzzle flash at the nose and a tracer burst toward the target, and eases the nose back onto its board heading (`aimReturnMs`). Only the sprite turns: the heading in `game-core` never changes, and the target does not turn. The burst is heavier for excellent shots and comes with a vintage MG sample plus a low punch. Shot quality is a readable callout (SNAPSHOT / GOOD SHOT / EXCELLENT). Misses overshoot. Hits flash and punch the target sprite, spray sparks/debris, shake the camera lightly, and play a crack; component hits call out ENGINE HIT / WING DAMAGED / CONTROLS DAMAGED / PILOT HIT with amounts. Destruction says CRITICAL, then a short spiral/fall/fade. Combat playback is staggered (fire → impact → damage) so four aircraft stay readable. Persistent smoke is **engine-driven**; damaged engines also sputter on the audio loop. Visual jitter uses `createVisualRng`, never `createRng` from game-core.

## Execute

On FLY the ghosts fade, the dock dims and the aircraft flies; the AI's answers follow with a short pause each. Moves use longer move/bank tweens, a short motion trail / prop-wash, and a stronger default camera follow (unless the player has panned or zoomed). Portrait sprites use a warm tint and slightly larger base scale so they read against muddy terrain.

## Camera

Planning keeps a locked overview that shows the **whole** board (contain). The Phaser camera is full-canvas; FIT look-at keeps hexes above the planning dock while countryside fills the strip under it. Zoom stays on the map/view center instead of jumping. The map cannot be dragged over empty background; when zoomed in, pan stops at the hex rim in the usable view above the dock, so the south edge can be brought out from under the status strip. Execution may ease slightly toward moving aircraft unless the player has panned/zoomed. `prefers-reduced-motion` (and `PRESENTATION.reducedMotion`) disables follow, banking, and extra tween exaggeration.

## UI

**Title screen:** a dusk dogfight over the front painted in code, with cartoon biplanes rendered from a small 3D model and inked outlines (`scripts/generate-title-art.py`, `scripts/title_planes.py` → `assets/ui/title-sky.jpg`, with `title-clouds.png` drifting across and a slow push-in), the winged-roundel emblem and a gold-lettered stacked title. Main menu: Continue/New campaign (the first one is gold), Quick battle, How to play, and the enemy-pilot level as a segmented control; Quick battle is a second page of three battle cards. The theme song (`title-theme.mp3`) plays on the menus and briefings after the first tap or key press, has its own SOUND button in the title footer (next to OPTIONS, a paper sheet with music and effects sliders and the battle speed), and fades out when a battle starts. Briefings, the help sheet and the end-of-battle card are **paper documents** (cream paper, ink text, a red sortie stamp, typewriter brief). In battle, panels are dark leather with brass edges, the FLY button is gold, the phase chip is a pennant, turn notices are ribbons, and a top bar counts both flights (sprites grey out when an aircraft is down) and the round.

Paper-map / briefing palette: earth HUD, brass FLY button (it pulses when a move is picked), Georgia type. Phase chip: YOUR MOVE / READY TO FLY / FLYING / ENEMY MOVE (red) / VICTORY / DEFEAT. A centre banner briefly announces your move and runs of enemy moves; the end of a battle gets a banner with FLY AGAIN and MAIN MENU. The battle cards show each battle's roster as small sprites; HOW TO PLAY has the rules, the hint legend and an aircraft guide built from the type data. Phone landscape hides secondary copy and keeps a compact status dock + FLY. Desktop and tablet keep the map full-bleed: a collapsible **MENU** card sits top-right (zoom, RESTART, MAIN MENU, HOW TO PLAY, SOUND, DEBUG), and a collapsible **INFO** card sits top-left (selected aircraft, both rosters, last exchange). FIT shows every hex.

## Configuration

All presentation numbers live in `apps/web/src/presentation-tuning.ts`.

## Debug

DEBUG / `?debug=1` still shows hexes, IDs, heading, ALT, visual SCALE, energy, paths, arcs, step, seed, AI. Extra flags: presentation seed, front paths, terrain regions, particle counts. `?altDemo=1` and `?combatDemo=1` (also buttons in the debug panel) open presentation-only layouts. They do not change combat probabilities.

## Painted terrain

`apps/web/src/terrain-painter.ts` paints the whole battlefield into one canvas texture per battle (seeded by `presentationSeed`, never combat RNG): a muted farmland patchwork with hedgerows and woods, roads with villages that turn to rubble near the front, a churned mud band with shell holes (some flooded) over no-man's-land, zigzag fire trenches with sandbag parapets, support and communication trenches, and barbed wire with pickets. Fields fade toward mud as they near the line. The canvas covers the board plus a margin and stays within a 4096 px / 7 MP budget (`terrainScale`); past it the camera background matches the vignetted edge. The older tile layers and vector paint in `battlefield.ts` remain as a fallback; the hex grid and debug overlays are still drawn there.
