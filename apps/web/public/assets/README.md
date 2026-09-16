# Presentation assets

Replaceable source art for Milestone 1.5 lives here. Runtime does not write into this tree.

```
apps/web/public/assets/
  aircraft/      Sopwith Camel and Albatros D.V top-down art
  battlefield/   terrain tiles / map textures
  effects/       tracers, smoke, muzzle, debris
  ui/            HUD ornaments
  audio/         engine, gun, impact, UI
```

Current Milestone 1.5 draws aircraft, terrain, and effects procedurally in `apps/web/src` and synthesizes audio when the browser allows it. Drop final files into the folders above and wire them through the presentation layer only. Do not put asset paths or sprite handles into `game-core`.
