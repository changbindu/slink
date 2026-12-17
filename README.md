# slink — Rattlesnake / Static Study

A static 3D strike-pose study built with Three.js and Blender. The coiled body and scale materials use the user-supplied Cyprus Racer model; a raised neck, open jaw, ivory fangs, forked red tongue, dark red eyes, and tail rattle complete the pose.

> The body is a detailed supplied asset, while the raised pose and mouth details are a procedural modification. This is not a scanned photoreal render. The motion and behavior systems remain in source but are intentionally not mounted in this static-first version.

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

- `src/assets/models/cyprusRacerSource.glb` — supplied coiled body/scale base with embedded materials.
- `src/assets/models/strikeHeadDonor.glb` — procedural head and open-mouth detail donor.
- `src/assets/models/staticRattlesnake.glb` — derived asset loaded by the app.

Regenerate and validate with:

```bash
blender --background --python scripts/prepare_cyprus_snake.py -- src/assets/models/staticRattlesnake.glb
blender --background --python scripts/validate_static_snake.py -- src/assets/models/staticRattlesnake.glb
```

The preparation script preserves the Cyprus Racer body mesh, UVs, and embedded texture maps, raises the head/neck into a strike pose, then adds a static jaw, mouth cavity, fangs, forked tongue, and rattle. The validator checks the source vertex/UV/material data and the final asset's named parts, geometry, coordinates, and normals.

The initial procedural draft is preserved in Git history at commit `8b50269`. Its legacy generator, `scripts/make_static_snake.py`, now requires an explicit output filename so it cannot overwrite the active Cyprus-based asset by accident.

### Base model attribution

The body and scale base is **“Model 60A - Cyprus Racer Snake” by DigitalLife3D**, from [Sketchfab](https://sketchfab.com/3d-models/model-60a-cyprus-racer-snake-35b264837a694377b009c6e2d500e7af), licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).

Changes made here: the source mesh is used as the coiled body base; a raised neck, open jaw, fangs, red forked tongue, eye treatment, and tail rattle were added for the static strike pose. No endorsement by the original creator is implied.

**CC BY-NC permits non-commercial use only.** Obtain separate permission from DigitalLife3D before commercial use or distribution.

## Browser verification

Start the production preview on port 4173, then run:

```bash
npm run build
npx vite preview --port 4173
# in another terminal:
node scripts/smoke.mjs
```

The smoke check waits for the local GLB to load, checks the static HUD, framing bounds, raised pose and depth focus, tests desktop (`1280×720`) and mobile (`390×844`) canvas sizing, captures `smoke.png` / `smoke-mobile.png`, and fails on browser errors.

## Structure

```text
src/
├── assets/models/cyprusRacerSource.glb  # supplied coiled body and scales
├── assets/models/strikeHeadDonor.glb    # procedural open-mouth head details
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
