# Three Words

A doctoral thesis, one more time.

![M/S Birka Stockholm at night, drawn by the film](app/img/fartyg.jpg)

In January 2026 I typed three words to an AI: "Replicate this paper." The rest of this repository is about what it did. This folder is about everything the paper came from.

I spent five years studying one cruise ship and defended [my thesis](http://urn.kb.se/resolve?urn=urn:nbn:se:lnu:diva-78709) on 13 December 2018, with 64 ordinary slides. Here is the same thesis told with the tools of 2026: a ten-minute 3D film that also runs live in the browser, where you can stop, turn things around and present it yourself.

## Watch it live

You need [Node.js](https://nodejs.org).

```bash
npm start
```

Then open http://localhost:8000 in Chrome, Edge or Safari. It is heavy: a computer with a real graphics processor helps.

| Key | What it does |
|---|---|
| Space | Play and pause. When you present: next step |
| Arrow keys | Five seconds back or forward. When you present: one step |
| D | The 2018 slide beside today |
| E | Explore the scene |
| K | Chapters |
| C | Subtitles |
| N and P | Notes and speaker window, when you present |
| M | Sound on and off |
| F | Full screen |
| Esc | Back |

## What is real

* The ship is M/S Birka Stockholm. The curves and the landscape come from her log: 30,622 quarter-hours from 2014, in [`v3/data/birka_real_dataset.parquet`](../v3/data/birka_real_dataset.parquet). The AI's year is drawn from the numbers it made up. Most other figures come from the thesis and its papers.
* The learning in "Who drank what?" was run again for the film, on the ship's own log. `tools/data.py` and `tools/train.py` rebuild every curve from this repository.
* The film contains a mistake from my thesis, told the way I first wrote it. It is corrected in the film. The page it stands on is typeset again, word for word. The pencil ring is new.
* The film says that the AI took 45 minutes, as in the January paper. The front page of this repository says 21, from prompt to results.
* The film tells January in a few lines. What I approved along the way is in [`docs/agent_architecture.md`](../docs/agent_architecture.md).
* My score, 0.9986, is test 29 in [`v3/results/orig_2018_results.csv`](../v3/results/orig_2018_results.csv), on real readings. The AI reached 0.9966 on the numbers it made up. My 2018 code had two arguments swapped, which barely changes a score this high: see [`blog/v3-meta-study-blog-post.md`](../blog/v3-meta-study-blog-post.md).
* The contest in Växjö and the win were real. The stage and the applause were made for the film.
* The painting on the cover of the thesis is a new one, made for the film.
* The voice is an AI copy of my own. No real person is shown.

Outside sources, in Swedish: [`docs/SOURCES.md`](docs/SOURCES.md). The script in English and Swedish: [`docs/MANUS.md`](docs/MANUS.md).

## How it is made

Plain ES modules and three.js, no build step. Every scene is a pure function of time, so the same code plays live and renders to film. The code, pictures, sound and music were made with Claude and ElevenLabs. `docs/ENGINE.md` explains the engine, in Swedish.

Rendering needs a Mac and `ffmpeg`, because the tools start Chrome with Metal. `npm install` also downloads that Chrome.

```bash
npm install
```

```bash
npm run render
```

This draws both languages and puts the English film together in `ut/three-words.mp4`. For the Swedish one, run this afterwards:

```bash
node tools/render.mjs --lang sv --bada --crf 18
```

Keep to one render window. Several at once can lock up the graphics card.

## Not in this copy

Some of the 2018 slides show drawings and figures that belong to others. Those parts are left blank here, and slide 10 is left out.

The voice takes, the separate music tracks and the single sound effects are left out too. The finished mixes are here, one of them without the voice, for presenting it yourself. Explore mode is quieter without the effects.

So some tools stop with an error here: `timeline.py`, `undertexter.py`, `mix.py`, `mix.sh`, `amb.py` and `fxweb.py`. `voice.py`, `lyssna.py`, `music.py`, `cues.py` and `sfx.py` need your own ElevenLabs key. They show how the film was made.

## Licence

The code is MIT, like the rest of the repository. The voice, the music and other sound, the pictures, the slides, the script, the subtitles and the film are not: ask first. The details are in [`LICENSE.md`](LICENSE.md).
