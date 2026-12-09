# Visual direction (Milestone 1.5)

Presentation-only pass over the existing tactical prototype. Game rules stay in `game-core`.

## Battlefield

The 28×16 hex board is painted as a muted Western Front map. Countryside continues beyond the hex rim so FIT letterboxing is still terrain, not empty backdrop. Low-alpha tiled grass/dirt sit under the hexes; mud and a tinted 1917 Loos–Hulluch aerial **tile along the front** as a bombardment wash. The wash is strongest in no-man's-land and fades **irregularly behind both trench belts**—shells do not stop at the fire trench. Fields, forests, and roads are irregular patches that cross hexes. Two winding brown trench polylines (with communication scars) run left-to-right; clustered craters and barbed-wire hints sit between the belts and a short way to the rear. Rear countryside is healthier; villages nearer the front look ruined. Half-hexes fill the rim so the map silhouette is a rectangle. Hex outlines stay faint in normal play and strengthen in DEBUG. Terrain is generated from `BattleState.seed` with a **visual RNG** (`createVisualRng`) so the map does not reshuffle mid-match. Forests, roads, villages, wire, and the front have no gameplay effect.

## Aircraft

Camel and Albatros use original 512px top-down sprites drawn in code by `scripts/generate-aircraft-art.py` (`camel-top.png`, `albatros-top.png`), looked up by `typeId` in `aircraft-visual-registry.ts`. The Camel is PC10 khaki with roundels, cowling and twin Vickers; the Albatros has camouflaged wings, a varnished plywood fuselage and crosses. Edit the script and rerun it to change them. Wrecks and unknown types fall back to original vector art in `aircraft-art.ts`. Sprites are oversized vs the ground for readability. Heading is the sprite rotation (nose on +X in the texture). Selection is a non-rotating ring. Ordered Camels use a quieter green ring plus a map-level **✓**.

## Altitude

Altitude remains discrete 0–4 in game-core. Presentation stacks several cues:

| Cue | Where |
| --- | --- |
| Sprite scale | ALT 0=1.25, 1=1.12, 2=1.00, 3=0.90, 4=0.82 (`PRESENTATION.altitudeScale`), then `aircraftBaseScale`. Higher altitude draws **smaller** (farther from the ground plane). |
| Ground shadow | farther / softer / less opaque at height |
| Smooth scale tween | climb shrinks, dive grows during EXECUTE |
| Relative labels | `↑ +1` / `SAME` / `↓ -1` on nearby aircraft when one is selected |
| Exact `ALT n` | selected aircraft panel |
| Ghost scale | maneuver preview uses the **final** altitude scale |

Touch hit radius is a **screen-space** minimum (44px), so high-altitude aircraft stay tappable.

## Maneuver selection

Tap a Camel. Compact **icon-only** chips appear around it (legal maneuvers only). After each pick the chips **hide** so the map stays clear; tap the same aircraft again to queue the next slot. Chips never linger on an unselected plane. Left/right/straight/climb/dive stay spatially placed; ring distance tracks sprite size. Queue length comes from type data (Camel 3, Albatros / R.E.8 2); later picks are legal from the pose after prior ones. The dock shows `2/3 · Straight → Dive · —` plus **UNDO** and **EXECUTE**. Path preview draws the full queue with fainter early segments. Ready Camels get a map-level **✓** plus the last maneuver icon. Callsigns (`C1`, `A1`) stay screen-upright. At FIT, an optional heading-relative swipe can append a turn or straight. Phone landscape keeps the same compact chips + dock.

## Combat effects

`FireEvent` plays a muzzle flash and a tracer burst toward the target (heavier for excellent shots), with a vintage MG sample plus a low punch. Shot quality is a readable callout (SNAPSHOT / GOOD SHOT / EXCELLENT). Misses overshoot. Hits flash and punch the target sprite, spray sparks/debris, shake the camera lightly, and play a crack; component hits call out ENGINE HIT / WING DAMAGED / CONTROLS DAMAGED / PILOT HIT with amounts. Destruction says CRITICAL, then a short spiral/fall/fade. Combat playback is staggered (fire → impact → damage) so four aircraft stay readable. Persistent smoke is **engine-driven**; damaged engines also sputter on the audio loop. Visual jitter uses `createVisualRng`, never `createRng` from game-core.

## Execute

Menus hide immediately. Planned paths linger briefly, the planning dock dims, then paths fade and aircraft move together. EXECUTE uses longer move/bank tweens, a short motion trail / prop-wash, and a stronger default camera follow (unless the player has panned or zoomed). Portrait sprites use a warm tint and slightly larger base scale so they read against muddy terrain.

## Camera

Planning keeps a locked overview that shows the **whole** board (contain). The Phaser camera is full-canvas; FIT look-at keeps hexes above the planning dock while countryside fills the strip under it. Zoom stays on the map/view center instead of jumping. The map cannot be dragged over empty background; when zoomed in, pan stops at the hex rim in the usable view above the dock, so the south edge can be brought out from under the status strip. Execution may ease slightly toward moving aircraft unless the player has panned/zoomed. `prefers-reduced-motion` (and `PRESENTATION.reducedMotion`) disables follow, banking, and extra tween exaggeration.

## UI

Paper-map / briefing palette: earth HUD, brass EXECUTE, Georgia type. Energy uses pips (`●●○`). Phase chip: PLANNING / READY / EXECUTING / FINISHED. Phone landscape hides secondary copy and keeps a compact status dock + EXECUTE. Desktop and tablet keep the map full-bleed to the UI: a collapsible **MENU** / **HIDE** card sits top-right (zoom and RESTART / 1v1 / DEBUG), and a collapsible briefing card sits top-left (**INFO** / **HIDE**). FIT shows every hex.

## Configuration

All presentation numbers live in `apps/web/src/presentation-tuning.ts`.

## Debug

DEBUG / `?debug=1` still shows hexes, IDs, heading, ALT, visual SCALE, energy, paths, arcs, step, seed, AI. Extra flags: presentation seed, front paths, terrain regions, particle counts. `?altDemo=1` and `?combatDemo=1` (also buttons in the debug panel) open presentation-only layouts. They do not change combat probabilities.

## Painted terrain

`apps/web/src/terrain-painter.ts` paints the whole battlefield into one canvas texture per battle (seeded by `presentationSeed`, never combat RNG): a muted farmland patchwork with hedgerows and woods, roads with villages that turn to rubble near the front, a churned mud band with shell holes (some flooded) over no-man's-land, zigzag fire trenches with sandbag parapets, support and communication trenches, and barbed wire with pickets. Fields fade toward mud as they near the line. The canvas covers the board plus a margin and stays within a 4096 px / 7 MP budget (`terrainScale`); past it the camera background matches the vignetted edge. The older tile layers and vector paint in `battlefield.ts` remain as a fallback; the hex grid and debug overlays are still drawn there.
