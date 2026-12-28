# Reference

Everything is imported from `'@engine'`; `THREE` from `'three'`. The files themselves begin with a short explanation and an example.
Units are metres and seconds, angles in slides are degrees. x = right, y = up, z = toward the visitor.

- [createDeck](#createdeck) · [Slides](#slides) · [The world](#the-world) · [While it runs](#while-it-runs) ·
  [Outdoors](#outdoors) · [Studio and rooms](#studio-and-rooms) · [Things](#things) · [Motion](#motion) · [Another renderer](#another-renderer)

## createDeck

```js
import { createDeck } from '@engine';
createDeck({
  title: 'My deck', slides: SLIDES, build: buildWorld,
  mobile: true, audio: { wind: 0.5 },        // the user's two answers
  explore: { mode: 'walk', spawn: [0, null, 13] },
  theme: { skin: 'paper', accent: '#9a5a2b', fontTitle: '"Fraunces", Georgia, serif' },
  fonts: ['500 40px "Fraunces"', '400 16px "Inter"', '600 16px "Inter"'],
});
```

| Option | Default | |
|---|---|---|
| `title`, `brand` | | `brand`: the small label at the lower left (default: the title) |
| `loader` | | `{ kicker, title }` on the opening page |
| `slides`, `build` | | see below |
| `mobile` | `false` | `false` shows phones a short note that the deck was made for a larger screen; layout for phones is always there |
| `audio` | silent layers | `false`: no sound and no sound button. Layers 0..1: `wind leaves birds sea water pad`, plus `reverb`, `volume` |
| `explore` | `'orbit'` | `'walk'` (needs `world.walk`), `'orbit'`, `'fly'`, or an object: walk `{ mode, spawn, speed, run }`, orbit `{ mode, min, max, floor }`, fly `{ mode, speed, bounds, minHeight, ceiling }` |
| `theme` | | `skin`: `paper`, `soft` (round), `glass`, `bare` (no panel, for calm backgrounds) · `heroTone`: `'light'` or `'dark'` large words · `accent ink paper dip font fontTitle titleWeight titleTracking radius` become CSS variables. `dip` is the colour of cuts and of the opening |
| `fonts` | | loaded before the first picture, needed for text drawn on canvases |
| `state`, `rates` | `{}` | numbers, `[x, y, z]` or `'#colour'` that slides change and the engine eases (`rates`: speed per key, default 2.6) |
| `auto` | `{ loop: true, start: false, min: 6, max: 30 }` | `min`, `max`: seconds on a slide |
| `tonemap` | `'agx'` | `'neutral'` for exact product colours, `'aces'` for a cinema print |
| `features` | | `{ ao, dof, motion, sun, underwater }`: switched on by the parts that need them |
| `near`, `far`, `fov`, `eye` | `0.1`, `20000`, `45`, `1.68` | small objects: `near: 0.01, far: 30` |
| `labels` | English | every word of the interface, to translate: see `LABELS` in `core/deck.js` |
| `renderer`, `picture` | | [another renderer](#another-renderer) |

`<html lang>` and `labels` should match the language of the deck.

## Slides

One object per slide. Only `title`, `pos` and `look` are needed.

**Camera** (full list at the top of `core/director.js`)

| Field | |
|---|---|
| `pos`, `look` | where the camera stands and the *subject*. `y: null` = eye height above the ground there. Aim at the subject itself: the picture is shifted so that the panel does not cover it |
| `fov` | vertical degrees |
| `fit` | `[[x, y, z] or 'anchor', ...]`: keeps the direction but chooses the distance so that all of these are in the free area, on every screen. `fitMargin` 0.05 |
| `via`, `duration`, `follow` | points on the way from the previous slide; seconds; how much the view turns into the path (0..1) |
| `walk` | the way keeps to the ground, with a light step |
| `hold`, `holdLook` | first turn toward something for `hold` seconds, then leave |
| `cut` | `{}` = through a light colour instead of a flight; `{ dive: 1.2 }`, `{ from: [pos, look] }` |
| `orbit` | `{ speed: 0.07 }`, also `r`, `h`, `c`: circles slowly while at rest |
| `sun` | `[height, direction]`: 180 = from behind a camera looking toward -z, 90 = from the left, 270 = from the right |
| `aperture`, `focus` | depth of field, 3–6; the point that is sharp (default `look`) |
| `ev` | exposure, in stops |
| `breathe` | `0` stops the small idle movement |
| `framing` | `false` or `[x, y]` instead of the automatic shift |
| `spawn` | where walking begins when Esc is pressed here |
| `allowDark` | tells the check that this one may be dark |

**Words** (full list at the top of `core/panel.js`): `layout` `'left' 'right' 'top' 'hero'` · `kicker title subtitle body bullets`
· `stats [['72 h', 'power reserve']]` · `specs [['Weight', '58 g']]` · `steps` · `levels` · `quote { text, by }` · `image { src, alt }`
· `chart` · `chips` · `links [['Label', 'https://...']]` · `lesson` · `note` · `after { at, text }` · `extra` (HTML) · `tone`.

**Chart**: `{ series: [{ name, data: [..], area, step, color }], labels: ['2019', '2026'], unit, max, digits, seconds, from, to }`.
Drawn while the slide plays; `from`, `to` (0..1) let several slides draw one chart in parts.

**Labels in the scene**: `callouts: [{ at: 'anchor' | [x, y, z], text, side: 'left' | 'right', dx, dy }]`, `calloutsAt` seconds.
They stay inside the free area and off each other by themselves.

**Time**: `state: { open: 1 }` · `act`: seconds that the event on this slide takes, so that auto waits for it · `dwell`: seconds for auto, by hand.

**Other screens**: `mobile: { ... }` replaces any field on upright screens, `touch: { ... }` wherever there are fingers (no "press Esc" there).

## The world

```js
export async function buildWorld(ctx) {
  // ctx: { THREE, deck, renderer, scene, camera, audio, phone, tier, density, shadowSize, nextFrame, progress(0..1, text) }
  return { /* everything is optional */ };
}
```

| Returned | |
|---|---|
| `daylight` | a `Daylight` or a `Studio` |
| `water` | a `StillWater` or an `Ocean` |
| `mirrors` | `[PolishedFloor]` (a `Studio` brings its own: `mirrors: studio.mirrors`) |
| `overlay` | a scene drawn last, for soft particles |
| `walk` | a `Walkable`: ground, stairs, walls. Also keeps camera jumps out of walls |
| `ground(x, z)`, `obstacles` | the same for decks without walking |
| `anchors` | `{ name: Vector3 or Object3D or () => Vector3 }` for labels and `fit` |
| `listen(position, time)` | `{ indoor: 0..1, surf, nearWater }` for the sound |
| `floor`, `floorAt(position)` | `'stone' 'wood' 'sand' 'grass'`: footsteps |
| `update(dt, time, deck)` | every frame |
| `onSlide(i, forward, deck)`, `onArrive(i, deck)`, `onPanel(element, i, deck)`, `onQuality(tier, deck)` | |

## While it runs

- `deck.t`: seconds since the arrival on the slide. Negative on the way there, `Infinity` when the slide was reached backwards or by a
  jump: its event is over. Make what happens a function of `deck.t` and every way of using the deck works.
- `deck.state`: the eased values of `slide.state`. `deck.index`, `deck.content(i)`, `deck.mode` (`'present'`, `'explore'`).
- `deck.director.shot(pos, look, fov, seconds)`: a camera move inside a slide. `deck.context('<kbd>Space</kbd> climb')`: a hint while exploring.
- `deck.audio`: `step wade splash whoosh click note(k) pop bird`. `null` when the user wanted no sound: write `deck.audio?.note(2)`.
- `deck.pipeline`: photography, may change every frame: `contrast sat temp vignette grain bloom ao aoRadius exposure`.
- Console: `__deck.place(i) go(i) setAuto(true) stats() probe() checkPaths()`.

## Outdoors

**`new Daylight(ctx, { site, follow, clouds, haze, polarizer, sun, groundAlbedo, exposure, envIntensity, moving, sea })`**: sky, sun, shadows, haze.
`site: Box3` for sharp shadows around a building, or `follow: { radius, ahead }` in open country. `clouds` 0.45 many, 0.75 few. `moving: true` when
trees or things move. Call `day.finish()` after everything is built. `day.atmosphere` is what the parts below ask for.

**`new Terrain({ height(x, z), core, step, far, layers, zones, shore, macro })`** → `.mesh`, `.normal(x, z)`, `.settle(object, x, z, yaw)`.
Up to four layers `{ diff, nor, size, tint, rough, triplanar }`, mixed by a few lines of GLSL in `zones` (`p` place, `h` height, `slope`, `n` noise, `w` weights).

**`new Nature(day.atmosphere, { density, seed, wind })`** → `.group`, `.colliders`, `.update(time)`.
`trees('broadleaf' | 'pine' | 'cypress' | 'palm', [[x, z, scale]], height)`, `shrubs(places, height)`,
`grass({ area, count, ground, where(x, z), height, dry, tint })`.

**`new StillWater(day.atmosphere, [{ x0, x1, z0, z1, absorb, scatter }], { level, ripple, shadeRoof })`**: pools and ponds. Needs a floor 0.3–0.6 m below.

**`new Ocean(ctx, day.atmosphere, { height, area, beach(x), swell, period, shade, color })`**: the sea toward -z, level 0.
`heightAt(x, z)`, `float(object, x, z, { draught, yaw, length })`, `surfInfo(x, z, time)` for the sound, `splash(x, y, z, strength)`.
Use `Terrain({ shore: true })` and `Daylight({ sea: true })` with it.

**`new Birds({ count, x, z, height })`** → `.group`, `.update(time)`.

**`new Walkable({ ground, bounds })`**: `platform(rect, y)`, `ramp(rect, 'x' | 'z', y0, y1)`, `box(rect, y0, y1, { stand })`, `post(x, z, r, y0, y1)`,
`fence(x0, z0, x1, z1, y0, y1, { ledge, vault })`, `ceiling(rect, y)`, `basin(rect, floor, rim)` (after its platform), `ladders.push({ x, z, top, outX, outZ })`.
`rect` = `{ x0, x1, z0, z1 }`.

**`new SkyOcclusion()`**: shade under one roof and up to 16 walls: `setRoof(rect, y, floorY)`, `addWall(x0, z0, x1, z1, y0, y1)`,
`addBlob(x, z, rx, rz, y)`, then `applyObject(group)` and `setSun(day.atmosphere)` every frame.

## Studio and rooms

**`new Studio(ctx, { size, backdrop, key, power, cards, gloss, rough, soft, level })`**: a seamless backdrop, a soft key light, fill, dark cards.
`size` is the largest side of the object. `aim(point)`. Set `studio.dirty = true` when something moved.

**`new PolishedFloor(material, { level, blur, strength })`**: mirrors the room in a flat, level surface.

**`new RoomProbe(renderer, position)`** → `.update(scene)` returns an environment map of the room, for polished things in it.

## Things

**`new Assets('assets/', ctx)`**: `await A.sets({ oak: 'diff nor rough' })` → `tex.oak.diff`; `await A.model('boulder_01')`; `fitModel(object, { size | height })`
brings it to its real size, standing on y = 0.

**Building**: `Builder` (`box(material, { size, at, turn }, a, b, { bevel, skip, top })`, `quad`, `build(group)`) · `Instances` (`add([x, y, z], { yaw, scale, color })`,
`build(geometry, material)`) for many copies.

**Shapes**: `mesh(geometry, material)`, `softBox(w, h, d, r)`, `lathe([[r, y], ...], { round })`, `rod(a, b, r, material)`, `tube(points, r)`,
`plate(outline, depth, { bevel, holes })`, `roundedRect(w, h, r)`, `pill`, `gear(r, teeth, depth)`, `bentBar(points, { w, t })`, `curtain(x0, x1, y0, y1, z)`,
`tile(geometry, metres)` for textures on them.

**Materials**: `metal('brass', roughness)`, `matte(color, roughness)`, `glazed(color)`, `fabric(color)`, `crystal()`, `textured(tex.oak, { roughness, normal, color })`,
`woodMaterial(tex)` (for `Instances` with `offsets: true`), `windowGlass(tint)` (two materials), `imperfect(material, { tone, rough, scale, dust })`, `joints`, `patina`,
`revealMaterial({ from, to })`, `paintable`, `DECAL`, `METAL`.

**Drawn surfaces**: `canvasTex(w, h).draw((g, w, h) => { ... }).tex`, `wrapText`, `fitText`, `roundRect`, `brushed()`, `grain()`, `weave(color)`, `radialFade()`.

**Logo**: `await logo('assets/img/logo.svg', { height, depth, material })`: a flat SVG with filled shapes becomes an object standing on y = 0.

**Splats**: `await splat(ctx, url, { size | height | scale, at, yaw, flip, proxy })`, `groundFromMesh(collider, area)`.

## Motion

`chapter(deck.t, from, to)`: the time inside a story for this slide, with a gentle stop · `new Track(60)`: `push(value)` while simulating, `at(t)` to play ·
`drop(t, height, bounce)` · `toss(out, a, b, k, seconds)` · `hermite(...)` · `settle(t, hz, damping)` · `slowMotion(seconds, [{ from, to, pace }])` ·
`new Cues().at(1.5, fn).run(t)` for sounds · `smoothstep clamp lerp damp easeInOut easeOutCubic easeOutBack` · `mulberry32(seed) noise2 fbm2`.

## Another renderer

```js
createDeck({
  renderer: async (canvas, deck) => { const r = new WebGPURenderer({ canvas }); await r.init(); return r; },
  picture: ({ renderer, scene, camera, deck, world }) => ({ setSize(w, h, dpr) {}, render(time) { /* draw one frame */ } }),
  ...
});
```

Slides, controls, Auto, exploring, labels, sound and the check stay the same. The deck sets `exposure`, `focus`, `aperture` and `fade` on the object
returned by `picture`; it may use them. Fading is done by the page. `templates/gallery` is a complete example. Not available there: everything
that changes three.js shaders by name (`imperfect`, `woodMaterial`, `Terrain`, `Nature`, `StillWater`, `Ocean`, `PolishedFloor`, `SkyOcclusion`, `Studio`).
