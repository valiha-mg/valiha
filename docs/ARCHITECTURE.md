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
Domain: `valiha.mg`. GitHub Pages serves the app and the library:

- app: `.github/workflows/pages.yml` deploys `app/` on each push to `main`
  that changes `app/`. URL: https://valiha-mg.github.io/valiha/ (then
  `valiha.mg`).
- library: Pages from the `main` branch root. URL:
  https://valiha-mg.github.io/valiha-library/. GitHub Pages sends
  `Access-Control-Allow-Origin: *`, so the app can fetch these files.

`CLAUDE.md` stays local: it is in `.gitignore` of both repositories.

The rary demo of the ring view goes in the rary repository
(`examples/`), after the web version.

## Code layout (target)

Create each folder only when a task needs it.

```
app/            learner app and teacher studio, one PWA
  index.html
  sw.js         offline cache
  src/          ES modules, no build step
test/           node --test, pure logic only
server/         accounts, classes, sync (task 3 only)
```

The studio is a view of the same app. It shares the audio, the rendering and
the lesson format with the learner app.

## Technical rules

- Plain HTML, CSS and JavaScript (ES modules). No framework, no bundler at
  the start. Add one only for a measured need.
- Web Audio for the sound (Karplus-Strong, then real samples). Web MIDI for
  MIDI keyboards. Canvas for the falling notes. SVG for the ring view.
- Offline first: the service worker caches the app and the lessons already
  opened.
- Progress stays on the device. An account is only for a class or a second
  device.
- The app reads the library as static files. In development:
  `../valiha-library`. In production: the static host of the library, plus a
  copy of the starter lessons inside the app for the first offline run.
- The library is the source of the lessons and tunings. `app/lessons/` and
  `app/tunings/` are a copy. Do not edit them by hand. To change the starter
  lessons: edit `tools/make-lessons.mjs`, run `npm run lessons` (it writes
  into `../valiha-library/lessons/`), then `npm run sync` (it copies
  `lessons/` and `tunings/` of the library into `app/`). `npm test` fails
  when the copy is not byte-equal to the library
  (`test/library.test.js`, skipped when `../valiha-library` is absent).
- Tests: `npm test` (`node --test test/*.test.js`) on pure logic (lesson parsing, MIDI to tuning,
  timing score).

## Free and paid

Everything that runs on the device is free. Everything that needs the server
and support is paid: classes, assignments, student progress for a teacher.
Payment goes through a merchant of record that handles VAT.

## Lesson format

The spec is `valiha-library/FORMAT.md` (format version 1). A lesson is a
folder `lessons/<id>/` with `song.mid` (the notes) and `lesson.json` (title,
instruction, tuning id, tempo, sections, author, source, licence). Tunings
are `tunings/<id>.json`. The path is `lessons/index.json`.
