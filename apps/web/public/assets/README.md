# Presentation assets

Runtime files for Milestone 1.5. Vite serves this folder as `/assets/…`. Do not put raw downloads, HTML, or uncropped sources here.

```
apps/web/public/assets/
  aircraft/      camel-top.png, spad-top.png, albatros-top.png, fokker-dr1-top.png (original, scripts/generate-aircraft-art.py)
  battlefield/   grass.jpg, dirt.jpg, mud.jpg, nml-reference.jpg
  audio/         gun-vintage.mp3, engine-loop.mp3, title-theme.mp3 (owner's Suno song)
  effects/       unused in M1.5 (procedural VFX)
  ui/            title-sky.jpg, title-clouds.png (original, scripts/generate-title-art.py)
  weapons/       unused
  engines/       unused
```

Originals used for cropping live in `apps/web/asset-sources/`. License records: `docs/assets-and-licenses.md`. Wire files through the presentation layer only — never into `game-core`.
