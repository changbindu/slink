# slink — Rattlesnake / Static Study

A static 3D strike-pose study built with Three.js and Blender. The coiled body, original head, scale textures, and cut lower jaw all come from the user-supplied Cyprus Racer model; the same source head is raised and opened along the mouth line, with procedural fangs, tongue, dark red eyes, mouth cavity, and tail rattle completing the pose.

> The supplied model provides the body, head silhouette, and scale materials. The raised neck, split/open jaw, eye recoloring, and missing mouth/tail details are procedural modifications. This is not a scanned photoreal render. The motion and behavior systems remain in source but are intentionally not mounted in this static-first version.

## Run

```bash
npm install
npm run dev                 # http://localhost:5173
npm run dev -- --host 0.0.0.0  # LAN access
npm run build               # type-check + production build
npm run preview             # serve dist/
```

The static view does not react to mouse movement. The asset is loaded locally from the built application; there are no runtime model downloads.

## Blender asset pipeline

Requires Blender 5.x. Local source assets:

- `src/assets/models/cyprusRacerSource.glb` — supplied coiled body, head, and scale base with embedded materials.
- `src/assets/models/staticRattlesnake.glb` — derived asset loaded by the app.

Regenerate and validate with:

```bash
blender --background --python scripts/prepare_cyprus_snake.py -- src/assets/models/staticRattlesnake.glb
blender --background --python scripts/validate_static_snake.py -- src/assets/models/staticRattlesnake.glb
```

The preparation script preserves the Cyprus Racer mesh/UVs/embedded texture maps, raises the original head and neck along geodesic distances, cuts the original head along the mouth line to open its lower jaw, and adds only the missing mouth details and rattle. No self-drawn head or neck is used. The validator checks the source vertex/UV/material data, the cut jaw's source material, the required parts, finite geometry, and rattle attachment.

The initial procedural draft is preserved in Git history at commit `8b50269`. Its legacy generator, `scripts/make_static_snake.py`, now requires an explicit output filename so it cannot overwrite the active Cyprus-based asset by accident. The old self-drawn head donor was removed from the active pipeline.

### Base model attribution

The body and scale base is **“Model 60A - Cyprus Racer Snake” by DigitalLife3D**, from [Sketchfab](https://sketchfab.com/3d-models/model-60a-cyprus-racer-snake-35b264837a694377b009c6e2d500e7af), licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).

Changes made here: the source mesh's body and head are used as the base; the head/neck is raised along geodesic distances, the source lower jaw is cut open around its hinge, and a mouth cavity, fangs, red forked tongue, dark red eyes, and tail rattle were added for the static strike pose. No endorsement by the original creator is implied.

**CC BY-NC permits non-commercial use only.** Obtain separate permission from DigitalLife3D before commercial use or distribution.

## Browser verification

Start the production preview on port 4173, then run:

```bash
npm run build
npx vite preview --port 4173
# in another terminal:
node scripts/smoke.mjs
```

The smoke check waits for the local GLB to load, checks the static HUD, framing bounds, raised pose and depth focus, finite projected bounds at desktop (`1280×720`) and mobile (`390×844`) sizes, captures `smoke.png` / `smoke-mobile.png`, verifies that a failed GLB request shows a visible error without setting readiness, and fails on browser errors. The page footer also carries the visible model attribution and license link.

## Structure

```text
src/
├── assets/models/cyprusRacerSource.glb  # supplied coiled body, head, and scales
├── assets/models/staticRattlesnake.glb  # derived Blender hero asset
├── snake/StaticSnake.ts                 # GLB loading, ground centering, camera fit
├── core/SceneManager.ts                 # renderer, studio environment and ground
├── rendering/                           # lights, camera focus, bloom and bokeh
├── main.ts                              # static-only presentation entry point
├── behavior/                            # existing FSM, currently unmounted
├── physics/                              # existing XPBD constraints, currently unmounted
└── snake/                                # existing animated snake system, currently unmounted
```

The static entry does not instantiate `InputManager`, `Snake`, `TimeManager`, or the behavior controller. Those modules are retained for a later interaction pass. The supplied CC0 Japanese pit viper candidate is not used because its pose is stretched out and its coloration does not match the selected reference.
