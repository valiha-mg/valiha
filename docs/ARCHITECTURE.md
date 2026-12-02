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
- Tests: `npm test` (`node --test test/*.test.js`) on pure logic (lesson parsing, MIDI to tuning,
  timing score).

## Free and paid

Everything that runs on the device is free. Everything that needs the server
and support is paid: classes, assignments, student progress for a teacher.
Payment goes through a merchant of record that handles VAT.

## Lesson format (draft)

The spec lives in `valiha-library/FORMAT.md` (task 2). A lesson is a folder
with three files: a MIDI file (the song), a tuning file (the target valiha),
a metadata file (title, author, source, licence, sections).
