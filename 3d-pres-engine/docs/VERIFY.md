# Checking a deck in a real browser

A deck is finished when a full round of these three parts finds nothing. Screens differ, shaders fail quietly, and code that reads
well can look terrible: nobody can judge a 3D scene without seeing it.

## 1. The tool

```
node tools/verify.mjs ../my-deck                 a computer screen
node tools/verify.mjs ../my-deck --mobile        also a phone upright and a phone on its side
node tools/verify.mjs ../my-deck --slides 3,5    only these slides, quick, while you compose
      --headed  shows the browser     --size 1920x1080     --q 2  lowest quality     --out <folder>
```

It needs Node 22 or newer and Chrome, Edge or Chromium (or `CHROME_PATH=...`), nothing else. It opens the deck, goes to every
slide, measures it, and then uses it: arrow or swipe to slide 2, **Auto** until it moves on by itself, **Esc** into the 3D world, a few
steps, **P** back to the same place.

| It says | It usually means |
|---|---|
| the deck did not start | an error while building: the message follows. Often a wrong file name, or a missing entry in the import map |
| too dark | the look is wrong for this engine: more sun, a lighter surrounding, `ev: 0.5`. `allowDark: true` only for a good reason, such as deep water |
| shows almost nothing | the camera is inside something, below the ground, or looks at the empty sky |
| the panel covers the subject / off screen | `look` is not aimed at the subject. Aim at its middle; the engine shifts the picture by itself. `fit` helps |
| words hard to read | large words over a bright or restless part: turn the camera, use `tone: 'dark'`, or a panel |
| label leaves the screen / overlaps | another `side`, `dx`, `dy`, or fewer labels |
| text has to be scrolled | too many words. Shorten them; for phones `mobile: { body: '...' }` |
| passes through something solid | add a `via` point to the slide, or `cut: {}` |
| the camera does not move / P does not return | something else listens to the keys, or covers the canvas |
| few frames per second | too many draw calls (use `Instances`), too many triangles, too large shadows |
| needs the internet for ... | keep a copy in the deck if it will be shown on a stage |

Exit code 1 means there is something to fix. `report.json` holds every number.

## 2. Your eyes

Open the pictures: first `sheet-*.jpg` (all slides together: rhythm, light, repetition), then every slide at full size. Put the
reference photographs next to them.

- **Would someone take this for a photograph for a second?** If not, what gives it away? (the list at the end of REALISM.md)
- What do I look at first? Is it what the title speaks about?
- Is it bright and inviting? Is anything cheap, glowing, or in the way? **Are there people? Remove them.**
- Does anything float, cut through something else, stretch, or repeat?
- Are the shadows where the light says they should be? Do things stand *on* the ground?
- Is the text short, readable and free of mistakes, with real numbers?
- Do two slides look the same? Then one of them is missing its idea.
- On the phone pictures: is the subject still large enough, and the text still short enough?

## 3. A visible browser

`node tools/serve.mjs ../my-deck 8000`, then open http://127.0.0.1:8000 in a window that can be seen (with your browser tool if you
have one, or ask the user to look with you).

1. Load it. How long until the first picture? Does the loading page look right?
2. Go through all slides with → without hurrying. Do the flights feel calm? Does anything pop up late, flicker or crawl?
3. Go back with ←, jump with a number key, press R. Is everything in its place each time?
4. Press **A** and let it run through at least two slides. Is there time to read? Does the last one lead back to the first?
5. Press **Esc** on three different slides, move around, look behind things. Press **P**: the same slide again?
6. Change the window size. Press F, then Esc. Press M if there is sound: is it quiet and fitting? Without sound there is no button.
7. Look at the console: no errors, no warnings you cannot explain.

If phones matter, try a real one: emulation shows the layout, but not heat, memory limits or the feel of a thumb. If you cannot,
say so to the user. For a talk, also try it once on the machine and the screen of the stage, with the network switched off.

## In the console

`__deck.place(3)` goes to the fourth slide at once, `__deck.stats()` tells frame rate, draw calls and triangles, `__deck.probe()`
measures the picture, `__deck.camera.position.toArray()` tells where you are: explore to a good spot and copy the numbers into the slide.
URL: `?slide=3`, `?auto`, `?q=0|1|2` (quality), `?noui` (picture only), `?keys` (shows what a presenter remote sends).
