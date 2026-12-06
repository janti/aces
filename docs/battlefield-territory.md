# Battlefield territory (Milestone 2 — Checkpoint 2)

Authoritative Western Front regions live in `packages/game-core/src/territory.ts`.

## Board sizes

| Constant | Size | Use |
|----------|------|-----|
| `PROTOTYPE_BOARD` | 28×16 | Milestone 1 / 1.5 dogfight scenarios |
| `OPERATIONAL_BOARD` | 20×30 | Default recon-escort operational map |

`BattleState.columns` / `rows` remain the runtime size. Presentation rebuilds hex geometry from those fields.

## Bands (odd-q rows)

With allied friendly side (south):

| Band | Meaning |
|------|---------|
| `friendly_rear` | South of south trench |
| `friendly_trenches` | South trench row |
| `no_mans_land` | Two center rows |
| `enemy_trenches` | North trench row |
| `enemy_rear` | North of north trench |

`frontLineRows(rows)` places the belts. Coarse `TacticalTerritory`: `friendly` | `no_mans_land` | `enemy`.

## Special areas

`createDefaultOperationalMap()` returns JSON-serializable:

- `extraction` — hex block in friendly rear (home)
- `reconTarget` — hex block in enemy rear

These are plain `{ id, hexes[] }` lists suitable as `MissionAreaDefinition`s later. They are **not** derived from textures.

## Presentation

`apps/web/src/battlefield.ts` `frontBandForRow` maps `territoryBandAt` → paint categories (`trench` / `noman` / `field`). `drawBattlefield` accepts `{ columns, rows }` so larger missions reuse the same Milestone 1.5 paint.
