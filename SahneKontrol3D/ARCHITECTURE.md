# SahneKontrol 3D — Architecture & module contract

SahneKontrol 3D is a **desktop-only, offline** light & sound system design and show-preview tool.
An installer (electrical/AV) builds any area (wedding hall, restaurant, club, garden, conference room, stage…),
places light fixtures, speakers and props in **3D**, programs a light show on a timeline (optionally synced to music),
and watches how it looks. There is **no hardware connection** (no ESP32, no WebSocket, no network at all at runtime).

- All UI text is **Turkish**. Code comments may be Turkish or English.
- Output: `node build.mjs` bundles everything (three.js included) into ONE file `SahneKontrol3D.html` that opens by
  double‑click (file://). Never load anything from the network at runtime. No ES module `<script type=module>` in the
  output (file:// blocks it) — esbuild produces an IIFE.
- Never use `alert/confirm/prompt` — use `toast()` and `confirmBox()` from `src/dom.js`.
- Any user/file supplied text inserted into HTML must go through `esc()` or `textContent`.
- three.js is pinned at `0.186.1` (`import * as THREE from 'three'`; addons from `three/examples/jsm/...`).

## Files and ownership

| File | Owner | Purpose |
|---|---|---|
| `build.mjs` | core | bundle → `SahneKontrol3D.html` (concatenates `src/style.css` + `src/css/*.css`) |
| `src/index.html` | core | static DOM skeleton (ids below) |
| `src/style.css` | core | theme variables + layout. **Do not edit** from modules; put module CSS in `src/css/<module>.css` |
| `src/dom.js` | core | `$`, `clamp`, `lerp`, `esc`, `fmtTime`, `toast`, `confirmBox`, `downloadFile`, `safeName`, `h` |
| `src/state.js` | core | project model, events, undo/redo, keyframes, evaluation, light output math, save/load |
| `src/transport.js` | core | play/pause/stop/loop/seek/advance |
| `src/main.js` | core | boot, wiring of transport + show inputs, main loop |
| `src/library.js` | library | `BUILTIN_MODELS`, `AREA_TEMPLATES`, `CATEGORIES` |
| `src/acoustics.js` | library | SPL/coverage math (pure, no three.js) |
| `src/bom.js` | library | bill of materials, power/current, DMX patch (pure) |
| `src/scene3d.js` (+ `src/scene/*.js` allowed) | scene | three.js viewport |
| `src/timeline.js` | timeline | timeline canvas + music loading/waveform |
| `src/effects.js` | effects | effect wizard + `buildDemoShow()` |
| `src/ui.js` (+ `src/ui/*.js` allowed) | ui | panels, dialogs, toolbar project buttons, keyboard |

Modules communicate **only** through `state.js` (data + events) and the `ctx` object passed at init:
`ctx = { store, transport, scene, timeline, effects, ui }` (filled in that order by `main.js`; a module must not call
another module's API during its own init — only later, in event handlers / frame callbacks).

## Coordinates & conventions

- Units: **meters**, **degrees**. three.js **Y up**. Floor is `y = 0`. The area is centered at the origin:
  x ∈ [−width/2, width/2], z ∈ [−depth/2, depth/2]. "Front of the room" (default camera side) is **+z**.
- Object rotation `rot = [rx, ry, rz]` in degrees applied as `new THREE.Euler(rx°, ry°, rz°, 'YXZ')`.
- **Light** local beam axis = **−Y** (rot `[0,0,0]` = hanging, pointing straight down). Floor uplight = `[180,0,0]`.
  Moving heads: `pan` rotates about local Y, `tilt` about local X, then the beam is the rotated −Y:
  `dir_local = Ry(pan) · Rx(tilt) · (0,−1,0)`. `lightOutput()` returns pan/tilt in degrees (0 = centre).
- **Speaker** local acoustic axis = **+Z** (rot `[0,0,0]` = horizontal, firing toward +z). Down‑tilt = positive rx.
- **Prop** `pos` is the bottom-centre; `size = [w(x), h(y), d(z)]` for scalable props.
- **Light/speaker** `pos` is the mounting point (centre of body).
- **Line array**: `pos` = centre of the top cabinet (rigging point); cabinets stack downward along local −Y, each tilted a
  further `splay` degrees; the sound centre is the middle cabinet.
- **Prop** front faces **+z** at rot `[0,0,0]` (chair, sofa, podium, screen; the DJ stands on the −z side of the booth).
- `computeSPL` returns `x0, z0` = min corner of the grid; cell centre = `x0 + (ix + 0.5)·cell`; `data[iz*nx + ix]`.
- Optional model fields: `battery` (no mains load), `line100v` (100 V tap W), `module:[mx,my,mz]` (BOM counts modules),
  `capacityA`/`capacityKVA`/`ampPower`, `bom:false`, `seats`, `defaultBoxes`/`defaultSplay`, `defaults`.
- Extra scene API: `cancelAim() → bool`, `isAiming()`, `getCameraView()`.

## Project data (see `emptyProject()` in state.js)

```js
{ version:2, name, area:{template,width,depth,height,floor,wallColor,walls,ceiling,outdoor},
  objects:[ {id, model, name, pos:[x,y,z], rot:[rx,ry,rz], addr?, universe?, keys:[{t,v,fade}],
             level? (speaker dB trim, −30..+6), boxes? (line-array cabinet count 1..24), splay? (deg between boxes),
             size?:[w,h,d], color?:'#rrggbb', hidden?:bool, locked?:bool } ],
  models:[ custom model defs ], show:{duration,bpm,snap}, view:{...DEFAULT_VIEW}, camera:{pos,target}|null, nextId }
```
`floor` ∈ `parke|beton|hali|cim|mermer|siyah|beyaz|karo`.
`view` = `{haze, beams, realLights, maxLights, coverage, spl, splHeight, labels, grid, ambient, quality}`.

## Model definition schema (library.js `BUILTIN_MODELS`, also custom models)

```js
{
  id: 'mh-beam',            // unique kebab-case
  kind: 'light' | 'speaker' | 'prop',
  category: 'Hareketli Kafa',   // library grouping (Turkish)
  name: 'Hareketli Kafa Beam 230W (7R)',  short: 'Beam',   // short → auto names "Beam 1"
  desc: 'Dar açılı, keskin ışın; sisle etkileyici. Tipik değerler.',
  power: 280,  weight: 15,  // W (consumption), kg
  // --- light ---
  lightType: 'par'|'wash'|'spot'|'beam'|'bar'|'strip'|'strobe'|'blinder'|'laser'|'hazer'|'fresnel'|'profile'|'downlight'|'wallwash'|'uplight'|'pixel',
  params: ['pan','tilt','dim','r','g','b','strobe'],  // DMX channel order; keys from state.PARAMS
  defaults: { },            // optional default param overrides
  beam: 4,  zoom: [min,max]?,   panRange: 540, tiltRange: 270,
  lumens: 8000,             // relative output → scene intensity
  cct: 6500?,               // white colour temperature (white-only fixtures / W emitter)
  color3: [r,g,b]?,         // fixed colour 0..1 for single-colour fixtures (e.g. UV bar)
  segments: 8?,             // visual cells for bars/strips
  // --- speaker ---
  spl: 136, hDisp: 90, vDisp: 10, freq: [55, 19000], sub: false, active: true, lineArray: false,
  // --- all ---
  body: { shape, size:[w,h,d] }, defaultHeight: 4.5, defaultRot: [0,0,0], color?: '#rrggbb', scalable?: bool,
}
```
Body shapes the scene must support: lights `par|movinghead|bar|strip|box|cylinder|blinder|laser|downlight|hazer|strobe|fresnel|profile`;
speakers `box|sub|linearray|column|ceiling|monitor`; props `box|cylinder|truss|tower|stage|table-round|table-rect|chair|person|column|bar|screen|plant|djbooth|wall|sofa|dancefloor|door`.
Unknown shapes fall back to a box of `size`.

Required built‑in ids (used by state migration and demo):
`par-led-rgb, par-led-rgbw, mh-wash, mh-beam, mh-spot, led-strip-rgbw, dimmer-spot, led-bar-rgbw, strobe-led, blinder-2, laser-rgb, hazer,`
`spk-12-top, spk-15-top, spk-sub-18, spk-sub-2x18, spk-la-210, spk-monitor-12, spk-ceiling-6, spk-column,`
`truss-1m, truss-2m, truss-3m, truss-tower, stage-2x1, table-round, table-rect, chair, person, column, bar-counter, dj-booth, led-screen, dancefloor, wall, plant, sofa`.

Area templates `AREA_TEMPLATES = [{ id, name, desc, area:{...}, objects:[{model, name?, pos, rot?, size?, color?, level?, boxes?, keys?}], show? }]`
Required ids: `bos, dugun-salonu, restoran, kulup, konferans, acik-alan, konser-sahne`. `dugun-salonu` must contain a
complete, good-looking system (lights + speakers + props) — the demo show is built on it.

## state.js API (summary — read the file)

Data: `store` (`project, sel{ids,key}, time, playing, loop, master, blackout, audio, audioName, peaks, peaksRate`),
`PARAMS, COLOR_PARAMS, DEFAULT_VIEW, emptyProject()`.
Events: `on(type, fn) → off`, `emit(type, detail)`. Types: `project-loaded, area-changed, objects-changed,
object-changed{id}, keys-changed{id}, selection-changed, time, show-changed, models-changed, view-changed, playstate, project-meta` (name changed; autosave only).
**Rule: whoever mutates `store.project` emits the matching event. Call `pushUndo()` BEFORE a user-initiated mutation**
(`pushUndo(false)` for continuous drags/sliders — merges within 500 ms).
Models: `getModel(id)` (never null; fallback), `allModels()`, `saveCustomModel(m)`, `deleteCustomModel(id)`, `footprint(model)`.
Objects: `objById, selectedObjects, primarySelected, select(ids, additive), selectKey(obj,key), addObject(modelId, props),
removeObjects(ids), duplicateObjects(ids, offset), arrayObjects(id, count, step), updateObject(id, patch)`,
`nextFreeAddr(n, universe, ignoreId)`, `addrConflicts() → Set`.
Keys: `defaultValues(model), evalObject(o,t,model?), setKey(o,t,v,fade), findKey(o,t,eps), deleteKey(o,key), clearKeys(o,t0,t1), sortKeys(o), snapT(t)`.
Light math: `lightOutput(model, values, t, {master,blackout}?) → {color:[r,g,b] 0..1, level 0..1, beam°, pan°, tilt°, strobeOn}`, `kelvinToRGB(k)`, `buildUniverse(u,t)`.
History: `pushUndo(force), undo(), redo(), canUndo(), canRedo(), clearHistory()`.
Project: `setProject(p), applyTemplate(id,{replace}), normalizeProject(raw), serialize(), saveToFile(), loadFromFile(file), loadAutosave(), setTime(t)`.

## Module APIs

### library.js
`export const CATEGORIES` (ordered list of `{kind, name}` for the library browser),
`export const BUILTIN_MODELS = [...]`, `export const AREA_TEMPLATES = [...]`.
Aim for a rich, realistic generic catalogue (no brand names): ~25+ lights, ~12+ speakers, ~20+ props. Specs must be
plausible typical values for that class of product.

### acoustics.js (pure)
```js
speakerSourceLevel(obj, model) → dB @1 m on axis  // model.spl − 10 (program crest) + (obj.level||0) + 10·log10(boxes) for line arrays
directivityAtten(model, dirLocal:[x,y,z]) → dB ≤ 0 // dirLocal = unit vector in speaker local space (+Z axis); subs omni
splAt(project, getModel, x, y, z) → dB           // energetic sum of all speakers (inverse square, min distance 0.5 m)
computeSPL(project, getModel, {cell=0.5, height=1.2}) → {nx, nz, cell, x0, z0, data:Float32Array(dB), min, max}
```
Speaker world transform must use the same Euler `'YXZ'` convention (implement the rotation math without three.js).

### bom.js (pure)
```js
computeBOM(project, getModel) → { rows:[{modelId,name,category,kind,count,powerEach,powerTotal,weightEach,weightTotal}],
  totals:{items, powerW, current1ph, current3ph, breaker1ph, breaker3ph, weightKg, dmxChannels, universes, lights, speakers},
  patch:[{id,name,model,universe,addr,end,channels,conflict}], warnings:[string] }
bomCSV(bom) → string   // ';' separated, UTF‑8 BOM prefix, Turkish headers (Excel TR friendly)
```
230 V single phase, 400 V three phase (balanced, cosφ 0.95 for LED drivers); breaker = next standard size ≥ 1.25 × current
from [6,10,16,20,25,32,40,50,63,80,100,125].

### scene3d.js
`initScene(container, ctx) → api`:
```js
update(t, dt)                 // every frame: evaluate all lights at t, update meshes/beams/SpotLights, render
setCameraView(name)           // 'perspektif' | 'ust' | 'on' | 'yan' | 'yuru' (first-person walk, WASD + mouse drag)
focusSelection()
screenshot() → Promise<Blob>  // PNG of the 3D view
setTransformMode(mode)        // 'translate' | 'rotate' | null  (TransformControls on selection)
getTransformMode()
cancelAim() → bool             // cancel a pending aim (Esc); true if one was pending
startAim()                    // next click on any surface aims all selected lights (−Y) / speakers (+Z) at that point
addFromLibrary(modelId, clientX?, clientY?)  // place at surface under cursor (or view centre); pushUndo, addObject, select
pickPoint(clientX, clientY) → [x,y,z] | null
stats() → { fps, objects, realLights, beams }
```
Owns: `#view3d` (WebGL canvas), `#viewInfo` (fps / hints), `#legend` (SPL colour legend, shown when view.spl),
drag‑and‑drop onto the viewport (dataTransfer type `text/x-sk-model` = model id; show `#dropHint` while dragging),
click selection (ctrl/shift = additive) → `select()`, TransformControls dragging → `pushUndo(true)` on drag start,
`updateObject()` while dragging, camera persistence in `project.camera` (write on change, debounced; no undo).
Listens to all relevant events and rebuilds only what changed. Must stay fast: 100+ objects, 60 fps with ≤24 real
SpotLights (`view.maxLights`; pick the brightest each frame or periodically), volumetric beams as additive cone meshes with
a soft shader (intensity × `view.haze`), fake floor pools for lights beyond the limit, emissive lenses, strobe, lasers
(fan of thin beams), hazer output increasing effective haze, speaker coverage cones (`view.coverage`), SPL heat map on a
floor plane at `view.splHeight` using `acoustics.computeSPL` (recompute only when speakers/area change), labels
(`view.labels`), grid, floor materials, walls/ceiling/outdoor sky, ambient light (`view.ambient`), quality levels.

### timeline.js
`initTimeline(canvas, ctx) → { draw(), loadMusic(file), scrollToTime(t) }`
Optional extras (call guarded): `getSelectedKeys() → [{obj,key}]`, `deleteSelectedKeys() → count` (one pushUndo; emits
keys-changed + selection-changed), `setKeysFade('lin'|'step')`, `removeMusic()`, `fit()`, `getView()`.
The timeline consumes the Delete key itself only while 2+ timeline keys are multi-selected.
One row per **light** object (project order). Ruler, waveform row when music is loaded, colour bars between keys,
key diamonds, playhead. Click ruler/row = seek (snap), click key = select key (+seek), drag keys (snap; multi-key drag for
keys of selected objects is a plus), double‑click row = add key with evaluated values, ctrl+wheel zoom, wheel scroll,
row click selects that object (ctrl/shift additive), drag the top edge of `#tlWrap` to resize (sets CSS var `--tl-h` on
`<html>`/`body`). Owns `#bMusic` / `#iAudio`: loads audio into `store.audio`, `store.audioName`, decodes peaks to
`store.peaks` (`store.peaksRate` per second), extends `show.duration` to the song length (pushUndo + emit show-changed).
Keep the playhead visible during playback. Keys of hidden objects still shown. Fast with 100 rows × 500 keys.

### effects.js
`initEffects(container, ctx) → { buildDemoShow(), generate(opts) }`
`generate({ type:'chase'|'rainbow'|'strobe'|'breathe'|'wave'|'crossfade'|'twinkle'|'sweep'|'fan'|'music',
target:'sel'|'all'|'movers'|'model:<id>'|'type:<lightType>' | objects:[obj|id], start, length, period, colorA, colorB,
direction:'fwd'|'rev'|'pingpong', level, amplitude, keepColor, seed, quiet, undo, holdBefore, restore }) → {count, objects}`.
`buildDemoShow()` calls pushUndo itself and returns `{count}`.
Renders the "Efekt Sihirbazı" into `#effects`. Effects (all generate ordinary keys, overwrite the target range, then
restore the previous state after the range): Kovalamaca (chase), Gökkuşağı, Flaş (strobe), Nefes (breathe), Dalga (dim
wave with phase), Renk geçişi (A→B), Rastgele parıltı (seeded random twinkle), Tarama (pan sweep), Yelpaze (tilt fan),
Müziğe göre vuruş (flashes on music peaks from `store.peaks`, if loaded). Targets: selected objects / all lights / by
model / by lightType. Parameters: start (⌖ from playhead), length, period (♩ = one beat), colour A/B, direction
(ileri/geri/gidiş-dönüş). Only touch params the model has. One `pushUndo(true)` per generation.
`buildDemoShow()`: `applyTemplate('dugun-salonu')`, then program a ~60 s good-looking show using the template's lights
(walk-in → dim house lights → colour washes → chase → moving-head sweeps → strobe/blinder hit → finale), BPM 120.

### ui.js
`initUI(ctx) → { frame(now) }`
Owns: `#libPanel` (search, categories from `CATEGORIES`, model cards with key specs, drag source type
`text/x-sk-model`, double‑click/“+” adds via `ctx.scene.addFromLibrary(id)`, “Yeni model” / edit / copy custom models in
`#dlgModel`), `#objPanel` (grouped Işıklar / Ses / Dekor list, multi-select, rename, hide/lock, address + conflict marks),
`#objCount`, tabs, `#props` (selection properties: name, position, rotation, size/colour for props, DMX addr/universe,
speaker level/boxes/splay, live parameter sliders with auto‑key at playhead like v1 — applies to all selected lights of the
same params, colour picker, key fade, add/delete key, duplicate, array (count + spacing), aim, focus, delete),
`#viewTools` (camera views, move/rotate mode, aim, toggles beams / haze slider / real lights / coverage / SPL / labels /
grid, ambient slider, quality), header buttons `#iName #bArea #bBom #bShot #bNew #bOpen #iOpen #bSave #bHelp #bUndo #bRedo`,
dialogs `#dlgArea` (size/floor/walls/ceiling/outdoor + template gallery), `#dlgBom` (BOM table, totals, power &
breaker, DMX patch table, CSV export), `#dlgHelp` (Turkish quick guide + shortcuts), and **all keyboard shortcuts**:
Space play/pause, Home, ←/→ seek (Shift = 1 s), K add key, Delete (selected key, else selected objects), Ctrl+Z / Ctrl+Y,
Ctrl+S, Ctrl+D duplicate, G move, R rotate, Esc clear/cancel, F focus, B blackout, 1–5 camera views, F1 help.
Shortcuts are ignored while typing in text/number inputs. `frame(now)` may refresh live slider values during playback
(throttled ~10 Hz).
`main.js` already wires: `#bPlay #bStop #bStart #bLoop #clock #iDur #iBpm #iSnap #iMaster #bBlack`.

## Testing

`npm run build`, then a Playwright smoke test (Chromium pre-installed; `require('playwright')`):
open `file://…/SahneKontrol3D.html`, collect `pageerror` + console errors (must be none), screenshot, exercise the
module's features through the UI. Playwright `setInputFiles` needs the `{name, mimeType, buffer}` form when the path has non-ASCII characters.
`window.__sk` exposes `ctx` for tests; `window.__sk.state` is the whole state.js module (call its functions directly in tests).
