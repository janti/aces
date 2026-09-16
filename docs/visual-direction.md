# Visual direction (Milestone 1.5)

Presentation-only pass over the existing tactical prototype. Game rules stay in `game-core`.

## Battlefield

The 28×16 hex board is painted as a muted Western Front map: fields, dirt roads that stay on one side of the front, forest clumps, villages, two brown trench belts from the left edge to the right edge, and two hexes of cratered no-man's-land between them. Half-hexes fill the rim so the map silhouette is a rectangle. Hex outlines stay faint in normal play and strengthen in DEBUG. Terrain is generated from `BattleState.seed` with a **visual RNG** (`createVisualRng`) so the map does not reshuffle mid-match. Forests, roads, villages, and the front have no gameplay effect.

## Aircraft

Camel and Albatros are original top-down drawings in `aircraft-art.ts`: fuselage, upper/lower wings, tailplane, rudder, and national markings on the wings (British roundel vs German Balkenkreuz). They are oversized vs the ground for readability. Heading is the sprite rotation. Selection is a non-rotating ring. Ordered Camels use a quieter green ring.

## Altitude

Altitude remains discrete 0–4 in game-core. Presentation stacks several cues:

| Cue | Where |
| --- | --- |
| Sprite scale | ALT 0=0.50 … ALT 4=1.62 (`PRESENTATION.altitudeScale`), then `aircraftBaseScale`. Higher is closer to the viewer, so it draws larger. |
| Ground shadow | farther / softer / less opaque at height |
| Smooth scale tween | climb grows, dive shrinks during EXECUTE |
| Relative labels | `↑ +1` / `SAME` / `↓ -1` on nearby aircraft when one is selected |
| Exact `ALT n` | selected aircraft panel |
| Ghost scale | maneuver preview uses the **final** altitude scale |

Touch hit radius is a **screen-space** minimum (44px), so high-altitude aircraft stay tappable.

## Maneuver preview

Planning shows a thin flight path, step ticks, and a ghost silhouette at the destination heading and altitude. HUD copy:

```
CLIMB
ALT 2 → 3
ENERGY 2 → 1
HDG N → N
```

No hover. Touch selects maneuvers.

## Combat effects

`FireEvent` plays a muzzle flash and a short tracer burst toward the target at that event. Shot quality is a small callout (SNAPSHOT / GOOD SHOT / EXCELLENT). Misses overshoot. Hits flash the target sprite and spark; component hits add ENGINE HIT / WING DAMAGED / CONTROLS DAMAGED / PILOT HIT; destruction says CRITICAL then a short spiral/fade. A modest smoke trail follows behind a damaged aircraft and thickens as total component damage rises. Visual jitter uses `createVisualRng`, never `createRng` from game-core.

## Camera

Planning keeps a locked overview that shows the **whole** board (contain). Zoom stays on the map/view center instead of jumping. The map cannot be dragged over empty background; when zoomed in, pan stops at the hex rim. Execution may ease slightly toward moving aircraft unless the player has panned/zoomed. `prefers-reduced-motion` (and `PRESENTATION.reducedMotion`) disables follow, banking, and extra tween exaggeration.

## UI

Paper-map / briefing palette: earth HUD, brass EXECUTE, Georgia type. Energy uses pips (`●●○`). Phase chip: PLANNING / READY / EXECUTING / FINISHED. Phone landscape hides secondary copy and keeps the maneuver bar + EXECUTE. Desktop and tablet keep the map full-bleed to the UI: a collapsible **MENU** / **HIDE** card sits top-right (zoom and RESTART / 1v1 / DEBUG), and a collapsible briefing card sits top-left (**INFO** / **HIDE**). FIT shows every hex.

## Configuration

All presentation numbers live in `apps/web/src/presentation-tuning.ts`.

## Debug

DEBUG / `?debug=1` still shows hexes, IDs, heading, ALT, visual SCALE, energy, paths, arcs, step, seed, AI. `?altDemo=1` and `?combatDemo=1` (also buttons in the debug panel) open presentation-only layouts. They do not change combat probabilities.
