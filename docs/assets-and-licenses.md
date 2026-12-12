# Assets and licenses

Milestone 1.5 presentation mixes verified reusable third-party files with original procedural/vector work. Licenses were checked at the original host pages, not via search-result thumbnails. Runtime files live under `apps/web/public/assets/`. Unmodified originals used for cropping live under `apps/web/asset-sources/` (not shipped by Vite). Regenerating processed files: `python scripts/process-m15-assets.py`.

Preferred licenses: public domain / CC0 / CC BY. The runtime Camel and Albatros sprites are now **original art drawn in code** (`scripts/generate-aircraft-art.py`), and the battlefield is painted at runtime by `apps/web/src/terrain-painter.ts`, so neither carries a third-party license. The older CC BY-SA 3-view crops remain documented below as archived sources only.

No commercial-game, film, or YouTube rips. No Google Images. No watermarked scans. Presentation randomness (`createVisualRng`, local audio salt) never consumes game-core combat RNG.

## Aircraft

| Name | Category | Source | Author | License | URL | Runtime file | Modifications | Attribution |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Sopwith Camel top view | aircraft | `scripts/generate-aircraft-art.py` | Project original | Original (this repo) | — | `apps/web/public/assets/aircraft/camel-top.png` | Drawn from code with Pillow: shaded wings with ribs, fuselage, cowling, twin Vickers, pilot, roundels, propeller disc; 512×512, nose +X, 4× supersampled | Original |
| Albatros D.V top view | aircraft | `scripts/generate-aircraft-art.py` | Project original | Original (this repo) | — | `apps/web/public/assets/aircraft/albatros-top.png` | Drawn from code: two-tone camouflage wings, varnished plywood fuselage, exposed six-cylinder engine, twin Spandaus, crosses; 512×512, nose +X | Original |
| SPAD XIII top view | aircraft | `scripts/generate-aircraft-art.py` | Project original | Original (this repo) | — | `apps/web/public/assets/aircraft/spad-top.png` | Drawn from code: equal-span camouflaged wings, metal engine panels with louvres, round radiator, twin Vickers, French cocardes; 512×512, nose +X | Original |
| Fokker Dr.I top view | aircraft | `scripts/generate-aircraft-art.py` | Project original | Original (this repo) | — | `apps/web/public/assets/aircraft/fokker-dr1-top.png` | Drawn from code: three staggered wings, brush-streaked olive dope, rotary cowling, twin Spandaus, crosses on white; 512×512, nose +X | Original |
| Title screen sky | ui | `scripts/generate-title-art.py` | Project original | Original (this repo) | — | `apps/web/public/assets/ui/title-sky.jpg` | Drawn from code: dusk sky, cloud banks, front-line landscape with smoke, tracers, and cartoon biplanes (Camel, red triplane, Albatros) rendered from a small 3D model in `scripts/title_planes.py`; 1920×1080 | Original |
| Title drifting clouds | ui | `scripts/generate-title-art.py` | Project original | Original (this repo) | — | `apps/web/public/assets/ui/title-clouds.png` | Drawn from code: thin lit clouds, tiles horizontally; 1920×540 | Original |
| Desktop app icon | ui | `scripts/generate-app-icon.py` | Project original | Original (this repo) | — | `apps/desktop/build/icon.png` | Drawn from code: winged roundel on a dark tile with a brass rim; 512×512, electron-builder makes the `.ico` | Original |
| Sopwith F.1 Camel 3-view (archived, no longer shipped) | aircraft source | Wikimedia Commons | NiD.29 | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Sopwith_F.1_Camel_drawing.jpg | — (rebuild with `process-m15-assets.py --legacy-aircraft`) | Composited the plan-view wings with the fuselage/tail strip (the side view overlaps that panel), white cutout, rotated so the nose is +X, fitted to 256×256 RGBA PNG | NiD.29, Wikimedia Commons, CC BY-SA 4.0 (adapted) |
| Albatros D.V 3-view (archived, no longer shipped) | aircraft source | Wikimedia Commons | Serge Desmet (User:Sletch) | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Albatros_D.V_3_vues.jpg | — (rebuild with `process-m15-assets.py --legacy-aircraft`) | Composited the plan-view, then mirrored the intact starboard half across the fuselage (the sheet’s 3/4-view covers the port wing and tail), gray cutout, rotated so the nose is +X, fitted to 256×256 RGBA PNG | Serge Desmet, Wikimedia Commons, CC BY-SA 3.0 (adapted) |
| Albatros D.V drawing (archive only) | aircraft source | Wikimedia Commons | German Government | Public domain | https://commons.wikimedia.org/wiki/File:Albatros_D.V_dwg.jpg | — (kept in `asset-sources/aircraft/`, not used at runtime) | None | Public domain |
| Vector Camel / Albatros / R.E.8 / generic | aircraft fallback | `apps/web/src/aircraft-art.ts` | Project original | Original (this repo) | — | — | Layered Phaser Graphics (fuselage, wings, tail, roundel / Balkenkreuz; R.E.8 has dual cockpits + Scarff-ring Lewis). Used for wrecks, R.E.8, unknown `typeId`s, and when a texture fails to load | Original |

Texture keys are looked up from `aircraft-visual-registry.ts` by `typeId`. Combat never branches on art ids.

In-game credit (INFO card, desktop/tablet): “Aircraft and terrain art: original, drawn in code.”

## Battlefield

| Name | Category | Source | Author | License | URL | Runtime file | Modifications | Attribution |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Grass tile | battlefield | OpenGameArt “4 hand-painted ground textures” (`grass.png`) | Drummyfish | CC0 | https://opengameart.org/content/4-hand-painted-ground-textures | `apps/web/public/assets/battlefield/grass.jpg` | Fitted to 512², desaturated, contrast/brightness down, slight blur, JPEG | CC0 (credit optional: Drummyfish) |
| Dirt tile | battlefield | OpenGameArt “4 hand-painted ground textures” (`dirt.png`) | Drummyfish | CC0 | https://opengameart.org/content/4-hand-painted-ground-textures | `apps/web/public/assets/battlefield/dirt.jpg` | Same processing as grass | CC0 (credit optional: Drummyfish) |
| Mud tile | battlefield | OpenGameArt “Dirt Ground Seamless Free” (`muddy_ground.jpg`) | ForKotLow | CC0 | https://opengameart.org/content/dirt-ground-seamless-free | `apps/web/public/assets/battlefield/mud.jpg` | Fitted to 512², muted, JPEG | CC0 (credit optional: ForKotLow) |
| Loos–Hulluch aerial, 22 July 1917 | battlefield | Wikimedia Commons / Imperial War Museums Q 45786 | Unknown photographer, UK Government | Crown copyright expired (PD-BritishGov) | https://commons.wikimedia.org/wiki/File:Aerial_view_Loos-Hulluch_trench_system_July_1917.jpg | `apps/web/public/assets/battlefield/nml-reference.jpg` | Cropped the trench belt, grayscale + brown tint, blur, JPEG wash at low alpha over no-man's-land | Public domain |
| Painted battlefield (fields, hedgerows, woods, roads, villages, cratered no-man's-land, zigzag trenches, wire) | battlefield | `apps/web/src/terrain-painter.ts` | Project original | Original (this repo) | — | — (painted into a canvas texture per battle) | Deterministic Canvas2D paint from `presentationSeed`; replaces the tiles below at runtime | Original |
| Trenches, craters, forests, roads, villages, wire (fallback) | battlefield | `apps/web/src/battlefield.ts` | Project original | Original (this repo) | — | — | Deterministic vector paint from `presentationSeed`; used only if the canvas painter is unavailable | Original |

The aerial photograph is a **tiled tint wash** with soft trench-following edges, not a rectangular underlay. Hexes, trenches, and craters stay readable.

## Audio

Runtime files are Freesound **HQ MP3 previews**. Original WAVs require a Freesound login; the preview files are the same recordings the license covers. If a sample is missing or blocked, `audio.ts` falls back to synthesized cues.

| Name | Category | Source | Author | License | URL | Runtime file | Modifications | Attribution |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Vintage machine-gun bursts | audio | Freesound 486049, “R12-18-Machine Gun Bursts.wav” | craigsmith (USC Cinema transfer of 1930s–60s Hollywood optical/mag effects) | CC0 | https://freesound.org/people/craigsmith/sounds/486049/ | `apps/web/public/assets/audio/gun-vintage.mp3` | HQ preview copy; decoded once into a Web Audio buffer, plays one of 17 measured burst windows (`GUN_BURSTS` in `audio.ts`) with a fade-out, slight pitch variation and stereo pan; layered with synth thumps | CC0 (credit optional: craigsmith / Freesound) |
| Airplane engine steady | audio | Freesound 479512, “R03-04-Airplane Engine Steady.wav” | craigsmith | CC0 | https://freesound.org/people/craigsmith/sounds/479512/ | `apps/web/public/assets/audio/engine-loop.mp3` | HQ preview copy; seamless Web Audio loop over 2.30–24.11 s (skips lead-in silence and a dropout), throttle-driven pitch/filter, damaged engines slow + misfire dips | CC0 (credit optional: craigsmith / Freesound) |
| Hit / damage / destroy / UI | audio | `apps/web/src/audio.ts` | Project original | Original (this repo) | — | — | Bullet-strike ticks, splintering crunch, explosion with debris, wind + distant artillery ambience, UI clicks | Original |
| Synthesized MG / engine fallback | audio | `apps/web/src/audio.ts` | Project original | Original (this repo) | — | — | Band-pass MG clicks, dual-osc engine, and damaged sputter when samples are not ready | Original |
| Title theme “Aces Over the Front” | audio | Made by the project owner with Suno | Project owner | Owner’s own song (Suno) | — | `apps/web/public/assets/audio/title-theme.mp3` | 4 min 38 s, loops on the title screen and briefings, fades in at volume 0.55 and out when a battle starts; ID3 tags (title, artist, Suno link, lyrics, cover art, C2PA manifest) stripped, audio frames untouched | Owner’s own work; check Suno plan terms before a commercial release |

## Researched but not used at runtime

| Candidate | Why not used |
| --- | --- |
| Freesound 482122 “Clean Machine Gun Burst” (US government extract, CC0) | Cleaner but modern-sounding; vintage Hollywood bursts fit WW1 presentation better |
| Freesound 437753 “G03-05-Light Plane Steady” (CC0) | Over two minutes; 479512 is a tighter loop |
| OpenGameArt cartoon `grass.png` (~3 MB) and a 256×128 `dirt.png` | Wrong scale / too heavy for a muted map wash |
| Wikimedia `Albatros_D.V_dwg.jpg` (PD) | High-quality B&W drawing, weaker in-game silhouette than the colored Desmet 3-view |
| Generic OpenGameArt pixel planes | Less readable than the Commons 3-views |

## Effects / UI

| Asset | Source | Author | License |
| --- | --- | --- | --- |
| Tracers, muzzle, smoke, debris | `apps/web/src/combat-effects.ts`, `apps/web/src/smoke-system.ts` | Project original | Original (this repo) |
| HUD / maneuver icons | HTML/CSS + Unicode symbols | Project original | Original (this repo) |

Do not put asset paths or Phaser texture handles into `game-core`.
