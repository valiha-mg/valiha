# Tasks

| Task | Content | Time | Status |
|---|---|---|---|
| 0. Validation | Mockup online, interviews with 5 teachers or players | 2 weeks | open |
| 1. Learner app | Touch ring view, falling notes, sound, 10 lessons, offline. Contract: `docs/learner-app.md` | 5 to 6 weeks | first version done 2026-12-02, real valiha player review open |
| 2. Library and format | `FORMAT.md`, public library, first recordings | 2 weeks | `FORMAT.md` and library done 2026-12-07, first recordings open |
| 3. Teacher studio | Piano roll, MIDI import, lessons, classes, progress, payment | 5 to 6 weeks | waiting for task 1 |
| 4. Archive of the elders | Microphone input, recordings of players, grant file | depends on funding | later |

## Task 0 details

1. Put the mockup online. Done: `app/index.html`, a copy of
   `~/dev/valiha-docs/maquette/valiha-maquette.html`, at
   https://valiha-mg.github.io/valiha/. Open: the "notify me" form.
2. Show it to 5 teachers or players, and to 2 or 3 diaspora associations.
3. Ask: would you use it with your students? On which device? Would you pay
   to manage a class?
4. Share it in diaspora groups and count the sign-ups.

Go criterion: 200 sign-ups and 2 motivated teachers.

## Mockup details to adjust in task 1

Donovan, 2026-12-02:

1. No Malagasy words in the UI for now.
2. 16 strings evenly spaced, string 1 (G) at the top centre, then
   alternate right and left (C right, D left, E right ...), string 16 at the
   bottom. Details in `docs/learner-app.md`.

## Task 2 details

Done 2026-12-07:

1. `valiha-library/FORMAT.md`: format version 1 of the lessons, tunings and
   path, licence rules, how a musician contributes a lesson.
2. The library is the source: `lessons/` and `tunings/` live in
   `valiha-library`. `npm run lessons` writes the starter lessons there.
   `npm run sync` copies them into `app/`. `test/library.test.js` checks the
   copy and every lesson of the library path.

Open:

1. First recordings: each string of real valiha, one folder per instrument.
