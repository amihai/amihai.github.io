# Making a 3D presentation: instructions for the AI

This folder is all you need to make a new 3D presentation. It holds rules, working examples and tools.

**The code is an example, not an obligation.** It shows a level of quality and solves problems that every deck has. For every new
deck, first look for something more modern or better suited, propose it, and use it if the user agrees. What is *not* optional:
the questions, the look, the controls and the check in a real browser.

Work through the steps in order. Do not skip one because the task looks small.

## 1. Ask the user, every time

Ask before you build anything, even if a previous deck had an answer. Do not guess these two:

1. **Should it work on phones too?**
2. **Should it have sound, or not?**

Ask the rest only if you do not know it yet: subject and audience, how long it lasts and who presents it, the one thing people
should remember, brand (colours, logo, fonts), texts, numbers and pictures they already have, where it will be shown (a stage
without internet, a link sent by mail, a page), and the language of the texts.

## 2. Look for something better than the examples here

Search the web for how such a world is made *today*: new tools, renderers, capture methods, generators, models. Read
[docs/METHODS.md](docs/METHODS.md): it says what to search for, what was good on the date written there, what has already been
tried with this code, and how to judge a candidate. Then **propose to the user**, in plain words:

- what you would use and what it does better *for this deck* (not in general);
- what it costs: money, licence, download size, work, what could go wrong, which devices cannot run it;
- the alternative with what is already here, and which one you recommend.

Wait for the answer. If a new method is chosen, make a small experiment first (one object, two slides, checked in the browser),
then build on it. If nothing better turns up, say so in one sentence and go on with the examples.

## 3. Find references and material

- Find photographs of the real place, object or material, and look at them. They are the judge, not your memory of them.
- Search the web for models, scans, textures and pictures that fit the subject. Look in several places and take the best one.
  **Poly Haven is only a suggestion and a fallback**: look elsewhere first, and never stop because it is down.
- `node tools/fetch-asset.mjs search "oiled oak"` asks the libraries that have an open interface and lists more places.
  `fetch-asset.mjs <deck> <link> --as <name> --license "..." --page <page>` downloads, names and credits anything from any site.
- Use only what the licence allows for this deck. Credit what asks for it. No licence means no.

## 4. Write the story before the scene

- Six to ten slides. One idea per slide, one sentence people remember. Say it, then let them look.
- Text is short: a title of up to 6 words and up to 25 words more. People have about five seconds, and they are watching.
- Choose **one place or one object** for the whole deck. Every slide is a position in it, and the way there is part of the story.
- The scene must *mean* something: if the text would work as well in front of any other background, the idea is not there yet.
- Numbers come from the user, a source or a simulation. Never invent one. Mark sample data as sample data.
- Show the user the list of slides (title, sentence, what is seen, where the camera stands) and agree on it before building.

## 5. Build

```
node tools/new-deck.mjs ../my-deck --from studio --title "My deck" --mobile|--no-mobile --sound|--no-sound
```

It creates a folder that stands alone: slides, scene, its own copy of the engine, only the assets it uses, no internet needed.
Never build a deck inside this folder.

| Example | A good start for | Shows |
|---|---|---|
| `landscape` | a building, a garden, a journey | daylight, terrain, trees, still water, walking |
| `studio` | a product, any single object | soft studio light, exploded view, labels, chart |
| `process` | how something works | a simulation told in chapters, a chart from the same numbers |
| `gallery` | pictures, data, an exhibition | WebGPU, light that really bounces, prints, numbers as objects |
| `shore` | an open, calm or emotional subject | sea, waves, beach, under water, swimming |

Replace the subject completely; an example with other words on it is not a new presentation. Then read
[docs/API.md](docs/API.md) (every option), [docs/COOKBOOK.md](docs/COOKBOOK.md) (recipes with code) and
[docs/REALISM.md](docs/REALISM.md) (how to make it look real).

## 6. The look: rules without exceptions

- **Bright.** Daylight, a light studio, a light room. **No dark scenes, and no lasers, neon, glowing grids, holograms, particle
  swarms, lens-flare shows or anything else that looks cheap.** If the user asks for night, use real sources of light (windows,
  lamps, the moon) and keep the subject well lit.
- **Avoid people, very strongly.** No figures, faces, hands, mannequins or silhouettes: they come out wrong and spoil everything
  around them. Show that people were there instead: a chair pulled back, a cup, an open door, footprints. If a person is
  essential, use a real photograph or video, and ask the user first.
- **Real**: real sizes, measured materials, one believable source for every light, worn edges, nothing repeated twice the same way.
- **Calm**: the camera moves like a good camera operator. A level horizon, no shaking, no spinning, no zoom for effect.
- Words stay readable: a panel, or large words over a quiet part of the picture. Never cover the subject.

## 7. The controls: what every deck promises

`createDeck` gives all of this. If you use something else, build it yourself; it must work the same way.

- **Auto button** (key **A**): goes to the next slide by itself, stays long enough to read, shows that it is running and when it
  will move on. Any key by hand ends it.
- **Esc**: leave the slides and move freely through the 3D world. A button does the same on touch screens.
- **P**: back to the slides, to the same one. A button does the same.
- → ← Space Enter PageUp PageDown (presenter remotes), swipes on phones, a progress bar that can be clicked.
- People who asked their system for less motion get cuts instead of flights.

## 8. Check it in a real browser: a deck is not done before this

```
node tools/verify.mjs ../my-deck [--mobile]
```

1. Run it, and fix everything under TO FIX. It opens Chrome, visits every slide, and really uses Auto, Esc and P.
2. **Open the pictures it writes and look at every one.** The tool finds broken slides; only looking finds ugly ones. Judge them
   next to your reference photographs with the list in [docs/VERIFY.md](docs/VERIFY.md).
3. Open the deck in a visible browser, go through it once from start to end, then explore with Esc and return with P.
4. Fix, and do it again until a full round finds nothing. Then tell the user what was checked, and what was not (for example
   "not tried on a real phone").

## 9. Let the engine grow, but only with a yes

While you talk and build, watch for things that would help the next decks too: a better method, a missing option, a fix, a
material, a rule the user keeps repeating. Then **propose it to the user and say exactly what**: which file, what it would do,
why it is useful again. Change this folder **only after a clear yes**. Without one, keep it in the deck you are making.

After a yes: make the change here, run `verify.mjs` on all five templates (`--mobile` too if it touches layout or speed), look at
the pictures, update the docs it concerns (METHODS.md for a method, with the date and what you saw), and add a line to
[CHANGELOG.md](CHANGELOG.md). Finished decks have their own copy of the engine and are not affected.

## What is where

```
AGENTS.md      this file                     engine/core     slides, camera, controls, picture, sound
docs/          METHODS REALISM API           engine/env      daylight, sky, terrain, trees, water, sea, studio
               COOKBOOK VERIFY               engine/kit      shapes, materials, prints, motion, models, splats
templates/     five working examples         engine/vendor   three.js r187 (pinned: the shaders patch it by name)
tools/         new-deck serve verify         engine/fonts    Inter, Fraunces, Instrument Serif (with ă â î ș ț)
               fetch-asset gen_textures      assets/         textures and models, with CREDITS.md
```
