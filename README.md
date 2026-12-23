# Lodestar Salvage — browser tech demo

An original 3D action-adventure demo that runs in the browser, in the spirit
of late-90s dig-and-shoot games. You play Kit Marrow, a salvager whose airship
the Marigold has come down outside the hill town of Saffron Rise.

Models are made in Blender by the Python scripts in `tools/blender/`. Sound
effects and most music are generated in code; the town theme
(`public/music/market.mp3`) is Matthew's own song.

**Stack:** Three.js, Vite, TypeScript, Web Audio API.

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production build into dist/
```

## Controls

| Action  | Keyboard + mouse     | Controller   |
| ------- | -------------------- | ------------ |
| Move    | WASD                 | Left stick   |
| Camera  | Mouse                | Right stick  |
| Jump    | Space                | A            |
| Arc gauntlet | Left click           | X or RT      |
| Lock-on | Right click (hold) or Left Shift | LT (hold) |
| Kick | E | B |
| Twin Seekers (once found) | Q or middle click | RB |
| Talk / inspect | F             | Y            |
| Continue / retry | Enter       | A            |

## Walkthrough

Head up the path from the crash site. The sealed ruin door sits west of the
Saffron Rise gate: shoot the glowing crystal in its middle to open it. Inside,
fight through the Gravens, grab the Twin Seekers from the chest on the
ledge in the first big hall, and face Vaultback in the chamber at
the end. Beat it and pick up the Graven core to finish the demo.

## Models

Every model is built by a script, so changes are made in code and rebuilt:

```sh
python3.13 -m venv .venv-blender && .venv-blender/bin/pip install bpy   # once
.venv-blender/bin/python tools/blender/town.py   # writes tools/blender/out/town.glb
node tools/pack-models.mjs town.glb              # writes public/models/town.glbz
```

| Script | What it makes |
| ------ | ------------- |
| `kit.py`, `folk.py` | The hero and the townsfolk (shared skeleton in `person.py`, animation in `clips.py`) |
| `crash.py`, `nature.py`, `town.py`, `ruin.py` | The crash site, valley, Saffron Rise and the ruin |
| `gravens.py`, `items.py` | Enemies, the boss, pickups and the can |

There are no textures: colour, soft shadowing and edge wear are baked into
vertex colours, and `src/engine/models.ts` adds the cel shading and ink
outlines. The previous hero is still available at `?hero=zero`.

`node tools/build-single.mjs` packs a build into one HTML page for hosts that
only serve one file.

## Layout

- `src/engine/` — renderer helpers (toon materials and outlines), input, collision, sound synth
- `src/game/` — player, camera, projectiles, enemies, props and areas
