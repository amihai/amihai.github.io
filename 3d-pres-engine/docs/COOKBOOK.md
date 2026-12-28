# Cookbook

Working pieces, taken from five earlier presentations (a beach, a pavilion, a watch, a brand's exhibition, a queue explained) and run again
before they were written down here. They are examples: if you find a better way, propose it (AGENTS.md, steps 2 and 9).

[The smallest deck](#the-smallest-deck) · [A building in a landscape](#a-building-in-a-landscape) · [A product](#a-product) ·
[How something works](#how-something-works) · [A room](#a-room) · [The sea](#the-sea) · [A scanned thing or place](#a-scanned-thing-or-place) ·
[A logo](#a-logo-as-an-object) · [A screen](#a-screen-that-is-alive) · [Pictures](#one-picture-becomes-another) · [Events](#events-on-a-slide) ·
[Words](#words-that-work) · [Languages](#other-languages) · [Speed](#speed) · [On stage](#on-stage) · [Publishing](#publishing)

## The smallest deck

`new-deck.mjs` makes the page and the engine copy. This is all the code a deck needs:

```js
import { Studio, createDeck, glazed, lathe, mesh } from '@engine';

createDeck({
  title: 'A bowl', mobile: true, audio: false,               // ask the user about both
  near: 0.01, far: 30, explore: { mode: 'orbit', min: 0.2, max: 2, floor: 0.02 },
  theme: { skin: 'bare', heroTone: 'dark' },
  slides: [
    { layout: 'hero', title: 'A bowl', pos: [0.3, 0.3, 0.7], look: [0, 0.05, 0], fov: 28 },
    { layout: 'left', title: 'Thrown by hand', body: 'No two are alike.', pos: [-0.3, 0.2, 0.5], look: [0, 0.05, 0], fov: 28, sun: [35, 140] },
  ],
  build(ctx) {
    const studio = new Studio(ctx, { size: 0.25 });
    ctx.scene.add(mesh(lathe([[0, 0], [0.04, 0], [0.05, 0.01], [0.1, 0.08], [0.095, 0.082], [0.045, 0.016], [0, 0.012]], { round: 0.004 }), glazed('#3f6f77')));
    return { daylight: studio, mirrors: studio.mirrors };
  },
});
```

## A building in a landscape

See `templates/landscape/src/world.js`. The order that works: light, land, building, plants, water, then what one can walk on.

- Draw the plan first, as constants (`TERRACE`, `ROOF`, `POOL`): the building, the shade, the walkable areas and the camera all read them.
- `B.box(M.floor, { size: 4.4, at: [0, top, 0] }, a, b)`: textures are laid in metres from one origin, so joints line up around corners.
- Under a roof use `SkyOcclusion`; polished stone and steel get their reflections from a `RoomProbe` at eye height.
- Keep plants away from paths and views with the `where` function; put two or three large trees near the camera to give depth.
- Light from the side: `sun: [30-36, 230-250]` for a camera looking toward -z.

## A product

See `templates/studio`. Model it in metres, at its real size, in parts that could be manufactured.

```js
const part = (name, away, ...items) => { const g = new THREE.Group(); g.add(...items); g.userData.away = away; root.add(g); return g; };
// slides: state: { explode: 1 }, act: 3      createDeck: state: { explode: 0 }, rates: { explode: 2 }
update(dt, time, deck) { const k = deck.state.explode; if (k !== last) { last = k; for (const g of parts) g.position.z = g.userData.z0 + g.userData.away * k; studio.dirty = true; } }
```

- For an exploded view choose the side from which no part hides the next one, and list the outermost points in `fit`.
- `callouts` name three or four things, no more. Anchors are functions, so the labels follow moving parts.
- Close views: `fov: 27`, `aperture: 4-6`, `focus` on what the text names.
- For exact brand colours use `tonemap: 'neutral'`.

## How something works

See `templates/process`. Do not animate a process by hand: **simulate it once, then play it back**.

```js
// story.js: runs once, before anything is drawn. Slides and scene both import it.
for (let i = 0; i < SECONDS * 120; i++) { /* move everything one step; remember when each thing started, waited, finished */ }
export const waitingAt = (t) => parcels.filter((p) => p.enter <= t && !(p.taken <= t)).length;

// slides.js: a slide tells one chapter and draws its part of the chart
{ title: 'The line grows', chapter: [9, 23], act: 14, chart: { series: [{ name: 'Waiting', data: SERIES.waiting }], from: 9 / 62, to: 23 / 62 } }

// world.js: everything on screen is a function of the time inside the story
update(dt, time, deck) { draw(chapter(deck.t, ...deck.content(deck.index).chapter)); }
```

- The numbers in the text, in the chart and in the scene are the same numbers.
- One short sentence per chapter. People watch the machine and read at the same time.
- Let it be a real thing: wood, metal, parcels. A diagram made of glowing boxes explains no better, and looks cheap.
- `slowMotion(seconds, [{ from, to, pace: 0.2 }])` stretches the one moment that matters.

## A room

See `templates/gallery` for light that bounces in real time (WebGPU). With the engine's own renderer: `Daylight` outside, windows, and
a `RoomProbe` inside whose texture is the `envMap` of every material in the room; update it two or three times so that light travels on.

- A slot of sky in the ceiling, or windows on one side only. The patch of sun on the floor is the most beautiful thing in the room.
- Ceilings must overlap the walls, or light leaks in at the joint.
- Data as objects: one cube is a hundred visitors, falling into place with `drop(deck.t - start, 1.1, 0.16)`.

## The sea

See `templates/shore`. The sea lies toward -z at height 0 and the beach crosses it near z = 0.

- Slope of the beach 0.08-0.1, sea bed falling at about the same rate, then faster. Too flat, and everything becomes foam.
- Under water: a position with y about -1.2 where the bed is at least 2 m deep, `cut: { dive: 1.2 }`, high sun (45° or more).
- `sea.float(boat, x, z, { draught, length })` every frame. Ladders and jetties go into the `Walkable`.
- On phones look at the number of triangles: simplify the models (a boulder needs 7,000, not 57,000).

## A scanned thing or place

The most realistic way to show something that exists. Add one line to the import map of the page:

```json
"@sparkjsdev/spark": "https://cdn.jsdelivr.net/npm/@sparkjsdev/spark@2.5.0/dist/spark.module.js"
```

(for a stage without internet, download that file into the deck and point to it) and then:

```js
import { splat, groundFromMesh, Walkable } from '@engine';
await splat(ctx, 'assets/splats/dish.spz', { size: 0.3, at: [0, 0.75, 0] });                 // on a table, with shadow and depth
await splat(ctx, 'assets/splats/street.spz', { scale: 1, proxy: false });                    // a whole place
const walk = new Walkable({ ground: groundFromMesh(await A.model('street_collider'), area) }); // the collider mesh that came with it
```

- Clean it first in SuperSplat: strays, and the ground around the object.
- Its light is fixed. Put the sun of the scene where it was when the capture was made.
- In a place, keep every camera close to where the photographs were taken, and prefer `explore: { mode: 'orbit' }` with small limits.
- `groundFromMesh` was tried with ordinary meshes, not yet with a generated world.

## A logo as an object

```js
scene.add(await logo('assets/img/logo.svg', { height: 0.2 }));                               // in its own colours
scene.add(await logo('assets/img/logo.svg', { height: 0.2, material: () => metal('brass', 0.3) }));
```

Needs filled shapes (in a vector program: convert text and strokes to outlines). Once, large, as part of the scene: on a wall, a
table, a building. A small logo on every slide belongs into `brand`.

## A screen that is alive

```js
const screen = canvasTex(1024, 640), draw = (t) => screen.draw((g, w, h) => { /* 2D canvas: the interface at time t */ });
const glass = mesh(new THREE.PlaneGeometry(0.302, 0.189), new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.12, emissive: 0xffffff, emissiveMap: screen.tex, emissiveIntensity: 1.3 }));
```

For a film: `new THREE.VideoTexture(video)` with a muted, looping `<video>`; for pictures `A.texture('../img/app.png', { srgb: true })`. Redraw only when
something changed. Show the real product, not an imagined interface.

## One picture becomes another

```js
const ink = revealMaterial({ from: before, to: after, aspect: 4 / 3, origin: [0.2, 0.7] });    // two textures
update() { ink.uniforms.uReveal.value = deck.index === 2 ? easeInOut((deck.t - 0.4) / 2.4) : 0; }   // with act: 3 on the slide
```

`paintable(material, uniforms)` does the same for whole walls.

## Events on a slide

- Everything that happens is a function of `deck.t` (see API.md). Never start a timer.
- `act: 5` tells auto how long it takes. `after: { at: 3, text: '...' }` brings a line of text when it is over.
- Sounds: `const cues = new Cues().at(0.2, () => deck.audio?.note(1)); ... cues.run(deck.t)`. Quiet, few, and only with the user's yes.
- A move of the camera inside a slide: `onArrive: (i, deck) => { if (i === 3) deck.director.shot([1, 1.6, 2], [0, 1, 0], 35, 4); }`.

## Words that work

- Title: up to 6 words, a statement, not a heading. *Five stations keep up*, not *Scalability overview*.
- One sentence below it, or three short bullets. If more is needed, it is another slide, or it is said aloud.
- `hero` for the first and the last slide and for one turning point. Panels for the rest, left and right in turn.
- `lesson` is the sentence people should repeat tomorrow. One per slide, not on all of them.
- Sources and small print into `note`.

## Other languages

Write the slides in the user's language, set `<html lang="ro">` and translate the interface:

```js
labels: { auto: 'Automat', explore: 'Explorează', back: 'Înapoi la prezentare', prev: 'Înapoi', next: 'Înainte', slide: 'pagina', exploring: 'Explorezi',
  autoPlaying: 'rulează', autoNext: (s) => `următoarea în ${s} s`, autoRestart: (s) => `de la capăt în ${s} s`, autoOff: 'oprit',
  hint: '<kbd>→</kbd> sau <kbd>Spațiu</kbd> înainte · <kbd>A</kbd> automat · <kbd>Esc</kbd> explorează', hintTouch: 'Glisează pentru a continua' /* ... */ }
```

The full list is `LABELS` in `core/deck.js`. The three fonts in the engine have the letters ă â î ș ț and those of most languages with Latin script.

## Speed

- Many equal things: `Instances`. Many boxes: one `Builder`. Aim for fewer than 300 draw calls and 1.5 million triangles, on phones half of that.
- Textures of 1024 or 2048 pixels, JPEG or WebP. Models with meshopt.
- `ctx.density` and `ctx.phone` say how much to scatter; the engine lowers the resolution by itself when a machine is slow.
- Shadows cost most: `site` as small as possible, `moving` only when something moves.

## On stage

- A deck made with `new-deck.mjs` needs no internet. Try it once with the network off.
- Presenter remotes work (`?keys` shows what they send). Full screen: **F**. In full screen a short Esc explores, a long one leaves (Chrome).
- `?slide=4` starts there, `?auto` plays by itself (a kiosk), `?q=1` fixes the quality for a slow machine.
- Take a second machine or a video of the deck with you.

## Publishing

The folder is a plain website: GitHub Pages, any web space, no build step. It cannot be opened as a file (`file://`); on a computer use
`node tools/serve.mjs`. Before it goes public, read `assets/CREDITS.md` once more: is everything allowed, is everyone named?
