# Making it look real: ten guidelines

The aim is a world that is realistic, physically coherent and worth walking through, not merely an impressive picture.

**The rule above all others:** physical plausibility, spatial consistency and natural complexity come before artistic exaggeration.
Everything must behave, look and interact as it would in the real world. Real photographs are the ground truth. The world has to
hold up close by, from many angles, and when the light changes.

Collect three to five photographs of the real thing before you start, keep them open, and compare at every round.

## 1. Real scale and proportions

Use the true dimensions of every object and keep them consistent with the size of a person.

- One unit is one metre. Look sizes up; do not guess. A door 0.9 x 2.1, a step 0.17 high and 0.29 deep, a seat at 0.45, a table at
  0.74, a handrail at 0.9–1.1, a storey 2.7–3.2, a brick 0.24 x 0.115 x 0.07, an oak 15–25, a cypress 10–20, a car 4.5.
- The eye stands at 1.68 (`pos: [x, null, z]`). A wrong eye height makes a whole building look like a toy.
- Textures have a size too: `size` is metres per tile, and the source page usually says it. Wood grain as wide as a hand is the
  most common mistake in rendered furniture. On a small model of something, use finer grain.
- Models from the web come in any unit: `fitModel(obj, { height: 0.32 })`.

## 2. Light that could be measured

Intensity, direction, colour, bounces and contact shadows have to follow one believable source.

- **One main light with a reason to exist**: the sun, a window, a softbox. Everything else is its echo. No light without a lamp.
- The sun at 20–45° of height and 30–70° to the side of the camera shapes things best. At noon and from behind the camera all is
  flat; under 8° the light turns golden.
- Colour in kelvin: candle 1,900, lamp 2,700, sunrise 3,500, noon sun 5,500, open shade 7,000–8,000. Shade is blue *because* the sun
  is warm: keep both.
- Light bounces. A red board makes the wall beside it red; grass lights a white wall from below in green. Use `SkyOcclusion` under
  roofs, `RoomProbe` in rooms, or real-time GI (`templates/gallery`).
- Things touch the ground through a dark thin contact shadow. Ambient occlusion gives it: `pipeline.aoRadius` should be about the
  size of the gaps that ought to be dark.
- A small source gives hard shadows, a large one soft ones that sharpen toward the point of contact.

## 3. Materials with physical values

Base colour, roughness, metalness, relief and occlusion are properties of the matter, not of the lighting.

- **Base colour** (linear, share of light reflected): charcoal and fresh asphalt 0.02, worn asphalt 0.08, bare soil 0.13, grass 0.21,
  brick 0.25, desert sand 0.36, concrete 0.51, ocean ice 0.56, fresh snow 0.81. Nothing is 0 or 1. In sRGB, non-metals stay between 30 and 240.
- **Metalness is 0 or 1**, in between only for dirt or thin coatings. Metals have no body colour, only a coloured reflection: see
  `METAL` (gold, brass, copper, aluminium...).
- **Roughness is usually set too low.** Mirror polish 0.05, glazed ceramic 0.1–0.2, varnished wood 0.25–0.4, brushed metal 0.3,
  leather 0.5–0.65, oiled wood 0.6–0.8, plaster, paper, cloth 0.85–1. Vary it over the surface: that is where realism lives.
- Wood, metal, glass, stone, water and leaves each answer light in their own way: a clear coat (`glazed`), sheen on cloth
  (`fabric`), tint and reflection in glass (`windowGlass`), absorption with depth in water.

## 4. Imperfections

Nothing real is perfectly clean, even, sharp or symmetric.

- **Bevel every edge.** It is the cheapest step with the largest effect: 1–2 mm on furniture, 3–8 mm on stone, 0.3–1 mm on devices.
  The thin line of light on it is what says "built". `Builder.box` and `softBox` do it by default.
- `imperfect(material, { tone, rough, scale, dust })` adds patches lighter and darker, smoother and rougher, and dust on top.
- Put wear where hands, feet, rain and sun reach: handles, thresholds, under window sills. Not everywhere, and not evenly.
- Boards, tiles and stones differ a little in tone, and sit a millimetre or a degree off.

## 5. Organic variation

No visible repetition; controlled chance, following how things really spread.

- Vary size, turn, form, colour, density and place. Never put two identical trees next to each other.
- Plants grow in groups, along water, away from paths. Use noise as a *map of where*, not as jitter:
  `where: (x, z) => smoothstep(-0.1, 0.2, fbm2(x * 0.05, z * 0.05))`.
- Tiled textures: a second scale turned against the first, plus large soft patches (`Terrain` does both).
- Always use a seed (`mulberry32(7)`): the same world on every machine and in every check.

## 6. Physics

Gravity, mass, inertia, friction, collisions and stability apply to everything.

- Every beam rests on something, every shelf has a bracket, every roof has its columns. Ask of each object: what carries it?
- g = 9.81. Things that fall accelerate and bounce less each time (`drop`), things thrown follow a parabola (`toss`), things hung
  swing and die down (`settle`).
- Heavy things start and stop slowly. Nothing moves at constant speed from a standstill.
- Wind bends grass, leaves, cloth and water in *one* direction, in gusts. Water slows and breaks where it gets shallow.

## 7. Air

Distance changes what one sees.

- Far things lose contrast and take the colour of the sky near the horizon (`day.finish()` gives every material this haze).
  `haze: 1` is a clear day, `3` a misty one.
- Sky, sun, shadows, haze and the colour of the light belong to one hour and one weather. Change them together: `sun: [36, 236]`.
- In a room the air is clear. Dust in a beam of sun is allowed; fog is not.

## 8. Things that belong together

Everything is where it is for a reason: function, climate, history, use.

- Choose a place and a time, then ask of each object whether it would be there. No palms beside birches, no new chair in a ruin.
- Make it inhabited, not assembled: a chair not quite straight, a book left open, a worn path across the grass. **No people**
  (AGENTS.md, step 6): traces of them say more, and never look wrong.
- What is behind the subject matters as much as the subject. Look at the edges of the picture.

## 9. A camera that could exist

- Vertical field of view: 25–32° for products, 35–45° for buildings and general views, 50–55° in rooms. Above 60° everything bends.
- Depth of field only up close (`aperture: 3–6`), and focused on what the text speaks about. Landscapes are sharp.
- The camera has weight: it starts gently, never cuts through walls, keeps the horizon level. It stands where a photographer could.
- Motion blur faint, vignette faint, grain barely visible. **Bloom, saturation, sharpening and lens flares: less than you think, then
  half of that.**
- Tone mapping: AgX (default) rolls bright colours off like film; `tonemap: 'neutral'` keeps the exact colours of a brand or product.

## 10. Consistency from everywhere and at every moment

- No floating objects, no parts cutting through each other, no stretched textures, no flicker (`DECAL` for labels on surfaces).
- People will press Esc and walk around. What is only a front must not be reachable, or must be finished.
- Look at every slide from two more angles before you call it done, and once with the sun somewhere else (`[` and `]` while exploring).
- Going back, jumping and repeating must give the same picture: make what happens a function of time (`chapter`, `Track`).

## Never

Dark stages with lasers, neon or glowing edges · holograms, grids and particle clouds · chrome spheres and floating islands · people,
faces, hands, mannequins · purple and blue gradients as a background · text floating in the air in 3D letters · fast flights, shaking,
spinning · stock effects that have nothing to do with the subject.

## When it still looks like a computer made it

Go through this list; the first three solve most cases.

1. Edges too sharp → bevel. 2. Surfaces too shiny and too even → raise the roughness, then vary it. 3. No contact shadows → AO radius,
soft light. 4. Texture too large, too small or visibly repeated → real size, `Terrain`, `imperfect`. 5. All light from everywhere → one
main light, darker shade. 6. Everything equally clean and new → wear where it belongs. 7. Everything equally saturated → lower it,
keep one strong colour. 8. Lens too wide → step back and use a longer one. 9. Nothing behind the subject → depth, a second plane.
10. Too symmetric → move one thing.

## Sources

Epic Games, [Physically Based Materials](https://dev.epicgames.com/documentation/en-us/unreal-engine/physically-based-materials-in-unreal-engine)
(measured base colours and metals) and [Environmental Light with Fog, Clouds, Sky and Atmosphere](https://dev.epicgames.com/documentation/unreal-engine/environmental-light-with-fog-clouds-sky-and-atmosphere-in-unreal-engine) ·
Adobe, [OpenPBR](https://experienceleague.adobe.com/en/docs/substance-3d/general-knowledge/openpbr/openpbr-overview) ·
Blender, [Color Management](https://docs.blender.org/manual/en/4.4//render/color_management.html) (AgX, Khronos PBR Neutral) ·
[Why 3D renders look fake](https://studiokalex.com/blog/why-3d-renders-look-fake-photorealism-fixes) and
[common causes of the CGI look](https://360archviz.com/rendering-guide/why-does-my-3d-render-look-fake-common-causes-of-the-cgi-look-and-how-studios-fix-them/) ·
[PBR value ranges](https://jream.com/learn/3d-modeling-and-spatial/pbr-materials-and-topology/albedo-roughness-and-metallic) ·
[motion and accessibility](https://www.bfsg-experte.de/en/blog/prefers-reduced-motion-accessible-animations/) (WCAG 2.2.2, 2.3.3).
Values without a link are common rules of thumb in building, photography and set design: check them for your case.
