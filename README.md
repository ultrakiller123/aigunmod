# Jelly Earth

A 3D game that runs in the browser. Two robbers try to kidnap you, you punch them, and it turns out they are jelly. So is the street, the wall and the whole planet. Eat all of it, starting with a fork.

## Play

Open `index.html` in a browser, or put the folder on any static web host. It needs WebGL 2. Nothing is downloaded from other sites.

| | |
|---|---|
| Look | Mouse |
| Move, jump, run | W A S D, Space, Shift |
| Scoop | Click |
| Dig a bigger, slower scoop | Hold click |
| Upgrades | Tab |
| Menu, settings | Esc |
| Fullscreen | F |

Touch and gamepad controls are built in too. Keys, sensitivity, inverted look (pitch and yaw), inverted movement and graphics quality are in Settings. Your planet saves itself in the browser.

## Change it

```
npm install
npm run build     # src/ -> game.js
npm run sculpt    # tools/models/ -> src/models.bin.gz (about two minutes); add names to redo only some, e.g. "npm run sculpt -- w-sedan"
```

- `src/game.js`: rules, movement, eating, the ending. `src/data.js`: jelly flavours, tableware and upgrades.
- `src/planet.js`: the terrain and the bites taken out of it. `src/objects.js`: towns, culling, occlusion.
- `src/materials.js`, `src/gfx.js`: shading, shadows, reflections, light shafts, sky.
- `tools/models/`: the sculpted models (hands, tableware, people, vehicles, nature), written as signed distance fields. `tools/sculpt.mjs` turns them into meshes. Buildings are put together in `src/types.js`.

## Credits

- The hands are posed and refined from the WebXR hand model in [`@webxr-input-profiles/assets`](https://github.com/immersive-web/webxr-input-profiles) (MIT, licence in `tools/src-assets/hand-LICENSE.md`).
- [three.js](https://threejs.org) (MIT). Fonts: Titan One and Figtree (SIL Open Font License).
