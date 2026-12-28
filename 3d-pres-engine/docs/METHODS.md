# Ways to make a 3D world, and how to look for newer ones

**Written on 28 December 2026.** This field changes every few months: treat this page as a starting point, not as the answer.
For every new deck, search first, then compare what you find with this list. If something here is out of date, propose an update
to the user (AGENTS.md, step 9).

## How to search

Search for the subject and for the method, with the current year. Prefer primary sources (documentation, release notes, the
repository) and dated comparisons; open the examples in a browser instead of trusting screenshots.

- *photorealistic web 3D 2027*, *three.js WebGPU global illumination*, *three.js release notes*
- *gaussian splatting web viewer*, *text to 3D world export*, *image to 3D model PBR GLB*, *phone 3D scan app export*
- *<the subject> 3D scan CC0*, *<the place> 3D tiles*, *<the product> CAD download*
- the examples page of the engine you would use: https://threejs.org/examples, https://sparkjs.dev, https://playcanvas.com

## How to judge a candidate

1. **Is it better for this deck?** Closer to reality for *this* subject, or does it only impress?
2. **Does it run where the deck will be shown?** The user's laptop, phones (step 1), a stage without internet.
3. **May it be used?** Read the licence of the tool *and* of its output, for this purpose and in the user's country.
4. **What does it weigh and cost?** Download, first picture, frame rate, money, an account, a key that expires.
5. **Can it be undone?** If it fails the day before the talk, what is shown instead?

Make a small experiment before promising anything: one object, two slides, `verify.mjs`, look at the pictures.

## Which way for which subject

| The subject | First choice today | Why |
|---|---|---|
| A real thing that exists (dish, shoe, statue) | scan it: splats | nothing modelled looks as real |
| A real place one can visit | scan it, or photos to splats | the same |
| An imagined place, seen from near one spot | generated world (splats) | detail that nobody could build by hand |
| A place to walk through freely, with changing light | built scene, WebGPU or WebGL | splats fall apart away from where they were taken, and their light is fixed |
| A product that must be exact, open up, move | CAD or modelled mesh, real materials | splats cannot be taken apart |
| How something works | built scene driven by a simulation | it has to be right, not only pretty |
| A real city from above | 3D tiles, or open map data | nobody can model a city |
| A still room or building | baked light (Blender) or real-time GI | bounced light is what makes rooms real |

## What was good in December 2026

### Captured and generated: Gaussian splats — *tried with this engine, works*

A cloud of soft coloured points taken from photographs. The glTF extension `KHR_gaussian_splatting` is ratified.

- **Showing them**: [Spark](https://sparkjs.dev) 2.5.0 (MIT) draws them inside a three.js scene; needs `WebGLRenderer`, a 3 MB
  module. It streams large worlds by level of detail. Recommended amounts: iPhone 1–3 million splats, Android 1–2, computer 1–5.
  Alternative: PlayCanvas.
- **Making them**: a phone app ([Scaniverse](https://scaniverse.com): free on the device, exports SPZ and PLY; **commercial use
  only from the paid Pro plan**, so read the current terms), Polycam, Luma, KIRI, or photos into a training tool.
- **Cleaning them**: [SuperSplat](https://superspl.at/editor), free in the browser. Always cut the strays and the ground.
- **Generating whole places** from a text, a picture or a video: [World Labs Marble](https://marble.worldlabs.ai) gives splats
  (.spz, .ply) and a collider mesh. Commercial rights from the Pro plan ($35 a month in August 2026), or an API at about
  $0.12 for a draft and $1.20 for a world.
- **In this engine**: `splat(ctx, url, { size, at })` in `engine/kit/splats.js`, recipe in COOKBOOK.md.
- **What we saw on 28 December 2026**: a scanned dish on a stone table looked like a photograph, 60 fps with 200,000 splats on an
  M3 Max. Splats cast no shadow and leave no depth, so the helper adds an invisible proxy for both. A generated valley of
  500,000 splats ran at 60 fps, but **about one metre from the original viewpoint it turned into blurs and dark holes**: keep
  the cameras close to where the capture was made, and do not promise free walking.

### Real-time light that bounces: three.js on WebGPU — *tried with this engine, works; see `templates/gallery`*

- WebGPU is in Chrome and Edge (113, Android 121), Safari 26 and Firefox (141 on Windows, 145 on Apple Silicon): 86.8 % of users
  according to caniuse in November 2026. `WebGPURenderer` falls back to WebGL 2 by itself.
- r187 has examples for voxel GI (`webgpu_vxgi`), screen-space GI and reflections (`webgpu_postprocessing_ssgi`, `_ssr`), light
  probe volumes (`webgpu_lightprobes_complex`), lightmap baking in the browser (`webgpu_lightmap_baking`), volumetric light,
  clouds, sky and temporal antialiasing (`_traa`).
- **The catch**: this part of three.js changes in every release. Pin the version, read the migration guide, test. Materials use
  node functions (TSL); `onBeforeCompile`, which `imperfect`, `woodMaterial`, `Terrain`, `Ocean` and `PolishedFloor` rely on, does nothing there.
- **In this engine**: `createDeck({ renderer, picture })` plugs in any renderer; slides, Auto, Esc, P and the check stay.
- **What we saw**: a room lit only by the sun and a slot of sky, 60 fps at 1440 x 810 on an M3 Max, and the light follows the sun
  live. TRAA overwrites the camera's view offset; `templates/gallery/src/picture.js` shows how to keep both.
- `three` r188 came out on 21 December 2026. This folder is pinned to r187 because its shaders patch three.js by name.

### Light computed beforehand — *not tried here*

Bake the light of a still scene in Blender Cycles into lightmaps (Blender runs without a window: `blender -b scene.blend -P bake.py`),
export glTF, add small moving things on top. The most realistic rooms on the web are made this way, they run on phones, and the
light cannot change. For stills and slow turns, [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) computes
the real thing in the browser. A pre-rendered film can also be the honest answer for one shot.

### Models from a picture or a sentence — *not tried here*

Meshy 7.1, Tripo H3.1, Rodin Gen-2.5 and Hunyuan 3D Pro export GLB with PBR maps; commercial use usually needs a paid plan.
[TRELLIS.2](https://github.com/microsoft/TRELLIS.2) is MIT and runs on your own NVIDIA card. **The Hunyuan3D licence excludes the
European Union, the United Kingdom and South Korea.** Good for props in the middle distance. Look closely: symmetry, text and
mechanical parts are often wrong. They come heavy (0.5 million triangles is common): simplify and compress
(`npx @gltf-transform/cli`: dequantize, weld, simplify `--error 0.05`, meshopt) and bring them to their real size with `fitModel`.

### Real cities and landscapes — *the open-data way was used in this repository (`brasov`)*

- Google Photorealistic 3D Tiles through [3d-tiles-renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS): needs an API key and
  billing (the first 1,000 sessions a month were free in October 2026), internet during the talk, visible attribution, and may not
  be stored or modified. Good from the air, melted from the street.
- Open data: OpenStreetMap buildings (ODbL, credit it) and Copernicus or national height models, built into your own meshes. More
  work, but it is yours, it works offline, and it can look any way you like.
- [@takram/three-atmosphere and three-clouds](https://github.com/takram-design-engineering/three-geospatial) for real skies at that scale.

### Other parts worth knowing

- **Physics**: [Rapier](https://rapier.rs) 0.21 (Apache-2.0). In a presentation, run it once and record it (`Track` in
  `engine/kit/motion.js`), so that every slide can be jumped to. `drop`, `toss` and `settle` cover most needs without it.
- **Other engines**: PlayCanvas and Babylon.js are complete and good. With them, build the controls of AGENTS.md step 7 yourself.
- **Compression**: meshopt or Draco for geometry, WebP or KTX2 for textures. Aim for a first picture under 5 seconds.

## How to propose it

> For this deck I would use **\<method\>** instead of **\<what is here\>**. It makes **\<the thing\>** look **\<how\>**; here is the
> experiment: \<picture\>. It costs **\<money, size, work\>**, the licence allows **\<use\>**, and it does not run on **\<devices\>**.
> If you prefer to stay with what we know, we lose **\<this\>**. I recommend **\<one of the two\>**. Shall I go ahead?
> If it works well, I would also add it to the engine: **\<which file, what it would do\>**. Is that all right?

## Sources

three.js in numbers and outlook: https://threejsresources.com/state-of-threejs (27 Nov 2026) · GI compared:
https://threejsresources.com/guides/global-illumination (20 Dec 2026) · Spark: https://sparkjs.dev/docs/performance/ · Marble:
https://invideo.io/blog/world-labs-marble-3d-worlds/ (6 Aug 2026) · Scaniverse terms: https://metacreations.com/3d/scaniverse-review/
(2 Dec 2026) · model generators: https://www.piax.org/hub/ai-3d-model-generators-2026 (15 Oct 2026),
https://futigo.io/insights/ai-3d-model-generators-compared-2026 (15 Nov 2026) · Google 3D tiles:
https://www.digitaltwins.wiki/data-sources/places/google-photorealistic-3d-tiles/ (30 Oct 2026)
