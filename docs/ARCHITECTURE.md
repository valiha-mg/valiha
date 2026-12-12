# Architecture

## Repositories

| Folder | Content | Licence | Git |
|---|---|---|---|
| `~/dev/valiha` | Code: learner app, teacher studio, server | AGPL 3.0 only | yes, public |
| `~/dev/valiha-library` | Content: sounds, tunings, songs, lessons, format spec | CC BY-SA 4.0 | yes, public |
| `~/dev/valiha-docs` | Mockup, interview notes, grant files, emails | private | no |

Why two public repositories:

1. The code and the content have different licences.
2. Musicians contribute content. They must not need to read code.
3. The library must stay readable when the app or the server stops.
4. The library can be archived alone (Software Heritage, Zenodo).

Hosting: GitHub organization `valiha-mg` for the two public repositories.
Domain: `valiha.mg`.

- app and studio: https://app.valiha.mg, static files on the VPS.
  `.github/workflows/deploy.yml` tests each push and deploys `app/` on each
  push to `main`. See `docs/DEPLOYMENT.md`.
- landing page: https://valiha.mg, the folder `site/`. The deploy puts it
  in the release of the app (`site/` of the release), so it has the same
  version and the same rollback.
- library: GitHub Pages from the `main` branch root. URL:
  https://valiha-mg.github.io/valiha-library/. GitHub Pages sends
  `Access-Control-Allow-Origin: *`, so the app can fetch these files.
- old address https://valiha-mg.github.io/valiha/: removed on 2026-12-12.
  Its links answer 404.

`CLAUDE.md` stays local: it is in `.gitignore` of both repositories.

The rary demo of the ring view goes in the rary repository
(`examples/`), after the web version.

## Code layout

Create each folder only when a task needs it.

```
app/              learner app and teacher studio, one PWA
  index.html      learner app (docs/learner-app.md)
  studio.html     teacher studio (docs/studio.md)
  boot.js         theme and settings before the first paint, service worker
                  registration (no inline script: the CSP allows 'self' only)
  style.css       tokens and shared components
  settings.css    hand palettes, settings, tour and calibration dialogs
  studio.css      studio rules only
  sw.js           offline cache of both pages
  version.txt     commit of the deploy, written by the CI (not in Git)
  icon.svg        app icon, with icon-192.png, icon-512.png, apple-touch-icon.png
  brand/          logo sources: emblem, horizontal light and dark, og.png
                  share image. The group id "wordmark" in each SVG is the
                  text that a hand calligraphy replaces later. Logo: all
                  rights reserved, not under the AGPL
  src/            ES modules, no build step
  lessons/        copy of valiha-library/lessons/
  tunings/        copy of valiha-library/tunings/
  vendor/Midi.js  @tonejs/midi (MIT)
site/             landing page of https://valiha.mg, static, no service
                  worker: index.html, site.css, site.js, content.js,
                  tokens.css, brand/, apple-touch-icon.png
test/             node --test, pure logic only
tools/            make-lessons.mjs, sync-library.mjs
deploy/           VPS deploy: valiha-receive, setup-vps.sh, NPM texts,
                  known_hosts, feedback setup (docs/DEPLOYMENT.md)
server/           accounts, classes, sync (task 3b, not built)
```

Modules of `app/src/`:

| Module | Page | Role |
|---|---|---|
| `i18n.js`, `en.js`, `en-app.js`, `en-modules.js`, `en-studio.js` | both | Interface language: `t()`, `tn()`, `translatePage()`; English text by part of the code |
| `tuning.js`, `lesson.js`, `score.js`, `progress.js` | both | Pure logic: tuning, lesson parsing, scoring, progress |
| `audio.js`, `lanes.js`, `input.js` | both | Sound, falling notes, keyboard and MIDI |
| `ring.js`, `app.js` | learner | Ring view, state and game loop |
| `settings.js`, `tour.js`, `calibrate.js` | learner (the studio reads the settings) | Settings dialog, guided tour, latency calibration |
| `feedback.js` | both | Tab "Signaler" of the help: report form, `POST api/feedback`, queue of the reports not sent |
| `disks.js`, `keep.js`, `takes.js` | learner (the studio uses `disks.js` and `takes.js`) | Mes disques, share link and zip import; keep what I just played; audio takes in IndexedDB |
| `studio.js`, `studio-roll.js` | studio | Studio page and piano roll |
| `studio-model.js`, `studio-midi.js` | studio | Pure: drafts, commands, undo, validation; MIDI import, export, zip |
| `studio-capture.js` | studio | Pure: entry by the valiha (onset groups, attack beat, studio sounds) |

The studio is the page `app/studio.html` of the same PWA. It shares the
audio, the falling notes view, the tuning and the lesson format with the
learner app. A teacher needs no account and no server to use it:

- Drafts stay on the device (`localStorage`, key `valiha.studio.v1`).
- Export is a lesson folder of `valiha-library/FORMAT.md`: a zip with
  `<id>/lesson.json` and `<id>/song.mid`, or each file alone.
- "Essayer dans l'appli élève" opens the learner app with
  `index.html?preview` (key `valiha.preview.v1`). The preview saves no
  progress.

Classes, assignments, accounts and payment need the server. The server is
not built (task 3b).

## Technical rules

- Plain HTML, CSS and JavaScript (ES modules). No framework, no bundler at
  the start. Add one only for a measured need.
- Web Audio for the sound: Karplus-Strong with 4 synthesized sounds that
  the learner chooses ("Standard", "Cordes métal", "Cordes de bambou",
  "Doux", `SOUNDS` in `audio.js`), later real samples with a known licence.
  Web MIDI for
  MIDI keyboards. Canvas for the falling notes and the studio piano roll. SVG
  for the ring view.
- Interface in French and English (`i18n.js`). The French text of the
  source is the key; `t('Accorder')` gives the English text of the `en-*.js`
  files. A third argument gives another language (`t(key, vars, 'en')`, the
  video of a take). The language is the setting "Langue" of the learner app, else the
  first browser language in French or English, else English. The studio
  follows the same setting. A change of language reloads the page. Static
  text of the pages: `translatePage()` at load (text nodes, `aria-label`,
  `title`, `placeholder`, elements with `data-i18n-html`). Note names:
  solfege in French (do 4), letters in English (C4), `noteName` and
  `noteLabel` of `tuning.js`; logic and colours use the MIDI number. The
  content of the library (lesson titles, instructions, comments, groups)
  is not translated. `test/i18n.test.js`: each key has an English text with
  the same `{values}`, each English text is used.
- Offline first: the service worker caches both pages, the modules, the
  tunings and every lesson of the path at install.
- Two tunings: `valiha-16` (valiha in Do) and `valiha-16-sol` (valiha in
  Sol, each fa string one semitone up). A lesson names its tuning; the app
  reads it with that reference tuning. The learner always has the two
  predefined valihas "Valiha en Do" and "Valiha en Sol".
- Progress stays on the device. An account is only for a class or a second
  device.
- The app reads the lessons as static files from its own copy in `app/`
  (base `.`). Reading other lessons from the static host of the library is
  not built yet.
- The library is the source of the lessons and tunings. `app/lessons/` and
  `app/tunings/` are a copy. Do not edit them by hand. To change the starter
  lessons: edit `tools/make-lessons.mjs`, run `npm run lessons` (it writes
  into `../valiha-library/lessons/`), then `npm run sync` (it copies
  `lessons/` and `tunings/` of the library into `app/`). `npm test` fails
  when the copy is not byte-equal to the library
  (`test/library.test.js`, skipped when `../valiha-library` is absent).
- Tests: `npm test` (`node --test test/*.test.js`) on pure logic: tuning,
  lesson parsing, scoring, progress, settings, latency calibration, studio
  model, studio MIDI and zip, library copy.

## Free and paid

Everything that runs on the device is free: the learner app and the studio
(drafts, import, export, preview). Everything that needs the server and
support is paid: classes, assignments, student progress for a teacher.
Payment goes through a merchant of record that handles VAT. The server, the
accounts and the payment are not built (task 3b).

## Lesson format

The spec is `valiha-library/FORMAT.md` (format version 1.3). A lesson is a
folder `lessons/<id>/` with `song.mid` (the notes) and `lesson.json` (title,
instruction, tuning id, tempo, sections, comments, author, source, licence). Tunings
are `tunings/<id>.json`. The path is `lessons/index.json`.
