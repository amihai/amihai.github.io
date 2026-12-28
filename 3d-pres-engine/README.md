# 3d-pres-engine

Everything an AI needs to make a new 3D presentation with you: rules, working examples and tools. No other code is required.

![The five examples](docs/templates.jpg)

## How to use it

Tell your AI to read **[AGENTS.md](AGENTS.md)** and follow it. That file is the entrance; it points to the rest. For example:

> Read 3d-pres-engine/AGENTS.md and follow it. Make a presentation about **\<subject\>** for **\<audience\>**, about **\<minutes\>** long.

In GitHub Copilot CLI you can attach it with `@`: `Read @3d-pres-engine/AGENTS.md and follow it. Make a presentation about ...`

It will first ask you whether the deck should work on phones and whether it should have sound, then look for newer methods and propose
what to use, show you the list of slides, build, and check everything in a real browser.

**So that you do not have to say it every time**, use one of these:

- Start the AI *inside* this folder. Most tools read `AGENTS.md` by themselves from the folder they are started in (and from the root of
  the repository), but not from other subfolders.
- Or add two lines to an `AGENTS.md` in the root of your repository:
  `For any 3D presentation, read 3d-pres-engine/AGENTS.md first and follow it.`
- Tools that look for another file name (`CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`): put the same sentence there.

In Copilot CLI, `/instructions` shows what has been loaded. If the AI starts to build without asking its questions, it has not read the file.

## By hand

```
node tools/new-deck.mjs ../my-deck --from studio --title "My deck" --mobile --no-sound
node tools/serve.mjs ../my-deck 8000          then open http://127.0.0.1:8000
node tools/verify.mjs ../my-deck --mobile     needs Node 22+ and Chrome, Edge or Chromium
```

To look at the examples: `node tools/serve.mjs . 8000`, then http://127.0.0.1:8000/templates/studio/ (or `landscape`, `process`, `gallery`, `shore`).

Every deck has: **→** next · **A** or the Auto button, it plays by itself · **Esc** explore the 3D world · **P** back to the slides · **F** full screen.

## What is inside

| | |
|---|---|
| [AGENTS.md](AGENTS.md) | the instructions, step by step |
| [docs/METHODS.md](docs/METHODS.md) | modern ways to make 3D worlds, with a date; the AI has to look for newer ones each time |
| [docs/REALISM.md](docs/REALISM.md) | ten guidelines for a photorealistic world, with numbers |
| [docs/COOKBOOK.md](docs/COOKBOOK.md), [docs/API.md](docs/API.md) | recipes with code, and every option |
| [docs/VERIFY.md](docs/VERIFY.md) | how a deck is checked |
| `templates/`, `engine/`, `tools/`, `assets/` | five examples, the code behind them, helpers, free materials |

The code is an example of what works today, not a limit. When the AI finds something better it proposes it; the engine is changed only if
you say yes, and [CHANGELOG.md](CHANGELOG.md) keeps track. Presentations that already exist have their own copy and stay as they are.

## Licences

three.js (MIT), fonts Inter, Fraunces and Instrument Serif (SIL OFL 1.1, `engine/fonts/OFL.txt`), textures and models CC0 or generated
(`assets/CREDITS.md`).
