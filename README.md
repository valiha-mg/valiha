<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="app/brand/horizontal-dark.svg">
    <img src="app/brand/horizontal.svg" alt="valiha.mg: a valiha player in front of the sun, and the word valiha.mg" width="420">
  </picture>
</p>

<p align="center">
  <b>Learn the valiha, the bamboo tube zither of Madagascar.</b><br>
  Free in the web browser, on a phone or a computer. No account, and it works offline.<br>
  <a href="https://app.valiha.mg/">Open the app</a> · <a href="https://app.valiha.mg/studio.html">Teacher studio</a> · <a href="https://github.com/valiha-mg/valiha-library">Lesson library</a>
</p>

<p align="center">
  <a href="https://app.valiha.mg/"><img src="https://img.shields.io/badge/app-app.valiha.mg-9B3525" alt="App: app.valiha.mg"></a>
  <a href="https://github.com/valiha-mg/valiha/actions/workflows/deploy.yml"><img src="https://img.shields.io/github/actions/workflow/status/valiha-mg/valiha/deploy.yml?branch=main&label=deploy" alt="Deploy"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-9B3525" alt="License: AGPL-3.0-only"></a>
  <a href="https://github.com/valiha-mg/valiha-library"><img src="https://img.shields.io/badge/lessons-CC%20BY--SA%204.0-9B3525" alt="Lessons: CC BY-SA 4.0"></a>
  <img src="https://img.shields.io/badge/PWA-offline%20first-9B3525" alt="PWA: offline first">
  <img src="https://img.shields.io/badge/stack-plain%20JS%2C%20no%20build-9B3525" alt="Stack: plain JavaScript, no build step">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/app-dark.jpg">
    <img src="docs/screenshots/app-light.jpg" alt="The learner app: the lessons on a bamboo shelf, the ring of 16 strings with the hands, and the music stand with the next string" width="900">
  </picture>
</p>

## What Valiha is

Valiha is a web app to learn the valiha. The 16 strings sit on a ring, as on
the tube. Touch a string to play it, or play your real valiha into the
microphone. The notes fall on a music stand or come along the ring to their
string, and the app tells you if you are early or late.

There are three parts:

- **Learner app** (free, no account): lessons step by step, from the first
  strings to the first songs. Progress stays on your device.
- **Teacher studio** (free on the device): write a lesson on a piano roll,
  import a MIDI file, or play it on the valiha. Export it, or share it as a
  link. Classes, assignments and student progress will be a paid service.
- **Library** ([valiha-library](https://github.com/valiha-mg/valiha-library),
  CC BY-SA 4.0): tunings, songs and lessons in an open format. Musicians
  contribute there without code.

## Features

**Play**

- Touch screen, computer keyboard (one key per finger), MIDI keyboard, or a
  real valiha on the microphone, with a tuner and a latency calibration.
- Notes that fall, or that come from outside or inside the ring. The
  fingering of each note shows on the ring and on the hands.
- Listen mode, loops on a passage, tempo by tapping, metronome, and three
  versions of a lesson (simple, richer, complete).

**Keep**

- Streak and records per lesson. Comments on a passage.
- Record what you play, then trim it, download it, or make a video of it.
- "Mes disques": your studio drafts and the discs that other people share
  with you. A share link holds the whole disc: no server.

**Teach**

- Piano roll with sections, motifs, comments, lyrics and a live learner
  preview.
- MIDI import and export, lesson folder export (zip).

The interface is in French and English. To report a problem or send an idea,
open the help and use the tab "Report" ("Signaler").

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/studio-dark.jpg">
    <img src="docs/screenshots/studio-light.jpg" alt="The teacher studio: a song on the piano roll, the learner preview and the lesson details" width="900">
  </picture>
</p>

## Run it locally

The app is static files: plain HTML, CSS and JavaScript ES modules, with no
framework and no build step.

```
python3 -m http.server -d app 8000   # then open http://localhost:8000/
npm test                              # pure logic tests (node --test)
```

Read `docs/ARCHITECTURE.md` first. The status of the work is in
`docs/TASKS.md`. The deployment is in `docs/DEPLOYMENT.md`.

## Visual identity

The logo shows a valiha player in front of the sun. The files are in
`app/brand/`:

- `emblem.svg`: the round logo, with "VALIHA.MG" on the arc.
- `horizontal.svg` and `horizontal-dark.svg`: the disc and "valiha.mg", for
  light and dark backgrounds.
- `og.png`: the image of a shared link (1200 x 630).

The app icon is `app/icon.svg`, with its PNG sizes `app/icon-192.png`,
`app/icon-512.png` and `app/apple-touch-icon.png`.

In each SVG, the group `id="wordmark"` holds the text. A hand calligraphy
replaces this group later.

## Licence

Code: GNU AGPL 3.0 only (`LICENSE`). Content of the library: CC BY-SA 4.0.
Logo and icons (`app/brand/`, `app/icon.svg`, `app/icon-*.png`,
`app/apple-touch-icon.png`): copyright Donovan Ratefison, all rights reserved.
The AGPL does not apply to them. A fork must use a different logo.
