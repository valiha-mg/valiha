# Tasks

| Task | Content | Time | Status |
|---|---|---|---|
| 0. Validation | Mockup online, interviews with 5 teachers or players | 2 weeks | open |
| 1. Learner app | Touch ring view, falling notes, sound, 10 lessons, offline. Contract: `docs/learner-app.md` | 5 to 6 weeks | done 2026-12-07: learner app at Orfeo level (gap list in `valiha-docs/rapports/orfeo-ecarts.md`), real valiha player review open |
| 2. Library and format | `FORMAT.md`, public library, first recordings | 2 weeks | `FORMAT.md` and library done 2026-12-07, first recordings open |
| 3a. Studio on the device | Piano roll, MIDI and lesson folder import, sections, drafts on the device, export, learner preview. Contract: `docs/studio.md` | part of the 5 to 6 weeks of task 3 | done 2026-12-07 |
| 3b. Classes, accounts, payment | Server, classes, assignments, student progress, payment through a merchant of record | rest of the 5 to 6 weeks of task 3 | open, needs a decision on hosting and payment provider |
| 4. Archive of the elders | Microphone input, recordings of players, grant file | depends on funding | later. Microphone tuner of the learner tuning done 2026-12-08 |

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

## Feedback of Donovan, 2026-12-08

Done:

1. Studio: snap toggle (G, Alt inverts), grids down to 1/16 beat and
   triplets, quantize (Q), strum command (S, Shift+S), tools Sélection,
   Crayon, Grattage (1, 2, 3). Contract: `docs/studio.md`.
2. Learner app: several fingers at once, strum by sliding over the ring,
   chord and strum groups in wait mode, group links in the lanes.
3. Learner tuning: own pitch of each string with cents, guided microphone
   tuner, lessons keep their strings. Contract: `docs/learner-app.md`.

Open:

1. Microphone input while playing a lesson (string recognition). Proposal
   in `valiha-docs/rapports/micro-idees-2026-12-08.md`.
2. Test the microphone tuner on a real valiha: level threshold (RMS 0.003)
   and stability (200 ms at 10 cents).

Bugs found, not fixed (outside the scope of the feedback):

1. Studio below 1180 px with the learner preview open: the preview panel
   covers the right part of the toolbar ("Raccourcis clavier" and
   "Aperçu élève" buttons).
2. Studio at 900 px: the "points à vérifier" pill of the header wraps on
   four lines.
