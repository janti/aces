# Playtesting

Air chess: alternating moves, one aircraft at a time, no dice. Three battles (Duel 1v1, Patrol 2v2, Squadron 4v4). Touch-first, with phone-landscape / tablet / desktop layouts.

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm dev
```

`pnpm dev` is the documented command that starts the web game (usually `http://localhost:5173`). `?battle=1v1`, `?battle=2v2` or `?battle=4v4` skips the title screen.

DEBUG (optional, not the player UI): tap **DEBUG** under MENU or open `http://localhost:5173/?debug=1`. `?aiDebug=1` still works. Checkboxes cover axial hexes, aircraft IDs, heading, altitude + visual scale, execution step, RNG seed, presentation seed, front paths, terrain regions, particle counts and the AI's evaluation of the position.

## How to play a match

- New players: **Training flight** first (a duel with instructor notes). Otherwise pick an opponent **Easy** through **Ace**, then tap a battle to take off. **HOW TO PLAY** (also under MENU, or `H`) explains the rules, the ghost hints, and each aircraft type.
- Sides alternate, one aircraft per move. On your move, tap any of your aircraft that has not flown this round; a **✓** marks aircraft (either side) that have flown. Labels: C = Camel, S = SPAD, A = Albatros, D = Dr.I.
- The selected aircraft shows **ghost planes**: one per legal maneuver, at its end pose. ▲ / ▼ mark climbs and dives. Ring hints: ✛ you fire, ! you are fired on, ⇄ both, ⚠ the enemy can hit you on its next turn. The orange shade is where enemy guns can reach next.
- Tap a ghost: it turns gold, its path is drawn and the dock says what it leads to. Tap it again or **FLY** to fly it. **CANCEL** takes the pick back.
- After every move, each gun with an enemy in its lane fires and hits: 1 damage, 2 from behind. Every type has 3 hits.
- Clouds (white banks) block every shot into, out of or through them. A move that starts in a cloud must end outside it; the dock says "☁ hidden in cloud" when a picked move ends in one.
- A short banner says when it is your move and when the enemy flies several in a row. **INFO** shows the selected aircraft, both rosters with hearts, and a log of the last exchange.
- **Campaign:** New campaign → briefing (enemy flight, choose your pilots) → TAKE OFF → the banner after the sortie names who scored and who was lost → CONTINUE to the next briefing. Five sorties, then a summary. MAIN MENU leaves; Continue campaign resumes at the next unflown sortie.
- Victory: every enemy shot down or off the map. A banner offers **FLY AGAIN** (same battle, new layout) or **MAIN MENU**.
- Drag the map to pan only after zooming in. At FIT the whole board is visible. Use **MENU** for **+ / − / FIT**, RESTART, MAIN MENU, HOW TO PLAY, OPTIONS, SOUND and DEBUG (pinch and the wheel also zoom).

## Playtest checklist

Work through these on desktop mouse and on a landscape phone.

- [ ] Duel, Patrol and Squadron are each playable end to end.
- [ ] Player chooses maneuvers, not destination hexes. The picked ghost and its path are unmistakable.
- [ ] Choosing which aircraft flies is clear: ✓ marks, the dock count, and tapping another aircraft.
- [ ] The four types read as different aircraft on the map and in the guide.
- [ ] Clouds read clearly on the map; shots into, out of and through them never happen, and lanes stop at them.
- [ ] Ghost hints match what happens: ✛ moves fire, ! moves get fired on, ⚠ moves get punished if the enemy wants to.
- [ ] The enemy's runs of moves are announced and easy to follow.
- [ ] Victory, defeat, FLY AGAIN and MAIN MENU work.
- [ ] HINT (or T) on your turn picks an aircraft and a ghost and shows its name; it is disabled during the enemy's moves and after the battle.
- [ ] OPTIONS (title footer and MENU): music and effects sliders change the volume at once, battle speed makes moves and enemy turns quicker, and the choices survive a reload.
- [ ] Training flight: the instructor note changes with the pick, the enemy's move and each of your first four moves, ends with the result, and does not cover the Camel; FLY AGAIN repeats the same layout. Changing battle does not leave a stray tap on the map.
- [ ] A campaign can be played through all five sorties; damage, victories, losses and rookies carry over, and Continue campaign survives a page reload.
- [ ] Phone landscape: title screen, quick battle page, board, dock and FLY are usable without hover, right-click or a keyboard.
- [ ] High altitude draws larger than low altitude (ALT 4 biggest), with a longer drop line to the shadow.
- [ ] Every aircraft shows its altitude bars; with your aircraft selected, enemies within one level are red and those two or more levels away grey.
- [ ] After the first tap, a vintage machine-gun sample and a quiet engine loop play (synthesized fallback if the browser blocks audio).

## Questions

- Is it clear whose move it is, and which of your aircraft can fly?
- Do the ghost hints make the game easier to read, or busier?
- Do clouds add choices (ducking in, ambushing from behind one), or only slow the game?
- Does each type feel different to fly? Is any one clearly too strong?
- Is the Squadron battle readable on a landscape phone?
- Does the Easy opponent feel simpler than the Ace?
- Is enemy behavior understandable?
- Does the campaign make you care about individual pilots? Is resting a damaged pilot a real choice?
- Is the campaign too hard or too easy at Regular?
