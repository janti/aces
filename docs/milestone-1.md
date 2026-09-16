# Milestone 1 — Tactical dogfight

## Goal

Prove that simultaneous maneuver planning on a hex grid is fun.

## Included

- Camel vs Albatros 1v1 and 2v2 skirmish
- Maneuver selection (not destination hex picking)
- Simultaneous execution via `resolveTurn`
- Mid-maneuver firing with snapshot / good / excellent
- Component damage: engine, wings, controls, pilot
- Seeded deterministic RNG
- Simple heuristic AI in `game-ai` with five difficulty levels
- Touch-friendly landscape UI with tablet and desktop layouts
- Isolated DEBUG overlay (hexes, IDs, seed, AI scores, paths)

## Not included

Campaign, multiplayer, accounts, Capacitor/Tauri packaging, final art, large aircraft DB.
