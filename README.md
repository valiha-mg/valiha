<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="app/brand/horizontal-dark.svg">
    <img src="app/brand/horizontal.svg" alt="Valiha.mg: a valiha player in front of the sun, and the word valiha.mg" width="420">
  </picture>
</p>

<p align="center">
  <b>Learn the valiha, the bamboo tube zither of Madagascar, at your own pace.</b><br>
  Play on your own valiha or on your screen, wherever you feel at ease.<br>
  Free, no account, and it works offline.<br>
  <a href="https://app.valiha.mg/">Open Valiha.mg</a> · <a href="https://app.valiha.mg/studio.html">Teacher studio</a> · <a href="https://github.com/valiha-mg/valiha-library">Lesson library</a>
</p>

<p align="center">
  <a href="https://app.valiha.mg/"><img src="https://img.shields.io/badge/play-app.valiha.mg-9B3525" alt="Play: app.valiha.mg"></a>
  <a href="https://github.com/valiha-mg/valiha/actions/workflows/deploy.yml"><img src="https://img.shields.io/github/actions/workflow/status/valiha-mg/valiha/deploy.yml?branch=main&label=deploy" alt="Deploy"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-9B3525" alt="License: AGPL-3.0-only"></a>
  <a href="https://github.com/valiha-mg/valiha-library"><img src="https://img.shields.io/badge/lessons-CC%20BY--SA%204.0-9B3525" alt="Lessons: CC BY-SA 4.0"></a>
  <img src="https://img.shields.io/badge/PWA-offline%20first-9B3525" alt="PWA: offline first">
  <img src="https://img.shields.io/badge/stack-plain%20JS%2C%20no%20build-9B3525" alt="Stack: plain JavaScript, no build step">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/desktop-dark.jpg">
    <img src="docs/screenshots/desktop-light.jpg" alt="Valiha.mg on a computer: the Malagasy song Afindrafindrao plays, the notes come from the centre of the ring to their strings, and the hands show the fingers" width="640">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/phone-dark.jpg">
    <img src="docs/screenshots/phone-light.jpg" alt="Valiha.mg on a phone in full focus: Frère Jacques plays, the lyrics light up above the ring" width="185">
  </picture>
</p>

## What Valiha.mg is

Valiha.mg is a calm place to learn and play the valiha. It is for you if
you love its sound: a beginner, a parent with a child, someone far from
Madagascar who misses its music, or a teacher who wants to pass it on.

The 16 strings sit on a ring, as they sit around the bamboo tube. Touch a
string and it sings. If you have a valiha at home, play it into the
microphone: Valiha.mg listens and follows you. Take your time. The notes
can wait for you, and your progress stays on your own device.

Valiha.mg has three parts:

- **For learners** (free, no account): short lessons, from your very first
  strings to your first songs. Each step shows you the next string, the hand
  and the finger.
- **For teachers** (free on your device): write a lesson on a piano roll,
  import a MIDI file, or simply play it on your valiha. Then share it with a
  link. Classes and student follow-up will come later as a paid service.
- **For musicians**: the [lesson library](https://github.com/valiha-mg/valiha-library)
  keeps tunings, songs and lessons in an open format (CC BY-SA 4.0). You can
  add yours there without writing code.

## What you can do

**Play your way**

- Play on a touch screen, a computer keyboard (one key per finger), a MIDI
  keyboard, or your real valiha with the microphone. A tuner and a short
  calibration help your valiha and the app agree.
- Let the notes fall onto the music stand, or watch them travel to their
  string around the ring. The ring and the hands show you which finger plays.
- Listen to a lesson first, loop a hard passage, slow the tempo down, or tap
  your own. Start with the simple version, then try the richer ones when you
  feel ready.

**Keep what you play**

- A daily streak and a record for each lesson, to see how far you have come.
  Add your own notes to a passage.
- Record yourself, then trim it, download it, or turn it into a short video
  for your family and friends.
- "My discs" keeps your studio drafts and the discs that friends share with
  you. A share link carries the whole disc, so nothing goes through a server.

**Teach and share**

- A piano roll with sections, motifs, comments, lyrics, and a live preview
  of what your learner will see.
- MIDI import and export, and lesson folders as a zip.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/studio-dark.jpg">
    <img src="docs/screenshots/studio-light.jpg" alt="The teacher studio: the song Afindrafindrao on the piano roll, with the learner preview and the lesson details" width="900">
  </picture>
</p>

Valiha.mg speaks French and English. Something does not work, or you have
an idea? Open the help and choose the tab "Report". Your message goes
straight to the author.

## Run it on your computer

Valiha.mg is plain HTML, CSS and JavaScript, with no framework and no build
step. A static server is all you need:

```
python3 -m http.server -d app 8000   # then open http://localhost:8000/
npm test                              # tests of the pure logic (node --test)
```

Start with `docs/ARCHITECTURE.md`. The work in progress is in
`docs/TASKS.md`, and the deployment in `docs/DEPLOYMENT.md`.

## Licence

- **Code**: GNU AGPL 3.0 only. See `LICENSE`.
- **Lessons, songs and tunings** ([valiha-library](https://github.com/valiha-mg/valiha-library)):
  CC BY-SA 4.0.
- **Logo and icons** (`app/brand/`, `app/icon.svg`, `app/icon-*.png`,
  `app/apple-touch-icon.png`): copyright Donovan Ratefison, all rights
  reserved.
- The AGPL does not cover the logo and the icons, so a fork must use its own
  logo.
