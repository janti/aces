# Playtesting

Milestone 1: 1v1 or 2v2 dogfight on a 28×16 board. Touch-first, with phone-landscape / tablet / desktop layouts.

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm dev
```

`pnpm dev` is the documented command that starts the web game (usually `http://localhost:5173`).

DEBUG (optional, not the player UI): tap **DEBUG** or open `http://localhost:5173/?debug=1`. `?aiDebug=1` still works. Checkboxes cover axial hexes, aircraft IDs, heading, altitude + visual scale, energy, planned paths (including AI), all firing arcs, execution step, RNG seed, and AI scores. Presentation-only layouts: `?altDemo=1` (ALT 0–4) and `?combatDemo=1` (head-on firing feel), also as buttons in the debug panel.

## How to play a match

- Choose **1v1** or **2v2**, and an opponent **1 Easy** through **5 Ace**. The **1v1 / 2v2** button opens that picker again. Difficulty is remembered for RESTART.
- C1 starts selected. In 2v2, tap a Camel on the map to inspect it. Labels are C1/C2 and A1/A2.
- Gold ring = selected. Green ring plus **✓** and a small maneuver icon = that Camel has a **full** maneuver queue. The HUD roster lists each Camel's queued maneuvers.
- The selected Camel shows **ghost planes**: one translucent aircraft per legal maneuver, drawn where that maneuver ends and facing its final heading, with the path traced to it. ▲ / ▼ mark climbs and dives. Tap the ghost you want; the ghosts then fan out from the end of that path for the next slot until the queue is full (Camel 3). **UNDO** drops the last. After C1 is ready, C2 is selected. Dock shows `2/3 · …`.
- **FIRE ALL / AIMED** (or `A`) sets the selected Camel's fire discipline for the turn. AIMED holds snapshot shots to save ammo and only fires good or excellent ones.
- Fixed guns fire along the nose: point the aircraft at the enemy. Off-nose targets only count at point-blank range, and a plane that pivots in place does not fire that step. Tail shots are always at least good; head-on passes are mostly snapshots.
- EXECUTE is enabled only when every surviving player aircraft has a complete queue. Player and AI queues then resolve on the same timeline.
- Tracers, shot quality, HIT / MISS, and component labels play after each step. A wreck stops flying.
- Victory: every enemy destroyed or off the map. Defeat: every Camel destroyed or off the map. One remaining Camel can still win.
- Drag the map to pan only after zooming in. At FIT the whole board is visible and stays locked. Zoom stays centered on the map; pan cannot leave the hexes. Use **MENU** for **+ / − / FIT**, RESTART, 1v1, and DEBUG (pinch also zooms). Aircraft info is a top-left card that **HIDE** collapses to a phase chip. Essential play is tap-only: tap a Camel, tap a maneuver, tap EXECUTE.
- RESTART starts a new random layout of the same mode and remembered difficulty. Camels spawn south of the front facing up or up-diagonal; Albatros spawn north facing down or down-diagonal. Extra map width stays as empty flanks; aircraft stay inset from the rim. In 2v2 each side is a pair: same heading, one empty hex between the two aircraft. Combat from a given `BattleState.seed` stays deterministic; RESTART itself uses a new seed.

## Playtest checklist

Work through these on desktop mouse and on a landscape phone.

- [ ] 1v1 Camel vs Albatros is playable end to end.
- [ ] 2v2 two Camels vs two Albatros is playable end to end.
- [ ] Player chooses maneuvers, not destination hexes. Preview shows the relative path.
- [ ] Heading is visible and changing heading changes where the aircraft flies and where it can shoot.
- [ ] Altitude 0–4 is shown and a one-level difference still allows a worse shot; two levels blocks the shot.
- [ ] Energy 0–3 is shown; climb and hard turns become unavailable when energy is too low.
- [ ] EXECUTE moves player and AI aircraft together, including when one maneuver is shorter than another.
- [ ] A shot can fire on an intermediate step, not only at the final pose.
- [ ] Forward 120° arc matters: a target behind does not take fire.
- [ ] Shot quality appears as snapshot / good / excellent.
- [ ] Ammo counts down after shots.
- [ ] Hits apply engine / wings / controls / pilot damage, and damaged aircraft fly worse.
- [ ] Destroyed aircraft stop moving and firing.
- [ ] Opponent maneuvers look legal; Easy feels simpler than Ace; two enemies pile onto a lone Camel.
- [ ] Victory, defeat, and RESTART work. Changing 1v1 / 2v2 opens the picker without accidentally ordering Straight.
- [ ] Phone landscape: board, HUD, contextual maneuver menu, and EXECUTE are usable without hover, right-click, or a keyboard.
- [ ] DEBUG overlay can show seed, presentation seed, hexes, IDs, paths, front, terrain, particles, arcs, and AI scores.
- [ ] Camel and Albatros read as different aircraft; wrecks fall back to vector silhouettes.
- [ ] Low altitude draws larger than high altitude (ALT 0 biggest, ALT 4 smallest). `?altDemo=1` shows all five levels.
- [ ] After the first tap / EXECUTE, a vintage machine-gun sample and a quiet engine loop play (synthesized fallback if the browser blocks audio).

## Questions

- Is maneuver selection understandable?
- Can the player tell which Camel is selected and which already has an order?
- Can the player understand why a shot happened, including a mid-maneuver shot?
- Is getting behind the enemy useful?
- Does altitude matter in practice?
- Does energy matter in practice, or do players ignore it?
- Are turns too slow?
- Is 2v2 readable on a landscape phone?
- Can the player pan/zoom the board without losing tap-to-select?
- Does the Easy opponent feel simpler than Ace?
- Do two enemies pile onto a lone Camel in a way that feels fair?
- Is enemy behavior understandable?
